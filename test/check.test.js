import test from 'node:test';
import assert from 'node:assert/strict';
import handler, { normalizeDomain, checkDomain } from '../src/index.js';

function dnsFixture(records = {}) {
  return async address => {
    const url = new URL(address);
    assert.equal(url.origin, 'https://cloudflare-dns.com');
    const key = `${url.searchParams.get('name')}:${url.searchParams.get('type')}`;
    const value = records[key] ?? { Status: 0, Answer: [] };
    return new Response(JSON.stringify(value), { status: 200 });
  };
}
const answer = (type, ...data) => ({ Status: 0, Answer: data.map(x => ({ type, data: x })) });

test('normalizes a common pasted domain and rejects URL, email, IP and DNS injection shapes', () => {
  assert.equal(normalizeDomain(' Example.COM. '), 'example.com');
  assert.equal(normalizeDomain('xn--bcher-kva.example'), 'xn--bcher-kva.example');
  for (const input of ['https://example.com', 'a@example.com', '127.0.0.1', 'example.com/path', 'example..com', '-bad.com', 'example.com?type=MX', 'example.com\nfoo', 'localhost', '☃.net', 'a'.repeat(64) + '.com']) assert.throws(() => normalizeDomain(input));
});

test('reads real DoH TXT segment shape and detects policy and null MX', async () => {
  const data = await checkDomain('EXAMPLE.COM', dnsFixture({
    'example.com:TXT': answer(16, '"v=spf1 include:_spf.example.com " "-all"'),
    '_dmarc.example.com:TXT': answer(16, '"v=DMARC1; p=reject; rua=mailto:reports@example.com"'),
    'example.com:MX': answer(15, '0 .'),
  }));
  assert.equal(data.spf.state, 'good');
  assert.equal(data.spf.records[0], 'v=spf1 include:_spf.example.com -all');
  assert.equal(data.dmarc.state, 'good');
  assert.equal(data.mx.title, 'Null MX: no incoming mail');
});

test('reports duplicate and permissive policies without a synthetic score', async () => {
  const duplicate = await checkDomain('example.com', dnsFixture({
    'example.com:TXT': answer(16, '"v=spf1 -all"', '"v=spf1 include:mail.example.com ~all"'),
    '_dmarc.example.com:TXT': answer(16, '"v=DMARC1; p=none"', '"v=DMARC1; p=reject"'),
  }));
  assert.equal(duplicate.spf.state, 'problem');
  assert.equal(duplicate.dmarc.state, 'problem');
  const permissive = await checkDomain('example.com', dnsFixture({ 'example.com:TXT': answer(16, '"v=spf1 all"') }));
  assert.equal(permissive.spf.state, 'problem');
  const ambiguous = await checkDomain('example.com', dnsFixture({ '_dmarc.example.com:TXT': answer(16, '"v=DMARC1; p=none; p=reject"') }));
  assert.equal(ambiguous.dmarc.state, 'problem');
});

test('separates DNS errors from missing records and returns partial results', async () => {
  const data = await checkDomain('example.com', dnsFixture({
    'example.com:TXT': { Status: 2, Answer: [] },
    '_dmarc.example.com:TXT': { Status: 3 },
    'example.com:MX': answer(15, '10 mail.example.com.'),
  }));
  assert.equal(data.spf.state, 'error');
  assert.equal(data.dmarc.state, 'missing');
  assert.equal(data.mx.state, 'good');
});

test('HTTP boundary returns JSON errors and search assets', async () => {
  const bad = await handler.fetch(new Request('https://local.test/api/check?domain=https%3A%2F%2Fexample.com'));
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).error, /ASCII domain/);
  const post = await handler.fetch(new Request('https://local.test/api/check', { method: 'POST' }));
  assert.equal(post.status, 405);
  for (const path of ['/', '/robots.txt', '/sitemap.xml', '/llms.txt']) assert.equal((await handler.fetch(new Request('https://local.test' + path))).status, 200);
  assert.equal((await handler.fetch(new Request('https://local.test/nope'))).status, 404);
});

test('canonical and discovery URLs use the Valoire custom domain', async () => {
  const base = 'https://tools.valoire.studio';
  const home = await (await handler.fetch(new Request('https://local.test/'))).text();
  assert.match(home, /<link rel="canonical" href="https:\/\/tools\.valoire\.studio\/">/);
  assert.match(home, /<meta property="og:url" content="https:\/\/tools\.valoire\.studio\/">/);
  assert.match(home, /href="https:\/\/api\.valoire\.studio"/);
  assert.match(home, /href="https:\/\/dmarc-record-generator\.pages\.dev\/"/);
  assert.match(home, /If you need to publish your first DMARC record or revise a policy/);
  for (const path of ['/robots.txt', '/sitemap.xml', '/llms.txt']) {
    const body = await (await handler.fetch(new Request('https://local.test' + path))).text();
    assert.ok(body.includes(base), path);
    assert.ok(!body.includes('humbledev.tech'), path);
  }
});
