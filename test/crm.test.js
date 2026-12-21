import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { addContact, lookupContacts, normalizeContact, initialContacts, crmPage } from '../src/crm.js';

test('contact normalization and duplicate identity protection', () => {
  const unicode = normalizeContact({ name: '  Ａda  Lovelace ', email: ' ADA@EXAMPLE.TEST ', company: '  Lumen  Labs ' });
  assert.deepEqual(unicode, { name: 'Ada Lovelace', email: 'ada@example.test', company: 'Lumen Labs' });
  assert.equal(addContact(initialContacts, unicode, true).length, 4);
  assert.throws(() => addContact(initialContacts, { ...unicode, email: 'ＡＶＥＲＹ@example.test' }, true), /Duplicate email/);
  assert.throws(() => addContact(initialContacts, { name: ' AVErY  CHEN ', email: 'other@example.test', company: 'northstar studio' }, true), /Duplicate name and company/);
  for (const bad of ['', 'x@', 'a@b', 'a b@c.test']) assert.throws(() => normalizeContact({ name: 'A', email: bad, company: 'C' }));
  assert.throws(() => normalizeContact({ name: 'A\u0000', email: 'a@b.test', company: 'C' }));
});

test('read and write permission blocks and lookup', () => {
  assert.throws(() => addContact(initialContacts, { name: 'A', email: 'a@b.test', company: 'C' }, false), /blocked/);
  assert.throws(() => lookupContacts(initialContacts, 'Avery', false), /blocked/);
  assert.throws(() => lookupContacts(initialContacts, ' ', true), /Enter/);
  assert.equal(lookupContacts(initialContacts, ' HARBOR ', true)[0].name, 'Mina Patel');
  assert.equal(initialContacts.length, 3);
});

test('demo route, metadata, navigation and no external requests', async () => {
  const response = await worker.fetch(new Request('https://tools.valoire.studio/sheets-mcp-crm-demo'));
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.match(html, /Synthetic Sheets MCP CRM Demo/);
  assert.match(html, /issues\/new\?/);
  assert.match(response.headers.get('content-security-policy'), /default-src 'none'/);
  assert.doesNotMatch(html, /fetch\(|localStorage|sessionStorage/);
  assert.match(crmPage(), /textContent/);
  const map = await (await worker.fetch(new Request('https://tools.valoire.studio/sitemap.xml'))).text();
  assert.match(map, /sheets-mcp-crm-demo/);
  for (const path of ['/', '/mcp-token-calculator', '/make-vs-n8n-calculator', '/website-security-audit', '/url-to-markdown', '/github-repo-health', '/llms.txt']) {
    assert.equal((await worker.fetch(new Request('https://tools.valoire.studio' + path))).status, 200, path);
  }
});
