// Shareable "case file" card: a 1200x630 PNG (Open Graph size) drawn with Canvas 2D,
// plus a share-or-download helper. No dependencies; AI text is only ever drawn as text.

const W = 1200;
const H = 630;
const C = {
  bg: '#070b18',
  bg2: '#0f1730',
  ink: '#eef2ff',
  muted: '#9aa6c7',
  gold: '#f4d35e',
  red: '#e63946',
  mint: '#7ee0c3',
  paper: '#f3e9d2',
  paperInk: '#2b2118',
};
const DISPLAY = "'Mountains of Christmas', Georgia, serif";
const TYPE = "'Special Elite', 'Courier New', monospace";
const SANS = "Inter, system-ui, -apple-system, 'Segoe UI', sans-serif";
const EMOJI = "'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif";
const FONT_TIMEOUT_MS = 1500;
const FOOTER = 'North Pole Noir · an AI whodunit';

// Wait for the page's web fonts, but never longer than FONT_TIMEOUT_MS; fall back silently.
async function loadFonts() {
  if (!document.fonts?.load) return;
  const load = Promise.all([
    document.fonts.load(`700 64px 'Mountains of Christmas'`),
    document.fonts.load(`24px 'Special Elite'`),
    document.fonts.load(`600 24px Inter`),
  ]).catch(() => {});
  await Promise.race([load, new Promise((r) => setTimeout(r, FONT_TIMEOUT_MS))]);
}

// Small seeded PRNG so a given case always renders the same snowfall and stamp grain.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(str) {
  let h = 2166136261;
  for (const ch of String(str)) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return h >>> 0;
}

function clean(v, fallback = '') {
  const s = v == null ? '' : String(v).replace(/\s+/g, ' ').trim();
  return s || fallback;
}

// Greedy word wrap; hard-breaks words longer than the line.
function wrap(ctx, text, maxWidth) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    const tryLine = line ? `${line} ${word}` : word;
    if (ctx.measureText(tryLine).width <= maxWidth) { line = tryLine; continue; }
    if (line) lines.push(line);
    line = '';
    let chunk = '';
    for (const ch of Array.from(word)) {
      if (ctx.measureText(chunk + ch).width > maxWidth && chunk) { lines.push(chunk); chunk = ''; }
      chunk += ch;
    }
    line = chunk;
  }
  if (line) lines.push(line);
  return lines;
}

function ellipsize(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let chars = Array.from(text);
  while (chars.length && ctx.measureText(`${chars.join('').trimEnd()}…`).width > maxWidth) chars = chars.slice(0, -1);
  return `${chars.join('').trimEnd()}…`;
}

// Largest size (step 2px) at which text fits in maxLines; at minSize the last line is ellipsized.
function fit(ctx, text, { font, maxWidth, maxLines, maxSize, minSize }) {
  for (let size = maxSize; size >= minSize; size -= 2) {
    ctx.font = font(size);
    const lines = wrap(ctx, text, maxWidth);
    if (lines.length <= maxLines) return { size, lines };
  }
  ctx.font = font(minSize);
  const lines = wrap(ctx, text, maxWidth);
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = ellipsize(ctx, `${kept[maxLines - 1]} ${lines.slice(maxLines).join(' ')}`, maxWidth);
  return { size: minSize, lines: kept };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawBackground(ctx, rand) {
  const base = ctx.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, C.bg2);
  base.addColorStop(0.75, C.bg);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);
  const glows = [[W * 0.85, -60, 620, 'rgba(244,211,94,0.16)'], [-40, H + 40, 560, 'rgba(230,57,70,0.20)'], [W * 0.4, H * 0.5, 520, 'rgba(126,224,195,0.05)']];
  for (const [x, y, r, color] of glows) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  // Snow: many soft dots plus a few six-armed flakes.
  for (let i = 0; i < 140; i++) {
    const r = 0.6 + rand() * 2.2;
    ctx.fillStyle = `rgba(238,242,255,${0.15 + rand() * 0.55})`;
    ctx.beginPath();
    ctx.arc(rand() * W, rand() * H, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.lineCap = 'round';
  for (let i = 0; i < 14; i++) drawFlake(ctx, rand() * W, rand() * H, 6 + rand() * 12, rand() * Math.PI, 0.12 + rand() * 0.25);
}

function drawFlake(ctx, x, y, r, rot, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.strokeStyle = `rgba(238,242,255,${alpha})`;
  ctx.lineWidth = Math.max(1, r / 8);
  for (let k = 0; k < 6; k++) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(0, -r);
    ctx.moveTo(0, -r * 0.55); ctx.lineTo(-r * 0.25, -r * 0.8);
    ctx.moveTo(0, -r * 0.55); ctx.lineTo(r * 0.25, -r * 0.8);
    ctx.stroke();
  }
  ctx.restore();
}

