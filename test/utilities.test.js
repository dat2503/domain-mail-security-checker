import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import handler from '../src/index.js';
import { publicUrl, fetchPublicHtml, auditHtml, htmlToMarkdown, normalizeRepo, githubHealth } from '../src/utilities.js';

const html = '<!doctype html><html><head><title>Example &amp; test</title><meta name="description" content="A useful page"><link rel="canonical" href="https://example.com/"><meta property="og:title" content="Shared title"><script type="application/ld+json">{}</script></head><body><nav>Ignore</nav><main><h1>Welcome</h1><p>Hello <a href="/docs">docs</a>.</p><script>alert(1)</script></main></body></html>';
function fixture({ address = '93.184.215.14', redirect, type = 'text/html', body = html, status = 200 } = {}) {
  return async (target, options) => {
    const url = new URL(target);
    if (url.hostname === 'cloudflare-dns.com') {
      const answer = url.searchParams.get('type') === 'A' ? [{ type: 1, data: address }] : [];
      return new Response(JSON.stringify({ Status: 0, Answer: answer }), { headers: { 'content-type': 'application/dns-json' } });
    }
    assert.equal(options.redirect, 'manual');
    if (redirect) return new Response(null, { status: 302, headers: { location: redirect } });
    return new Response(body, { status, headers: { 'content-type': type, 'strict-transport-security': 'max-age=31536000', 'x-content-type-options': 'nosniff' } });
  };
}

test('URL boundary rejects local, IP, credentials, custom port and non-HTTP inputs', () => {
  assert.equal(publicUrl(' https://EXAMPLE.com/path#part ').href, 'https://example.com/path');
  for (const bad of ['localhost', 'http://localhost/', 'http://127.0.0.1/', 'http://[::1]/', 'http://0x7f000001/', 'https://user:pass@example.com/', 'https://example.com:8080/', 'file:///etc/passwd', 'https://foo.internal/', 'https://foo.onion/', 'https://valoire.studio/', 'https://tools.valoire.studio/', 'https://x.valoire.studio/']) assert.throws(() => publicUrl(bad), bad);
});

test('public HTML fetch validates DNS, redirects, response type and streaming cap', async () => {
  const page = await fetchPublicHtml('https://example.com/', fixture());
  assert.equal(page.status, 200);
  for (const address of ['127.0.0.1', '10.0.0.3', '169.254.169.254', '192.0.0.9', '192.88.99.1', '192.168.1.2', '203.0.113.1', '2001:db8::1', '2002:c0a8:101::', '3fff::1']) await assert.rejects(fetchPublicHtml('https://example.com/', fixture({ address })), /public IP/, address);
  await assert.rejects(fetchPublicHtml('https://example.com/', async (target, options) => { const url = new URL(target); if (url.hostname === 'cloudflare-dns.com' && url.searchParams.get('type') === 'AAAA') throw Error('DNS unavailable'); return fixture()(target, options); }), /DNS unavailable/);
  await assert.rejects(fetchPublicHtml('https://example.com/', async (target, options) => { const url = new URL(target); if (url.hostname === 'cloudflare-dns.com') return new Response(JSON.stringify({ Status: 0, Answer: url.searchParams.get('type') === 'A' ? [{ type: 1, data: '93.184.215.14' }] : [{ type: 28, data: 'fc00::1' }] })); return fixture()(target, options); }), /public IP/);
  await assert.rejects(fetchPublicHtml('https://example.com/', fixture({ redirect: 'http://127.0.0.1/metadata' })), /public domain/);
  await assert.rejects(fetchPublicHtml('https://example.com/', fixture({ redirect: 'https://other.internal/' })), /public domain/);
  await assert.rejects(fetchPublicHtml('https://example.com/', fixture({ redirect: 'https://tools.valoire.studio/' })), /own zone/);
  await assert.rejects(fetchPublicHtml('https://example.com/', fixture({ redirect: 'https://example.com/' })), /Redirect loop/);
  await assert.rejects(fetchPublicHtml('https://example.com/', fixture({ type: 'image/png' })), /Only HTML/);
  await assert.rejects(fetchPublicHtml('https://example.com/', fixture({ body: 'x'.repeat(256 * 1024 + 1) })), /too large/);
});

