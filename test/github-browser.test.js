import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { toolPage } from '../src/pages.js';

const page = toolPage('github');
const script = page.split('<script type="module">').at(-1).split('</script>')[0];

function interaction(fetcher, input = 'octocat/Hello-World') {
  class Element {
    constructor(tag) { this.tag = tag; this.children = []; this.textContent = ''; this.hidden = false; this.disabled = false; }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = nodes; }
    addEventListener(type, listener) { this.listener = listener; }
  }
  const form = new Element('form');
  form.elements = { repo: { value: input } };
  const result = new Element('section');
  const button = new Element('button');
  const document = { querySelector: selector => ({ '#form': form, '#result': result, '#submit': button })[selector], createElement: tag => new Element(tag) };
  const context = { document, fetch: fetcher, location: { href: 'https://tools.valoire.studio/github-repo-health' }, URL, AbortSignal, TextDecoder, Uint8Array, Error, Number, String, Boolean };
  vm.runInNewContext(script, context);
  return { form, result, button, submit: () => form.listener({ preventDefault() {} }) };
}

function labels(result) { const grid = result.children.find(x => x.className === 'grid'); return grid?.children.map(x => [x.children[0].textContent, x.children[1].textContent]); }
const metadata = { full_name: 'octocat/Hello-World', html_url: 'https://github.com/octocat/Hello-World', description: '<img src=x onerror=alert(1)>', stargazers_count: 42, open_issues_count: 3 };

test('visitor form fetches GitHub directly and renders untrusted metadata as text', async () => {
  const calls = [];
  const ui = interaction(async (url, options) => { calls.push([String(url), options]); return new Response(JSON.stringify(metadata), { headers: { 'content-type': 'application/json' } }); });
  await ui.submit();
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'https://api.github.com/repos/octocat/Hello-World');
  assert.equal(calls[0][1].redirect, 'error');
  assert.equal(ui.result.className, '');
  assert.equal(ui.button.disabled, false);
  assert.deepEqual(labels(ui.result).find(x => x[0] === 'Description')[1], metadata.description);
  assert.equal(labels(ui.result).find(x => x[0] === 'Data source')[1], 'GitHub public API in your browser');
});

test('visitor rate limit is clear and does not retry via shared server', async () => {
  let calls = 0;
  const ui = interaction(async () => { calls++; return new Response('{}', { status: 403 }); });
  await ui.submit();
  assert.equal(calls, 1);
  assert.equal(ui.result.className, 'status error');
  assert.match(ui.result.children[0].textContent, /limit for your network/);
});

test('CORS or network failure uses server backup and reports backup limit', async () => {
  const calls = [];
  const ui = interaction(async target => {
    calls.push(String(target));
    if (calls.length === 1) throw new TypeError('Failed to fetch');
    return new Response(JSON.stringify({ ...metadata, repo: metadata.full_name, url: metadata.html_url, limit: 'Public metadata only' }), { headers: { 'content-type': 'application/json' } });
  });
  await ui.submit();
  assert.equal(calls.length, 2);
  assert.match(calls[1], /^https:\/\/tools\.valoire\.studio\/api\/github-health\?repo=/);
  assert.equal(labels(ui.result).find(x => x[0] === 'Data source')[1], 'Server fallback (shared GitHub API quota)');
  const limited = interaction(async target => { if (String(target).startsWith('https://api.github.com/')) throw new TypeError('CORS'); return new Response(JSON.stringify({ error: 'GitHub API rate limit reached. Try again later.' }), { status: 400, headers: { 'content-type': 'application/json' } }); });
  await limited.submit();
  assert.match(limited.result.children[0].textContent, /server fallback: GitHub API rate limit reached/);
});

test('visitor input rejects malformed repository before making a request', async () => {
  let calls = 0;
  const ui = interaction(async () => { calls++; throw Error('unexpected'); }, 'https://github.com.evil.test/owner/repo');
  await ui.submit();
  assert.equal(calls, 0);
  assert.match(ui.result.children[0].textContent, /public GitHub repository/);
});
