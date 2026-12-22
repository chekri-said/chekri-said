import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const dir = new URL('.', import.meta.url), root = new URL('..', dir), cards = new URL('cards/', dir);
const cfg = JSON.parse(await readFile(new URL('config.json', dir)));
const optional = async n => { try { return await import(n); } catch { console.warn(`! ${n} not installed, using fallback`); return null; } };
const sharp = (await optional('sharp'))?.default;
const icons = await optional('simple-icons');
const subset = (await optional('subset-font'))?.default;
let font = null;
try { font = await readFile(new URL('node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff2', root)); } catch { console.warn('! JetBrains Mono not installed, using system monospace'); }

/* colours: change THEMES to change the accent */
const THEMES = {
  light: { card: '#FBF3EC', border: '#EAD3CC', text: '#1E0B0C', sub: '#7A5E5A', sq: ['#F1E2DD', '#F7C6BF', '#F08A80', '#E1141A', '#9A0B10'] },
  dark: { card: '#140A0B', border: '#2E1A1C', text: '#FBF3EC', sub: '#A98F8B', sq: ['#24100F', '#5A0D12', '#9A1218', '#E1141A', '#FF5A5E'] },
};
const T = 12;
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* data */
let data, sample = false;
try { data = JSON.parse(await readFile(new URL('data/github.json', dir))); }
catch {
  sample = true; let s = 7; const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const days = Array.from({ length: 365 }, (_, i) => {
    const level = i > 300 && i < 313 ? 2 : rnd() < .55 ? 0 : 1 + Math.floor(rnd() * 4);
    return { date: new Date(Date.now() - (364 - i) * 864e5).toISOString().slice(0, 10), count: level * 2, level };
  });
  data = { commits: 240, prs: 18, issues: 7, stars: 5, repos: 12, followers: 9, days, total: days.reduce((a, d) => a + d.count, 0),
    languages: [['JavaScript', '#f1e05a', 40], ['PHP', '#4F5D95', 28], ['CSS', '#663399', 17], ['HTML', '#e34c26', 10], ['Python', '#3572A5', 5]].map(([name, color, size]) => ({ name, color, size })) };
}

/* drawing helpers */
const rect = (x, y, s, fill, extra = '', h = s) => `<rect x="${x}" y="${y}" width="${s}" height="${h}" rx="${Math.min(s, h) * .18}" fill="${fill}" ${extra}/>`;
const delay = d => `style="animation-delay:${(d - T).toFixed(2)}s"`;
const pop = d => `class="p" ${delay(d)}`;
const text = (x, y, str, size, fill, extra = '') => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" ${extra}>${esc(str)}</text>`;
const g = (d, body, cls = 'p') => `<g class="${cls}" ${delay(d)}>${body}</g>`;

const CSS = `text{font-family:JB,ui-monospace,Consolas,monospace}
.p,.f,.d,.l{transform-box:fill-box;transform-origin:center}
.p{animation:p ${T}s infinite both}.f{animation:f ${T}s infinite both}.d{animation:d ${T}s infinite both}.l{animation:l ${T}s infinite both}
.draw{stroke-dasharray:1;animation:draw ${T}s infinite both}
@keyframes p{0%{opacity:0;transform:scale(.2)}4%{opacity:1;transform:scale(1.12)}6%,90%{opacity:1;transform:scale(1)}95%,100%{opacity:0;transform:scale(.2)}}
@keyframes f{0%{opacity:0;transform:scaleX(0)}6%,90%{opacity:1;transform:scaleX(1)}95%,100%{opacity:0;transform:scaleX(0)}}
@keyframes d{0%{opacity:0;transform:translateY(-60px)}6%,90%{opacity:1;transform:translateY(0)}95%,100%{opacity:0;transform:translateY(0)}}
@keyframes l{0%,100%{opacity:0}3%,88%{opacity:1}93%{opacity:0}}
@keyframes draw{0%{stroke-dashoffset:1}25%,90%{stroke-dashoffset:0}96%,100%{stroke-dashoffset:1}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}.sweep{display:none}}`;