test('each redirect hop revalidates DNS and never follows automatically', async () => {
  const fetched = [];
  const fetcher = async (target, options) => {
    const url = new URL(target);
    if (url.hostname === 'cloudflare-dns.com') return new Response(JSON.stringify({ Status: 0, Answer: url.searchParams.get('type') === 'A' ? [{ type: 1, data: url.searchParams.get('name') === 'second.example.com' ? '10.0.0.4' : '93.184.215.14' }] : [] }));
    fetched.push(url.hostname);
    assert.equal(options.redirect, 'manual');
    return new Response(null, { status: 302, headers: { location: 'https://second.example.com/' } });
  };
  await assert.rejects(fetchPublicHtml('https://first.example.com/', fetcher), /public IP/);
  assert.deepEqual(fetched, ['first.example.com']);
});

test('production config enables Cloudflare public-front-door fetch routing', () => {
  const config = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
  assert.match(config, /"global_fetch_strictly_public"/);
});

test('audit and Markdown extract factual data and strip active HTML', async () => {
  const page = await fetchPublicHtml('https://example.com/', fixture());
  const audit = auditHtml(page);
  assert.equal(audit.title, 'Example & test');
  assert.equal(audit.h1Count, 1);
  assert.equal(audit.jsonLdBlocks, 1);
  assert.equal(audit.headers['strict-transport-security'], 'max-age=31536000');
  const result = htmlToMarkdown(page);
  assert.match(result.markdown, /# Welcome/);
  assert.match(result.markdown, /\[docs\]\(https:\/\/example.com\/docs\)/);
  assert.doesNotMatch(result.markdown, /alert|Ignore/);
});

test('GitHub input and API boundary handles public metadata and rate limits', async () => {
  assert.equal(normalizeRepo('https://github.com/octocat/Hello-World.git'), 'octocat/Hello-World');
  for (const bad of ['https://evil.test/octocat/repo', 'a/b/extra', '../repo', 'foo/.hidden', 'foo/repo?x=1']) assert.throws(() => normalizeRepo(bad), bad);
  const fetcher = async address => { assert.equal(address, 'https://api.github.com/repos/octocat/Hello-World'); return new Response(JSON.stringify({ full_name: '<img src=x onerror=alert(1)>', html_url: 'https://github.com/octocat/Hello-World', description: '<script>alert(1)</script>', license: null, stargazers_count: 3 }), { headers: { 'content-type': 'application/json' } }); };
  const data = await githubHealth('octocat/Hello-World', fetcher);
  assert.equal(data.description, '<script>alert(1)</script>');
  await assert.rejects(githubHealth('octocat/Hello-World', async () => new Response('{}', { status: 403 })), /rate limit/);
  await assert.rejects(githubHealth('octocat/Hello-World', async () => new Response('{}', { headers: { 'content-type': 'application/json' } })), /incomplete/);
});

test('new HTML routes have distinct SEO metadata, navigation, paid endpoint copy and discovery', async () => {
  const paths = ['/website-security-audit', '/url-to-markdown', '/github-repo-health'];
  const titles = [];
  for (const path of paths) {
    const response = await handler.fetch(new Request('https://local.test' + path));
    assert.equal(response.status, 200);
    const body = await response.text();
    titles.push(body.match(/<title>([^<]+)<\/title>/)?.[1]);
    assert.ok(body.includes(`href="https://tools.valoire.studio${path}"`));
    assert.ok(body.includes(`content="https://tools.valoire.studio${path}"`));
    assert.match(body, /SoftwareApplication/);
    assert.match(body, /api\.valoire\.studio\/mcp/);
    assert.match(body, /HTTP 402/);
    assert.match(body, /href="\/">Mail DNS/);
  }
  assert.equal(new Set(titles).size, 3);
  const sitemap = await (await handler.fetch(new Request('https://local.test/sitemap.xml'))).text();
  const llms = await (await handler.fetch(new Request('https://local.test/llms.txt'))).text();
  for (const path of paths) { assert.ok(sitemap.includes(path)); assert.ok(llms.includes(path)); }
  const bad = await handler.fetch(new Request('https://local.test/api/site-audit?url=http://localhost'));
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).error, /public domain/);
});
