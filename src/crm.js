import { nav, pageStart } from './pages.js';

export const initialContacts = Object.freeze([
  { name: 'Avery Chen', email: 'avery@example.test', company: 'Northstar Studio' },
  { name: 'Mina Patel', email: 'mina@example.test', company: 'Harbor Works' },
  { name: 'Sam Rivera', email: 'sam@example.test', company: 'Cedar Labs' }
]);

export function normalizeContact(input) {
  const clean = value => String(value ?? '').normalize('NFKC').trim().replace(/\s+/gu, ' ');
  const name = clean(input.name), email = clean(input.email).toLowerCase(), company = clean(input.company);
  if (!name || !email || !company) throw Error('Enter a name, email, and company.');
  if ([name, email, company].some(x => x.length > 120 || /[\u0000-\u001f\u007f]/u.test(x))) throw Error('Use 120 characters or fewer, without control characters.');
  if (!/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/u.test(email)) throw Error('Enter a valid email address.');
  return { name, email, company };
}

export function addContact(contacts, input, canWrite) {
  if (!canWrite) throw Error('Write permission is blocked. Enable sample write access to append.');
  const contact = normalizeContact(input);
  const key = x => x.normalize('NFKC').toLocaleLowerCase().trim().replace(/\s+/gu, ' ');
  if (contacts.some(x => key(x.email) === key(contact.email))) throw Error('Duplicate email: contact was not added.');
  if (contacts.some(x => key(x.name) === key(contact.name) && key(x.company) === key(contact.company))) throw Error('Duplicate name and company: contact was not added.');
  return [...contacts, contact];
}

export function lookupContacts(contacts, query, canRead) {
  if (!canRead) throw Error('Read permission is blocked. Enable sample read access to look up contacts.');
  const needle = String(query ?? '').normalize('NFKC').trim().toLocaleLowerCase();
  if (!needle) throw Error('Enter a name, email, or company to look up.');
  if (needle.length > 120) throw Error('Use 120 characters or fewer.');
  return contacts.filter(x => [x.name, x.email, x.company].some(y => y.normalize('NFKC').toLocaleLowerCase().includes(needle)));
}

const issueUrl = 'https://github.com/dat2503/domain-mail-security-checker/issues/new?' + new URLSearchParams({
  title: 'Sheets MCP kit install request',
  body: 'I would like installation instructions for the proposed $29 Sheets MCP kit.\n\nPlease do not include names, email addresses, customer data, credentials, or other personal information in this public issue. Describe only your use case in general terms.'
});

function mount() {
  let contacts = initialContacts.map(x => ({ ...x }));
  const read = document.querySelector('#read'), write = document.querySelector('#write');
  const status = document.querySelector('#status'), results = document.querySelector('#results');
  const text = (tag, value) => { const e = document.createElement(tag); e.textContent = value; return e; };
  const report = (message, error = false) => { status.textContent = message; status.className = error ? 'status error' : 'status'; };
  const show = rows => {
    results.replaceChildren();
    if (!rows.length) { results.append(text('p', 'No matching synthetic contacts.')); return; }
    for (const row of rows) { const card = document.createElement('article'); card.className = 'card'; card.append(text('h3', row.name), text('p', row.email), text('p', row.company)); results.append(card); }
  };
  document.querySelector('#lookup').addEventListener('submit', event => {
    event.preventDefault();
    try { const rows = lookupContacts(contacts, document.querySelector('#query').value, read.checked); show(rows); report(`${rows.length} matching synthetic contact${rows.length === 1 ? '' : 's'}.`); }
    catch (error) { results.replaceChildren(); report(error.message, true); }
  });
  document.querySelector('#append').addEventListener('submit', event => {
    event.preventDefault();
    try { contacts = addContact(contacts, { name: document.querySelector('#name').value, email: document.querySelector('#email').value, company: document.querySelector('#company').value }, write.checked); report('Synthetic contact added for this page session.'); if (read.checked) show(contacts); event.target.reset(); }
    catch (error) { report(error.message, true); }
  });
  document.querySelector('#reset').addEventListener('click', () => { contacts = initialContacts.map(x => ({ ...x })); read.checked = true; write.checked = true; document.querySelector('#lookup').reset(); document.querySelector('#append').reset(); results.replaceChildren(); report('Sample contacts and permissions restored.'); });
  read.addEventListener('change', () => { results.replaceChildren(); report(read.checked ? 'Sample read access enabled.' : 'Read permission is blocked.'); });
  write.addEventListener('change', () => report(write.checked ? 'Sample write access enabled.' : 'Write permission is blocked.'));
}

export function crmPage() {
  const spec = { path: '/sheets-mcp-crm-demo', heading: 'Synthetic Sheets MCP CRM demo', title: 'Synthetic Sheets MCP CRM Demo | Valoire Tools', description: 'Try a browser-only synthetic CRM demo with lookup, append, duplicate protection, sample permissions, and reset. No Google Sheets connection.', lead: 'Explore a sample contact workflow in your browser. The data is fictional and resets when you reload or press Reset.' };
  return pageStart(spec, '.permission{display:flex;gap:22px;flex-wrap:wrap}.permission label{font-weight:500}.permission input{min-width:auto;flex:none}.box input{width:100%}.box .field{margin-bottom:12px}.box .field>*{flex:1}#results{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}.status.error{border-color:#b03930;background:#ffeae6}@media(max-width:760px){.box .field>*{width:100%}}') + `
<div class="status">Synthetic demo only. No Google Sheets access, account, network request, analytics, or storage of entries. Data exists in this browser tab’s memory and resets on reload.</div>
<section class="box"><h2>Sample permissions</h2><div class="permission"><label><input id="read" type="checkbox" checked> Allow read</label><label><input id="write" type="checkbox" checked> Allow write</label></div><p class="small">Turn either permission off to see the blocked state. These switches are sample controls, not real authorization.</p><button id="reset" type="button">Reset sample data and permissions</button></section>
<section class="box"><h2>Look up contacts</h2><form id="lookup"><label for="query">Name, email, or company</label><div class="field"><input id="query" maxlength="120" autocomplete="off" placeholder="Try Harbor or mina@example.test"><button type="submit">Look up</button></div></form><div id="results" aria-live="polite"></div></section>
<section class="box"><h2>Append a contact</h2><p class="small">Use fictional details only. Entries stay in this tab’s memory until reload or reset.</p><form id="append"><div class="field"><label>Name<input id="name" maxlength="120" autocomplete="off"></label><label>Email<input id="email" type="text" maxlength="120" autocomplete="off"></label><label>Company<input id="company" maxlength="120" autocomplete="off"></label></div><button type="submit">Add synthetic contact</button></form></section>
<div id="status" class="status" role="status" aria-live="polite">Ready with three fictional contacts.</div>
<section class="box"><h2>Proposed $29 Sheets MCP kit</h2><p>This is an interest test for a proposed kit, not a product sale. There is no checkout or purchase today.</p><p><a href="${issueUrl}" rel="noopener noreferrer">Request installation instructions in a public GitHub issue</a>. Do not include names, email addresses, customer data, or credentials. Opening the link does not submit an issue.</p><p class="small">Expansion waits for two independent, genuine public install requests. Clicks do not count.</p></section>
<section><h2>Other tools</h2>${nav}</section></main><footer><div class="shell">Valoire Tools · Synthetic browser-only demo</div></footer><script>const __name = fn => fn;const initialContacts=${JSON.stringify(initialContacts)};${normalizeContact.toString()};${addContact.toString()};${lookupContacts.toString()};(${mount.toString()})();</script></body></html>`;
}