async function card(name, w, h, c, body) {
  let face = '';
  if (font && subset) {
    const used = [...body.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(m => m[1]).join('').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    const b = await subset(font, used || ' ', { targetFormat: 'woff2' });
    face = `@font-face{font-family:JB;src:url(data:font/woff2;base64,${b.toString('base64')}) format('woff2')}`;
  }
  return writeFile(new URL(`${name}.svg`, cards), `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><style>${face}${CSS}</style><rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="18" fill="${c.card}" stroke="${c.border}" stroke-width="2"/>${body}</svg>`);
}
const sampleTag = (w, c) => sample ? text(w - 24, 34, 'Sample data', 15, c.sub, 'text-anchor="end"') : '';

/* photo: 40x40, each cell is null (background) or brightness 0..1 */
async function portrait() {
  if (sharp) try {
    const { data: px, info } = await sharp(await readFile(new URL(cfg.photo, dir))).rotate().resize(40, 40, { fit: 'cover', position: sharp.strategy.attention }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
    const at = i => [...px.subarray(i * info.channels, i * info.channels + 3)];
    const corners = [at(0), at(39)], lum = p => .299 * p[0] + .587 * p[1] + .114 * p[2];
    const cells = Array.from({ length: 1600 }, (_, i) => corners.some(k => Math.hypot(...at(i).map((v, j) => v - k[j])) < 42) ? null : lum(at(i)));
    const vals = cells.filter(v => v !== null), min = Math.min(...vals), max = Math.max(...vals);
    return cells.map(v => v === null ? null : (v - min) / (max - min || 1));
  } catch (e) { console.warn(`! photo profile/${cfg.photo} not readable, using placeholder`); }
  return Array.from({ length: 1600 }, (_, i) => { const x = i % 40, y = Math.floor(i / 40);
    return Math.hypot(x - 19.5, y - 15) < 9 ? .75 : ((x - 19.5) / 17) ** 2 + ((y - 42) / 15) ** 2 < 1 ? .45 : null; });
}
const mix = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.substr(i, 2), 16) * (1 - t) + parseInt(b.substr(i, 2), 16) * t).toString(16).padStart(2, '0')).join('');

const GLYPHS = { A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 11110 10001 10001 10001 11110', C: '01111 10000 10000 10000 10000 10000 01111', D: '11110 10001 10001 10001 10001 10001 11110', E: '11111 10000 11110 10000 10000 10000 11111', F: '11111 10000 11110 10000 10000 10000 10000', G: '01111 10000 10000 10111 10001 10001 01111', H: '10001 10001 11111 10001 10001 10001 10001', I: '11111 00100 00100 00100 00100 00100 11111', J: '00111 00010 00010 00010 00010 10010 01100', K: '10001 10010 11100 10010 10001 10001 10001', L: '10000 10000 10000 10000 10000 10000 11111', M: '10001 11011 10101 10001 10001 10001 10001', N: '10001 11001 10101 10011 10001 10001 10001', O: '01110 10001 10001 10001 10001 10001 01110', P: '11110 10001 10001 11110 10000 10000 10000', Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001', S: '01111 10000 01110 00001 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100', U: '10001 10001 10001 10001 10001 10001 01110', V: '10001 10001 10001 10001 10001 01010 00100', W: '10001 10001 10001 10101 10101 11011 10001', X: '10001 01010 00100 00100 00100 01010 10001', Y: '10001 01010 00100 00100 00100 00100 00100', Z: '11111 00010 00100 01000 10000 10000 11111' };

async function header(mode, c, face) {
  let b = '';
  face.forEach((v, i) => { const x = i % 40, y = Math.floor(i / 40);
    let fill = c.sq[0];
    if (v !== null) { const t = mode === 'light' ? 1 - v : v; const ramp = [c.sq[1], mix(c.sq[1], c.sq[2], .5), c.sq[2], mix(c.sq[2], c.sq[3], .5), c.sq[3], mix(c.sq[3], c.sq[4], .5), c.sq[4]]; fill = ramp[Math.min(6, Math.floor(t * 7))]; }
    b += rect(30 + x * 9, 30 + y * 9, 8, fill, pop((x + y) * .025)); });
  const letters = [...cfg.name.toUpperCase().slice(0, 8)], cols = letters.length * 6 - 1;
  const cell = Math.min(34, Math.floor(790 / (cols + 2))), x0 = 440, y0 = 50;
  let s = 3;
  for (let x = 0; x < cols + 2; x++) for (let y = 0; y < 9; y++) { s = (s * 75) % 65537; b += rect(x0 + x * cell, y0 + y * cell, cell - 4, c.sq[s % 7 < 3 ? 1 : 0], 'opacity=".55"'); }
  letters.forEach((ch, n) => (GLYPHS[ch] ?? '').split(' ').forEach((row, y) => [...row].forEach((bit, x) => {
    if (bit !== '1') return; const col = n * 6 + x + 1, px = x0 + col * cell, py = y0 + (y + 1) * cell;
    b += rect(px, py, cell - 4, c.sq[3], pop(1 + col * .08)) + `<g class="sweep">${rect(px, py, cell - 4, c.sq[4], `opacity="0" class="s" style="animation-delay:${(col * .05 + 4 - T).toFixed(2)}s"`)}</g>`;
  })));
  b += `<style>.s{animation:s ${T}s infinite both}@keyframes s{0%{opacity:0}3%{opacity:.8}8%,100%{opacity:0}}</style>`;
  b += text(x0, 365, cfg.role, 30, c.text) + text(x0, 398, cfg.location, 21, c.sub);
  await card(`header-${mode}`, 1280, 420, c, b);
}

