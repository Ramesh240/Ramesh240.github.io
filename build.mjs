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
  'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,700;12..96,800&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap';

function layout({ title, description, path, body, type = 'website', jsonld, noindex = false }) {
  const url = SITE + path;
  const fullTitle = path === '/' ? title : `${title} | ${site.name}`;
  const ld = jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld)}</script>` : '';
  const navHtml = NAV.map(([label, href]) => {
    const current = href === '/' ? path === '/' : path.startsWith(href);
    return `<li><a href="${href}"${current ? ' aria-current="page"' : ''}>${label}</a></li>`;
  }).join('');
  const mobileNavHtml = NAV.map(([label, href]) => {
    const current = href === '/' ? path === '/' : path.startsWith(href);
    return `<li><a href="${href}"${current ? ' aria-current="page"' : ''}>${label}</a></li>`;
  }).join('');

  return `<!doctype html>
<html lang="en" class="no-js">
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
  document.documentElement.className = 'js';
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
    <nav aria-label="Main Navigation">
      <ul class="nav">${navHtml}</ul>
    </nav>
    <div class="header-controls">
      <button type="button" class="theme-btn" id="theme-toggle" aria-label="Toggle light or dark theme" title="Toggle theme">
        <svg class="icon-sun" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path stroke-linecap="round" d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41m14.14-14.14l-1.41 1.41"/></svg>
        <svg class="icon-moon" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"/></svg>
      </button>
      <button type="button" class="mobile-nav-toggle" id="mobile-nav-toggle" aria-label="Open mobile menu" aria-expanded="false" aria-controls="mobile-drawer">
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16"/></svg>
      </button>
    </div>
  </div>
</header>

<div class="mobile-drawer" id="mobile-drawer" aria-hidden="true">
  <div class="mobile-drawer-content">
    <ul class="mobile-nav-list">${mobileNavHtml}</ul>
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

