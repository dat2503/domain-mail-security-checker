import { sidebar, envelope } from './interface.js';
import { style } from './style.js';
export const BASE = 'https://tools.valoire.studio';
const API = 'https://api.valoire.studio';
export const calculators = { mcp: '/mcp-token-calculator', make: '/make-vs-n8n-calculator' };
const paths = { ...calculators, audit: '/website-security-audit', markdown: '/url-to-markdown', github: '/github-repo-health' };

const specs = {
  audit: { path: paths.audit, title: 'Free Website Security Headers & SEO Audit | Valoire Tools', description: 'Inspect a public web page’s HTTP security headers, title, canonical, robots directive, Open Graph and JSON-LD signals. Free single-page snapshot.', heading: 'Website security headers & SEO audit', lead: 'Check a public page for security headers, search metadata and social sharing tags.', field: 'Public website URL', example: 'https://example.com', action: 'Audit page', api: '/api/site-audit', param: 'url', paid: '/v1/site-audit?url=https%3A%2F%2Fexample.com', price: '$0.01', detail: 'The paid site audit adds broader crawler and metadata checks. The free check inspects one HTML response, up to 256 KiB, with at most three redirects.' },
  markdown: { path: paths.markdown, title: 'Free URL to Markdown Converter for LLMs | Valoire Tools', description: 'Convert the main content of a public HTML page to simple Markdown for LLM workflows. Free best-effort extraction with clear size limits.', heading: 'URL to Markdown for LLMs', lead: 'Turn a public HTML page into copyable Markdown. This is a lightweight extraction for reading and prompts.', field: 'Public HTML URL', example: 'https://example.com', action: 'Convert to Markdown', api: '/api/markdown', param: 'url', paid: '/v1/markdown?url=https%3A%2F%2Fexample.com', price: '$0.005', detail: 'The paid converter provides a more thorough clean extraction. The free tool reads at most 256 KiB of HTML and returns at most 30,000 characters.' },
  github: { path: paths.github, title: 'Free GitHub Repo Health & Due-Diligence Check | Valoire Tools', description: 'Review public GitHub repository metadata, activity dates, archive status, license and issue counts without a made-up health score.', heading: 'GitHub repo health & due diligence', lead: 'Get a quick factual snapshot of a public GitHub repository before you investigate it further.', field: 'GitHub owner/repo or repository URL', example: 'octocat/Hello-World', action: 'Check repository', api: '/api/github-health', param: 'repo', paid: '/v1/github-repo-intel?repo=octocat%2FHello-World', price: '$0.01', detail: 'The paid repo intel endpoint adds structured activity and risk signals. The free interactive check calls GitHub’s public API from your browser, using your network’s unauthenticated quota. If browser access fails, it tries the shared server API; that backup may also be rate-limited.' }
};