async function about(mode, c) {
  const n = cfg.about.length, h = 110 + n * 56;
  let b = text(40, 46, 'git log --graph', 20, c.sub) + `<path class="draw" pathLength="1" d="M51 88V${88 + (n - 1) * 56}" stroke="${c.sq[2]}" stroke-width="4" fill="none"/>`;
  cfg.about.forEach((a, i) => { const y = 88 + i * 56, hash = createHash('sha1').update(a.message).digest('hex').slice(0, 7);
    b += g(.3 + i * .6, rect(42, y - 9, 18, c.sq[3]) + text(84, y + 6, hash, 19, c.sq[3]) + text(186, y + 6, (i ? '' : '(HEAD -> main) ') + a.message, 21, c.text) + text(1240, y + 6, a.date, 18, c.sub, 'text-anchor="end"')); });
  await card(`about-${mode}`, 1280, h, c, b);
}

function icon(name, x, y, size, fill) {
  const key = 'si' + name.toLowerCase().replace(/\./g, 'dot').replace(/[^a-z0-9]/g, '').replace(/^./, m => m.toUpperCase());
  if (icons?.[key]) return `<path transform="translate(${x} ${y}) scale(${size / 24})" d="${icons[key].path}" fill="${fill}"/>`;
  const line = { email: 'M3 5h18v14H3zM3 6l9 7 9-7', linkedin: 'M4 4h16v16H4zM8 10v6M8 7v.5M12 16v-6M12 13c0-4 5-4 5 0v3' }[name.toLowerCase()] ?? 'M8 6l-6 6 6 6M16 6l6 6-6 6';
  return `<path transform="translate(${x} ${y}) scale(${size / 24})" d="${line}" fill="none" stroke="${fill}" stroke-width="2"/>`;
}

async function stack(mode, c) {
  const list = cfg.stack.slice(0, 16), h = 30 + Math.ceil(list.length / 8) * 160;
  const b = list.map((t, i) => { const x = 28 + (i % 8) * 154, y = 22 + Math.floor(i / 8) * 160;
    return g(i * .15, rect(x, y, 144, c.sq[0]) + icon(t, x + 48, y + 30, 48, c.sq[3]) + text(x + 72, y + 120, t, 17, c.text, 'text-anchor="middle"'), 'f'); }).join('');
  await card(`stack-${mode}`, 1280, h, c, b);
}

async function stats(mode, c) {
  const items = [['Commits', data.commits], ['PRs', data.prs], ['Issues', data.issues], ['Stars', data.stars], ['Repos', data.repos]];
  const max = Math.log(Math.max(...items.map(i => i[1]), 1) + 1);
  let b = text(24, 34, 'Stats', 20, c.text) + text(24, 370, 'Commits: last 12 months. Height uses a log scale.', 13, c.sub) + sampleTag(630, c);
  items.forEach(([label, v], i) => { const x = 40 + i * 116, blocks = v ? Math.max(1, Math.round(Math.log(v + 1) / max * 10)) : 0;
    for (let k = 0; k < blocks; k++) b += rect(x + 14, 310 - k * 23, 58, c.sq[Math.min(4, 1 + Math.floor(k / 3))], `class="d" ${delay(i * .25 + k * .12)}`, 20);
    b += g(i * .25 + 1.3, text(x + 43, 302 - blocks * 23, v, 22, c.text, 'text-anchor="middle"')) + text(x + 43, 348, label, 15, c.sub, 'text-anchor="middle"'); });
  await card(`stats-${mode}`, 630, 390, c, b);
}

