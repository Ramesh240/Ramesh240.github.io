// Static site builder for rameshm.com. No dependencies: run `node build.mjs`.
// Content lives in src/data/*.json, src/privacy/*.md, and src/posts/*.md. Output goes to dist/.

import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const SRC = join(ROOT, 'src');
const OUT = join(ROOT, 'dist');

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const readJson = (p) => JSON.parse(readFileSync(join(SRC, p), 'utf8'));
const site = readJson('data/site.json');
const skills = readJson('data/skills.json');
const projects = readJson('data/projects.json');
const apps = readJson('data/apps.json');

const SITE = site.url;
const BUILD_DATE = new Date().toISOString().slice(0, 10);

/* ---------- helpers ---------- */

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const slugify = (s) =>
  s.toLowerCase().replace(/<[^>]+>/g, '').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
const fmtDate = (d) =>
  new Date(d + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const isExternal = (href) => /^https?:\/\//.test(href);
const linkAttrs = (href) => (isExternal(href) ? ' rel="noopener noreferrer" target="_blank"' : '');

function write(path, content) {
  const full = join(OUT, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

/* ---------- tiny markdown ---------- */

function inline(s) {
  s = esc(s);
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>');
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text, href) => `<a href="${href}"${linkAttrs(href)}>${text}</a>`);
  return s;
}

function markdown(src) {
  const lines = src.replace(/\r/g, '').split('\n');
  const out = [];
  let i = 0;
  const startsBlock = (l) => /^(```|#{1,4}\s|\s*[-*]\s|\s*\d+\.\s|>|\s*\|.*\|\s*$|^-{3,}$)/.test(l);
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (/^-{3,}$/.test(l.trim())) {
      out.push('<hr class="divider">');
      i++;
      continue;
    }
    if (/^```/.test(l)) {
      const lang = l.slice(3).trim();
      const buf = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      const codeText = buf.join('\n');
      out.push(`<div class="code-block-wrap">${lang ? `<span class="code-badge">${esc(lang)}</span>` : ''}<pre><code class="${lang ? `language-${esc(lang)}` : ''}">${esc(codeText)}</code></pre></div>`);
      continue;
    }
    const h = l.match(/^(#{1,4})\s+(.*)/);
    if (h) {
      const n = h[1].length;
      const tag = 'h' + Math.min(6, n);
      out.push(`<${tag} id="${slugify(h[2])}">${inline(h[2])}</${tag}>`);
      i++;
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(l)) {
      const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
        const rawRow = lines[i++].trim();
        if (/^\|[-:\s|]+\|$/.test(rawRow)) continue;
        const cols = rawRow.slice(1, -1).split('|').map((c) => c.trim());
        rows.push(cols);
      }
      if (rows.length) {
        const header = rows[0];
        const body = rows.slice(1);
        out.push('<div class="table-wrap"><table><thead><tr>' +
          header.map((c) => `<th>${inline(c)}</th>`).join('') +
          '</tr></thead><tbody>' +
          body.map((r) => '<tr>' + r.map((c) => `<td>${inline(c)}</td>`).join('') + '</tr>').join('') +
          '</tbody></table></div>');
      }
      continue;
    }
    if (/^\s*[-*]\s+/.test(l)) {
      const items = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*]\s+/, ''));
      out.push('<ul>' + items.map((t) => `<li>${inline(t)}</li>`).join('') + '</ul>');
      continue;
    }
    if (/^\s*\d+\.\s+/.test(l)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*\d+\.\s+/, ''));
      out.push('<ol>' + items.map((t) => `<li>${inline(t)}</li>`).join('') + '</ol>');
      continue;
    }
    if (/^>\s?/.test(l)) {
      const buf = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''));
      out.push(`<blockquote class="callout-quote"><p>${inline(buf.join(' '))}</p></blockquote>`);
      continue;
    }
    const buf = [];
    while (i < lines.length && lines[i].trim() && !startsBlock(lines[i])) buf.push(lines[i++]);
    if (!buf.length) { buf.push(lines[i++]); }
    out.push(`<p>${inline(buf.join(' '))}</p>`);
  }
  return out.join('\n');
}

/* ---------- posts ---------- */

function loadPosts() {
  const dir = join(SRC, 'posts');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .map((file) => {
      const raw = readFileSync(join(dir, file), 'utf8').replace(/\r/g, '');
      const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
      if (!m) throw new Error(`Post ${file} is missing front matter`);
      const meta = {};
      m[1].split('\n').forEach((line) => {
        const k = line.indexOf(':');
        if (k > 0) meta[line.slice(0, k).trim()] = line.slice(k + 1).trim();
      });
      for (const key of ['title', 'date', 'description']) {
        if (!meta[key]) throw new Error(`Post ${file} is missing "${key}"`);
      }
      const body = m[2].trim();
      const words = body.split(/\s+/).length;
      return {
        slug: file.replace(/\.md$/, ''),
        title: meta.title,
        date: meta.date,
        description: meta.description,
        tags: (meta.tags || '').split(',').map((t) => t.trim()).filter(Boolean),
        draft: meta.draft === 'true',
        minutes: Math.max(1, Math.round(words / 200)),
        html: markdown(body),
      };
    })
    .filter((p) => !p.draft)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}
const posts = loadPosts();

/* ---------- layout ---------- */

const NAV = [
  ['Home', '/'],
  ['Apps', '/apps/'],
  ['Projects', '/projects/'],
  ['Skills', '/skills/'],
  ['Blog', '/blog/'],
  ['Contact', '/contact/'],
];

const FONTS =
  'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,600&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap';

