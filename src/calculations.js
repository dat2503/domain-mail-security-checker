// These functions are also embedded in the calculator pages. Keep them self-contained.
export function analyze(raw) {
  const bytes = value => new TextEncoder().encode(value).length;
  if (raw.length > 262144 || bytes(raw) > 262144) throw Error('Limit the input to 256 KiB.');
  let parsed;
  try { parsed = JSON.parse(raw); } catch { throw Error('Paste valid JSON, without code fences or comments.'); }
  const page = parsed?.result ?? parsed;
  const tools = Array.isArray(page) ? page : page?.tools;
  if (parsed?.error || !Array.isArray(tools)) throw Error('Expected a tools array, {tools: […]} or {result: {tools: […]}}.');
  if (tools.length > 500) throw Error('Analyze up to 500 tools at a time.');
  const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  const names = new Set();
  const rows = tools.map((tool, index) => {
    const schema = tool?.inputSchema;
    if (!object(tool) || typeof tool.name !== 'string' || !tool.name.trim() || tool.name.length > 128 ||
        names.has(tool.name) || (tool.description !== undefined && typeof tool.description !== 'string') ||
        !object(schema) || schema.type !== 'object' || (schema.properties !== undefined && !object(schema.properties)) ||
        (schema.required !== undefined && (!Array.isArray(schema.required) || schema.required.some(x => typeof x !== 'string')))) {
      throw Error('Tool ' + (index + 1) + ' needs a unique name, optional text description and object inputSchema with type "object".');
    }
    names.add(tool.name);
    let descriptions = 0, annotations = 0;
    function walk(value, depth) {
      if (depth > 48) throw Error('Tool nesting exceeds 48 levels.');
      if (typeof value === 'number' && !Number.isFinite(value)) throw Error('Number outside supported range.');
      if (!value || typeof value !== 'object') return;
      for (const [key, item] of Object.entries(value)) {
        if (key === 'description' && typeof item === 'string') descriptions += bytes(item);
        if (['examples', 'title', '$comment'].includes(key)) annotations++;
        walk(item, depth + 1);
      }
    }
    walk(tool, 0);
    return { name: tool.name, size: bytes(JSON.stringify(tool)), schema: bytes(JSON.stringify(schema)), descriptions, annotations };
  });
  const size = bytes(JSON.stringify(tools));
  return { count: rows.length, size, schema: rows.reduce((sum, r) => sum + r.schema, 0),
    tokens: Math.ceil(size / 4), partial: Boolean(page.nextCursor), rows: rows.sort((a,b) => b.size - a.size) };
}

export function contextCost(tokens, sessions, calls, price) {
  const once = tokens * sessions;
  return [once, once * calls].map(total => ({ total, cost: total * price / 1e6 }));
}

export function compare(v) {
  const labor = v.hours * v.rate;
  const seconds = 30 * 86400;
  const droplet = Math.min(v.cap, v.hourly * 720 * v.uptime / 100);
  const usage = seconds * ((v.cpu * v.cpuPrice + v.ram * v.ramPrice) * v.uptime / 100 +
    v.volume * v.volumePrice) + v.egress * v.egressPrice;
  const railway = v.base + Math.max(0, usage - v.included);
  const credits = v.runs * v.modules * v.weight;
  const extra = v.fee / v.allowance * (1 + v.premium / 100);
  const bill = amount => v.fee + Math.max(0, amount - v.allowance) * extra;
  const make = bill(credits);
  const high = 1 + v.margin / 100;
  const hosts = [['DigitalOcean', droplet], ['Railway', railway]].map(([name, compute]) => {
    const fixed = compute + v.backup;
    const total = fixed + labor;
    return { name, compute, total, upper: fixed + labor * high,
      threshold: total <= v.fee ? 0 : extra ? (v.allowance + (total - v.fee) / extra) / (v.weight * v.modules) : null };
  });
  return { credits, make, upper: bill(credits * high), labor, hosts };
}

export function readNumber(field) {
  const n = Number(field.value);
  if (!field.value.trim() || !Number.isFinite(n) || n < Number(field.min) || n > Number(field.max) ||
      (field.step === '1' && !Number.isInteger(n))) {
    throw Error(field.labels[0].textContent.trim() + ' must be ' + (field.step === '1' ? 'a whole number ' : '') + 'between ' + field.min + ' and ' + field.max + '.');
  }
  return n;
}
