// Email for every FRC app: Brevo's HTTP API, one branded HTML layout, ready-made templates and
// campaigns. No dependencies, plain ESM, so it runs from node_modules or copied into a repo.
const API = 'https://api.brevo.com/v3';
export const DEFAULT_FROM = 'Jinx 🐈‍⬛ <hello@futile.studio>';

/** "Name <address>" as Brevo wants it. */
export function parseSender(from) {
  const m = /^(.*?)\s*<([^>]+)>$/.exec(from.trim());
  return m ? { name: m[1].replace(/^"|"$/g, '').trim(), email: m[2].trim() } : { email: from.trim() };
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
function safeUrl(u) {
  const url = new URL(u);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error(`not an http(s) link: ${u}`);
  return url.href;
}

/**
 * Pixel art as a table of coloured cells: Gmail drops SVG and images need hosting, cells need neither.
 * One string per row, one character per cell, `.` is see-through.
 */
function pixels(rows, palette, px) {
  const cell = (c) => `<td width="${px}" height="${px}"${palette[c] ? ` bgcolor="${palette[c]}"` : ''}></td>`;
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:0;line-height:0">${rows.map((r) => `<tr>${[...r].map(cell).join('')}</tr>`).join('')}</table>`;
}
const mirror = (half) => half.map((r) => r + [...r].reverse().join(''));

// Jinx, the server cat, as drawn on futile.studio (Futile-Studio/src/data/pixelArt.js).
export const JINX = [
  mirror(['..kk......', '..kik.....', '..kiik....', '..kgiikkkk', '.kgggggggg', '.kgghhgggg', 'kgghhggggg', 'kgggkkkggg', 'kggkeepkgg', 'kggkeeekgg', 'kgggkkkggg', 'kggggggggn', 'kwwwggggkg', 'kgggggggkk', '.kgggggggg', '..kggggggg', '...kkggggg', '.....kkkkk']),
  { k: '#141820', g: '#3a4152', h: '#56607a', i: '#c97b6b', e: '#c6e84a', p: '#0b0e14', n: '#e3a3a0', w: '#ece4d2' },
];

// The studio logo the GitHub READMEs already use; alt text stands in when images are blocked.
const FUTILE_LOGO = 'https://raw.githubusercontent.com/MayurJivani/MayurJivani/main/assets/futile-studio.png';

// Each app's real logo, rasterised from its repo to a 192px-tall PNG and hosted next to FUTILE_LOGO.
const LOGOS = 'https://raw.githubusercontent.com/MayurJivani/MayurJivani/main/assets/mail/';
// The animated hero per theme and Jinx, built by make-art.mjs, hosted in the same folder.
const ART = LOGOS;

const SANS = "-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const NARROW = "'Big Shoulders Display','Arial Narrow','Helvetica Neue',Arial,sans-serif";
/** Hard-edged colour bars, like Haggle's sector strip. */
const bars = (...c) => `linear-gradient(90deg,${c.map((x, i) => `${x} ${((i * 100) / c.length).toFixed(2)}% ${(((i + 1) * 100) / c.length).toFixed(2)}%`).join(',')})`;

/**
 * Each app's colours, type, logo and one slim stripe, taken from its own site and picked by the
 * `app` name it already passes (any case). Only a light resemblance, never whole site elements.
 * `fonts` are Google Fonts specs: Apple Mail and iOS load them, Gmail and Outlook use the fallbacks.
 * `logo` is [file, width at 32px tall]. Unknown apps get `default`.
 */
export const THEMES = {
  default: { logo: ['futile.png', 32], bg: '#f4f2ee', card: '#ffffff', ink: '#1c1b19', muted: '#7a766e', accent: '#1c1b19', accentInk: '#ffffff', font: SANS, display: SANS },
  Haggle: { logo: ['haggle.png', 32], dark: true, caps: true, bg: '#0d0b19', card: '#131026', ink: '#f1eadb', muted: '#8f897b', accent: '#ffb020', accentInk: '#0d0b19', stripe: bars('#7c83ff', '#b27cf2', '#36c2b4', '#c2dc4c', '#f07f4f', '#f0679a', '#5ec3f0', '#ffb020'), fonts: ['Big Shoulders Display:wght@800', 'Archivo:wght@400;600'], display: NARROW, font: `'Archivo',${SANS}` },
  Hunch: { logo: ['hunch.png', 32], dark: true, bg: '#050d18', card: '#0a1a2a', ink: '#f4f1e8', muted: '#b3b5b3', accent: '#5ce1e6', accentInk: '#050d18', stripe: bars('#5ce1e6', '#a596e6', '#ffb23a'), fonts: ['Unbounded:wght@700', 'Figtree:wght@400;600'], display: `'Unbounded','Figtree',${SANS}`, font: `'Figtree',${SANS}` },
  Noggin: { logo: ['noggin.png', 32], dark: true, bg: '#07060a', card: '#101017', ink: '#f5f0e4', muted: '#a09786', accent: '#f2c96b', accentInk: '#07060a', stripe: 'linear-gradient(90deg,#6a2fa6,#f2c96b)', fonts: ['Righteous', 'Space Grotesk:wght@400;600'], display: `'Righteous',${SANS}`, font: `'Space Grotesk',${SANS}` },
  Chorusify: { logo: ['chorusify.png', 32], dark: true, bg: '#121214', card: '#1c1c20', ink: '#f4f4f5', muted: '#8e8e93', accent: '#8b5cf6', accentInk: '#ffffff', stripe: 'linear-gradient(90deg,#8b5cf6,#06b6d4)', fonts: ['Geist:wght@400;600;700'], display: `'Geist',${SANS}`, font: `'Geist',${SANS}` },
  Yappy: { logo: ['yappy.png', 36], dark: true, caps: true, bg: '#000000', card: '#0b0b0b', ink: '#ffffff', muted: '#b9b4c9', accent: '#ff6eae', accentInk: '#000000', stripe: bars('#ff6eae', '#fdffa3', '#6754a5'), fonts: ['Anton', 'Archivo:wght@400;600'], display: "'Anton',Impact,sans-serif", font: `'Archivo',${SANS}` },
  'Futile Club': { logo: ['club.png', 74], dark: true, caps: true, bg: '#0e0b12', card: '#19151f', ink: '#f7f1e6', muted: '#c3bacb', accent: '#ff2d87', accentInk: '#0e0b12', stripe: bars('#ff2d87', '#c9ff3b', '#2b3dff'), fonts: ['Big Shoulders Display:wght@800', 'Sofia Sans:wght@400;600'], display: NARROW, font: `'Sofia Sans',${SANS}` },
  Sidequest: { logo: ['sidequest.png', 50], dark: true, caps: true, bg: '#0d0b12', card: '#16131d', ink: '#f4f1fa', muted: '#9a93ad', accent: '#ff4fa3', accentInk: '#120a10', stripe: 'linear-gradient(90deg,#ff4fa3,#ff7a8a,#ff8a4c)', fonts: ['Roboto Condensed:wght@400;700;900'], display: "'Roboto Condensed','Arial Narrow',Arial,sans-serif", font: "'Roboto Condensed','Arial Narrow',Arial,sans-serif" },
  Abyss: { logo: ['abyss.png', 32], dark: true, bg: '#04131d', card: '#071f2e', ink: '#fff7e6', muted: '#a8dce6', accent: '#d8342c', accentInk: '#fff7e6', stripe: 'linear-gradient(90deg,#0a3348,#4fe0d4,#0a3348)', fonts: ['IM Fell English SC', 'Alegreya Sans:wght@400;700'], display: "'IM Fell English SC','IM Fell English',Georgia,serif", font: "'Alegreya Sans',Helvetica,Arial,sans-serif" },
  Tint: { logo: ['tint.png', 57], dark: true, caps: true, bg: '#1c1c1b', card: '#111111', ink: '#f5f1e9', muted: '#a8a398', accent: '#f5e928', accentInk: '#111111', stripe: bars('#f42d91', '#f5e928', '#168fd0', '#fe8d85'), fonts: ['Anton', 'Inter Tight:wght@400;600'], display: "'Anton',Impact,'Arial Narrow',sans-serif", font: `'Inter Tight',${SANS}` },
  'Love Letter': { logo: ['missive.png', 32], bg: '#f3e9d8', card: '#fbf5ea', ink: '#4a2b45', muted: '#7a5a74', accent: '#9a5260', accentInk: '#fbf5ea', stripe: '#d68b97', fonts: ['IM Fell English', 'Alegreya:wght@400;700'], display: "'IM Fell English','Iowan Old Style',Georgia,serif", font: "'Alegreya',Georgia,serif" },
  Sift: { logo: ['sift.png', 53], bg: '#e6e3d4', card: '#f6f3e9', ink: '#1a1f19', muted: '#636a5d', accent: '#2d6a3a', accentInk: '#f6f3e9', stripe: bars('#2d6a3a', '#ecdeaa'), fonts: ['Young Serif', 'Schibsted Grotesk:wght@400;600'], display: "'Young Serif','Iowan Old Style',Georgia,serif", font: "'Schibsted Grotesk',Helvetica,Arial,sans-serif" },
  Nook: { logo: ['nook.png', 99], bg: '#d7ddcc', card: '#f8f3e6', ink: '#1e2420', muted: '#5f6358', accent: '#4f6b3a', accentInk: '#f8f3e6', stripe: '#e8b04b', fonts: ['Fredoka:wght@600', 'Figtree:wght@400;600'], display: `'Fredoka','Figtree',${SANS}`, font: `'Figtree',${SANS}` },
  Stonks: { logo: ['stonks.png', 32], dark: true, bg: '#0f0e0c', card: '#171512', ink: '#efe6d2', muted: '#8f8676', accent: '#f2cf3a', accentInk: '#0f0e0c', stripe: bars('#6cc58a', '#f2cf3a'), fonts: ['Bricolage Grotesque:wght@400;700'], display: `'Bricolage Grotesque',${SANS}`, font: `'Bricolage Grotesque',${SANS}` },
  'Two Rooms & a Boom': { logo: ['tworooms.png', 32], dark: true, caps: true, bg: '#0e0f0c', card: '#151710', ink: '#e9e3d3', muted: '#a9a495', accent: '#ff4122', accentInk: '#160502', stripe: bars('#ff4122', '#5b8ce8'), fonts: ['Big Shoulders Stencil Display:wght@800', 'Instrument Sans:wght@400;600'], display: "'Big Shoulders Stencil Display','Arial Narrow',Impact,sans-serif", font: `'Instrument Sans',${SANS}` },
  Want: { logo: ['want.png', 32], dark: true, bg: '#09080d', card: '#100e16', ink: '#f5f0f8', muted: '#aaa1b5', accent: '#ff4fa3', accentInk: '#0b0710', stripe: 'linear-gradient(90deg,#3a1a4f,#ff4fa3)', fonts: ['Unbounded:wght@700', 'Archivo:wght@400;600'], display: "'Unbounded','Archivo','Arial Black',sans-serif", font: "'Archivo','Helvetica Neue',Arial,sans-serif" },
  Croon: { logo: ['croon.png', 32], dark: true, bg: '#0d0b0c', card: '#171415', ink: '#efe6dc', muted: '#b0a49d', accent: '#ff4f2e', accentInk: '#1a0b06', stripe: bars('#ff4f2e', '#ffc23d', '#2ec4b6'), fonts: ['Anybody:wdth,wght@125,800', 'Hanken Grotesk:wght@400;600'], display: "'Anybody','Arial Narrow',Arial,sans-serif", font: `'Hanken Grotesk',${SANS}` },
  Pressure: { logo: ['pressure.png', 32], dark: true, caps: true, bg: '#07080b', card: '#0e1015', ink: '#f4efe6', muted: '#8a847a', accent: '#c8953e', accentInk: '#07080b', stripe: 'linear-gradient(90deg,#c8953e,#ffb547,#c8953e)', fonts: ['Bungee', 'Archivo:wght@400;600'], display: "'Bungee',Impact,'Arial Black',sans-serif", font: `'Archivo',${SANS}` },
  Atlas: { logo: ['atlas.png', 32], dark: true, caps: true, bg: '#0b0f3a', card: '#131a57', ink: '#f2ead6', muted: '#bcc3dc', accent: '#ff6b4a', accentInk: '#2a0d05', stripe: bars('#ff6b4a', '#f0b43c', '#46c2b4'), fonts: ['Jost:wght@400;700'], display: "'Jost',Helvetica,Arial,sans-serif", font: "'Jost',Helvetica,Arial,sans-serif" },
  Katze: { logo: ['katze.png', 32], dark: true, bg: '#0e1117', card: '#181c24', ink: '#f3f1ec', muted: '#a3a29e', accent: '#faf2dd', accentInk: '#17120a', stripe: '#1f9d5b', fonts: ['Bricolage Grotesque:wght@400;800'], display: `'Bricolage Grotesque',${SANS}`, font: `'Bricolage Grotesque',${SANS}` },
  Orbitle: { logo: ['orbitle.png', 32], dark: true, caps: true, bg: '#03050a', card: '#0b111e', ink: '#eaf0fb', muted: '#c3cfe4', accent: '#ffc14d', accentInk: '#03050a', stripe: 'linear-gradient(90deg,#0b111e,#ffc14d,#0b111e)', fonts: ['Big Shoulders Display:wght@800', 'JetBrains Mono:wght@400;700'], display: NARROW, font: "'JetBrains Mono','Courier New',monospace" },
  Patina: { logo: ['patina.png', 32], dark: true, caps: true, bg: '#060c18', card: '#0a1526', ink: '#eef4fb', muted: '#7e93b8', accent: '#5eb8ff', accentInk: '#060c18', stripe: 'linear-gradient(90deg,#2f4c74,#5eb8ff,#a9d3ff)', fonts: ['Big Shoulders Display:wght@800', 'JetBrains Mono:wght@400;700'], display: NARROW, font: "'JetBrains Mono','Courier New',monospace" },
  Knock: { logo: ['knock.png', 79], bg: '#f2f2ef', card: '#ffffff', ink: '#000000', muted: '#595959', accent: '#000000', accentInk: '#ffffff', stripe: '#e25a2c', display: `system-ui,${SANS}`, font: `system-ui,${SANS}` },
  Mosaic: { logo: ['mosaic.png', 32], dark: true, caps: true, bg: '#0d0f14', card: '#131620', ink: '#e2e4ea', muted: '#8b90a0', accent: '#c8f04a', accentInk: '#0d0f14', stripe: bars('#63762d', '#819a35', '#9fbf3e', '#c8f04a'), fonts: ['Bebas Neue', 'Inter:wght@400;600'], display: "'Bebas Neue','Arial Narrow',Impact,sans-serif", font: `'Inter',${SANS}` },
  Qno: { logo: ['qno.png', 57], dark: true, bg: '#1a0045', card: '#3b0968', ink: '#ffffff', muted: '#d8b4fe', accent: '#00d3f3', accentInk: '#000000', stripe: bars('#ff0044', '#ffdd00', '#448aff', '#a2d729'), fonts: ['Press Start 2P'], display: "'Press Start 2P','Courier New',monospace", font: SANS },
  Avalon: { logo: ['avalon.png', 98], dark: true, caps: true, bg: '#0b0a0d', card: '#151318', ink: '#efe4c8', muted: '#9d93a8', accent: '#b6e33a', accentInk: '#0b0a0d', stripe: bars('#e2264a', '#b6e33a'), fonts: ['Anton', 'Archivo:wght@400;600'], display: "'Anton','Arial Narrow',Impact,sans-serif", font: "'Archivo',system-ui,Arial,sans-serif" },
  Bleep: { logo: ['bleep.png', 132], bg: '#cfcec8', card: '#e9e8e3', ink: '#252729', muted: '#56585a', accent: '#ff572e', accentInk: '#ffffff', stripe: '#ff572e', fonts: ['Outfit:wght@400;700'], display: "'Outfit',Arial,sans-serif", font: `'Outfit',${SANS}` },
  Curio: { logo: ['curio.png', 61], bg: '#f3eee3', card: '#faf7f0', ink: '#16140f', muted: '#8f8676', accent: '#d63a1c', accentInk: '#faf7f0', stripe: bars('#d63a1c', '#1f45b0'), fonts: ['Libre Caslon Display', 'Schibsted Grotesk:wght@400;600'], display: "'Libre Caslon Display','Libre Caslon Text',Georgia,serif", font: "'Schibsted Grotesk',system-ui,Arial,sans-serif" },
  Dealies: { logo: ['dealies.png', 67], dark: true, caps: true, bg: '#121110', card: '#201e1d', ink: '#fbf6ea', muted: '#b3aca2', accent: '#ee2b2b', accentInk: '#ffffff', stripe: 'repeating-linear-gradient(-45deg,#ffe11a 0 10px,#121110 10px 20px)', fonts: ['Anybody:wdth,wght@125,800', 'Archivo:wght@400;600'], display: "'Anybody','Arial Narrow',Arial,sans-serif", font: "'Archivo',system-ui,Arial,sans-serif" },
  'Clocktower Table': { logo: ['towerbell.png', 32], dark: true, bg: '#0b0c10', card: '#111318', ink: '#ebe6d9', muted: '#b8b3a7', accent: '#c9a24a', accentInk: '#1b1509', stripe: 'linear-gradient(90deg,#8c7236,#e3c373,#8c7236)', fonts: ['Bodoni Moda:wght@600', 'Atkinson Hyperlegible Next:wght@400;700'], display: "'Bodoni Moda','Bodoni 72',Didot,Georgia,serif", font: `'Atkinson Hyperlegible Next',${SANS}` },
  'Leonida Fits': { logo: ['leonida.png', 74], dark: true, caps: true, bg: '#0e0d10', card: '#16141a', ink: '#f1e8da', muted: '#948c99', accent: '#ff4f8b', accentInk: '#0e0d10', stripe: 'linear-gradient(90deg,#ff4f8b,#ff8a3d,#ffb15c)', fonts: ['Big Shoulders Display:wght@800', 'Inter Tight:wght@400;600'], display: NARROW, font: `'Inter Tight',${SANS}` },
  'Futile Post': { logo: ['futile.png', 32], caps: true, bg: '#e8dfc9', card: '#f2ebdd', ink: '#171816', muted: '#55544a', accent: '#b83a26', accentInk: '#f2ebdd', stripe: 'repeating-linear-gradient(-45deg,#b83a26 0 12px,#f2ebdd 12px 20px,#315cc8 20px 32px,#f2ebdd 32px 40px)', fonts: ['League Gothic', 'Spectral:wght@400;600'], display: "'League Gothic','Arial Narrow',sans-serif", font: "'Spectral',Georgia,'Times New Roman',serif" },
  'Futile Studio': { logo: ['post.png', 100], bg: '#e8dfc9', card: '#f2ebdd', ink: '#171816', muted: '#55544a', accent: '#b83a26', accentInk: '#f2ebdd', stripe: '#b83a26', fonts: ['Dela Gothic One', 'Spectral:wght@400;600'], display: "'Dela Gothic One','Arial Black',sans-serif", font: "'Spectral',Georgia,'Times New Roman',serif" },
};
/** File-name form of a theme name, for its hero GIF. */
export const artSlug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * One email as HTML and plain text, built from the same parts. Every part is text and gets
 * escaped; links must be http(s). `unsubscribe` adds Brevo's unsubscribe link (campaigns need it).
 */
export function layout({ app, subject, title = subject, lines = [], button, note, image, preheader = '', unsubscribe = false }) {
  const btn = button && { label: button.label, url: safeUrl(button.url) };
  const img = image && safeUrl(image);
  const key = Object.keys(THEMES).find((k) => k.toLowerCase() === String(app).toLowerCase()) ?? 'default';
  const t = THEMES[key];
  const fonts = t.fonts ? `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${t.fonts.map((f) => `family=${f.replace(/ /g, '+')}`).join('&amp;')}&amp;display=swap">` : '';
  const p = (s, style) => `<p class="up" style="margin:0 0 18px;${style}">${esc(s).replace(/\n/g, '<br>')}</p>`;
  const caps = t.caps ? 'text-transform:uppercase;' : '';
  // The app name inside the title takes the accent colour.
  const h1 = esc(title).replace(esc(app), (m) => `<span style="color:${t.accent}">${m}</span>`);
  const rule = `<tr><td style="padding:0 40px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td height="1" style="height:1px;line-height:1px;font-size:0;background:${t.muted};opacity:.35">&nbsp;</td></tr></table></td></tr>`;
  // Motion: the hero and Jinx are GIFs (every client); the fade-up is CSS (Apple Mail, iOS); Gmail drops @keyframes and shows it still.
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="${t.dark ? 'dark' : 'light dark'}"><title>${esc(subject)}</title>${fonts}
<style>@media (prefers-reduced-motion:no-preference){.up{animation:up .9s cubic-bezier(.2,.8,.2,1) both}.d1{animation-delay:.12s}.d2{animation-delay:.24s}@keyframes up{from{opacity:0;transform:translateY(14px)}}}a.cta:hover{filter:brightness(1.1)}</style></head>
<body style="margin:0;padding:0;background:${t.bg};font-family:${t.font};color:${t.ink}">
<div style="display:none;max-height:0;overflow:hidden">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${t.bg}" style="background:${t.bg}"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td><img src="${ART}hero-${artSlug(key)}.gif" alt="${esc(app)}" width="560" style="display:block;width:100%;height:auto;border:0;background:${t.bg};font-family:${t.display};font-size:28px;color:${t.ink}"></td></tr>
${img ? `<tr><td style="padding:8px 40px 0"><img src="${esc(img)}" alt="" width="480" style="display:block;width:100%;height:auto;border:0;border-radius:6px"></td></tr>` : ''}
<tr><td style="padding:28px 40px 8px;font-size:17px;line-height:1.6;color:${t.ink}">
<h1 class="up" style="margin:0 0 22px;font-family:${t.display};font-size:${t.caps ? 46 : 40}px;line-height:1.04;letter-spacing:-.02em;font-weight:800;${caps}color:${t.ink}">${h1}</h1>
${lines.map((l) => p(l, '')).join('\n')}
${btn ? `<table role="presentation" cellpadding="0" cellspacing="0" class="up d1" style="margin:12px 0 26px"><tr><td bgcolor="${t.accent}" style="border-radius:999px;background:${t.accent}"><a class="cta" href="${esc(btn.url)}" style="display:inline-block;padding:17px 30px;font-family:${t.display};font-size:17px;font-weight:700;${caps}letter-spacing:.01em;color:${t.accentInk};text-decoration:none">${esc(btn.label)}&nbsp;&nbsp;&#8594;</a></td></tr></table>
<p class="up d2" style="margin:0 0 18px;font-size:13px;line-height:1.5;color:${t.muted}">Button not working? Paste this into your browser:<br><a href="${esc(btn.url)}" style="color:${t.muted};word-break:break-all">${esc(btn.url)}</a></p>` : ''}
${note ? p(note, `font-size:13px;line-height:1.5;color:${t.muted}`) : ''}
</td></tr>
${rule}
<tr><td style="padding:24px 40px 44px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td valign="middle" width="60"><img src="${ART}jinx.gif" alt="Jinx the cat" width="60" height="54" style="display:block;border:0"></td>
<td valign="middle" style="padding-left:16px;font-size:12px;line-height:1.6;color:${t.muted}">Sent by Jinx 🐈‍⬛, the server cat at<br>
<a href="https://futile.studio" style="display:inline-block;margin:4px 0 2px;text-decoration:none"><img src="${FUTILE_LOGO}" alt="futile.studio" width="150" height="51" style="display:block;border:0;font-family:Georgia,serif;font-size:17px;font-weight:700;color:${t.ink}"></a><br>
Everything is futile. Do it anyway.${unsubscribe ? ` · <a href="{{ unsubscribe }}" style="color:${t.muted}">Unsubscribe</a>` : ''}</td></tr></table></td></tr>
</table></td></tr></table></body></html>`;
  const text = [title, ...lines, btn && `${btn.label}:\n${btn.url}`, note, unsubscribe && 'Unsubscribe: {{ unsubscribe }}', `${app} · sent by Jinx at https://futile.studio`]
    .filter(Boolean)
    .join('\n\n');
  return { subject, html, text };
}

// --- templates: each returns { subject, html, text } for send() -------------------------------

export const passwordReset = ({ app, url, minutes = 60 }) =>
  layout({
    app,
    subject: `Reset your ${app} password`,
    preheader: `This link works for ${minutes} minutes.`,
    lines: ['Someone asked to reset the password for this account. To choose a new one, use the button below.'],
    button: { label: 'Choose a new password', url },
    note: `The link works for ${minutes} minutes and only once. If it was not you, ignore this email: your password stays as it is.`,
  });

export const verifyEmail = ({ app, url, hours = 24 }) =>
  layout({
    app,
    subject: `Confirm your ${app} email`,
    preheader: 'One click and you are in.',
    lines: [`Confirm this address to finish setting up your ${app} account.`],
    button: { label: 'Confirm email', url },
    note: `The link works for ${hours} hours. If you did not sign up, ignore this email.`,
  });

/** Status changes, announcements, release notes: anything that is a title, a few lines and maybe a link. */
export const update = ({ app, subject, title, lines, button, note, image }) => layout({ app, subject, title, lines, button, note, image, preheader: lines?.[0] });

/** A picture with a short personal message under it. */
export const postcard = ({ app, image, message, from, subject = `A postcard from ${from}` }) =>
  layout({ app, subject, title: `From ${from}`, image, lines: [message], preheader: message });

// --- sending ----------------------------------------------------------------------------------

/**
 * One mailer per app. Without an API key nothing is sent: send() logs the subject and returns null,
 * so local development works. Link-carrying bodies are never logged, they are credentials.
 */
export function createMailer({ apiKey, from = DEFAULT_FROM, app, log = console } = {}) {
  const sender = parseSender(from);
  async function call(path, body) {
    const r = await fetch(API + path, {
      method: 'POST',
      headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) throw new Error(`brevo ${path} ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return r.status === 204 ? null : r.json();
  }

  return {
    enabled: Boolean(apiKey),
    /** Transactional mail. Resolves to Brevo's messageId; throws when Brevo refuses it. */
    async send(to, { subject, html, text }, { replyTo, tags } = {}) {
      if (!apiKey) {
        log.warn?.(`[mail] ${app ?? ''} not sent, no BREVO_API_KEY: ${subject}`);
        return null;
      }
      const { messageId } = await call('/smtp/email', {
        sender,
        to: [].concat(to).map((email) => ({ email })),
        subject,
        htmlContent: html,
        textContent: text,
        ...(replyTo && { replyTo: parseSender(replyTo) }),
        ...(tags && { tags }),
      });
      return messageId;
    },
    /** A Brevo campaign to contact lists. Sent at once unless scheduledAt (Date or ISO string) is given. Resolves to its id. */
    async campaign({ name, listIds, scheduledAt, ...mail }) {
      if (!apiKey) throw new Error('no BREVO_API_KEY');
      const { subject, html } = mail.html ? mail : layout({ app, unsubscribe: true, ...mail });
      const { id } = await call('/emailCampaigns', {
        name: name ?? subject,
        subject,
        sender,
        htmlContent: html,
        recipients: { listIds },
        ...(scheduledAt && { scheduledAt: new Date(scheduledAt).toISOString() }),
      });
      if (!scheduledAt) await call(`/emailCampaigns/${id}/sendNow`, {});
      return id;
    },
  };
}
