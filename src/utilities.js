const DOH = 'https://cloudflare-dns.com/dns-query';
const MAX_HTML = 256 * 1024;
const MAX_JSON = 128 * 1024;

export function publicUrl(input) {
  if (typeof input !== 'string' || input.length > 2048) throw new Error('Enter a public http or https URL (up to 2,048 characters).');
  let url;
  try { url = new URL(input.trim()); } catch { throw new Error('Enter a complete public URL, including https://.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port && !['80', '443'].includes(url.port)) throw new Error('Only public HTTP(S) URLs on standard ports are supported.');
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!host.includes('.') || host.includes(':') || /^\d+(?:\.\d+)*$/.test(host) || /(^|\.)(localhost|local|internal|test|invalid|example)$/.test(host) || host.endsWith('.onion') || host === 'valoire.studio' || host.endsWith('.valoire.studio') || host.length > 253 || !/^[a-z0-9.-]+$/.test(host)) throw new Error('Use a public domain name outside this site’s own zone, not an IP address or internal host.');
  if (host.split('.').some(x => !x || x.length > 63 || x.startsWith('-') || x.endsWith('-'))) throw new Error('Invalid domain name.');
  url.hash = '';
  return url;
}

function privateAddress(ip) {
  if (ip.includes(':')) {
    const value = ip.toLowerCase();
    const first = parseInt(value.split(':')[0], 16);
    const second = parseInt(value.split(':')[1] || '0', 16);
    return !Number.isInteger(first) || first < 0x2000 || first > 0x3fff || first === 0x2001 && (second < 0x0200 || second === 0x0db8) || first === 0x2002 || first === 0x3fff;
  }
  const n = ip.split('.').map(Number);
  if (n.length !== 4 || n.some(x => !Number.isInteger(x) || x < 0 || x > 255)) return true;
  return n[0] === 0 || n[0] === 10 || n[0] === 127 || n[0] >= 224 || n[0] === 169 && n[1] === 254 || n[0] === 172 && n[1] >= 16 && n[1] <= 31 || n[0] === 192 && (n[1] === 168 || n[1] === 0 || n[1] === 88 && n[2] === 99) || n[0] === 100 && n[1] >= 64 && n[1] <= 127 || n[0] === 198 && (n[1] === 18 || n[1] === 19 || n[1] === 51 && n[2] === 100) || n[0] === 203 && n[1] === 0 && n[2] === 113;
}

export async function readLimited(response, limit) {
  const stated = Number(response.headers.get('content-length'));
  if (stated > limit) throw new Error('The response is too large for this free check.');
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Error('The response is too large for this free check.');
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return new TextDecoder().decode(bytes);
}

async function dnsRecords(host, type, fetcher) {
  const url = new URL(DOH);
  url.searchParams.set('name', host);
  url.searchParams.set('type', type);
  const response = await fetcher(url, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(4000) });
  if (!response.ok) throw new Error('Public DNS lookup failed.');
  let data;
  try { data = JSON.parse(await readLimited(response, 16 * 1024)); } catch { throw new Error('Public DNS sent an invalid response.'); }
  if (data.Status !== 0 || !Array.isArray(data.Answer)) throw new Error('The target domain has no usable public DNS answer.');
  return data.Answer;
}

export async function assertPublicDns(host, fetcher) {
  // Neither family may fail silently: a failed AAAA lookup could hide an unsafe address.
  const answers = (await Promise.all(['A', 'AAAA'].map(type => dnsRecords(host, type, fetcher)))).flat();
  const addresses = answers.filter(x => x.type === 1 || x.type === 28).map(x => x.data);
  if (!addresses.length || addresses.some(privateAddress)) throw new Error('The target must resolve only to public IP addresses.');
  // A CNAME may point at a private service even if a resolver also supplied a public address.
  for (const record of answers.filter(x => x.type === 5)) publicUrl('https://' + String(record.data).replace(/\.$/, ''));
}