function escape(value) { return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;'); }
const githubBrowserScript = `
function browserRepo(input){
  if(typeof input!=='string'||input.length>200)throw Error('Enter owner/repo or a GitHub repository URL.');
  let value=input.trim();
  if(/^https:\\/\\/github\\.com\\//i.test(value)){
    const url=new URL(value);
    if(url.origin!=='https://github.com'||url.username||url.password||url.search||url.hash)throw Error('Enter a public GitHub repository as owner/repo.');
    value=url.pathname.replace(/^\\//,'').replace(/\\/$/,'').replace(/\\.git$/i,'');
  }
  if(!/^[a-z\\d](?:[a-z\\d-]{0,38})\\/[a-z\\d_.-]{1,100}$/i.test(value)||value.split('/')[1].startsWith('.'))throw Error('Enter a public GitHub repository as owner/repo.');
  return value;
}
async function limitedGithubJson(response){
  if(Number(response.headers.get('content-length'))>131072)throw Error('GitHub response is too large for this check.');
  if(!response.body)throw Error('GitHub returned an empty response.');
  const reader=response.body.getReader(),chunks=[];let size=0;
  try{while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>131072)throw Error('GitHub response is too large for this check.');chunks.push(part.value)}}finally{await reader.cancel().catch(()=>{})}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
  try{return JSON.parse(new TextDecoder().decode(bytes))}catch{throw Error('GitHub returned invalid JSON.')}
}
async function checkGithubInBrowser(input){
  const repo=browserRepo(input), endpoint='https://api.github.com/repos/'+repo;
  let response;
  try{response=await fetch(endpoint,{headers:{accept:'application/vnd.github+json'},redirect:'error',signal:AbortSignal.timeout(7000)})}
  catch(error){
    const backup=new URL('/api/github-health',location.href);backup.searchParams.set('repo',repo);
    try{const fallback=await fetch(backup);const data=await fallback.json();if(!fallback.ok)throw Error(data.error||'Server check failed');return {...data,source:'Server fallback (shared GitHub API quota)'}}
    catch(fallbackError){throw Error('Browser request to GitHub failed; server fallback: '+fallbackError.message)}
  }
  if(response.status===404)throw Error('Public repository not found.');
  if(response.status===403||response.status===429)throw Error('GitHub’s public API limit for your network has been reached. Try again later.');
  if(!response.ok)throw Error('GitHub returned HTTP '+response.status+'.');
  if(!/application\\/json|application\\/vnd\\.github\\+json/i.test(response.headers.get('content-type')||''))throw Error('GitHub returned an unsupported content type.');
  const data=await limitedGithubJson(response);
  if(!data||typeof data!=='object'||typeof data.full_name!=='string'||typeof data.html_url!=='string')throw Error('GitHub returned incomplete repository metadata.');
  return {repo:data.full_name.slice(0,200),url:data.html_url,description:String(data.description||'').slice(0,500),visibility:data.private?'private':'public',archived:Boolean(data.archived),disabled:Boolean(data.disabled),fork:Boolean(data.fork),defaultBranch:String(data.default_branch||'').slice(0,100),language:String(data.language||'').slice(0,100),license:String(data.license?.spdx_id||'Not reported').slice(0,100),stars:Number.isSafeInteger(data.stargazers_count)?data.stargazers_count:null,openIssues:Number.isSafeInteger(data.open_issues_count)?data.open_issues_count:null,pushedAt:data.pushed_at||null,updatedAt:data.updated_at||null,limit:'Public GitHub repository metadata only. Open issues may include pull requests. No dependency, code, security, contributor, or financial diligence; no health score.',source:'GitHub public API in your browser'};
}
`;
function client(spec, kind) { return `<script type="module">
const form=document.querySelector('#form'), out=document.querySelector('#result'), button=document.querySelector('#submit');
function el(tag,text,cls){const node=document.createElement(tag);node.textContent=text==null?'':String(text);if(cls)node.className=cls;return node}
function row(label,value){const box=el('article','','card');box.append(el('h3',label),el('p',value==null||value===''?'Not reported':value));return box}
${kind === 'github' ? githubBrowserScript : ''}
function render(data){const grid=el('div','','grid');
if('${kind}'==='audit'){for(const [key,label] of [['url','Final URL'],['status','HTTP status'],['title','Page title'],['description','Meta description'],['canonical','Canonical'],['robots','Robots'],['viewport','Viewport'],['h1Count','H1 elements'],['openGraphTitle','Open Graph title'],['jsonLdBlocks','JSON-LD blocks'],['generator','Generator']])grid.append(row(label,data[key]));for(const [key,value] of Object.entries(data.headers||{}))grid.append(row(key,value||'Not present'));}
if('${kind}'==='github'){for(const [key,label] of [['repo','Repository'],['url','GitHub URL'],['description','Description'],['visibility','Visibility'],['archived','Archived'],['disabled','Disabled'],['fork','Fork'],['defaultBranch','Default branch'],['language','Primary language'],['license','License SPDX ID'],['stars','Stars'],['openIssues','Open issues / PRs'],['pushedAt','Last push'],['updatedAt','Metadata updated'],['source','Data source']])grid.append(row(label,data[key]));}
const nodes=[el('h2','Results'),el('p',data.limit,'small')];if('${kind}'==='markdown'){nodes.push(row('Page title',data.title),row('Final URL',data.url),row('Characters',data.characters));const pre=el('pre',data.markdown||'(No extractable text)');nodes.push(pre);const copy=el('button','Copy Markdown');copy.type='button';copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(data.markdown);copy.textContent='Copied';}catch{copy.textContent='Copy unavailable; select the text above.'}});nodes.push(copy)}else nodes.push(grid);out.replaceChildren(...nodes)}
form.addEventListener('submit',async e=>{e.preventDefault();button.disabled=true;out.hidden=false;out.className='status';out.replaceChildren(el('p','Checking…'));try{let data;if('${kind}'==='github')data=await checkGithubInBrowser(form.elements.repo.value);else{const url=new URL('${spec.api}',location.href);url.searchParams.set('${spec.param}',form.elements['${spec.param}'].value);const response=await fetch(url);data=await response.json();if(!response.ok)throw Error(data.error||'Request failed')}out.className='';render(data)}catch(error){out.className='status error';out.replaceChildren(el('p',error.message))}finally{button.disabled=false}});
</script>`; }

export function toolPage(kind) {
  const s = specs[kind];
  if (!s) return null;
  const mcp = JSON.stringify({ mcpServers: { valoire: { url: API + '/mcp' } } }, null, 2);
  const snippet = `curl -i '${API}${s.paid}'`;
  return pageStart(s) + `<form id="form" class="box"><label for="value">${escape(s.field)}</label><div class="field"><input id="value" name="${s.param}" type="text" inputmode="url" autocomplete="off" spellcheck="false" placeholder="${escape(s.example)}" maxlength="2048" required><button id="submit" type="submit">${escape(s.action)}</button></div><p class="small">Public targets only. No account required. Requests are bounded and may fail when the target blocks automated access.</p></form><section id="result" aria-live="polite" aria-atomic="true" hidden></section><section class="box"><h2>Scope and limits</h2><p>${escape(s.detail)}</p><p>Results are a point-in-time observation. Verify important decisions with the source and a fuller review.</p></section><section class="box"><h2>Need a deeper result?</h2><p><a href="${API}${s.paid}" rel="noopener noreferrer">Explore the matching paid x402 endpoint</a> (${s.price} USDC on Base per request). A request without payment receives HTTP 402 with a payment challenge. A compatible x402 client must satisfy that challenge; the curl example below only shows the request and does not make it free.</p><h3>Endpoint request</h3><pre>${escape(snippet)}</pre><h3>Remote MCP server configuration</h3><pre>${escape(mcp)}</pre><p class="small">Use this configuration in an MCP client that supports remote HTTP servers. Tool availability and payment still depend on that client and the x402 challenge.</p></section></main><footer><div class="shell">Valoire Tools · Free public information checks · <a href="/">Mail DNS checker</a></div></footer>${client(s, kind)}</body></html>`;
}

export const sitemap = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/', ...Object.values(paths)].map(path => `<url><loc>${BASE}${path}</loc></url>`).join('')}</urlset>`;
export const llms = `# Valoire Tools\n\nFree public utilities at ${BASE}/.\n\n- Mail DNS checker: ${BASE}/ — SPF, DMARC, MX. API: GET /api/check?domain=example.com\n- Website security headers and SEO audit: ${BASE}${paths.audit} — one HTML response, header and metadata presence. API: GET /api/site-audit?url=https://example.com\n- URL to Markdown: ${BASE}${paths.markdown} — best-effort HTML extraction. API: GET /api/markdown?url=https://example.com\n- GitHub repo health: ${BASE}${paths.github} — public repository metadata. API: GET /api/github-health?repo=octocat/Hello-World\n- MCP schema token and cost estimator: ${BASE}${paths.mcp}\n- Make vs self-hosted n8n cost calculator: ${BASE}${paths.make}\n\nAll free checks have stated limits. The paid x402 API is at ${API}/ and the remote MCP endpoint is ${API}/mcp.\n`;

export function pageStart(s, extraStyle = "") {
  const url = BASE + s.path;
  const schema = JSON.stringify({ '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: s.heading, url, applicationCategory: 'UtilitiesApplication', operatingSystem: 'Web', offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, description: s.description }).replaceAll('<', '\\u003c');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(s.title)}</title><meta name="description" content="${escape(s.description)}"><link rel="canonical" href="${url}"><meta property="og:type" content="website"><meta property="og:title" content="${escape(s.title)}"><meta property="og:description" content="${escape(s.description)}"><meta property="og:url" content="${url}"><meta name="twitter:card" content="summary"><script type="application/ld+json">${schema}</script><style>${style}${extraStyle}</style></head><body>${sidebar(paths, s.path)}<main class="shell"><div class="hero"><div class="kicker">${s.path === "/" ? "Email security" : Object.values(calculators).includes(s.path) ? "Calculator" : "Web utility"}</div>${s.path === "/" ? envelope : ""}<h1>${escape(s.heading)}</h1><p class="lead">${escape(s.lead)}</p></div>`;
}