function layout({ title, description, path, body, type = 'website', jsonld, noindex = false }) {
  const url = SITE + path;
  const fullTitle = path === '/' ? title : `${title} | ${site.name}`;
  const ld = jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld)}</script>` : '';
  const navHtml = NAV.map(([label, href]) => {
    const current = href === '/' ? path === '/' : path.startsWith(href);
    return `<li><a href="${href}"${current ? ' aria-current="page"' : ''}>${label}</a></li>`;
  }).join('');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
${noindex ? '<meta name="robots" content="noindex">' : ''}
<meta name="color-scheme" content="light dark">
<meta property="og:site_name" content="${esc(site.name)}">
<meta property="og:type" content="${type}">
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}/assets/og.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="alternate" type="application/rss+xml" title="${esc(site.name)} blog" href="/feed.xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS}">
<link rel="stylesheet" href="/assets/style.css">
<script>
  try {
    var storedScheme = localStorage.getItem('color-scheme');
    if (storedScheme) {
      document.documentElement.setAttribute('data-theme', storedScheme);
      var metaScheme = document.querySelector('meta[name="color-scheme"]');
      if (metaScheme) metaScheme.content = storedScheme;
    }
  } catch (e) {}
</script>
${ld}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site-header">
  <div class="wrap">
    <a class="brand" href="/" aria-label="${esc(site.name)} - Home">
      <span class="brand-badge" aria-hidden="true">RM</span>
      <span>${esc(site.name)}</span>
    </a>
    <nav aria-label="Main">
      <ul class="nav">${navHtml}</ul>
    </nav>
    <div class="header-controls">
      <button type="button" class="theme-btn" id="theme-toggle" aria-label="Toggle light or dark theme" title="Toggle theme">
        <svg class="icon-sun" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path stroke-linecap="round" d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41m14.14-14.14l-1.41 1.41"/></svg>
        <svg class="icon-moon" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"/></svg>
      </button>
      <button type="button" class="mobile-nav-toggle" id="mobile-nav-toggle" aria-label="Menu" aria-expanded="false" aria-controls="mobile-drawer">
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16"/></svg>
      </button>
    </div>
  </div>
</header>

<div class="mobile-drawer" id="mobile-drawer" inert>
  <div class="mobile-drawer-content">
    <ul class="mobile-nav-list">${navHtml}</ul>
  </div>
</div>

<main id="main">
${body}
</main>

<footer class="site-footer">
  <div class="wrap">
    <p>&copy; ${new Date().getFullYear()} ${esc(site.name)} &middot; Bengaluru, India</p>
    <ul>
      <li><a href="${site.github}" rel="noopener noreferrer" target="_blank">GitHub</a></li>
      <li><a href="${site.linkedin}" rel="noopener noreferrer" target="_blank">LinkedIn</a></li>
      <li><a href="${site.googlePlay}" rel="noopener noreferrer" target="_blank">Google Play</a></li>
      <li><a href="mailto:${site.email}">Email</a></li>
      <li><a href="/privacy/">Privacy</a></li>
      <li><a href="/feed.xml">RSS</a></li>
    </ul>
  </div>
</footer>

<div class="toast-container" id="toast-alert" role="status" aria-live="polite">
  <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>
  <span class="toast-text">Copied to clipboard</span>
</div>

<button type="button" class="back-to-top" id="back-to-top" aria-label="Back to top">
  <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 15l7-7 7 7"/></svg>
</button>

<script src="/assets/main.js" defer></script>
</body>
</html>
`;
}

/* ---------- components ---------- */

const tagList = (items) => `<ul class="tags">${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;

const playStoreIcon =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3.609 1.814L13.792 12 3.61 22.186a.996.996 0 0 1-.61-.92V2.734a1 1 0 0 1 .609-.92zm10.89 10.893l2.302 2.302-10.937 6.333 8.635-8.635zm3.199-3.198l2.807 1.626a1 1 0 0 1 0 1.73l-2.808 1.626L15.206 12l2.492-2.491zM5.864 2.658L16.8 8.99l-2.302 2.302-8.634-8.634z"/></svg>';

function caseCard(p) {
  const links = (p.links || [])
    .map((l) => `<a href="${l.href}"${linkAttrs(l.href)}>${esc(l.label)}</a>`)
    .join('');
  return `<article class="case">
  <h3>${esc(p.name)}</h3>
  <dl>
    <dt>Problem</dt><dd>${esc(p.problem)}</dd>
    <dt>Solution</dt><dd>${esc(p.solution)}</dd>
    ${p.outcome ? `<dt>Outcome</dt><dd class="case-outcome">${esc(p.outcome)}</dd>` : ''}
  </dl>
  ${tagList(p.stack)}
  ${links ? `<p class="case-links">${links}</p>` : ''}
