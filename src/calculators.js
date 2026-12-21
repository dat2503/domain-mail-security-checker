import { calculators, pageStart } from './pages.js';
import { analyze, contextCost, compare, readNumber } from './calculations.js';

const style = `
input,select,textarea{width:100%;display:block;background:white;color:inherit;padding:10px 12px;margin-top:5px;border:1px solid #849ca7;border-radius:8px;font:400 16px/1.4 system-ui}
textarea{font:14px/1.5 monospace;resize:vertical;margin-bottom:14px}
label{font-size:14px;align-self:end;margin:0}
summary{font-weight:700;cursor:pointer}
details{margin-top:20px;border-top:1px solid var(--line);padding-top:16px}
details .grid{margin-top:14px}
.bar{display:flex;align-items:end;gap:10px;flex-wrap:wrap;margin:14px 0}
.bar label{flex:1;min-width:min(230px,100%)}
:focus-visible{outline:3px solid #078285;outline-offset:3px}
#result{overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
#result .card{margin:10px 0;background:white;border-left:5px solid #1c817b}
#result strong{color:#075e70;font-size:21px;display:block}
.card p{margin:5px 0 0}
#result h2{margin-top:25px}
@media(max-width:540px){.box{padding:16px}}
`;
const field = (id, title, value, max = 100000, min = 0, integer = false) =>
  `<label>${title}<input id="${id}" type="number" min="${min}" max="${max}" step="${integer ? 1 : 'any'}" value="${value}"></label>`;

const example = { tools: [
  { name: 'find_article', description: 'Search published articles by topic.', inputSchema: { type: 'object', properties: {
    topic: { type: 'string', description: 'Topic to search for', examples: ['hosting'] }
  }, required: ['topic'] } },
  { name: 'list_tags', inputSchema: { type: 'object' } }
] };
const mcp = {
  heading: 'MCP token calculator',
  title: 'MCP Token Calculator – Estimate Tool Schema Costs | Valoire',
  description: 'Inspect MCP tools/list JSON, rank tool schema sizes and estimate monthly input costs with your own model price or measured token count.',
  lead: 'See which tools take up the most context and how much it costs to send them with each model request.',
  inputs: `<label for="source">MCP tools/list JSON · editable example</label>
<textarea id="source" rows="9" autocomplete="off" spellcheck="false" autocapitalize="none">${JSON.stringify(example, null, 2)}</textarea>
<p class="small">Paste a JSON-RPC result, a tools object or an array of tool definitions. Up to 256 KiB and 500 tools. Pasted data stays in this tab. Remove credentials first.</p>
<div class="grid">
${field('sessions','Sessions / month',1000,1000000,0,true)}
${field('calls','Model calls / session',5,1000,1,true)}
${field('price','Input USD / million tokens',3,10000)}
${field('actual','Measured tokens / tool list (optional)','',1000000,1,true)}
</div>
<details><summary>Import from a public MCP server</summary>
<div class="bar"><label>Public HTTPS URL<input id="endpoint" type="url" autocomplete="off" maxlength="2048" placeholder="https://example.org/mcp"></label><button id="load" type="button">Replace JSON</button></div>
<p class="small">Only the URL goes to our Worker. Use a public, token-free path ending in /mcp. Imports replace the example or your paste. JSON responses only, first page, no authentication, redirects or streaming. For private servers, use your MCP client and paste the result.</p>
<div role="status" id="notice"></div></details>`,
  notes: `<h2>How to read the estimate</h2>
<p>We divide compact UTF-8 tool array bytes by four and round up. This rough heuristic can miss substantially for punctuation, code or multilingual text. It excludes the JSON-RPC envelope. No Claude, GPT or Gemini tokenizer runs here. Clients may rewrite tools, add wrappers or load a subset.</p>
<p>For a better comparison, enter the input-token difference between identical requests with and without these tools, measured for your model. The example price and usage are illustrative. Both scenarios assume full input rates and exclude cache fees, prompts, results and output.</p>
<p>Check the largest descriptions for repeated instructions. Review titles, examples and comments before trimming. Preserve validation rules, required fields and guidance that prevents incorrect calls. Test changes with real prompts.</p>
<a href="https://api.valoire.studio/mcp">Valoire remote MCP endpoint</a> · Configure in your MCP client.`,
  slots: ['AI/ML API','Cursor']
};