function drawFrame(ctx, accent) {
  ctx.save();
  ctx.strokeStyle = 'rgba(244,211,94,0.55)';
  ctx.lineWidth = 2;
  roundRect(ctx, 20, 20, W - 40, H - 40, 18);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(244,211,94,0.18)';
  ctx.lineWidth = 1;
  roundRect(ctx, 28, 28, W - 56, H - 56, 13);
  ctx.stroke();
  // Candy-cane accent bar on the left edge.
  ctx.fillStyle = accent;
  roundRect(ctx, 20, 120, 6, 200, 3);
  ctx.fill();
  ctx.restore();
}

// Left column: kicker, title, stats, accused line, quip; measured first, then centred vertically.
const COL_X = 64;
const COL_W = 640;
const COL_TOP = 60;
const COL_BOTTOM = H - 92;

function accusedLine(ctx, d) {
  const font = (s) => `${s}px ${TYPE}`;
  for (const text of [`Accused ${d.accused.emoji} ${d.accused.name}. Wrong elf.`, `Accused ${d.accused.emoji} ${d.accused.name}.`]) {
    const f = fit(ctx, text, { font, maxWidth: COL_W, maxLines: 1, maxSize: 22, minSize: 18 });
    if (!f.lines[0].endsWith('…')) return f;
  }
  return fit(ctx, `Accused ${d.accused.emoji} ${d.accused.name}`, { font, maxWidth: COL_W, maxLines: 1, maxSize: 18, minSize: 18 });
}

function drawStory(ctx, d) {
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  const title = fit(ctx, d.caseTitle, { font: (s) => `700 ${s}px ${DISPLAY}`, maxWidth: COL_W, maxLines: 3, maxSize: 72, minSize: 44 });
  const tlh = Math.round(title.size * 1.08);
  const who = d.won ? null : accusedLine(ctx, d);
  // Block heights, baseline to baseline.
  const kickerH = 22;
  const titleH = 18 + title.size + (title.lines.length - 1) * tlh;
  const statsH = 54;
  const whoH = who ? 38 : 0;
  const fixedH = kickerH + titleH + statsH + whoH;
  const quipRoom = COL_BOTTOM - COL_TOP - fixedH - 30;
  const quip = d.quip ? layoutQuip(ctx, d.quip, COL_W, Math.min(quipRoom, 200)) : null;
  const total = fixedH + (quip ? 30 + quip.h : 0);
  let y = COL_TOP + Math.max(0, (COL_BOTTOM - COL_TOP - total) / 2) + kickerH;

  ctx.fillStyle = C.gold;
  ctx.font = `22px ${TYPE}`;
  ctx.letterSpacing = '4px';
  const kicker = `CASE FILE #${d.caseNo}`;
  ctx.fillText(kicker, COL_X, y);
  const kw = ctx.measureText(kicker).width;
  ctx.letterSpacing = '0px';
  ctx.fillStyle = 'rgba(244,211,94,0.45)';
  if (COL_W - kw - 16 > 40) ctx.fillRect(COL_X + kw + 16, y - 8, COL_W - kw - 16, 2);

  y += 18 + title.size;
  ctx.font = `700 ${title.size}px ${DISPLAY}`;
  ctx.fillStyle = C.ink;
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 18;
  title.lines.forEach((line, i) => ctx.fillText(line, COL_X, y + i * tlh));
  ctx.shadowBlur = 0;
  y += (title.lines.length - 1) * tlh + statsH;

  // Stats line, with the question count picked out in the accent colour.
  const parts = [
    [d.won ? 'Cracked in ' : 'Stumped after ', C.ink, 600],
    [`${d.questionsUsed}`, d.won ? C.mint : C.red, 800],
    [` of ${d.maxQuestions} questions`, C.ink, 600],
  ];
  let cx = COL_X;
  for (const [text, color, weight] of parts) {
    ctx.font = `${weight} 30px ${SANS}`;
    ctx.fillStyle = color;
    ctx.fillText(text, cx, y);
    cx += ctx.measureText(text).width;
  }
  if (who) {
    y += whoH;
    ctx.font = `${who.size}px ${TYPE}`;
    ctx.fillStyle = C.muted;
    ctx.fillText(who.lines[0], COL_X, y);
  }
  if (quip) drawQuip(ctx, quip, COL_X, y + 30);

  ctx.font = `18px ${TYPE}`;
  ctx.fillStyle = C.muted;
  ctx.letterSpacing = '1px';
  ctx.fillText(FOOTER, COL_X, H - 50);
  ctx.letterSpacing = '0px';
}