</article>`;
}

function appArt(slug) {
  if (slug === 'forgeos') {
    return `<div class="app-art-wrap">
  <svg class="app-art" viewBox="0 0 240 310" role="img" aria-label="Obsidian Dark Android phone preview showing ForgeOS 2-Minute Gateway focus timer and daily routine cue habit stack">
    <!-- Obsidian Phone Chassis -->
    <rect x="20" y="8" width="200" height="294" rx="26" fill="#0B0F17" stroke="rgba(255,255,255,0.22)" stroke-width="2"/>
    <rect x="28" y="16" width="184" height="278" rx="20" fill="#111827"/>
    <!-- Speaker Notch -->
    <rect x="96" y="23" width="48" height="5" rx="2.5" fill="rgba(255,255,255,0.16)"/>
    <!-- App Top Bar -->
    <text x="42" y="49" font-family="'Bricolage Grotesque', system-ui, sans-serif" font-weight="700" font-size="13" fill="#F2F4F7">ForgeOS</text>
    <rect x="132" y="37" width="66" height="16" rx="8" fill="rgba(52, 211, 153, 0.14)" stroke="rgba(52, 211, 153, 0.35)" stroke-width="1"/>
    <circle cx="141" cy="45" r="2.5" fill="#34D399"/>
    <text x="148" y="48" font-family="'Inter', system-ui, sans-serif" font-weight="600" font-size="7.5" fill="#34D399">Shield On</text>
    <!-- 2-Minute Gateway Timer Ring -->
    <circle cx="120" cy="116" r="44" fill="none" stroke="#1E293B" stroke-width="6"/>
    <circle cx="120" cy="116" r="44" fill="none" stroke="#F08C3A" stroke-width="6" stroke-linecap="round" stroke-dasharray="212 276" transform="rotate(-90 120 116)"/>
    <text x="120" y="114" text-anchor="middle" font-family="'JetBrains Mono', monospace" font-weight="600" font-size="19" fill="#F2F4F7">01:42</text>
    <text x="120" y="131" text-anchor="middle" font-family="'Inter', system-ui, sans-serif" font-weight="500" font-size="8.5" fill="#98A2B3">2-Min Gateway</text>
    <!-- Habit Stack Section Header -->
    <text x="38" y="182" font-family="'Inter', system-ui, sans-serif" font-weight="600" font-size="9" fill="#98A2B3">Day Routine Stack</text>
    <!-- Non-Tracked Daily Cue Row -->
    <rect x="36" y="191" width="168" height="32" rx="8" fill="#172033" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>
    <circle cx="51" cy="207" r="4" fill="#5EA8FF"/>
    <text x="63" y="205" font-family="'Inter', system-ui, sans-serif" font-weight="600" font-size="9.5" fill="#E2E8F0">Wake Up</text>
    <text x="63" y="216" font-family="'JetBrains Mono', monospace" font-size="7.2" fill="#8896AA">Non-tracked daily cue</text>
    <!-- Connector line -->
    <line x1="51" y1="223" x2="51" y2="233" stroke="rgba(240, 140, 58, 0.55)" stroke-width="1.5"/>
    <!-- Chained Active Habit Row -->
    <rect x="36" y="233" width="168" height="38" rx="8" fill="#182338" stroke="rgba(240, 140, 58, 0.45)" stroke-width="1"/>
    <rect x="44" y="244" width="14" height="14" rx="4" fill="#F08C3A"/>
    <path d="M47 251 L50 254 L55 248" fill="none" stroke="#0B0F17" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    <text x="63" y="249" font-family="'Inter', system-ui, sans-serif" font-weight="600" font-size="9.5" fill="#FFFFFF">Deep Work Sprint</text>
    <text x="63" y="261" font-family="'JetBrains Mono', monospace" font-size="7.2" fill="#F08C3A">+1 Vote · 14-day streak</text>
    <!-- Home Indicator -->
    <rect x="96" y="283" width="48" height="3.5" rx="1.75" fill="rgba(255,255,255,0.2)"/>
  </svg>
</div>`;
  }

  return `<div class="app-art-wrap">
  <svg class="app-art" viewBox="0 0 220 260" role="img" aria-label="Illustration of Foliant PDF reader book and active recall study card">
    <rect x="14" y="14" width="162" height="212" rx="14" fill="#111827" stroke="rgba(255,255,255,0.18)" stroke-width="2"/>
    <rect x="30" y="32" width="56" height="8" rx="4" fill="#0F4C81"/>
    <circle cx="152" cy="36" r="4.5" fill="#F08C3A"/>
    <rect x="30" y="58" width="130" height="7" rx="3.5" fill="rgba(255,255,255,0.2)"/>
    <rect x="30" y="74" width="118" height="14" rx="4" fill="rgba(240, 140, 58, 0.24)"/>
    <rect x="30" y="77" width="118" height="8" rx="4" fill="#F08C3A"/>
    <rect x="30" y="98" width="130" height="7" rx="3.5" fill="rgba(255,255,255,0.2)"/>
    <rect x="30" y="114" width="100" height="7" rx="3.5" fill="rgba(255,255,255,0.2)"/>
    <rect x="30" y="130" width="124" height="7" rx="3.5" fill="rgba(255,255,255,0.2)"/>
    <rect x="68" y="152" width="138" height="92" rx="12" fill="#0B0F17" stroke="#5EA8FF" stroke-width="2"/>
    <rect x="68" y="152" width="138" height="7" rx="3.5" fill="#0F4C81"/>
    <rect x="84" y="174" width="106" height="8" rx="4" fill="#F2F4F7" opacity="0.92"/>
    <rect x="84" y="192" width="78" height="7" rx="3.5" fill="#34D399"/>
    <circle cx="186" cy="222" r="6" fill="#F08C3A"/>
  </svg>
</div>`;
}

// First available link is the primary action; the rest are quiet.
function appActions(a, includeDetails = true) {
  const btns = [];
  if (a.links.android) btns.push(`<a href="${a.links.android}"${linkAttrs(a.links.android)}>${playStoreIcon}<span>Get on Google Play</span></a>`);
  if (a.links.web) btns.push(`<a href="${a.links.web}"${linkAttrs(a.links.web)}>Open web app</a>`);
  if (a.links.github) btns.push(`<a href="${a.links.github}"${linkAttrs(a.links.github)}>Source on GitHub</a>`);
  const html = btns.map((b, i) => b.replace('<a ', `<a class="${i ? 'btn-ghost' : 'btn'}" `)).join('');
  return html + (includeDetails ? `<a class="btn-link" href="/apps/${a.slug}/">Details &rarr;</a>` : '');
}

function appCard(a, h = 'h3') {
  return `<article class="app-showcase">
  <div class="app-showcase-grid">
    <div class="app-showcase-body">
      <p class="status"><span class="status-dot" aria-hidden="true"></span>${esc(a.status)}<span class="status-sep">&middot;</span>${esc(a.category)}</p>
      <${h}>${esc(a.name)}</${h}>
      <p class="app-tagline">${esc(a.tagline)}</p>
      <p class="muted">${esc(a.summary)}</p>
      ${tagList(a.stack)}
      <div class="actions">${appActions(a, true)}</div>
    </div>
    ${appArt(a.slug)}
  </div>
</article>`;
}

function postItem(p) {
  return `<li class="post-row">
  <div class="post-date-col">
    <span>${fmtDate(p.date)}</span>
    <div>${p.minutes} min read</div>
  </div>
  <div class="post-body-col">
    <h3><a href="/blog/${p.slug}/">${esc(p.title)}</a></h3>
    <p class="muted">${esc(p.description)}</p>
    ${tagList(p.tags)}
  </div>