const plans = { Core: 9, Pro: 16, Teams: 29 };
const make = {
  heading: 'Make vs n8n cost calculator',
  title: 'Make vs n8n Calculator – DigitalOcean & Railway Costs | Valoire',
  description: 'Compare Make credits with self-hosted n8n on DigitalOcean and Railway. Estimate annual costs, maintenance labor and break-even volume.',
  lead: 'Compare your Make bill with the cost of operating n8n Community Edition. Change the workload and your maintenance budget to see when a move pays off.',
  inputs: `<h2>Monthly workload</h2><div class="grid">
${field('runs','Make scenario executions',2500,10000000,0,true)}
${field('modules','Average module actions / execution',8,10000,0.01)}
${field('weight','Average credits / action',1,100,0.01)}
${field('margin','High case · extra runs and labor (%)',25,500)}
<label>Make plan · annual billing<select id="plan">${Object.keys(plans).map(p=>'<option>'+p+'</option>').join('')}</select></label>
${field('fee','Plan USD / month',9,10000)}
${field('allowance','Included credits / month',10000,100000000,1,true)}
${field('premium','Extra credit markup (%)',25,500)}
</div>
<details open><summary>Self-hosting budget</summary><div class="grid">
${field('uptime','Compute uptime (%)',100,100)}
${field('backup','Extra storage & backups USD / month',3)}
${field('hours','Maintenance hours / month',2,720)}
${field('rate','Labor USD / hour',30,10000)}
</div></details>
<details><summary>DigitalOcean Basic · 2 GiB RAM, 1 vCPU, 50 GiB SSD</summary><div class="grid">
${field('hourly','USD / provisioned hour',0.01786)}
${field('cap','Monthly USD cap',12)}
</div></details>
<details><summary>Railway Hobby · service usage and rates</summary><div class="grid">
${field('base','Base USD / month',5)}
${field('included','Included usage USD / month',5)}
${field('ram','Average GB RAM',1,1000)}
${field('ramPrice','USD / GB-second of RAM','0.00000386',1)}
${field('cpu','Average active vCPU',0.1,1000)}
${field('cpuPrice','USD / vCPU-second','0.00000772',1)}
${field('volume','Persistent volume GB',3,10000)}
${field('volumePrice','USD / GB-second of volume','0.00000006',1)}
${field('egress','Monthly outbound GB',5,1000000)}
${field('egressPrice','USD / outbound GB',0.05,100)}
</div></details>`,
  notes: `<h2>What goes into the comparison?</h2>
<p>USD defaults checked <time datetime="2026-12-14">14 December 2026</time>. Workload, sizing, backup budget, labor and high case are illustrative. Replace them with your own measurements.</p>
<ul><li><a href="https://www.make.com/pricing">Make pricing</a> · annual billing at 10,000 credits/month. Changing tiers restores that allowance and monthly equivalent. Verify regional prices. Runs × module actions × credits per action approximates usage. Count bundles, retries and variable AI charges. An n8n execution can cover many actions.</li>
<li><a href="https://help.make.com/adjustments-to-plans-and-pricing">Extra Make credits</a> use the plan’s unit cost plus markup. We estimate proportional usage without purchase blocks, pooling, caps or automatic upgrades.</li>
<li><a href="https://www.digitalocean.com/pricing/droplets">DigitalOcean Droplets</a> · hourly cost up to the monthly cap. Uptime means provisioned time. Powering off alone still incurs charges.</li>
<li><a href="https://railway.com/pricing">Railway services</a> · base plus usage above included dollars. Uptime scales RAM and CPU. Volume persists all month. Check plan limits and eligibility, especially above 5 GB of Hobby storage.</li>
<li><a href="https://docs.n8n.io/hosting/">n8n hosting guide</a> · assumes Community Edition fits your license and feature needs. Both hosts add backup budget and recurring administration. A zero labor entry omits that cost.</li></ul>
<p>We use 30-day months and annualize by multiplying by 12. The high case raises Make volume and maintenance hours at fixed infrastructure capacity. Recheck sizing as load grows. Excludes taxes, migration, downtime, external services, paid licenses, managed databases, excess Droplet traffic and workflow development on either platform.</p>
<h2>Migration checklist</h2><ol><li>Inventory triggers, credentials, branching, rate limits and execution logs.</li><li>Confirm license terms, feature parity and peak memory with a representative workflow.</li><li>Budget for migration, updates, monitoring and tested restores of the database and encryption key.</li><li>Compare outputs in a staging run, prevent duplicate writes and prepare a rollback before switching webhooks.</li></ol>`,
  slots: ['Make','DigitalOcean']
};