// Santa's line on a strip of case-file paper. Fewer lines when room is short; the last is ellipsized.
const QUIP_PAD = 22;
const QUIP_ATTR = 22;
function layoutQuip(ctx, quip, width, maxHeight) {
  for (const maxLines of [3, 2, 1]) {
    const q = fit(ctx, `“${quip}”`, { font: (s) => `${s}px ${TYPE}`, maxWidth: width - QUIP_PAD * 2, maxLines, maxSize: 24, minSize: 18 });
    const lh = Math.round(q.size * 1.35);
    const h = QUIP_PAD * 2 + QUIP_ATTR + q.size + (q.lines.length - 1) * lh;
    if (h <= maxHeight) return { ...q, width, h, lh };
  }
  return null;
}

function drawQuip(ctx, q, x, top) {
  ctx.save();
  ctx.translate(x, top);
  ctx.rotate(-0.008);
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 20;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = C.paper;
  roundRect(ctx, 0, 0, q.width, q.h, 6);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = C.red;
  ctx.fillRect(0, 0, 6, q.h);
  ctx.font = `${q.size}px ${TYPE}`;
  ctx.fillStyle = C.paperInk;
  q.lines.forEach((line, i) => ctx.fillText(line, QUIP_PAD, QUIP_PAD + q.size + i * q.lh));
  ctx.font = `14px ${TYPE}`;
  ctx.fillStyle = 'rgba(43,33,24,0.55)';
  ctx.textAlign = 'right';
  ctx.letterSpacing = '1px';
  ctx.fillText('SANTA, IN THE PARLOR', q.width - 18, q.h - 16);
  ctx.restore();
}

// Right column: a tilted paper mugshot of the culprit.
function drawMugshot(ctx, d) {
  const w = 330;
  const h = 392;
  const cx = 958;
  const cy = 258;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(0.035);
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = C.paper;
  roundRect(ctx, -w / 2, -h / 2, w, h, 8);
  ctx.fill();
  ctx.shadowColor = 'transparent';

  // Photo well with lineup height lines.
  const px = -w / 2 + 20;
  const py = -h / 2 + 52;
  const pw = w - 40;
  const ph = 196;
  ctx.fillStyle = '#1a2340';
  ctx.fillRect(px, py, pw, ph);
  ctx.strokeStyle = 'rgba(238,242,255,0.16)';
  ctx.lineWidth = 1;
  ctx.font = `12px ${TYPE}`;
  ctx.fillStyle = 'rgba(238,242,255,0.35)';
  for (let i = 1; i < 6; i++) {
    const ly = py + (ph / 6) * i;
    ctx.beginPath(); ctx.moveTo(px, ly); ctx.lineTo(px + pw, ly); ctx.stroke();
    ctx.fillText(`${7 - i}'`, px + 6, ly - 4);
  }
  ctx.font = `128px ${EMOJI}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(d.culprit.emoji, 0, py + ph / 2 + 8);

  // Label above the photo.
  ctx.textBaseline = 'alphabetic';
  ctx.font = `18px ${TYPE}`;
  ctx.fillStyle = d.won ? '#8a6d12' : '#a4161a';
  ctx.letterSpacing = '3px';
  ctx.fillText(d.won ? 'THE CULPRIT' : 'THE REAL THIEF', 0, -h / 2 + 36);
  ctx.letterSpacing = '0px';

  // Name and role under the photo.
  const textW = w - 40;
  const name = fit(ctx, d.culprit.name, { font: (s) => `700 ${s}px ${DISPLAY}`, maxWidth: textW, maxLines: 2, maxSize: 38, minSize: 26 });
  ctx.font = `700 ${name.size}px ${DISPLAY}`;
  ctx.fillStyle = C.paperInk;
  let y = py + ph + 14 + name.size;
  const nlh = name.size * 1.02;
  for (const line of name.lines) { ctx.fillText(line, 0, y); y += nlh; }
  const role = fit(ctx, d.culprit.role, { font: (s) => `${s}px ${TYPE}`, maxWidth: textW, maxLines: 1, maxSize: 20, minSize: 15 });
  ctx.font = `${role.size}px ${TYPE}`;
  ctx.fillStyle = 'rgba(43,33,24,0.7)';
  ctx.fillText(role.lines[0], 0, Math.min(y - nlh + 32, h / 2 - 18));
  ctx.restore();

  // Paper clip.
  ctx.save();
  ctx.translate(cx - 110, cy - h / 2 + 4);
  ctx.rotate(-0.2);
  ctx.strokeStyle = '#c9ced9';
  ctx.lineWidth = 4;
  roundRect(ctx, -9, -24, 18, 62, 9);
  ctx.stroke();
  roundRect(ctx, -3, -14, 6, 40, 3);
  ctx.stroke();
  ctx.restore();
}

// Rubber stamp drawn on its own canvas so ink grain can be knocked out before compositing.
function drawStamp(ctx, d, rand) {
  const label = d.won ? 'CASE CLOSED' : 'UNSOLVED';
  const color = d.won ? C.gold : C.red;
  const s = document.createElement('canvas');
  s.width = 520;
  s.height = 200;
  const g = s.getContext('2d');
  const size = 62;
  g.font = `${size}px ${TYPE}`;
  g.letterSpacing = '6px';
  const tw = g.measureText(label).width;
  const bw = Math.min(500, tw + 64);
  const bh = 118;
  const bx = (s.width - bw) / 2;
  const by = (s.height - bh) / 2;
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineWidth = 7;
  roundRect(g, bx, by, bw, bh, 12);
  g.stroke();
  g.lineWidth = 2.5;
  roundRect(g, bx + 11, by + 11, bw - 22, bh - 22, 7);
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, s.width / 2 + 3, s.height / 2 + 4, bw - 44);
  // Worn-ink texture: knock out specks and a few dry streaks.
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(0,0,0,${0.35 + rand() * 0.65})`;
    g.beginPath();
    g.arc(rand() * s.width, rand() * s.height, 0.4 + rand() * 1.8, 0, Math.PI * 2);
    g.fill();
  }
  g.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    g.strokeStyle = `rgba(0,0,0,${0.25 + rand() * 0.35})`;
    g.lineWidth = 1 + rand() * 3;
    const y0 = by + rand() * bh;
    g.beginPath(); g.moveTo(bx + rand() * 80, y0); g.lineTo(bx + bw - rand() * 80, y0 + (rand() - 0.5) * 12); g.stroke();
  }

  ctx.save();
  ctx.translate(962, 496);
  ctx.rotate(d.won ? -0.11 : -0.09);
  ctx.scale(0.8, 0.8);
  ctx.globalAlpha = 0.92;
  ctx.shadowColor = d.won ? 'rgba(244,211,94,0.35)' : 'rgba(230,57,70,0.35)';
  ctx.shadowBlur = 16;
  ctx.drawImage(s, -s.width / 2, -s.height / 2);
  ctx.restore();
}