</li>`;
}

const metricsLedger = () => `<div class="metrics-ledger">${site.trackRecord
  .map((m) => `<div class="metric-item"><div class="metric-figure">${esc(m.figure)}</div><p class="metric-text">${esc(m.text)}</p></div>`)
  .join('')}</div>`;

const roleList = () => `<ul class="role-list">${(site.targetRoles || []).map((r) => `<li>${esc(r)}</li>`).join('')}</ul>`;

const pageHead = (title, lede, crumbs = '') => `<section class="page-head">
  <div class="wrap">
    ${crumbs}
    <h1>${esc(title)}</h1>
    ${lede ? `<p class="lede">${esc(lede)}</p>` : ''}
  </div>
</section>`;

/* ---------- pages ---------- */

const urls = [];
function page(path, opts, lastmod) {
  const file = path === '/' ? 'index.html' : join(path.replace(/^\//, ''), 'index.html');
  write(file, layout({ ...opts, path }));
  urls.push({ path, lastmod: lastmod || BUILD_DATE });
}

// Home
{
  const selected = projects.slice(1, 5);
  const stackGlance = skills
    .slice(0, 6)
    .map(
      (g) => `<div class="glance-item"><h3>${esc(g.group)}</h3><p>${g.items.slice(0, 3).map((i) => esc(i.name)).join(', ')}</p></div>`
    )
    .join('');

  const body = `
<section class="hero">
  <div class="wrap">
    <div class="hero-copy">
      <p class="status"><span class="status-dot" aria-hidden="true"></span>Open to .NET backend and full-stack roles<span class="status-sep">&middot;</span>Hybrid or remote</p>
      <h1>I build enterprise .NET, React and Azure systems, and ship my own apps</h1>
      <p class="lede">${esc(site.role)} at Cognizant, working on a Fortune 50 healthcare retail platform in Bengaluru. On the side I build ForgeOS, a habit and focus app on Google Play, and Foliant, an offline-first PDF reader.</p>
      <div class="actions">
        <a class="btn" href="mailto:${site.email}">Email me</a>
        <a class="btn-ghost" href="/apps/">See my apps</a>
      </div>
      <p class="hero-links">Also on <a href="${site.github}" rel="noopener noreferrer" target="_blank">GitHub</a> and <a href="${site.linkedin}" rel="noopener noreferrer" target="_blank">LinkedIn</a></p>
    </div>
    ${metricsLedger()}
  </div>
</section>

<section>
  <div class="wrap">
    <div class="section-top-row">
      <div class="section-head">
        <h2>Shipped apps</h2>
        <p>Android and offline-first web tools I design, build and maintain end to end.</p>
      </div>
      <a class="btn-link" href="/apps/">All apps &rarr;</a>
    </div>
    <div class="app-showcase-stack">
      ${apps.map((a) => appCard(a)).join('\n')}
    </div>
  </div>
</section>

<section>
  <div class="wrap">
    <div class="section-top-row">
      <div class="section-head">
        <h2>Selected work</h2>
        <p>From healthcare retail delivery at Cognizant to GenAI triage tools and interview prep.</p>
      </div>
      <a class="btn-link" href="/projects/">All projects &rarr;</a>
    </div>
    <div class="grid grid-2">
      ${selected.map(caseCard).join('\n')}
    </div>
  </div>
</section>

<section>
  <div class="wrap">
    <div class="section-top-row">
      <div class="section-head">
        <h2>Core technologies</h2>
        <p>What I use in production across backends, cloud infrastructure and local-first clients.</p>
      </div>
      <a class="btn-link" href="/skills/">Skills and resume &rarr;</a>
    </div>
    <div class="glance">${stackGlance}</div>
  </div>
</section>

${posts.length ? `<section>
  <div class="wrap">
    <div class="section-top-row">
      <div class="section-head">
        <h2>Writing</h2>
        <p>Notes on .NET cloud migrations, spaced repetition and offline-first web apps.</p>
      </div>
      <a class="btn-link" href="/blog/">All posts &rarr;</a>
    </div>
    <ul class="post-list">${posts.slice(0, 3).map(postItem).join('')}</ul>
  </div>
</section>` : ''}

<section>
  <div class="wrap">
    <div class="card cta-card">
      <div>
        <h2>Hiring for a .NET or full-stack team?</h2>
        <p class="muted">I'm looking for roles in:</p>
        ${roleList()}
      </div>
      <div class="actions">
        <a class="btn" href="mailto:${site.email}">Email me</a>
        <button type="button" class="btn-ghost" data-copy="${site.email}">Copy email address</button>
      </div>
    </div>
  </div>