function mount(kind, plans, analyze, contextCost, compare, readNumber) {
  const get = id => document.getElementById(id);
  const output = get('result');
  const format = value => value.toLocaleString('en-US', { maximumFractionDigits: 2 });
  const usd = n => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: n < 1 ? 6 : 2 });
  function add(parent, tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  }
  function card(title, amount, note) {
    const box = add(output, 'article', '');
    box.className = 'card';
    add(box, 'h3', title);
    add(box, 'strong', amount);
    add(box, 'p', note);
  }
  function update() {
    output.replaceChildren();
    try {
      const v = {};
      for (const input of document.querySelectorAll('input[type=number]')) {
        if (input.id === 'actual' && input.value === '' && !input.validity.badInput) continue;
        v[input.id] = readNumber(input);
      }
      if (kind === 'mcp') {
        const report = analyze(get('source').value);
        add(output, 'h2', format(report.count) + ' tools · ' + format(report.tokens) + ' estimated tokens');
        if (report.partial) add(output, 'p', 'More pages available. Totals cover this page only.');
        add(output, 'p', format(report.size) + ' bytes of definitions including ' + format(report.schema) +
          ' input schema bytes. Costs use ' + (v.actual ? format(v.actual) + ' measured tokens.' : 'the local estimate.'));
        contextCost(v.actual ?? report.tokens, v.sessions, v.calls, v.price).forEach(({total,cost}, i) =>
          card(i ? 'Full list on every call' : 'Full list once per session', usd(cost) + ' / month', format(total) + ' monthly input tokens'));
        if (report.count) add(output, 'h2', 'Largest definitions · top ' + Math.min(report.count, 10));
        for (const row of report.rows.slice(0,10)) {
          card(row.name, format(row.size) + ' bytes', format(row.schema) + ' input schema bytes · ' +
            format(row.descriptions) + ' description bytes · ' + row.annotations + ' title, example or comment keys to review');
        }
      } else {
        const r = compare(v);
        const range = (a,b) => usd(a) + ' – ' + usd(b) + ' / month';
        const year = (a,b) => usd(a*12) + ' – ' + usd(b*12) + ' / year. ';
        add(output,'h2','Base to high case');
        card('Make ' + get('plan').value, range(r.make,r.upper), year(r.make,r.upper) + format(r.credits) +
          ' base credits including ' + format(Math.max(0,r.credits-v.allowance)) + ' extra.');
        for (const h of r.hosts) {
          const condition = h.threshold === null ? 'No break-even at this price.' :
            h.threshold === 0 ? 'At or below the Make base fee.' :
            'Matches Make near ' + format(h.threshold) + ' scenario runs/month. Above this volume hosting costs less if capacity and labor stay fixed.';
          card('n8n on ' + h.name, range(h.total,h.upper), year(h.total,h.upper) +
            'Base month includes ' + usd(h.compute) + ' hosting, ' + usd(v.backup) + ' storage/backups and ' +
            usd(r.labor) + ' labor. ' + condition);
        }
        if (v.volume > 5) add(output,'p','Above the default Hobby volume limit. Update the Railway plan and rates.');
      }
    } catch (error) {
      add(output, 'p', error.message).className = 'status error';
    }
  }
  if (kind === 'make') {
    get('plan').oninput = () => {
      get('fee').value = plans[get('plan').value];
      get('allowance').value = 10000;
    };
  } else {
    get('source').oninput = () => { get('actual').value = ''; get('notice').textContent = ''; };
    get('load').onclick = async () => {
      const source = get('source');
      const before = source.value;
      get('load').disabled = true;
      get('notice').textContent = 'Requesting public tools…';
      try {
        const response = await fetch('/api/mcp-tools', { method: 'POST', headers: { 'content-type':'application/json' },
          body: JSON.stringify({ endpoint: get('endpoint').value }), signal: AbortSignal.timeout(20000) });
        const data = await response.json();
        if (!response.ok) throw Error(data.error);
        if (source.value !== before) throw Error('JSON changed during import. Your edits were kept.');
        const raw = JSON.stringify(data);
        analyze(raw);
        source.value = raw;
        source.oninput();
        get('notice').textContent = 'Imported. See results below.';
        update();
      } catch (error) { get('notice').textContent = /paste/i.test(error.message) ? error.message : error.message + ' You can paste tools/list JSON.'; }
      finally { get('load').disabled = false; }
    };
  }
  let timer;
  get('controls').oninput = event => {
    if (event.target.id === 'endpoint') return;
    clearTimeout(timer);
    timer = setTimeout(update, 150);
  };
  update();
}

// Wrangler may wrap nested functions in __name when bundling with keepNames. The inline module needs only the function itself.
export function calculatorPage(kind) {
  const spec = kind === 'mcp' ? mcp : make;
  return pageStart({ ...spec, path: calculators[kind] }, style) +
    (kind === 'mcp' ? '<section class="box"><h2>Try a synthetic CRM workflow</h2><p>Explore browser-only contact lookup and append with sample permissions and duplicate protection. <a href="/sheets-mcp-crm-demo">Open the synthetic Sheets MCP CRM demo</a>.</p></section>' : '') +
    `<section id="controls" class="box" aria-label="Calculator inputs">${spec.inputs}</section>
<noscript>Enable JavaScript to calculate locally.</noscript>
<section id="result" aria-live="polite" aria-label="Calculated estimates"></section>
<section class="box">${spec.notes}</section>
${spec.slots.map(name => '<template data-cta="' + name + '"></template>').join('')}
</main><script type="module">const __name = fn => fn; (${mount})(${JSON.stringify(kind)},${JSON.stringify(plans)},${analyze},${contextCost},${compare},${readNumber});</script></body></html>`;
}