/**
 * Render the shareable case-file card.
 * @returns {Promise<Blob>} a 1200x630 PNG
 */
export async function renderShareCard({ caseNo, caseTitle, won, questionsUsed, maxQuestions, culprit = {}, accused = {}, quip } = {}) {
  await loadFonts();
  const d = {
    caseNo: clean(caseNo, '?'),
    caseTitle: clean(caseTitle, 'The Great North Pole Heist'),
    won: Boolean(won),
    questionsUsed: Number.isFinite(+questionsUsed) ? Math.max(0, Math.round(+questionsUsed)) : 0,
    maxQuestions: Number.isFinite(+maxQuestions) ? Math.max(0, Math.round(+maxQuestions)) : 0,
    culprit: { name: clean(culprit.name, 'Unknown elf'), role: clean(culprit.role, 'Suspect'), emoji: clean(culprit.emoji, '🧝') },
    accused: { name: clean(accused.name, 'someone'), emoji: clean(accused.emoji, '🧝') },
    quip: clean(quip),
  };
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available.');
  const rand = rng(hash(`${d.caseNo}|${d.caseTitle}`));
  drawBackground(ctx, rand);
  drawFrame(ctx, d.won ? C.gold : C.red);
  drawStory(ctx, d);
  drawMugshot(ctx, d);
  drawStamp(ctx, d, rand);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not encode the case file image.'))), 'image/png');
  });
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Share the image with the Web Share API when files are shareable, else download it.
 * Never throws. A cancelled share sheet returns 'failed' without forcing a download.
 * @returns {Promise<'shared'|'downloaded'|'failed'>}
 */
export async function shareOrDownload(blob, filename = 'north-pole-noir-case.png', text = '') {
  if (!(blob instanceof Blob)) return 'failed';
  try {
    const file = new File([blob], filename, { type: blob.type || 'image/png' });
    const data = { files: [file], title: 'North Pole Noir', text };
    if (typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share(data);
        return 'shared';
      } catch (err) {
        if (err?.name === 'AbortError') return 'failed';
        // Share sheet refused (e.g. NotAllowedError): fall back to a download.
      }
    }
  } catch {
    // File constructor or canShare unavailable: fall back to a download.
  }
  try {
    download(blob, filename);
    return 'downloaded';
  } catch {
    return 'failed';
  }
}