function flipCard(p, id) {
  const links = (p.links || [])
    .map((l) => `<a class="btn-ghost" href="${l.href}"${linkAttrs(l.href)}>${esc(l.label)}</a>`)
    .join('');
  const previewTags = (p.stack || []).slice(0, 3);
  return `<article class="flip" data-flipped="false" tabindex="0" role="region" aria-label="${esc(p.name)} problem and solution card">
  <div class="flip-inner">
    <div class="face front">
      <div class="face-header">
        <span class="card-phase-badge badge-problem">The Challenge</span>
        <span class="flip-hint-badge">
          <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>
          <span>Click to flip</span>
        </span>
      </div>
      <h3>${esc(p.name)}</h3>
      <p class="card-problem-text">${esc(p.problem)}</p>
      ${previewTags.length ? `<div class="card-stack-preview">${tagList(previewTags)}</div>` : ''}
      <div class="face-actions">
        <span class="flip-cta-pill">
          <span>Inspect solution</span>
          <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3"/></svg>
        </span>
      </div>
    </div>
    <div class="face back" id="${id}">
      <div class="face-header">
        <span class="card-phase-badge badge-solution">Solution</span>
        <span class="flip-hint-badge solution-badge">Architecture</span>
      </div>
      <h3>${esc(p.name)}</h3>
      <p class="card-solution-text">${esc(p.solution)}</p>
      ${p.outcome ? `<div class="outcome-box">
        <div class="outcome-icon" aria-hidden="true"><svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg></div>
        <div class="outcome-details"><strong>Outcome</strong><span>${esc(p.outcome)}</span></div>
      </div>` : ''}
      <div>${tagList(p.stack)}</div>
      <div class="face-actions">
        ${links}
        <button type="button" class="btn-link flip-back-btn" data-flip aria-label="Flip back to challenge">
          <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18"/></svg>
          <span>Flip back</span>
        </button>
      </div>
    </div>
  </div>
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

function appActions(a, includeDetails = true) {
  const btns = [];
  if (a.links.android) {
    btns.push(`<a class="btn-play" href="${a.links.android}"${linkAttrs(a.links.android)}>${playStoreIcon}<span>Get on Google Play</span></a>`);
  }
  if (a.links.web) {
    btns.push(`<a class="${btns.length ? 'btn-ghost' : 'btn'}" href="${a.links.web}"${linkAttrs(a.links.web)}>Open Web App</a>`);
  }
  if (includeDetails) {
    btns.push(`<a class="btn-ghost" href="/apps/${a.slug}/">Explore app details</a>`);
  }
  if (a.links.github) {
    btns.push(`<a class="btn-ghost" href="${a.links.github}"${linkAttrs(a.links.github)}>GitHub</a>`);
  }
  return btns.join('');
}

function appCard(a, isFlagship) {
  return `<article class="app-showcase${isFlagship ? ' app-showcase-flagship' : ''}">
  <div class="app-showcase-grid">
    <div class="app-showcase-body">
      <div class="app-badges-row">
        <span class="status"><span class="status-dot" aria-hidden="true"></span><span>${esc(a.status)}</span></span>
        <span class="app-category-chip">${esc(a.category)}</span>
      </div>
      <h2>${esc(a.name)}</h2>
      <p class="app-tagline">${esc(a.tagline)}</p>
      ${a.packageId ? `<p class="app-package-id">${esc(a.packageId)}</p>` : ''}
      <p class="muted">${esc(a.summary)}</p>
      ${tagList(a.stack)}
      <div class="actions">
        ${appActions(a, true)}
      </div>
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
  const hero = projects[0];
  const selected = projects.filter((p) => p.slug !== hero.slug).slice(0, 4);
  const stackGlance = skills
    .slice(0, 6)
    .map(
      (g) => `<div class="glance-item"><h3>${esc(g.group)}</h3><p>${g.items.slice(0, 3).map((i) => esc(i.name)).join(', ')}</p></div>`
    )
    .join('');

  const metricItems = site.trackRecord
    .map(
      (m) => `<div class="metric-item">
        <div class="metric-figure">${esc(m.figure)}</div>
        <p class="metric-text">${esc(m.text)}</p>
      </div>`
    )
    .join('');

  const rolePills = (site.targetRoles || [])
    .map((r) => `<span class="role-pill">${esc(r)}</span>`)
    .join('');

  const body = `
<section class="hero">
  <div class="wrap">
    <div class="hero-copy">
      <div class="status-pill">
        <span class="status-dot" aria-hidden="true"></span>
        <span>${esc(site.availability)}</span>
      </div>
      <h1>Enterprise .NET, React &amp; Azure engineering — and apps built to last.</h1>
      <p class="lede">${esc(site.headline)} Currently building healthcare retail platforms at Cognizant in Bengaluru, and creator of ForgeOS on Google Play.</p>
      <div class="actions">
        <a class="btn-play" href="/apps/">Explore shipped apps</a>
        <a class="btn-ghost" href="/skills/">Skills &amp; experience</a>
        <button type="button" class="btn-ghost copy-email-btn" data-copy="${site.email}">
          <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M8 7v8a2 2 0 002 2h6M8 7V5a2 2 0 012-2h4.586a1 1 0 01.707.293l4.414 4.414a1 1 0 01.293.707V15a2 2 0 01-2 2h-2M8 7H6a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2v-2"/></svg>
          <span>Copy email</span>
        </button>
      </div>
      <div class="hero-socials">
        <a class="social-pill" href="${site.github}" rel="noopener noreferrer" target="_blank">GitHub</a>
        <a class="social-pill" href="${site.linkedin}" rel="noopener noreferrer" target="_blank">LinkedIn</a>
        <a class="social-pill" href="${site.googlePlay}" rel="noopener noreferrer" target="_blank">ForgeOS on Google Play</a>
        <a class="social-pill" href="mailto:${site.email}">Email</a>
      </div>
    </div>
    <div class="hero-card">
      ${flipCard(hero, 'hero-flip')}
      <p class="hero-hint">Click the card or press Enter to inspect the engineering solution</p>
    </div>
  </div>
</section>

<section class="ledger-section">
  <div class="wrap">
    <div class="metrics-ledger">
      ${metricItems}
    </div>
  </div>
</section>

<section style="padding-top: 0;">
  <div class="wrap">
    <div class="section-top-row">
      <div class="section-head">
        <h2>Shipped apps</h2>
        <p>Focused Android and offline-first web tools designed and maintained end to end.</p>
      </div>
      <a class="btn-link" href="/apps/">View all apps &rarr;</a>
    </div>
    <div class="app-showcase-stack">
      ${apps.map((a, i) => appCard(a, i === 0)).join('\n')}
    </div>
  </div>
</section>

<section>
  <div class="wrap">
    <div class="section-top-row">
      <div class="section-head">
        <h2>Selected work &amp; architecture</h2>
        <p>From Cognizant healthcare retail delivery to GenAI triage tools and developer education.</p>
      </div>
      <a class="btn-link" href="/projects/">All projects &rarr;</a>
    </div>
    <div class="grid grid-2">
      ${selected.map((p, i) => flipCard(p, `home-flip-${i}`)).join('\n')}
    </div>
  </div>
</section>

<section>
  <div class="wrap">
    <div class="section-top-row">
      <div class="section-head">
        <h2>Core technologies</h2>
        <p>Production stack across enterprise backends, cloud infrastructure, and local-first clients.</p>
      </div>
      <a class="btn-link" href="/skills/">Detailed skills &amp; resume &rarr;</a>
    </div>
    <div class="glance">${stackGlance}</div>
  </div>
</section>

${posts.length ? `<section>
  <div class="wrap">
    <div class="section-top-row">
      <div class="section-head">
        <h2>Articles &amp; engineering notes</h2>
        <p>Write-ups on .NET cloud migrations, spaced repetition, and offline-first web engineering.</p>
      </div>
      <a class="btn-link" href="/blog/">All posts &rarr;</a>
    </div>
    <ul class="post-list">${posts.slice(0, 3).map(postItem).join('')}</ul>
  </div>
</section>` : ''}

<section>
  <div class="wrap">
    <div class="card" style="border-left: 4px solid var(--accent);">
      <h2>Hiring, or collaborating on an engineering team?</h2>
      <p class="muted">${esc(site.availability)}. Open to opportunities across these areas:</p>
      ${rolePills ? `<div class="role-pills">${rolePills}</div>` : ''}
      <div class="actions">
        <a class="btn-play" href="mailto:${site.email}">Email me directly</a>
        <button type="button" class="btn-ghost copy-email-btn" data-copy="${site.email}">Copy email address</button>
        <a class="btn-ghost" href="${site.linkedin}" rel="noopener noreferrer" target="_blank">Connect on LinkedIn</a>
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
  const record = site.trackRecord
    .map((r) => `<div class="metric-item"><div class="metric-figure">${esc(r.figure)}</div><p class="metric-text">${esc(r.text)}</p></div>`)
    .join('');

  function mapCategory(groupName) {
    const g = groupName.toLowerCase();
    if (g.includes('backend') || g.includes('api')) return 'backend';
    if (g.includes('frontend')) return 'frontend';
    if (g.includes('cloud') || g.includes('devops')) return 'cloud';
    if (g.includes('database')) return 'databases';
    if (g.includes('security') || g.includes('identity')) return 'security';
    if (g.includes('delivery') || g.includes('practice')) return 'delivery';
    if (g.includes('ai') || g.includes('generative')) return 'ai';
    return 'other';
  }

  const groups = skills
    .map(
      (g) => `<div class="skill-group" data-category="${mapCategory(g.group)}">
        <h3>${esc(g.group)}</h3>
        <ul class="skills">${g.items
          .map((i) => `<li><strong>${esc(i.name)}</strong><span>${esc(i.context)}</span></li>`)
          .join('')}</ul>
      </div>`
    )
    .join('');

  const exp = site.experience
    .map(
      (e) => `<li>
  <h3>${esc(e.role)} &middot; ${esc(e.where)}</h3>
  <p class="when">${esc(e.when)} &middot; ${esc(e.place)}</p>
  <ul>${e.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
</li>`
    )
    .join('');

  const initiatives = site.initiatives
    .map((i) => `<div class="card"><h3>${esc(i.name)}</h3><p class="muted" style="margin-bottom:0;">${esc(i.text)}</p></div>`)
    .join('');

  const certs = site.certifications
    .map((c) => `<li><strong>${esc(c.name)}</strong><span>${esc(c.by)}${c.when ? ' &middot; ' + esc(c.when) : ''}</span></li>`)
    .join('');

  const rolePills = (site.targetRoles || [])
    .map((r) => `<span class="role-pill">${esc(r)}</span>`)
    .join('');

  const body = `
${pageHead('Skills & experience', `${site.role} at Cognizant with 4+ years of enterprise delivery. ${site.availability}.`)}

<section>
  <div class="wrap">
    <div class="section-head">
      <h2>Track record at a glance</h2>
      <p>Measurable outcomes across Cognizant healthcare retail modules, database upgrades, and production migrations.</p>
    </div>
    <div class="metrics-ledger">${record}</div>
    ${rolePills ? `<div style="margin-top: 1.5rem;"><strong style="font-size: 0.92rem; color: var(--text-muted);">Open to roles in:</strong><div class="role-pills">${rolePills}</div></div>` : ''}
    <div class="actions no-print">
      <a class="btn-play" href="mailto:${site.email}?subject=${encodeURIComponent('Resume request')}">Request resume by email</a>
      <a class="btn-ghost" href="${site.linkedin}" rel="noopener noreferrer" target="_blank">LinkedIn profile</a>
    </div>
  </div>
</section>

<section>
  <div class="wrap">
    <div class="section-head">
      <h2>Technical competencies</h2>
      <p>Filter by engineering domain. Every skill reflects shipped production work or verified project delivery.</p>
    </div>
    <div class="skills-filter-bar no-print">
      <button type="button" class="filter-tab active" data-skill-filter="all" aria-pressed="true">All Skills</button>
      <button type="button" class="filter-tab" data-skill-filter="backend" aria-pressed="false">Backend &amp; APIs</button>
      <button type="button" class="filter-tab" data-skill-filter="frontend" aria-pressed="false">Frontend</button>
      <button type="button" class="filter-tab" data-skill-filter="cloud" aria-pressed="false">Cloud &amp; DevOps</button>
      <button type="button" class="filter-tab" data-skill-filter="databases" aria-pressed="false">Databases</button>
      <button type="button" class="filter-tab" data-skill-filter="security" aria-pressed="false">Security &amp; Identity</button>
      <button type="button" class="filter-tab" data-skill-filter="delivery" aria-pressed="false">Delivery &amp; SRE</button>
      <button type="button" class="filter-tab" data-skill-filter="ai" aria-pressed="false">Generative AI</button>
    </div>
    <div class="skill-grid">${groups}</div>
  </div>
</section>

<section>
  <div class="wrap">
    <div class="section-head">
      <h2>Career timeline</h2>
      <p>4 years 10 months across full-stack development, cloud migrations, and production ownership at Cognizant.</p>
    </div>
    <ol class="timeline">${exp}</ol>
  </div>
</section>

<section>
  <div class="wrap">
    <div class="section-head">
      <h2>Engineering initiatives</h2>
      <p>Internal automation tools, GenAI workflows, and Azure architecture studies.</p>
    </div>
    <div class="grid grid-3">${initiatives}</div>
  </div>
</section>

<section>
  <div class="wrap grid grid-2">
    <div class="card">
      <h2>Education</h2>
      <p><strong>${esc(site.education.degree)}</strong><br>${esc(site.education.school)}<br><span class="muted">${esc(site.education.when)}</span></p>
      <p class="muted" style="margin-bottom:0;">${esc(site.education.foundations)}</p>
    </div>
    <div class="card">
      <h2>Certifications &amp; training</h2>
      <ul class="cert-list">${certs}</ul>
    </div>
  </div>
</section>

<section class="no-print" style="padding-top: 0;">
  <div class="wrap"><p class="muted" style="font-size: 0.92rem;">Tip: use your browser's Print command (<kbd>Ctrl+P</kbd> or <kbd>Cmd+P</kbd>) on this page to save a clean PDF resume.</p></div>
</section>`;

  page('/skills/', {
    title: 'Skills & experience',
    description: `Skills and experience of ${site.name} at Cognizant: ASP.NET Core, C#, React, SQL Server, Oracle 19c, Azure, and Generative AI.`,
    body,
  });
}

