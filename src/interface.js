const icons = {
  mail: 'M3 5h18v14H3z M3 6l9 7 9-7',
  shield: 'M12 2Q8 5 4 5v6q0 7 8 11 8-4 8-11V5q-4 0-8-3 M9 12l2 2 4-5',
  file: 'M14 2H5v20h14V7z M14 2v6h5 M9 12h6m-6 4h4',
  git: 'M6 8a3 3 0 1 0 0-6 3 3 0 1 0 0 6v8m0 6a3 3 0 1 0 0-6 3 3 0 1 0 0 6m12-14a3 3 0 1 0 0-6 3 3 0 1 0 0 6v1q0 4-5 4t-6 4',
  layers: 'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5',
  calc: 'M5 2h14v20H5z M9 6h6 M9 11h1m4 0h1m-6 3h1m4 0h1m-6 3h1m4 0h1',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M2 12h20 M12 2q-8 10 0 20 8-10 0-20',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  send: 'M2 10L22 2l-8 20-3-9z M11 13L22 2',
  server: 'M3 4h18v6H3z M3 14h18v6H3z M7 7h1m-1 10h1',
  menu: 'M3 5h18M3 12h18M3 19h18',
  lock: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3m-4 5v2',
};
export function icon(name) {
  return `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="${icons[name]}"/></svg>`;
}

export function sidebar(paths, current) {
  const link = (path, symbol, label) =>
    `<a href="${path}"${path === current ? ' aria-current="page"' : ''}>${icon(symbol)}${label}</a>`;
  return `<header>
    <a class="brand" href="/" aria-label="Valoire Tools home">
      <svg width="34" height="32" viewBox="0 0 34 32" aria-hidden="true"><path fill="#80afff" d="M0 3h10l9 18-4 9z"/><path fill="#265af2" d="M23 3h11L20 30h-6l-3-6z"/></svg>Valoire Tools
    </a>
    <button type="button" id="menu" aria-controls="tools" aria-expanded="false">${icon('menu')} Tools</button>
    <nav id="tools" aria-label="Tools">
      <div class="category">Utilities</div>
      ${link('/', 'mail', 'Mail DNS checker')}
      ${link(paths.audit, 'shield', 'Website audit')}
      ${link(paths.markdown, 'file', 'URL to Markdown')}
      ${link(paths.github, 'git', 'GitHub health')}
      <div class="category">Calculators</div>
      ${link(paths.mcp, 'layers', 'MCP tokens')}
      ${link(paths.make, 'calc', 'Make vs n8n')}
    </nav>
    <script>
      const menuButton = document.getElementById('menu');
      menuButton.onclick = () => menuButton.setAttribute('aria-expanded', menuButton.getAttribute('aria-expanded') !== 'true');
      document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && menuButton.getAttribute('aria-expanded') === 'true') {
          menuButton.setAttribute('aria-expanded', 'false');
          menuButton.focus();
        }
      });
    </script>
  </header>`;
}

export const envelope = `<svg class="art" aria-hidden="true" viewBox="0 0 360 220" fill="none">
  <defs>
    <linearGradient id="paper" x2=".3" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#c2daff"/></linearGradient>
    <linearGradient id="fold" x2=".8" y2="1"><stop stop-color="#91bcff"/><stop offset="1" stop-color="#4274ed"/></linearGradient>
    <linearGradient id="seal" x2=".6" y2="1"><stop stop-color="#4988ff"/><stop offset="1" stop-color="#1645db"/></linearGradient>
    <filter id="depth" x="-50%" y="-50%" width="200%" height="220%"><feDropShadow dx="1" dy="10" stdDeviation="10" flood-color="#2551cd" flood-opacity=".24"/></filter>
  </defs>
  <g stroke="#8eb3fa" stroke-width="1.4" stroke-dasharray="4 4">
    <path d="M22 84h37l25 25h36M57 165h19l25-25h170l22-22h45M203 65h54l24-24h25"/>
    <circle cx="185" cy="112" r="103" opacity=".55"/>
  </g>
  <g fill="#739eff" stroke="white" stroke-width="2"><circle cx="22" cy="84" r="5"/><circle cx="57" cy="165" r="5"/><circle cx="338" cy="118" r="5"/><circle cx="306" cy="41" r="5"/></g>
  <g transform="rotate(-10 170 112)" filter="url(#depth)">
    <rect x="83" y="57" width="180" height="119" rx="15" fill="#4675dc"/>
    <rect x="83" y="53" width="180" height="119" rx="15" fill="url(#fold)" stroke="#6999fa"/>
    <path d="M86 166l77-61q10-8 20 0l77 61q-5 6-13 6H99q-9 0-13-6" fill="url(#paper)"/>
    <path d="M83 71l79 66q11 9 22 0l79-66V65H83" fill="#244fc4" opacity=".35"/>
    <path d="M84 64q2-11 15-11h148q13 0 15 11l-79 64q-10 8-20 0z" fill="url(#paper)" stroke="white" stroke-width="2"/>
  </g>
  <g transform="rotate(9 247 144)" filter="url(#depth)">
    <path d="M247 93q21 14 44 16v32q-1 34-44 55-43-21-44-55v-32q23-2 44-16" fill="url(#seal)" stroke="#f3f9ff" stroke-width="5"/>
    <path d="M228 142l13 13 25-29" stroke="white" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
  <path fill="#4f83ee" d="M80 26l3 9 9 3-9 3-3 9-3-9-9-3 9-3zM312 156l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>
</svg>`;