async function languages(mode, c) {
  const sum = data.languages.reduce((a, l) => a + l.size, 0);
  let list = data.languages.slice(0, 5).map(l => ({ ...l }));
  const rest = data.languages.slice(5).reduce((a, l) => a + l.size, 0);
  if (rest) list.push({ name: 'Other', color: c.sub, size: rest });
  let b = text(24, 34, 'Languages', 20, c.text) + sampleTag(630, c);
  if (sum) {
    const pct = list.map(l => l.size / sum * 100), whole = pct.map(Math.floor);
    pct.map((p, i) => [p - whole[i], i]).sort((a, z) => z[0] - a[0]).slice(0, 100 - whole.reduce((a, v) => a + v, 0)).forEach(([, i]) => whole[i]++);
    const squares = whole.flatMap((n, i) => Array(n).fill(list[i].color ?? c.sub));
    squares.forEach((col, i) => b += rect(24 + (i % 10) * 31, 58 + Math.floor(i / 10) * 31, 27, col, pop(i * .035)));
    list.forEach((l, i) => b += rect(360, 70 + i * 42, 18, l.color ?? c.sub) + text(388, 85 + i * 42, `${l.name} ${whole[i]}%`, 18, c.text));
  } else b += text(24, 90, 'No public code yet', 18, c.sub);
  await card(`languages-${mode}`, 630, 390, c, b);
}

function streaks(days) {
  let run = [], best = [];
  for (const d of days) { run = d.count ? [...run, d] : []; if (run.length > best.length) best = run; }
  const upto = days.at(-1)?.count ? days : days.slice(0, -1); const cur = [];
  for (let i = upto.length - 1; i >= 0 && upto[i].count; i--) cur.unshift(upto[i]);
  return { best, cur };
}

async function streak(mode, c) {
  const { best, cur } = streaks(data.days), offset = new Date(data.days[0].date).getUTCDay();
  const range = r => r.length ? `${r[0].date} to ${r.at(-1).date}` : 'none yet';
  let b = text(30, 40, 'Contributions, last 12 months', 20, c.text) + sampleTag(1280, c);
  data.days.forEach((d, i) => { const k = i + offset, w = Math.floor(k / 7), x = 30 + w * 17, y = 70 + (k % 7) * 17;
    b += rect(x, y, 14, c.sq[d.level], pop(w * .04));
    const s = best.indexOf(d); if (s >= 0) b += rect(x, y, 14, c.sq[4], `class="l" stroke="${c.text}" stroke-width="2" ${delay(3 + s * Math.min(.25, 5 / best.length))}`); });
  [['Total', data.total, `${data.days[0].date} to ${data.days.at(-1).date}`], ['Current streak', `${cur.length} days`, range(cur)], ['Longest streak', `${best.length} days`, range(best)]]
    .forEach(([l, v, d], i) => b += g(.5 + i * .5, text(970, 70 + i * 62, l, 14, c.sub) + text(970, 94 + i * 62, v, 24, c.text) + text(970, 112 + i * 62, d, 12, c.sub)));
  await card(`streak-${mode}`, 1280, 250, c, b);
}

const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const wrap = (s, n) => s.split(' ').reduce((a, w) => (a.length && (a.at(-1) + ' ' + w).length <= n ? a[a.length - 1] += ' ' + w : a.push(w), a), []);
async function projects(mode, c) {
  await card(`projects-${mode}`, 1280, 80, c, [0, 1, 2].map(i => rect(30 + i * 26, 30, 20, c.sq[i + 2], pop(i * .2))).join('') + text(124, 49, 'Projects', 26, c.text));
  for (const [i, p] of cfg.projects.slice(0, 4).entries()) {
    let b = g(0, text(30, 52, p.name, 28, c.text));
    wrap(p.description, 46).slice(0, 3).forEach((l, k) => b += g(.3 + k * .25, text(30, 94 + k * 28, l, 18, c.sub)));
    const color = data.languages.find(l => l.name === p.language)?.color ?? c.sq[3];
    let x = 30;
    if (p.language) { b += rect(x, 188, 16, color, pop(1.2)) + text(x + 24, 202, p.language, 16, c.text); x += 50 + p.language.length * 10; }
    for (const t of p.tags) { const w = t.length * 10 + 22; b += g(1.5, rect(x, 182, w, c.sq[0], '', 30) + text(x + w / 2, 202, t, 15, c.text, 'text-anchor="middle"')); x += w + 10; }
    for (let k = 0; k < 4; k++) b += rect(510 + k * 24, 30, 18, c.sq[1 + ((k + i) % 4)], pop(k * .15));
    await card(`project-${slug(p.name)}-${mode}`, 630, 240, c, b);
  }
}