// Apps
{
  const body = `
${pageHead('Apps', 'Shipped Android and offline-first web applications designed, engineered, and maintained end to end.')}
<section>
  <div class="wrap">
    <div class="app-showcase-stack">
      ${apps.map((a, i) => appCard(a, i === 0)).join('\n')}
    </div>
  </div>
</section>`;
  page('/apps/', {
    title: 'Apps',
    description: `Shipped apps by ${site.name}: ForgeOS: Habit & Focus Timer on Google Play and Web, plus Foliant offline-first PDF reader.`,
    body,
  });

  for (const a of apps) {
    const open = [];
    if (a.links.android) {
      open.push(`<a class="btn-play" href="${a.links.android}"${linkAttrs(a.links.android)}>${playStoreIcon}<span>Get on Google Play</span></a>`);
    }
    if (a.links.web) {
      open.push(`<a class="${open.length ? 'btn-ghost' : 'btn'}" href="${a.links.web}"${linkAttrs(a.links.web)}>Open Web App</a>`);
    }
    if (a.links.github) {
      open.push(`<a class="btn-ghost" href="${a.links.github}"${linkAttrs(a.links.github)}>View source on GitHub</a>`);
    }
    open.push(`<a class="btn-ghost" href="mailto:${site.email}?subject=${encodeURIComponent(a.name + ' support')}">Email support</a>`);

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
        <div class="app-badges-row">
          <span class="status"><span class="status-dot" aria-hidden="true"></span><span>${esc(a.status)}</span></span>
          <span class="app-category-chip">${esc(a.category)}</span>
        </div>
        <h1>${esc(a.playTitle || a.name)}</h1>
        <p class="lede" style="margin-bottom: 0.65rem;">${esc(a.tagline)}</p>
        ${a.packageId ? `<p class="app-package-id">Package ID: ${esc(a.packageId)}</p>` : ''}
        <div class="actions">${open.join('')}</div>
      </div>
      ${appArt(a.slug)}
    </div>
  </div>
</section>

<section>
  <div class="wrap">
    <div class="section-head">
      <h2>Key capabilities</h2>
      <p>${esc(a.summary)}</p>
    </div>
    <div class="grid grid-3">
      ${a.features.map((f) => `<div class="card"><h3>${esc(f.name)}</h3><p class="muted" style="margin-bottom:0;">${esc(f.text)}</p></div>`).join('')}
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
      <h2>Privacy &amp; data storage</h2>
      <p class="muted">${privacySummary}</p>
      <div class="actions">
        <a class="btn-link" href="/privacy/${a.slug}/">Read privacy overview &rarr;</a>
        ${a.privacy.externalUrl ? `<a class="btn-link" href="${a.privacy.externalUrl}"${linkAttrs(a.privacy.externalUrl)}>Live privacy policy &nearr;</a>` : ''}
      </div>
    </div>
  </div>
</section>

<section style="padding-top: 0;">
  <div class="wrap">
    <div class="card" style="border-left: 4px solid var(--accent);">
      <h2>Feedback &amp; support</h2>
      <p class="muted" style="margin-bottom:0;">Encountered a bug or have a feature request? Email <a href="mailto:${site.email}?subject=${encodeURIComponent(a.name + ' feedback')}">${esc(site.email)}</a>${a.links.github ? ` or open an issue on <a href="${a.links.github}"${linkAttrs(a.links.github)}>GitHub</a>` : ''}.</p>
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
${pageHead('Projects & architecture', 'Every card starts with the production or user challenge. Click or press Enter to flip and inspect the solution.')}
<section>
  <div class="wrap">
    <div class="grid grid-2">
      ${projects.map((p, i) => flipCard(p, `project-flip-${i}`)).join('\n')}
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
      <div class="subdeck-meta">
        <span class="subdeck-code">[${esc(s.code)}]</span>
        <span class="subdeck-label">Subdeck</span>
      </div>
      <h3>${esc(s.name)}</h3>
      <p>${esc(s.desc)}</p>
    </div>
  `).join('');

  const body = `
<section class="page-head">
  <div class="wrap">
    <div class="status-pill">
      <span class="status-dot" aria-hidden="true"></span>
      <span>390+ Cards &middot; Mobile-Optimized &middot; Free &amp; Pro Available</span>
    </div>
    <h1>101 Preparation: Full-Stack .NET, React &amp; Azure Anki Deck</h1>
    <p class="lede">A mobile-friendly spaced-repetition Anki deck refined from real full-stack engineering interview loops and formatted for crisp, scannable review on your phone.</p>
    
    <div class="actions">
      <a class="btn-warm" href="https://esh246.gumroad.com/l/101prep-pro" rel="noopener noreferrer" target="_blank">Get Pro Edition (₹99 on Gumroad)</a>
      <a class="btn-play" href="https://ankiweb.net/shared/info/101042386" rel="noopener noreferrer" target="_blank">Download Free on AnkiWeb</a>
      <a class="btn-ghost" href="https://github.com/Ramesh240/101-preparation-anki-deck" rel="noopener noreferrer" target="_blank">GitHub Repository</a>
      <a class="btn-ghost" href="https://buymeacoffee.com/ramesh.dev" rel="noopener noreferrer" target="_blank">Buy Me a Coffee</a>
    </div>
  </div>
</section>

<section style="padding-bottom: 1rem;">
  <div class="wrap">
    <div class="anki-pro-banner">
      <div class="anki-pro-content">
        <span class="anki-pro-eyebrow">Pro Edition &middot; ₹99 One-Time</span>
        <h2>101 Preparation Pro (Behavioral + Card Templates)</h2>
        <p>Includes <strong>STAR-formatted project &amp; behavioral interview questions</strong> alongside the <strong>mobile Front &amp; Back HTML/CSS card templates</strong> used across the deck.</p>
      </div>
      <div>
        <a class="btn-warm" href="https://esh246.gumroad.com/l/101prep-pro" rel="noopener noreferrer" target="_blank">Get Pro for ₹99 &rarr;</a>
      </div>
    </div>
  </div>
</section>

<section>
  <div class="wrap">
    <div class="section-head">
      <h2>Engineered for mobile review</h2>
      <p>Built to solve horizontal scrolling, clipped text, and dense walls of copy on default Anki templates.</p>
    </div>
    <div class="grid grid-3">
      <div class="card">
        <h3>Mobile-first layout</h3>
        <p class="muted" style="margin-bottom:0;">Centered prompt with a topic tag and comfortably scrollable answers so long notes never clip on small screens.</p>
      </div>
      <div class="card">
        <h3>Adaptive dark mode</h3>
        <p class="muted" style="margin-bottom:0;">Automatically respects Anki night mode colors with clean text contrast for evening or commute review.</p>
      </div>
      <div class="card">
        <h3>Readable code blocks</h3>
        <p class="muted" style="margin-bottom:0;">C#, SQL, and TypeScript snippets wrap cleanly instead of forcing sideways scrolling.</p>
      </div>
      <div class="card">
        <h3>Interview-ready scripts</h3>
        <p class="muted" style="margin-bottom:0;">Each card pairs a tight technical definition and code snippet with a 1-line summary you can say out loud.</p>
      </div>
      <div class="card">
        <h3>${subdecks.length} modular subdecks</h3>
        <p class="muted" style="margin-bottom:0;">Drill weak topics individually or study the root deck mixed together before interviews.</p>
      </div>
      <div class="card">
        <h3>Spaced repetition native</h3>
        <p class="muted" style="margin-bottom:0;">One clear concept per card to work cleanly with Anki's SM-2 and FSRS scheduling algorithms.</p>
      </div>
    </div>
  </div>
</section>

<section>
  <div class="wrap">
    <div class="section-head">
      <h2>Subdeck breakdown (390+ Cards)</h2>
      <p>Structured coverage for mid-level and senior full-stack .NET, React, and Azure interviews.</p>
    </div>
    <div class="grid grid-3">
      ${subdeckCards}
    </div>
  </div>
</section>

<section>
  <div class="wrap">
    <div class="section-head">
      <h2>Import in 30 seconds</h2>
      <p>Works on Anki Desktop, AnkiDroid (Android), and AnkiMobile (iOS).</p>
    </div>
    <div class="grid grid-2">
      <div class="card">
        <ol style="margin: 0; padding-left: 1.25rem; line-height: 1.8; color: var(--text-muted);">
          <li><strong style="color: var(--text-main);">Download:</strong> Grab <code>101_Preparation.apkg</code> from <a href="https://ankiweb.net/shared/info/101042386" rel="noopener noreferrer" target="_blank">AnkiWeb</a> or <a href="https://github.com/Ramesh240/101-preparation-anki-deck" rel="noopener noreferrer" target="_blank">GitHub</a>.</li>
          <li><strong style="color: var(--text-main);">Open Anki:</strong> Launch Anki on Desktop or mobile.</li>
          <li><strong style="color: var(--text-main);">Import:</strong> Select <em>File &rarr; Import</em> (or tap the file directly on mobile).</li>
          <li><strong style="color: var(--text-main);">Study:</strong> All ${subdecks.length} subdecks appear automatically under <em>101 Preparation</em>.</li>
        </ol>
      </div>
      <div class="card" style="display: flex; flex-direction: column; justify-content: center; gap: 0.85rem;">
        <h3 style="margin-bottom:0;">Open source &amp; actively maintained</h3>
        <p class="muted" style="margin: 0;">Spot an outdated detail or want to suggest a new scenario? Pull requests and issues are welcome on GitHub.</p>
        <div class="actions" style="margin-top: 0.25rem;">
          <a class="btn-ghost" href="https://github.com/Ramesh240/101-preparation-anki-deck" rel="noopener noreferrer" target="_blank">GitHub Repository</a>
          <a class="btn-ghost" href="https://buymeacoffee.com/ramesh.dev" rel="noopener noreferrer" target="_blank">Buy Me a Coffee</a>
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

  page('/101-prep/', {
    title: '101 Preparation: Full-Stack .NET + React + Azure Anki Deck',
    description: 'A mobile-optimized Anki flashcard deck with 390+ cards covering C#, ASP.NET Core, EF Core, SQL Server, Azure, React, and system design.',
    body,
  });
}

// Blog
{
  const body = `
${pageHead('Blog', 'Engineering write-ups on .NET, React, cloud migrations, spaced repetition, and offline-first applications.')}
<section>
  <div class="wrap">
    ${posts.length ? `<ul class="post-list">${posts.map(postItem).join('')}</ul>` : '<p>Posts are coming soon.</p>'}
    <p class="meta" style="margin-top: 2rem;"><a href="/feed.xml">Subscribe via RSS</a></p>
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
      <div class="actions" style="margin-top: 2.75rem;">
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
        <p class="meta">Last updated ${fmtDate(BUILD_DATE)}</p>
        <h2>The short version</h2>
        <p>This website uses zero cookies, zero tracking analytics, and zero third-party advertising scripts. There are no accounts or server-side databases behind it.</p>
        <h2>Hosting &amp; technical logs</h2>
        <p>This site is hosted on GitHub Pages. Like any static host, GitHub may process standard server request logs (IP address, user agent, requested URL). I do not collect or store that data. See <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement" rel="noopener noreferrer" target="_blank">GitHub's privacy statement</a> for details.</p>
        <h2>Fonts &amp; preferences</h2>
        <p>Typography (Bricolage Grotesque, Inter, and JetBrains Mono) loads from Google Fonts, and your Light/Dark theme selection is saved strictly in your browser's <code>localStorage</code>.</p>
        <h2>Direct email contact</h2>
        <p>If you contact me at <a href="mailto:${site.email}">${esc(site.email)}</a>, your address is used only to reply to your message and is never shared.</p>
        <h2>Application policies</h2>
        <p>Each shipped application publishes its own privacy policy:</p>
        <ul>${apps.map((a) => `<li><a href="/privacy/${a.slug}/">${esc(a.name)} Privacy Overview</a>${a.privacy.externalUrl ? ` (<a href="${a.privacy.externalUrl}" rel="noopener noreferrer" target="_blank">live canonical policy</a>)` : ''}</li>`).join('')}</ul>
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
  }, BUILD_DATE);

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
${pageHead('Get in touch', `${site.availability}. Reach out by email or LinkedIn for engineering roles, architecture discussions, or app support.`)}

<section>
  <div class="wrap">
    <div class="contact-grid">
      <div class="contact-card">
        <h3>Email</h3>
        <p class="muted">Fastest channel for roles, consulting, and app support.</p>
        <div class="actions" style="margin-top: 0.5rem;">
          <a class="btn-play" href="mailto:${site.email}">Send email</a>
          <button type="button" class="btn-ghost copy-email-btn" data-copy="${site.email}">Copy address</button>
        </div>
      </div>

      <div class="contact-card">
        <h3>LinkedIn</h3>
        <p class="muted">Career timeline, certifications, and recommendations.</p>
        <div class="actions" style="margin-top: 0.5rem;">
          <a class="btn-ghost" href="${site.linkedin}" rel="noopener noreferrer" target="_blank">Connect on LinkedIn</a>
        </div>
      </div>

      <div class="contact-card">
        <h3>GitHub &amp; Google Play</h3>
        <p class="muted">Open-source repositories and published Android releases.</p>
        <div class="actions" style="margin-top: 0.5rem;">
          <a class="btn-ghost" href="${site.github}" rel="noopener noreferrer" target="_blank">GitHub profile</a>
          <a class="btn-ghost" href="${site.googlePlay}" rel="noopener noreferrer" target="_blank">ForgeOS on Play</a>
        </div>
      </div>

      <div class="contact-card">
        <h3>Location &amp; roles</h3>
        <p class="muted">${esc(site.location)}</p>
        <div class="status" style="margin-top: 0.35rem; margin-bottom: 0;">
          <span class="status-dot" aria-hidden="true"></span>
          <span>${esc(site.availability)}</span>
        </div>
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
${pageHead('Page not found', 'That address does not lead anywhere. Try one of these destinations instead.')}
<section>
  <div class="wrap">
    <div class="actions">
      <a class="btn-play" href="/">Home</a>
      <a class="btn-ghost" href="/apps/">Apps</a>
      <a class="btn-ghost" href="/projects/">Projects</a>
      <a class="btn-ghost" href="/skills/">Skills</a>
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
