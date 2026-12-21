import { calculatorPage } from './calculators.js';
import { discoverTools, DiscoveryError } from './discovery.js';
import { readLimited, fetchPublicHtml, auditHtml, htmlToMarkdown, githubHealth } from './utilities.js';
import { calculators, nav, toolPage, sitemap, llms } from './pages.js';
import { crmPage } from './crm.js';

const BASE = 'https://tools.valoire.studio';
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

const css = `:root{color-scheme:light;--ink:#14243a;--muted:#53647a;--line:#d6e1e6;--blue:#0c6b7d;--pale:#e8f7f5}*{box-sizing:border-box}body{margin:0;background:#f7faf9;color:var(--ink);font:16px/1.55 system-ui,-apple-system,Segoe UI,sans-serif}a{color:#075e70}header{background:#103947;color:white;padding:18px 24px}.shell{max-width:1050px;margin:auto}header .shell{display:flex;align-items:center;justify-content:space-between;gap:16px}header a{color:white;text-decoration:none;font-weight:750}.tag{font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:#a7e2db}main{padding:52px 24px 70px}.hero{max-width:760px}h1{font-size:clamp(35px,6vw,64px);line-height:1.08;letter-spacing:-.04em;margin:12px 0 18px}h2{font-size:26px;letter-spacing:-.025em;margin:0 0 12px}h3{font-size:19px;margin:0 0 6px}p{margin:0 0 16px}.lead{font-size:20px;color:var(--muted);max-width:650px}.checker{margin:36px 0 20px;padding:24px;background:white;border:1px solid var(--line);border-radius:18px;box-shadow:0 12px 36px #1039470d}.field{display:flex;gap:10px}label{display:block;font-weight:700;margin-bottom:8px}input{min-width:0;flex:1;border:1px solid #9eb2bd;border-radius:9px;padding:13px 15px;font:inherit}input:focus{outline:3px solid #9ee8de}button{border:0;border-radius:9px;background:#0b6574;color:white;font:700 16px system-ui;padding:13px 22px;cursor:pointer}button:hover{background:#084b58}button:disabled{opacity:.6;cursor:wait}.small{font-size:13px;color:var(--muted);margin-top:10px}.notice{background:#e8f7f5;border-left:4px solid #0b7985;padding:15px 18px;border-radius:5px;margin:20px 0 32px}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}.card{background:white;border:1px solid var(--line);border-radius:14px;padding:22px;min-width:0}.card .eyebrow{font-size:12px;text-transform:uppercase;letter-spacing:.1em;font-weight:800;color:var(--blue);margin-bottom:9px}.card p{color:var(--muted)}.result{margin-top:28px}.result .grid{margin-top:16px}.state{display:inline-block;font-size:12px;text-transform:uppercase;letter-spacing:.08em;font-weight:800;border-radius:20px;padding:4px 9px;margin-bottom:12px;background:#e5ecef}.state.good{background:#dff4e9;color:#125339}.state.attention,.state.missing{background:#fff1cf;color:#755100}.state.problem,.state.error{background:#ffe3de;color:#852a23}code{display:block;overflow-wrap:anywhere;background:#f2f6f6;padding:9px;border-radius:6px;font-size:12px;margin:7px 0}.section{margin-top:52px}.section p{max-width:780px;color:var(--muted)}.steps{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}.steps .card{border-top:4px solid #0b7985}footer{background:#eaf0ef;padding:30px 24px;font-size:14px;color:#425468}footer .shell{display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap}@media(max-width:760px){main{padding:32px 18px 50px}.grid,.steps{grid-template-columns:1fr}.field{flex-direction:column}.checker{padding:18px}button{width:100%}}`;

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Free SPF, DMARC & MX Checker | Domain Mail Security</title><meta name="description" content="Check a domain’s public SPF, DMARC, and MX DNS records for free. See clear findings, safe next steps, and the limits of a DNS configuration check."><link rel="canonical" href="${BASE}/"><meta property="og:type" content="website"><meta property="og:title" content="Free SPF, DMARC & MX Checker"><meta property="og:description" content="Read public mail DNS records and get practical next steps."><meta property="og:url" content="${BASE}/"><meta name="twitter:card" content="summary"><style>${css}</style><script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebApplication', name: 'Domain Mail Security Checker', url: BASE, applicationCategory: 'UtilitiesApplication', operatingSystem: 'Any', offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, description: 'Free public DNS configuration checker for SPF, DMARC, and MX records.' })}</script></head><body><header><div class="shell"><a href="/">Mail DNS Check</a><span class="tag">Free public DNS utility</span></div></header><main class="shell"><div class="hero"><div class="tag" style="color:#0b7985">Email domain basics, made clear</div><h1>Know what your mail DNS says.</h1><p class="lead">Check SPF, DMARC, and MX records for any public domain. Get the exact records, a plain language reading, and a practical next step.</p></div><form class="checker" id="form"><label for="domain">Domain name</label><div class="field"><input id="domain" name="domain" type="text" inputmode="url" autocomplete="off" spellcheck="false" placeholder="example.com" maxlength="253" required><button id="submit" type="submit">Check domain</button></div><p class="small">Enter a domain, not an email address or URL. International domains: use punycode. Public DNS only.</p></form><div class="notice"><strong>What this check can tell you:</strong> which records are published right now. A DNS configuration check does not prove delivery or actual spoofing, and it does not audit DKIM or every SPF rule.</div><section class="result" id="result" aria-live="polite" hidden></section><section class="section"><h2>What the records mean</h2><div class="grid"><article class="card"><div class="eyebrow">SPF</div><h3>Who may send</h3><p>SPF lists permitted sending hosts. One TXT policy belongs at the domain. A permissive or duplicated policy can undermine the intended protection.</p></article><article class="card"><div class="eyebrow">DMARC</div><h3>How failures are handled</h3><p>DMARC asks receivers what to do when aligned authentication fails. A p=none policy gathers information; quarantine and reject request stronger action.</p><p>If you need to publish your first DMARC record or revise a policy after reviewing reports, use the <a href="https://dmarc-record-generator.pages.dev/" rel="noopener noreferrer">free DMARC record generator</a> to draft a TXT value, then check it with your mail provider before publishing.</p></article><article class="card"><div class="eyebrow">MX</div><h3>Where mail arrives</h3><p>MX records point incoming messages to mail hosts. A null MX explicitly says the domain does not receive mail.</p></article></div></section><section class="section"><h2>After you check</h2><div class="steps"><article class="card"><h3>1. Inventory senders</h3><p>List the services that send legitimate mail for this domain before changing SPF or DMARC.</p></article><article class="card"><h3>2. Change DNS carefully</h3><p>Use values from your mail providers. Keep one SPF policy and one DMARC policy. Allow time for DNS caches to expire.</p></article><article class="card"><h3>3. Verify real mail</h3><p>Send test messages, inspect authentication results and DMARC reports, and watch for legitimate mail failures.</p></article></div></section><section class="section"><h2>More tools and support</h2><p>For a separate look at agent payment infrastructure, see <a href="https://api.valoire.studio" rel="noopener noreferrer">Agent Intel x402</a>.</p><p><strong>Sponsor / affiliate space:</strong> Available for a future clearly labeled placement. No product is endorsed here.</p></section></main><footer><div class="shell"><span>Free public DNS check · No account required</span><span>Results are informational; verify changes with your mail provider.</span></div></footer><script type="module">const f=document.querySelector('#form'),o=document.querySelector('#result'),b=document.querySelector('#submit');function el(tag,cls,text){const x=document.createElement(tag);if(cls)x.className=cls;if(text!=null)x.textContent=text;return x}f.addEventListener('submit',async e=>{e.preventDefault();o.hidden=false;o.replaceChildren(el('p','','Checking public DNS…'));b.disabled=true;try{const u=new URL('/api/check',location.href);u.searchParams.set('domain',f.domain.value);const r=await fetch(u);const data=await r.json();if(!r.ok)throw Error(data.error||'Check failed');const title=el('h2','',data.domain+' mail DNS');const stamp=el('p','small','Checked '+new Date(data.checkedAt).toLocaleString());const grid=el('div','grid');for(const [key,label] of [['spf','SPF'],['dmarc','DMARC'],['mx','MX']]){const v=data[key],card=el('article','card'),badge=el('span','state '+v.state,v.state),h=el('h3','',label+': '+v.title);card.append(badge,h,el('p','',v.detail));for(const record of v.records||[])card.append(el('code','',record));card.append(el('strong','','Next step'),el('p','',v.next));grid.append(card)}o.replaceChildren(title,stamp,grid,el('p','small',data.limit));}catch(err){o.replaceChildren(el('p','',err.message))}finally{b.disabled=false}});</script></body></html>`;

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
  if (url.pathname === '/') return response(html.replace('<span class="tag">Free public DNS utility</span>', nav).replace('<style>', '<style>header nav{display:flex;gap:12px;flex-wrap:wrap}header nav a{font-size:14px;font-weight:500}header .shell{flex-wrap:wrap}</style><style>'), 'text/html; charset=utf-8');
  if (url.pathname === '/sheets-mcp-crm-demo') return response(crmPage(), 'text/html; charset=utf-8', 200, { 'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" });
  for (const [key, path] of Object.entries(calculators)) {
    if (url.pathname === path) return response(calculatorPage(key), 'text/html; charset=utf-8', 200, {
      'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    });
  }
  const kind = { '/website-security-audit': 'audit', '/url-to-markdown': 'markdown', '/github-repo-health': 'github' }[url.pathname];
  if (kind) return response(toolPage(kind), 'text/html; charset=utf-8');
  return response('Not found', 'text/plain; charset=utf-8', 404);
} };