async function extras(mode, c) {
  for (const l of cfg.links) await card(`link-${slug(l.name)}-${mode}`, 300, 90, c, g(.2, icon(l.icon, 40, 29, 32, c.sq[3])) + text(92, 53, l.name, 23, c.text) + rect(260, 37, 16, c.sq[3], pop(1)));
  let b = text(40, 48, '$ git push origin main', 22, c.text);
  for (let i = 0; i < 48; i++) b += rect(40 + i * 25, 68, 20, c.sq[1 + Math.floor(i / 12)], pop(.5 + i * .09));
  b += g(5.2, text(40, 124, 'Everything up-to-date', 20, c.sub));
  await card(`footer-${mode}`, 1280, 148, c, b);
}

await rm(cards, { recursive: true, force: true }); await mkdir(cards, { recursive: true });
const face = await portrait();
for (const [mode, c] of Object.entries(THEMES)) { await header(mode, c, face); for (const f of [about, stack, stats, languages, streak, projects, extras]) await f(mode, c); }

const pic = (n, width, alt) => `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${n}-dark.svg"><img src="profile/cards/${n}-light.svg" width="${width}" alt="${esc(alt)}"></picture>`;
const a = (url, inner) => `<a href="${esc(url)}">${inner}</a>`;
const { best, cur } = streaks(data.days), note = sample ? ' (sample data)' : '';
const readme = [
  pic('header', '100%', `${cfg.name}: ${cfg.role}, ${cfg.location}`),
  pic('about', '100%', 'About: ' + cfg.about.map(x => `${x.message} (${x.date})`).join('; ')),
  pic('stack', '100%', 'Stack: ' + cfg.stack.join(', ')),
  pic('stats', '49%', `Stats${note}: ${data.commits} commits, ${data.prs} pull requests, ${data.issues} issues, ${data.stars} stars, ${data.repos} repos`) + ' ' + pic('languages', '49%', `Top languages${note}: ${data.languages.slice(0, 5).map(l => l.name).join(', ')}`),
  pic('streak', '100%', `Contributions${note}: ${data.total} total, current streak ${cur.length} days, longest ${best.length} days`),
  pic('projects', '100%', 'Projects'),
  cfg.projects.slice(0, 4).map(p => a(p.link, pic(`project-${slug(p.name)}`, '49%', `${p.name}: ${p.description}`))).join(' '),
  cfg.links.map(l => a(l.url, pic(`link-${slug(l.name)}`, '23%', l.name))).join(' '),
  pic('footer', '100%', 'git push origin main: Everything up-to-date'),
].map(x => `<p align="center">${x}</p>`).join('\n') + '\n';
await writeFile(new URL('README.md', root), readme);

const inline = async (html, mode) => { for (const m of [...html.matchAll(/<picture>.*?<\/picture>/g)]) {
  const file = m[0].match(new RegExp(`profile/cards/[^"]*-${mode}\\.svg`))[0];
  const rest = m[0].match(/width="[^"]*" alt="[^"]*"/)[0];
  html = html.replace(m[0], () => '@@' + file + '|' + rest + '@@'); }
  for (const m of [...html.matchAll(/@@(.*?)\|(.*?)@@/g)]) { const svg = await readFile(new URL(m[1], root)); html = html.replace(m[0], () => `<img ${m[2]} src="data:image/svg+xml;base64,${svg.toString('base64')}">`); }
  return html; };
let page = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>README preview</title><style>body{margin:0;font-family:sans-serif}section{padding:20px}div{max-width:846px;margin:auto}img{max-width:100%}</style>';
for (const [mode, bg] of [['light', '#fff'], ['dark', '#0d1117']]) page += `<section style="background:${bg}"><div>${await inline(readme, mode)}</div></section>`;
await writeFile(new URL('preview.html', root), page);
console.log(`Rendered cards, README.md and preview.html${sample ? ' (sample data)' : ''}`);