</section>`;

  page(
    '/',
    {
      title: `${site.name} | ${site.role}`,
      description: site.description,
      body,
      jsonld: {
        '@context': 'https://schema.org',
        '@type': 'Person',
        name: site.name,
        url: SITE,
        jobTitle: site.role,
        worksFor: { '@type': 'Organization', name: 'Cognizant' },
        email: `mailto:${site.email}`,
        address: { '@type': 'PostalAddress', addressLocality: 'Bengaluru', addressRegion: 'Karnataka', addressCountry: 'IN' },
        alumniOf: 'R.V.R. & J.C. College of Engineering',
        knowsAbout: ['ASP.NET Core', 'C#', 'React', 'SQL Server', 'Microsoft Azure', 'Android', 'Offline-First Apps'],
        sameAs: [site.github, site.linkedin, site.googlePlay],
      },
    }
  );
}

// Skills
{
  const groups = skills
    .map(
      (g) => `<div class="skill-group" data-category="${slugify(g.group)}">
        <h3>${esc(g.group)}</h3>
        <ul class="skills">${g.items
          .map((i) => `<li><strong>${esc(i.name)}</strong><span>${esc(i.context)}</span></li>`)
          .join('')}</ul>
      </div>`
    )
    .join('');

  const filters = [['all', 'All'], ...skills.map((g) => [slugify(g.group), g.group])]
    .map(([key, label], i) => `<button type="button" class="filter-tab" data-skill-filter="${key}" aria-pressed="${i === 0}">${esc(label)}</button>`)
    .join('');

  const exp = site.experience
    .map(
      (e) => `<li>
  <h3>${esc(e.role)}</h3>
  <p class="when">${esc(e.where)} &middot; ${esc(e.when)} &middot; ${esc(e.place)}</p>
  <ul>${e.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
</li>`
    )
    .join('');

  const initiatives = site.initiatives
    .map((i) => `<div class="card"><h3>${esc(i.name)}</h3><p class="muted">${esc(i.text)}</p></div>`)
    .join('');

  const certs = site.certifications
    .map((c) => `<li><strong>${esc(c.name)}</strong><span>${esc(c.by)}${c.when ? ' &middot; ' + esc(c.when) : ''}</span></li>`)
    .join('');

  const body = `
${pageHead('Skills and experience', `${site.role} at Cognizant since February 2022, across C#, ASP.NET Core, React, SQL Server and Azure.`)}

<section>
  <div class="wrap">
    ${metricsLedger()}
    <div class="skills-roles">
      <h2 class="label">Open to</h2>
      ${roleList()}
    </div>
    <div class="actions no-print">
      <a class="btn" href="mailto:${site.email}?subject=${encodeURIComponent('Resume request')}">Request my resume</a>
      <a class="btn-ghost" href="${site.linkedin}" rel="noopener noreferrer" target="_blank">LinkedIn profile</a>
    </div>
  </div>
</section>

<section>
  <div class="wrap">
    <div class="section-head">
      <h2>Technical skills</h2>
      <p>Each one is tied to where I used it.</p>
    </div>
    <div class="skills-filter-bar no-print" role="group" aria-label="Filter skills">${filters}</div>
    <div class="skill-grid">${groups}</div>
  </div>
</section>

<section>
  <div class="wrap">
    <div class="section-head">
      <h2>Experience</h2>
    </div>
    <ol class="timeline">${exp}</ol>
  </div>
</section>

<section>
  <div class="wrap">
    <div class="section-head">
      <h2>Initiatives</h2>
      <p>Internal tools, GenAI workflows and an Azure feasibility study.</p>
    </div>
    <div class="grid grid-3">${initiatives}</div>
  </div>
</section>

<section>
  <div class="wrap grid grid-2">
    <div class="card">
      <h2>Education</h2>
      <p><strong>${esc(site.education.degree)}</strong><br>${esc(site.education.school)}<br><span class="muted">${esc(site.education.when)}</span></p>
      <p class="muted">${esc(site.education.foundations)}</p>
    </div>
    <div class="card">
      <h2>Certifications and training</h2>
      <ul class="cert-list">${certs}</ul>
    </div>
  </div>
</section>

<section class="no-print">
  <div class="wrap"><p class="muted small">To save this page as a PDF resume, print it with <kbd>Ctrl</kbd> <kbd>P</kbd> or <kbd>Cmd</kbd> <kbd>P</kbd>.</p></div>
</section>`;

  page('/skills/', {
    title: 'Skills and experience',
    description: `Skills and experience of ${site.name} at Cognizant: ASP.NET Core, C#, React, SQL Server, Oracle 19c, Azure, and Generative AI.`,
    body,
  });
}

// Apps
{
  const body = `
${pageHead('Apps', 'Android and offline-first web apps I design, build and maintain end to end.')}
<section>
  <div class="wrap">
    <div class="app-showcase-stack">
      ${apps.map((a) => appCard(a, "h2")).join('\n')}
    </div>
  </div>
</section>`;
  page('/apps/', {
    title: 'Apps',
    description: `Shipped apps by ${site.name}: ForgeOS: Habit & Focus Timer on Google Play and Web, plus Foliant offline-first PDF reader.`,
    body,
  });

  for (const a of apps) {
    const privacySummary = a.privacy.summary
      ? esc(a.privacy.summary)
      : (a.privacy.collectsData
        ? 'See the privacy policy for what this app stores and how sync works.'
        : `<strong>${esc(a.name)} collects zero personal data.</strong> Your files remain stored ${esc(a.privacy.storage)}.`);

    const appBody = `
<section class="page-head">
  <div class="wrap">
    <p class="crumbs"><a href="/apps/">Apps</a> / ${esc(a.name)}</p>
    <div class="app-showcase-grid">
      <div class="app-showcase-body">
        <p class="status"><span class="status-dot" aria-hidden="true"></span>${esc(a.status)}<span class="status-sep">&middot;</span>${esc(a.category)}</p>
        <h1>${esc(a.playTitle || a.name)}</h1>
        <p class="lede">${esc(a.tagline)}</p>
        ${a.packageId ? `<p class="app-package-id">${esc(a.packageId)}</p>` : ''}
        <div class="actions">${appActions(a, false)}</div>
      </div>
      ${appArt(a.slug)}
    </div>
  </div>
</section>

<section>
  <div class="wrap">
    <div class="section-head">
      <h2>What it does</h2>
      <p>${esc(a.summary)}</p>
    </div>
    <div class="grid grid-3">
      ${a.features.map((f) => `<div class="card"><h3>${esc(f.name)}</h3><p class="muted">${esc(f.text)}</p></div>`).join('')}
    </div>
  </div>
</section>

<section>
  <div class="wrap grid grid-2">
    <div class="card">
      <h2>Built with</h2>
      ${tagList(a.stack)}
    </div>
    <div class="card">
      <h2>Privacy and data</h2>
      <p class="muted">${privacySummary}</p>
      <p class="case-links">
        <a href="/privacy/${a.slug}/">Privacy overview</a>
        ${a.privacy.externalUrl ? `<a href="${a.privacy.externalUrl}"${linkAttrs(a.privacy.externalUrl)}>Full privacy policy</a>` : ''}
      </p>
    </div>
  </div>
</section>

<section>
  <div class="wrap">
    <div class="card">
      <h2>Feedback and support</h2>
      <p class="muted">Found a bug or want a feature? Email <a href="mailto:${site.email}?subject=${encodeURIComponent(a.name + ' feedback')}">${esc(site.email)}</a>${a.links.github ? ` or open an issue on <a href="${a.links.github}"${linkAttrs(a.links.github)}>GitHub</a>` : ''}.</p>
    </div>
  </div>
</section>`;

    const jsonld = {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: a.playTitle || a.name,
      description: a.summary,
      applicationCategory: a.schemaCategory || 'SoftwareApplication',
      operatingSystem: a.operatingSystem || 'Web, Android',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      author: { '@type': 'Person', name: site.name, url: SITE },
    };
    if (a.links.android) jsonld.installUrl = a.links.android;

    page(`/apps/${a.slug}/`, {
      title: `${a.name}: ${a.tagline.replace(/\.$/, '')}`,
      description: a.summary,
      body: appBody,
      jsonld,
    });
  }
}