export async function fetchPublicHtml(input, fetcher = fetch) {
  let url = publicUrl(input);
  const visited = new Set();
  for (let redirects = 0; redirects <= 3; redirects++) {
    if (visited.has(url.href)) throw new Error('Redirect loop detected.');
    visited.add(url.href);
    await assertPublicDns(url.hostname, fetcher);
    const response = await fetcher(url.href, { redirect: 'manual', headers: { accept: 'text/html, application/xhtml+xml;q=0.9' }, signal: AbortSignal.timeout(8000) });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) throw new Error('Redirect has no destination.');
      url = publicUrl(new URL(location, url).href);
      continue;
    }
    if (!response.ok) throw new Error(`Target returned HTTP ${response.status}.`);
    const type = response.headers.get('content-type') || '';
    if (!/^\s*(text\/html|application\/xhtml\+xml)(?:\s*;|\s*$)/i.test(type)) throw new Error('Only HTML pages are supported.');
    return { url: url.href, status: response.status, headers: response.headers, html: await readLimited(response, MAX_HTML) };
  }
  throw new Error('Too many redirects (maximum 3).');
}

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decode(value) { return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (_, key) => key[0] === '#' ? String.fromCodePoint(Math.min(0x10ffff, Number(key[1].toLowerCase() === 'x' ? parseInt(key.slice(2), 16) : key.slice(1)) || 0xfffd)) : entities[key.toLowerCase()] ?? '&' + key + ';'); }
function plain(value) { return decode(value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 500); }
function tagContent(html, tag) { return plain(html.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'))?.[1] || ''); }
function meta(html, name) { const tags = html.match(/<meta\b[^>]*>/gi) || []; const tag = tags.find(x => new RegExp(`(?:name|property)\\s*=\\s*["']${name}["']`, 'i').test(x)); return tag ? decode(tag.match(/content\s*=\s*["']([^"']*)["']/i)?.[1] || '').slice(0, 500) : ''; }
function linkRel(html, rel) { const tags = html.match(/<link\b[^>]*>/gi) || []; const tag = tags.find(x => new RegExp(`rel\\s*=\\s*["']${rel}["']`, 'i').test(x)); return tag?.match(/href\s*=\s*["']([^"']*)["']/i)?.[1]?.slice(0, 500) || ''; }

export function auditHtml(data) {
  const h = data.headers;
  const headerNames = ['strict-transport-security', 'content-security-policy', 'x-content-type-options', 'x-frame-options', 'referrer-policy', 'permissions-policy'];
  return { url: data.url, status: data.status, title: tagContent(data.html, 'title'), description: meta(data.html, 'description'), canonical: linkRel(data.html, 'canonical'), robots: meta(data.html, 'robots'), viewport: meta(data.html, 'viewport'), h1Count: (data.html.match(/<h1\b/gi) || []).length, openGraphTitle: meta(data.html, 'og:title'), jsonLdBlocks: (data.html.match(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>/gi) || []).length, generator: meta(data.html, 'generator'), headers: Object.fromEntries(headerNames.map(name => [name, (h.get(name) || '').slice(0, 500)])), limit: 'Snapshot of one public HTML response only. Header presence and page metadata do not prove security, accessibility, or search ranking. No JavaScript rendering, crawl, or score.' };
}

export function htmlToMarkdown(data) {
  let source = data.html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|svg|nav|footer|form|aside)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  source = source.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] || source.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1] || source.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] || source;
  source = source.replace(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) => { try { const url = new URL(decode(href), data.url); return /^https?:$/.test(url.protocol) ? `[${plain(label).slice(0, 120)}](${url.href})` : plain(label); } catch { return plain(label); } });
  source = source.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, n, content) => `\n\n${'#'.repeat(Number(n))} ${plain(content)}\n\n`).replace(/<li\b[^>]*>/gi, '\n- ').replace(/<\/(p|div|section|article|ul|ol|li|blockquote)>/gi, '\n\n').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '');
  const markdown = decode(source).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 30000);
  return { url: data.url, title: tagContent(data.html, 'title'), markdown, characters: markdown.length, limit: 'Best-effort extraction from one HTML response (256 KiB input, 30,000 output characters). No JavaScript rendering, media, tables, or fidelity guarantee.' };
}

export function normalizeRepo(input) {
  if (typeof input !== 'string' || input.length > 200) throw new Error('Enter owner/repo or a GitHub repository URL.');
  let value = input.trim();
  if (value.startsWith('https://github.com/')) value = value.slice(19).replace(/\/$/, '').replace(/\.git$/, '');
  if (!/^[a-z\d](?:[a-z\d-]{0,38})\/[a-z\d_.-]{1,100}$/i.test(value) || value.split('/')[1].startsWith('.')) throw new Error('Enter a public GitHub repository as owner/repo.');
  return value;
}

export async function githubHealth(input, fetcher = fetch) {
  const repo = normalizeRepo(input);
  const endpoint = `https://api.github.com/repos/${repo}`;
  const response = await fetcher(endpoint, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'Valoire-tools-public-checker', 'x-github-api-version': '2022-11-28' }, signal: AbortSignal.timeout(6000) });
  if (response.status === 404) throw new Error('Public repository not found.');
  if (response.status === 403 || response.status === 429) throw new Error('GitHub API rate limit reached. Try again later.');
  if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}.`);
  if (!/application\/json|application\/vnd\.github\+json/i.test(response.headers.get('content-type') || '')) throw new Error('GitHub returned an unsupported content type.');
  let data;
  try { data = JSON.parse(await readLimited(response, MAX_JSON)); } catch { throw new Error('GitHub returned invalid JSON.'); }
  if (!data || typeof data !== 'object' || typeof data.full_name !== 'string' || typeof data.html_url !== 'string') throw new Error('GitHub returned incomplete repository metadata.');
  return { repo: data.full_name.slice(0, 200), url: data.html_url, description: String(data.description || '').slice(0, 500), visibility: data.private ? 'private' : 'public', archived: Boolean(data.archived), disabled: Boolean(data.disabled), fork: Boolean(data.fork), defaultBranch: String(data.default_branch || '').slice(0, 100), language: String(data.language || '').slice(0, 100), license: String(data.license?.spdx_id || 'Not reported').slice(0, 100), stars: Number.isSafeInteger(data.stargazers_count) ? data.stargazers_count : null, openIssues: Number.isSafeInteger(data.open_issues_count) ? data.open_issues_count : null, pushedAt: data.pushed_at || null, updatedAt: data.updated_at || null, limit: 'Public GitHub repository metadata only. Open issues may include pull requests. No dependency, code, security, contributor, or financial diligence; no health score.' };
}
