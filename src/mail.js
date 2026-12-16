import { pageStart } from './pages.js';
import { icon } from './interface.js';

export const mailPage = pageStart({
  path: '/',
  title: 'Free SPF, DMARC & MX Checker | Domain Mail Security',
  description: 'Check a domain’s public SPF, DMARC, and MX DNS records for free. See clear findings and practical next steps.',
  heading: 'Mail DNS checker',
  lead: 'Check SPF, DMARC, and MX records for any public domain and see how to fix common mail configuration issues.'
}) + `
<form class="box" id="form">
  <label for="domain">Domain name</label>
  <div class="field">
    <div class="domain">${icon('globe')}
      <input id="domain" name="domain" type="text" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="example.com" maxlength="253" required>
    </div>
    <button id="submit" type="submit">Check domain ${icon('arrow')}</button>
  </div>
  <div class="hint">
    <span>Try <button id="example" type="button">example.com</button></span>
    <span>${icon('lock')} No results stored</span>
  </div>
</form>
<section id="result" aria-live="polite" aria-atomic="true" hidden></section>
<section class="guide">
  <h2>What we check</h2>
  <div class="grid mail-grid">
    <article class="card"><h3>${icon('send')} SPF</h3><p>Lists the servers allowed to send email on behalf of your domain.</p></article>
    <article class="card"><h3>${icon('shield')} DMARC</h3><p>Tells receiving servers how to handle messages that fail authentication.</p></article>
    <article class="card"><h3>${icon('server')} MX</h3><p>Directs incoming email to the mail servers for your domain.</p></article>
  </div>
</section>
<section class="help" aria-label="Checker guidance">
  <details><summary>Which domains can I check?</summary>
    <p>Enter a public domain like example.com without a URL path or email address. Use punycode for internationalized names.</p>
  </details>
  <details><summary>What are the limits of this check?</summary>
    <p>This check reads public DNS records at the time of your request. It skips DKIM, inherited DMARC policies and a full SPF evaluation. It cannot confirm delivery or prove that spoofing has occurred.</p>
  </details>
  <details><summary>What should I do after checking?</summary>
    <ol>
      <li>List every service that sends legitimate mail for your domain.</li>
      <li>Confirm changes with your providers. Keep one SPF policy and one DMARC policy, then allow time for DNS caches to expire.</li>
      <li>Send test messages and review authentication results and DMARC reports.</li>
    </ol>
    <p>If you need to publish your first DMARC record or revise a policy, draft it with the <a href="https://dmarc-record-generator.pages.dev/" rel="noopener noreferrer">DMARC record generator</a> and verify it with your provider.</p>
  </details>
</section>
</main>
<footer><div class="shell">Valoire Tools · Free public DNS check · <a href="https://api.valoire.studio" rel="noopener noreferrer">Agent Intel x402</a></div></footer>
<script type="module">
const form = document.querySelector('#form');
const output = document.querySelector('#result');
const submit = document.querySelector('#submit');
const example = document.querySelector('#example');
const domain = form.elements.domain;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

example.onclick = () => {
  domain.value = 'example.com';
  domain.focus();
  domain.select();
};

function showResults(data) {
  const title = element('h2', data.domain + ' mail DNS');
  const stamp = element('p', 'Checked ' + new Date(data.checkedAt).toLocaleString(), 'small');
  const grid = element('div', null, 'grid mail-grid');
  for (const key of ['spf', 'dmarc', 'mx']) {
    const finding = data[key];
    const card = element('article', null, 'card');
    card.append(
      element('span', key.toUpperCase() + ' · ' + finding.state, 'state ' + finding.state),
      element('h3', finding.title),
      element('p', finding.detail)
    );
    for (const record of finding.records || []) card.append(element('code', record));
    card.append(element('strong', 'Next step'), element('p', finding.next));
    grid.append(card);
  }
  output.replaceChildren(title, stamp, grid, element('p', data.limit, 'small'));
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  output.hidden = false;
  output.replaceChildren(element('p', 'Checking public DNS…', 'status'));
  submit.disabled = example.disabled = domain.readOnly = true;
  try {
    const url = new URL('/api/check', location.href);
    url.searchParams.set('domain', domain.value);
    const response = await fetch(url);
    const data = await response.json();
    if (!response.ok) throw Error(data.error || 'Check failed');
    showResults(data);
  } catch (error) {
    const message = error instanceof TypeError || error instanceof SyntaxError
      ? 'Couldn’t reach the checker. Check your connection and try again.'
      : error.message;
    output.replaceChildren(element('p', message, 'status error'));
  } finally {
    submit.disabled = example.disabled = domain.readOnly = false;
  }
});
</script></body></html>`;