// Projects
{
  const body = `
${pageHead('Projects', 'Each one starts with the problem it solved, then how it was built and what came of it.')}
<section>
  <div class="wrap">
    <div class="grid grid-2">
      ${projects.map(caseCard).join('\n')}
    </div>
  </div>
</section>`;
  page('/projects/', {
    title: 'Projects',
    description: `Projects by ${site.name}: ForgeOS on Google Play, Foliant offline PDF reader, Smart Knowledge Dashboard, healthcare retail systems, and 101 Prep Anki deck.`,
    body,
  });
}

// Anki Deck Landing Page
{
  const subdecks = [
    { code: '00', name: 'C#', desc: 'Core language features, memory, CLR, collections, generics, and modern C# features' },
    { code: '01', name: 'Object-Oriented Programming', desc: 'Encapsulation, inheritance, polymorphism, abstraction, and SOLID principles' },
    { code: '02', name: 'ASP.NET Core', desc: 'Middleware pipeline, dependency injection, hosting lifecycle, filters, and configuration' },
    { code: '03', name: 'ASP.NET Core Web API', desc: 'REST architecture, routing, model binding, versioning, and status codes' },
    { code: '04', name: 'Entity Framework Core', desc: 'LINQ, change tracking, migrations, query optimization, and execution plans' },
    { code: '05', name: 'SQL Server', desc: 'Indexes, query plans, ACID transactions, locking, isolation levels, and T-SQL tuning' },
    { code: '06', name: 'Design Patterns', desc: 'Repository, Unit of Work, Factory, Singleton, Strategy, and CQRS patterns' },
    { code: '07', name: 'Authentication & Security', desc: 'JWT tokens, OAuth2, OpenID Connect, cookies, CORS, and vulnerability defense' },
    { code: '08', name: 'Azure Cloud', desc: 'App Services, Azure Functions, Blob Storage, SQL Database, Key Vault, and Entra ID' },
    { code: '09', name: 'React Fundamentals', desc: 'Component lifecycle, hooks (useState, useEffect, useMemo, useCallback), and virtual DOM' },
    { code: '10', name: 'Scenario-Based Questions', desc: 'Production incident triage, debugging memory leaks, and high-load bottlenecks' },
    { code: '11', name: 'Project-Based Questions', desc: 'Enterprise architecture walkthroughs, system trade-offs, and design justifications' },
    { code: '12', name: 'Advanced React', desc: 'State management, custom hooks, performance profiling, and SSR architecture' },
    { code: '13', name: 'Docker & Kubernetes', desc: 'Containerization, pod lifecycle, deployments, and cluster management' },
    { code: '14', name: 'Microservices Architecture', desc: 'API gateways, event-driven design, service discovery, and resilient messaging' },
  ];

  const subdeckCards = subdecks.map((s) => `
    <div class="subdeck-card">
      <span class="subdeck-code">${esc(s.code)}</span>
      <h3>${esc(s.name)}</h3>
      <p>${esc(s.desc)}</p>
    </div>`).join('');

  const ANKIWEB = 'https://ankiweb.net/shared/info/101042386';
  const GUMROAD = 'https://esh246.gumroad.com/l/101prep-pro';
  const REPO = 'https://github.com/Ramesh240/101-preparation-anki-deck';
  const ext = ' rel="noopener noreferrer" target="_blank"';
  const features = [
    ['Mobile-first layout', 'A centered prompt with a topic tag, and answers that scroll so long notes never clip on small screens.'],
    ['Follows night mode', 'Uses Anki night mode colors with readable contrast for evening or commute review.'],
    ['Readable code blocks', 'C#, SQL and TypeScript snippets wrap instead of forcing sideways scrolling.'],
    ['Answers you can say out loud', 'Each card pairs a short definition and code snippet with a one-line summary.'],
    [`${subdecks.length} subdecks`, 'Drill weak topics on their own, or study the whole deck mixed before an interview.'],
    ['One concept per card', "Works cleanly with Anki's SM-2 and FSRS schedulers."],
  ];

  const body = `
<section class="page-head">
  <div class="wrap">
    <p class="meta mono">390+ cards &middot; ${subdecks.length} subdecks &middot; Free, with a Pro edition</p>
    <h1>101 Preparation: an Anki deck for full-stack .NET, React and Azure interviews</h1>
    <p class="lede">A spaced-repetition deck built from real full-stack interview loops, formatted to read well on a phone.</p>
    <div class="actions">
      <a class="btn" href="${ANKIWEB}"${ext}>Download free on AnkiWeb</a>
      <a class="btn-ghost" href="${GUMROAD}"${ext}>Get Pro for ₹99</a>
    </div>
  </div>
</section>

<section>
  <div class="wrap">
    <div class="anki-pro-banner">
      <div class="anki-pro-content">
        <p class="meta mono">Pro edition &middot; ₹99 one time</p>
        <h2>Behavioral questions and the card templates</h2>
        <p>Adds STAR-formatted project and behavioral interview questions, plus the mobile front and back HTML/CSS card templates used across the deck.</p>
      </div>
      <a class="btn" href="${GUMROAD}"${ext}>Get Pro on Gumroad</a>
    </div>
  </div>
</section>

<section>
  <div class="wrap">
    <div class="section-head">
      <h2>Made for review on a phone</h2>
      <p>Default Anki templates scroll sideways, clip text and show walls of copy. These cards don't.</p>
    </div>
    <div class="grid grid-3">
      ${features.map(([t, d]) => `<div class="card"><h3>${esc(t)}</h3><p class="muted">${esc(d)}</p></div>`).join('')}
    </div>
  </div>
</section>

<section>
  <div class="wrap">
    <div class="section-head">
      <h2>What's in the ${subdecks.length} subdecks</h2>
      <p>Coverage for mid-level and senior full-stack .NET, React and Azure interviews.</p>
    </div>
    <div class="grid grid-3">${subdeckCards}
    </div>
  </div>
</section>

<section>
  <div class="wrap">
    <div class="section-head">
      <h2>Import it</h2>
      <p>Works on Anki Desktop, AnkiDroid (Android) and AnkiMobile (iOS).</p>
    </div>
    <div class="grid grid-2">
      <div class="card">
        <ol class="steps">
          <li><strong>Download</strong> <code>101_Preparation.apkg</code> from <a href="${ANKIWEB}"${ext}>AnkiWeb</a> or <a href="${REPO}"${ext}>GitHub</a></li>
          <li><strong>Open</strong> Anki on desktop or mobile</li>
          <li><strong>Import</strong> with File &rarr; Import, or tap the file on mobile</li>
          <li><strong>Study</strong>: all ${subdecks.length} subdecks appear under 101 Preparation</li>
        </ol>
      </div>
      <div class="card">
        <h3>Open source</h3>
        <p class="muted">Spot an outdated detail or want a new scenario? Issues and pull requests are welcome.</p>
        <div class="actions">
          <a class="btn-ghost" href="${REPO}"${ext}>GitHub repository</a>
          <a class="btn-ghost" href="https://buymeacoffee.com/ramesh.dev"${ext}>Buy me a coffee</a>
        </div>
      </div>
    </div>
  </div>
</section>`;

  page('/anki/', {
    title: '101 Preparation: Full-Stack .NET + React + Azure Anki Deck',
    description: 'A mobile-optimized Anki flashcard deck with 390+ cards covering C#, ASP.NET Core, EF Core, SQL Server, Azure, React, and system design.',
    body,
  });

  // Old URL: redirect instead of publishing a duplicate page.
  write('101-prep/index.html', `<!doctype html><meta charset="utf-8"><title>Moved</title><link rel="canonical" href="${SITE}/anki/"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0; url=/anki/"><a href="/anki/">101 Preparation has moved</a>`);
}

