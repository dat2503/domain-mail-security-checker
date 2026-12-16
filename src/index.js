import { calculatorPage } from './calculators.js';
import { discoverTools, DiscoveryError } from './discovery.js';
import { readLimited, fetchPublicHtml, auditHtml, htmlToMarkdown, githubHealth } from './utilities.js';
import { BASE, calculators, toolPage, sitemap, llms } from './pages.js';
import { mailPage } from './mail.js';

const DOH = 'https://cloudflare-dns.com/dns-query';
const TYPES = { MX: 15, TXT: 16 };

export function normalizeDomain(value) {
  if (typeof value !== 'string') throw new Error('Enter a domain name.');
  let domain = value.trim().toLowerCase();
  if (domain.endsWith('.')) domain = domain.slice(0, -1);
  if (!domain || domain.length > 253 || /[^a-z0-9.-]/.test(domain)) throw new Error('Enter an ASCII domain such as example.com. For international names, use the punycode form.');
  const labels = domain.split('.');
  if (labels.length < 2 || labels.some(x => !x || x.length > 63 || x.startsWith('-') || x.endsWith('-')) || !/^(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/.test(labels.at(-1))) throw new Error('Enter a valid public domain, such as example.com.');
  if (/^\d+$/.test(labels.at(-1))) throw new Error('IP addresses are not domains.');
  return domain;
}

function txtValue(data) {
  const pieces = data.match(/"(?:\\.|[^"\\])*"/g);
  if (!pieces) return data;
  try { return pieces.map(x => JSON.parse(x)).join(''); } catch { return data; }
}