// Blog
{
  const body = `
${pageHead('Blog', 'Write-ups on .NET, React, cloud migrations, spaced repetition and offline-first apps.')}
<section>
  <div class="wrap">
    ${posts.length ? `<ul class="post-list">${posts.map(postItem).join('')}</ul>` : '<p>Posts are coming soon.</p>'}
    <p class="meta rss"><a href="/feed.xml">Subscribe via RSS</a></p>
  </div>
</section>`;
  page('/blog/', {
    title: 'Blog',
    description: `Articles by ${site.name} on .NET, React, Azure, PWAs, and learning.`,
    body,
  });

  for (const p of posts) {
    const body = `
<section class="page-head">
  <div class="wrap">
    <div class="reading-wrap">
      <p class="crumbs"><a href="/blog/">Blog</a> / ${esc(p.title)}</p>
      <h1>${esc(p.title)}</h1>
      <p class="meta">
        <span>${fmtDate(p.date)}</span>
        <span>&middot;</span>
        <span>${p.minutes} min read</span>
        <span>&middot;</span>
        <span>by ${esc(site.name)}</span>
      </p>
      ${tagList(p.tags)}
    </div>
  </div>
</section>
<section>
  <div class="wrap">
    <div class="reading-wrap">
      <article class="prose">
${p.html}
      </article>
      <div class="actions post-end">
        <a class="btn-ghost" href="/blog/">&larr; Back to all posts</a>
        <a class="btn-ghost" href="mailto:${site.email}?subject=${encodeURIComponent('Re: ' + p.title)}">Reply by email</a>
      </div>
    </div>
  </div>
</section>`;

    page(
      `/blog/${p.slug}/`,
      {
        title: p.title,
        description: p.description,
        type: 'article',
        body,
        jsonld: {
          '@context': 'https://schema.org',
          '@type': 'BlogPosting',
          headline: p.title,
          description: p.description,
          datePublished: p.date,
          dateModified: p.date,
          mainEntityOfPage: `${SITE}/blog/${p.slug}/`,
          author: { '@type': 'Person', name: site.name, url: SITE },
        },
      },
      p.date
    );
  }
}

// Privacy
{
  const siteBody = `
<section class="page-head">
  <div class="wrap">
    <div class="reading-wrap">
      <h1>Privacy policy</h1>
      <p class="lede">Plain-language explanation of what this portfolio website does and does not do with your data.</p>
    </div>
  </div>
</section>
<section>
  <div class="wrap">
    <div class="reading-wrap">
      <div class="prose legal">
        <p class="meta">Last updated ${fmtDate(site.privacyUpdated)}</p>
        <h2>The short version</h2>
        <p>This website sets no cookies and runs no analytics or advertising scripts. There are no accounts or databases behind it.</p>
        <h2>Hosting &amp; technical logs</h2>
        <p>This site is hosted on GitHub Pages. Like any static host, GitHub may process standard server request logs (IP address, user agent, requested URL). I do not collect or store that data. See <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement" rel="noopener noreferrer" target="_blank">GitHub's privacy statement</a> for details.</p>
        <h2>Fonts &amp; preferences</h2>
        <p>Fonts (Bricolage Grotesque, Inter and JetBrains Mono) load from Google Fonts, so Google receives your IP address when you visit. Your light or dark theme choice is saved only in your browser's <code>localStorage</code>.</p>
        <h2>Direct email contact</h2>
        <p>If you contact me at <a href="mailto:${site.email}">${esc(site.email)}</a>, your address is used only to reply to your message and is never shared.</p>
        <h2>Application policies</h2>
        <p>Each shipped application publishes its own privacy policy:</p>
        <ul>${apps.map((a) => `<li><a href="/privacy/${a.slug}/">${esc(a.name)} privacy overview</a>${a.privacy.externalUrl ? ` (<a href="${a.privacy.externalUrl}" rel="noopener noreferrer" target="_blank">full policy</a>)` : ''}</li>`).join('')}</ul>
        <h2>Contact</h2>
        <p>Questions about privacy: <a href="mailto:${site.email}">${esc(site.email)}</a>.</p>
      </div>
    </div>
  </div>
</section>`;

  page('/privacy/', {
    title: 'Privacy policy',
    description: `Privacy policy for ${site.name}'s website and apps: no ad trackers, no cookies, clear local-first design.`,
    body: siteBody,
  }, site.privacyUpdated);

  for (const a of apps) {
    const p = a.privacy;
    const customFile = join(SRC, 'privacy', `${a.slug}.md`);
    let content;
    if (existsSync(customFile)) {
      content = markdown(readFileSync(customFile, 'utf8'));
    } else if (!p.collectsData) {
      content = `
<h2>The short version</h2>
<p>${esc(a.name)} does not collect, store on external servers, share, or monetize any personal data. It operates with zero user accounts, zero analytics trackers, and zero third-party advertising SDKs.</p>
<h2>Where your data lives</h2>
<p>Files, bookmarks, highlights, and study items remain stored exclusively ${esc(p.storage)}. Nothing is uploaded to a remote server.</p>
<h2>Network activity</h2>
<p>The application only accesses the network to download its app shell or check for Progressive Web App updates. None of your files or logs leave your device.</p>
<h2>Deleting your data</h2>
<p>Because everything stays locally on your device, clearing browser site storage or uninstalling immediately wipes all stored data.</p>
<h2>Contact</h2>
<p>Questions regarding this policy: <a href="mailto:${site.email}">${esc(site.email)}</a>.</p>`;
    } else {
      throw new Error(`App "${a.slug}" collects data: add src/privacy/${a.slug}.md with its policy`);
    }

    const body = `
<section class="page-head">
  <div class="wrap">
    <div class="reading-wrap">
      <p class="crumbs"><a href="/privacy/">Privacy</a> / ${esc(a.name)}</p>
      <h1>${esc(a.name)} privacy policy</h1>
    </div>
  </div>
</section>
<section>
  <div class="wrap">
    <div class="reading-wrap">
      <div class="prose legal">
        <p class="meta">Last updated ${fmtDate(p.lastUpdated)}</p>
        ${content}
      </div>
    </div>
  </div>
</section>`;

    page(`/privacy/${a.slug}/`, {
      title: `${a.name} privacy policy`,
      description: `Privacy policy for ${a.name}: how the application handles data.`,
      body,
    }, p.lastUpdated);
  }
}

// Contact
page('/contact/', {
  title: 'Contact',
  description: `Contact ${site.name} about software engineering roles, .NET/React/Azure work, ForgeOS, or Foliant.`,
  body: `
${pageHead('Contact', 'Email is the fastest way to reach me about roles, architecture work or app support.')}

<section>
  <div class="wrap">
    <div class="contact-grid">
      <div class="contact-card">
        <h2>Email</h2>
        <p class="mono">${esc(site.email)}</p>
        <div class="actions">
          <a class="btn" href="mailto:${site.email}">Send email</a>
          <button type="button" class="btn-ghost" data-copy="${site.email}">Copy address</button>
        </div>
      </div>
      <div class="contact-card">
        <h2>Elsewhere</h2>
        <ul class="link-list">
          <li><a href="${site.linkedin}" rel="noopener noreferrer" target="_blank">LinkedIn</a><span>Career history and certifications</span></li>
          <li><a href="${site.github}" rel="noopener noreferrer" target="_blank">GitHub</a><span>Open-source repositories</span></li>
          <li><a href="${site.googlePlay}" rel="noopener noreferrer" target="_blank">Google Play</a><span>ForgeOS releases</span></li>
        </ul>
      </div>
      <div class="contact-card">
        <h2>Based in</h2>
        <p>${esc(site.location)}</p>
        <p class="status"><span class="status-dot" aria-hidden="true"></span>Open to hybrid and remote roles</p>
        ${roleList()}
      </div>
    </div>
  </div>
</section>`,
});

// 404
write('404.html', layout({
  title: 'Page not found',
  description: 'This page does not exist.',
  path: '/404.html',
  noindex: true,
  body: `
${pageHead('Page not found', "That address doesn't lead anywhere. Try one of these instead.")}
<section>
  <div class="wrap">
    <div class="actions">
      <a class="btn" href="/">Home</a>
      <a class="btn-ghost" href="/apps/">Apps</a>
      <a class="btn-ghost" href="/projects/">Projects</a>
      <a class="btn-ghost" href="/blog/">Blog</a>
    </div>
  </div>
</section>`,
}));

/* ---------- feeds and static files ---------- */

write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${SITE}${u.path}</loc><lastmod>${u.lastmod}</lastmod></url>`).join('\n')}
</urlset>
`);

write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);

write('feed.xml', `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>${esc(site.name)}</title>
  <link>${SITE}/blog/</link>
  <description>Notes on .NET, React, Azure, building apps, and software engineering.</description>
  <language>en</language>
  <atom:link href="${SITE}/feed.xml" rel="self" type="application/rss+xml"/>
${posts
  .map(
    (p) => `  <item>
    <title>${esc(p.title)}</title>
    <link>${SITE}/blog/${p.slug}/</link>
    <guid>${SITE}/blog/${p.slug}/</guid>
    <pubDate>${new Date(p.date + 'T00:00:00Z').toUTCString()}</pubDate>
    <description>${esc(p.description)}</description>
  </item>`
  )
  .join('\n')}
</channel>
</rss>
`);

rmSync(join(OUT, 'assets'), { recursive: true, force: true });
cpSync(join(SRC, 'assets'), join(OUT, 'assets'), { recursive: true });
if (existsSync(join(SRC, 'static'))) cpSync(join(SRC, 'static'), OUT, { recursive: true });

console.log(`Built ${urls.length} pages and ${posts.length} posts into dist/`);