export async function lookup(name, type, fetcher = fetch) {
  const url = new URL(DOH);
  url.searchParams.set('name', name);
  url.searchParams.set('type', type);
  let response;
  try {
    response = await fetcher(url.toString(), { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`DNS service returned HTTP ${response.status}`);
    const body = await response.json();
    if (!Number.isInteger(body.Status) || !Array.isArray(body.Answer ?? [])) throw new Error('DNS service sent an invalid response');
    if (body.Status === 3) return [];
    if (body.Status !== 0) throw new Error(`DNS lookup failed (status ${body.Status})`);
    return (body.Answer ?? []).filter(x => x.type === TYPES[type] && typeof x.data === 'string').map(x => type === 'TXT' ? txtValue(x.data) : x.data);
  } catch (error) {
    throw new Error(error.name === 'TimeoutError' ? 'DNS lookup timed out' : error.message);
  }
}

function spfFinding(records, failed) {
  if (failed) return { state: 'error', title: 'SPF could not be checked', detail: failed, next: 'Retry later or check your DNS provider’s status.' };
  const spf = records.filter(x => /^v=spf1(?:\s|$)/i.test(x));
  if (!spf.length) return { state: 'missing', title: 'No SPF record found', detail: 'No SPF policy was found in the domain’s TXT records.', next: 'Publish one SPF TXT record listing only your authorized senders. Confirm the exact value with your mail providers.' };
  if (spf.length > 1) return { state: 'problem', title: 'Multiple SPF records', detail: 'More than one SPF policy was found. Receivers treat this as a policy error.', records: spf, next: 'Combine the authorized senders into one SPF TXT record; remove the extras.' };
  const record = spf[0];
  const all = record.match(/(?:^|\s)([+~?\-]?)all(?:\s|$)/i);
  let state = 'good', title = 'SPF policy found', detail = 'A single SPF policy is published.';
  if (!all) { state = 'attention'; title = 'SPF has no all mechanism'; detail = 'The record does not state what to do with senders that do not match.'; }
  else if (all[1] === '+' || all[1] === '') { state = 'problem'; title = 'SPF allows any sender'; detail = 'An all mechanism with + or no prefix authorizes every sending host.'; }
  else if (all[1] === '?') { state = 'attention'; title = 'SPF ends in neutral'; detail = 'The policy does not reject or soft fail unlisted senders.'; }
  else if (all[1] === '~') { state = 'attention'; title = 'SPF uses soft fail'; detail = 'Unlisted senders are marked as soft fail. This may be appropriate during rollout.'; }
  return { state, title, detail, records: [record], next: state === 'good' ? 'Keep the authorized sender list current and test all legitimate mail sources.' : 'Review every legitimate sender, then choose an appropriate -all or ~all policy with your mail administrator.' };
}

function dmarcFinding(records, failed) {
  if (failed) return { state: 'error', title: 'DMARC could not be checked', detail: failed, next: 'Retry later or check your DNS provider’s status.' };
  const dmarc = records.filter(x => /^v=dmarc1(?:\s*;|$)/i.test(x));
  if (!dmarc.length) return { state: 'missing', title: 'No DMARC record found here', detail: 'No DMARC policy was found at _dmarc for this exact domain. An organizational domain policy may still apply.', next: 'Check the organizational domain’s DMARC policy. If you need a record here, start with p=none and reporting, then tighten it after reviewing legitimate mail.' };
  if (dmarc.length > 1) return { state: 'problem', title: 'Multiple DMARC records', detail: 'More than one DMARC policy was found at _dmarc.', records: dmarc, next: 'Keep exactly one valid DMARC TXT record at _dmarc.' };
  const record = dmarc[0];
  const policies = [...record.matchAll(/(?:^|;)\s*p\s*=\s*([^;\s]+)/gi)].map(x => x[1].toLowerCase());
  const policy = policies[0];
  if (policies.length !== 1 || !['none', 'quarantine', 'reject'].includes(policy)) return { state: 'problem', title: 'DMARC policy is invalid or ambiguous', detail: 'A DMARC record needs exactly one valid p tag: none, quarantine, or reject.', records: [record], next: 'Correct the p tag and validate the full record with your mail provider.' };
  return { state: policy === 'none' ? 'attention' : 'good', title: `DMARC policy: ${policy}`, detail: policy === 'none' ? 'Monitoring policy only; it does not request quarantine or rejection.' : `The published policy requests ${policy} for mail that fails aligned authentication.`, records: [record], next: policy === 'none' ? 'Review DMARC reports and legitimate senders before moving to quarantine or reject.' : 'Monitor DMARC reports and verify all legitimate sending services stay aligned.' };
}

function mxFinding(records, failed) {
  if (failed) return { state: 'error', title: 'MX could not be checked', detail: failed, next: 'Retry later or check your DNS provider’s status.' };
  const mx = records.map(x => x.trim()).sort((a,b) => (parseInt(a) || 0) - (parseInt(b) || 0));
  if (!mx.length) return { state: 'missing', title: 'No MX record found', detail: 'No MX record was found. Some mail systems may fall back to the domain’s address record.', next: 'If you receive mail, publish the MX records supplied by your mail host. If you do not, consider a null MX record.' };
  if (mx.length === 1 && /^0\s+\.$/.test(mx[0])) return { state: 'good', title: 'Null MX: no incoming mail', detail: 'This domain explicitly says it does not accept incoming mail.', records: mx, next: 'Keep this if the domain is intentionally send only or unused for mail.' };
  if (mx.some(x => /^0\s+\.$/.test(x))) return { state: 'problem', title: 'Null MX conflicts with other MX records', detail: 'A null MX must be the only MX record.', records: mx, next: 'Remove the null MX or the ordinary MX records according to your intended mail setup.' };
  return { state: 'good', title: `${mx.length} MX ${mx.length === 1 ? 'record' : 'records'} found`, detail: 'The domain publishes incoming mail destinations. This does not prove the hosts accept or deliver mail.', records: mx, next: 'Confirm these hosts match your mail provider’s instructions.' };
}

export async function checkDomain(input, fetcher = fetch) {
  const domain = normalizeDomain(input);
  const requests = [['spf', domain, 'TXT'], ['dmarc', `_dmarc.${domain}`, 'TXT'], ['mx', domain, 'MX']];
  const settled = await Promise.allSettled(requests.map(([,name,type]) => lookup(name, type, fetcher)));
  const results = Object.fromEntries(requests.map(([key],i) => [key, { records: settled[i].status === 'fulfilled' ? settled[i].value : [], error: settled[i].status === 'rejected' ? settled[i].reason.message : null }]));
  return { domain, checkedAt: new Date().toISOString(), spf: spfFinding(results.spf.records, results.spf.error), dmarc: dmarcFinding(results.dmarc.records, results.dmarc.error), mx: mxFinding(results.mx.records, results.mx.error), limit: 'This reads public DNS configuration only. It does not test delivery, verify all SPF syntax or DNS lookup limits, inspect DKIM, discover inherited DMARC policy, or prove whether spoofing succeeds.' };
}

function response(body, type, status = 200, extra = {}) { return new Response(body, { status, headers: { 'content-type': type, 'cache-control': 'public, max-age=300', 'x-content-type-options': 'nosniff', ...extra } }); }
function json(body, status = 200) { return response(JSON.stringify(body), 'application/json; charset=utf-8', status, { 'cache-control': 'no-store' }); }
const recent = new Map();
function overLimit(request) {
  const ip = request.headers.get('cf-connecting-ip');
  if (!ip) return false;
  const now = Date.now();
  if (recent.size >= 5000) {
    for (const [key, entry] of recent) if (entry.until < now) recent.delete(key);
    if (recent.size >= 5000 && !recent.has(ip)) return true;
  }
  const entry = recent.get(ip);
  if (!entry || entry.until < now) { recent.set(ip, { count: 1, until: now + 60_000 }); return false; }
  entry.count++;
  return entry.count > 20;
}
export default { async fetch(request) {
  const url = new URL(request.url);
  if (url.pathname === '/api/mcp-tools') {
    if (request.method !== 'POST' || request.headers.get('origin') !== url.origin || request.headers.get('content-type') !== 'application/json') return json({ error: 'Use the calculator to import a public URL.' }, 403);
    if (overLimit(request)) return json({ error: 'Try again in a minute or paste JSON.' }, 429);
    try {
      const { endpoint } = JSON.parse(await readLimited(request, 4096));
      return json(await discoverTools(endpoint));
    } catch (error) {
      return json({ error: error instanceof DiscoveryError ? error.message : 'Cannot import that endpoint. Paste JSON instead.' }, 400);
    }
  }
  if (request.method !== 'GET') return response(JSON.stringify({ error: 'Method not allowed' }), 'application/json; charset=utf-8', 405, { allow: 'GET' });
  if (url.pathname === '/api/check') {
    try { const result = await checkDomain(url.searchParams.get('domain')); return response(JSON.stringify(result), 'application/json; charset=utf-8', 200, { 'cache-control': 'no-store' }); }
    catch (error) { return response(JSON.stringify({ error: error.message }), 'application/json; charset=utf-8', 400, { 'cache-control': 'no-store' }); }
  }
  if (['/api/site-audit', '/api/markdown', '/api/github-health'].includes(url.pathname)) {
    try {
      if (overLimit(request)) return json({ error: 'Too many checks from this address. Try again in a minute.' }, 429);
      if (url.pathname === '/api/github-health') return json(await githubHealth(url.searchParams.get('repo')));
      const page = await fetchPublicHtml(url.searchParams.get('url'));
      return json(url.pathname === '/api/site-audit' ? auditHtml(page) : htmlToMarkdown(page));
    } catch (error) { return json({ error: error.message }, 400); }
  }
  if (url.pathname === '/robots.txt') return response('User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: '+BASE+'/sitemap.xml\n', 'text/plain; charset=utf-8');
  if (url.pathname === '/sitemap.xml') return response(sitemap, 'application/xml; charset=utf-8');
  if (url.pathname === '/llms.txt') return response(llms, 'text/plain; charset=utf-8');
  if (url.pathname === '/') return response(mailPage, 'text/html; charset=utf-8');
  for (const [key, path] of Object.entries(calculators)) {
    if (url.pathname === path) return response(calculatorPage(key), 'text/html; charset=utf-8', 200, {
      'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    });
  }
  const kind = { '/website-security-audit': 'audit', '/url-to-markdown': 'markdown', '/github-repo-health': 'github' }[url.pathname];
  if (kind) return response(toolPage(kind), 'text/html; charset=utf-8');
  return response('Not found', 'text/plain; charset=utf-8', 404);
} };
