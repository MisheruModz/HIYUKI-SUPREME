import * as PImage from 'pureimage';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// Mesmo caminho rápido do cartão de boas-vindas: fotos em paralelo com cache e PNG de compressão leve.
import { getAvatar, getDefaultAvatar, encodePngFast } from './welcomeCard.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

// ===================== FONTES =====================
let fonts;
async function loadFonts() {
  if (!fonts) fonts = Promise.all([
    PImage.registerFont(path.join(ROOT, '../fonts/Carlito-Regular.ttf'), 'RankRegular').loadPromise(),
    PImage.registerFont(path.join(ROOT, '../fonts/Carlito-Bold.ttf'), 'RankBold').loadPromise()
  ]);
  return fonts;
}

// ===================== PALETA =====================
const palette = ['#c98a4b', '#c98a4b', '#c98a4b', '#f2b830', '#f2b830', '#f2b830', '#f2b830', '#56d5bd', '#56d5bd', '#56d5bd', '#56d5bd', '#77a9ff', '#77a9ff', '#77a9ff', '#77a9ff', '#c58aff', '#c58aff', '#c58aff', '#c58aff', '#c58aff', '#35e0bc', '#6ee9ff', '#a1d9ff', '#d7f5ff', '#ffe06b', '#ffb86b', '#fff0ad', '#ffffff'];
function color(index) { return palette[Math.max(0, Math.min(index, palette.length - 1))]; }
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const toRGB = (hex) => { const n = parseInt(String(hex).replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const px8 = (v) => (v <= 0 ? 0 : v >= 255 ? 255 : (v + 0.5) | 0);
const lighten = (rgb, k) => rgb.map((c) => c + (255 - c) * k);

// ===================== TEXTO =====================
// Remove emojis e símbolos que a fonte não desenha (viram quadradinhos).
function clean(value, fallback = '') {
  const text = String(value ?? '').normalize('NFC').replace(/[\u{1F000}-\u{1FFFF}\u{2190}-\u{2BFF}\u{FE00}-\u{FE0F}\u{200B}-\u{200F}\u{202A}-\u{202E}\u{2060}-\u{206F}\u{E000}-\u{F8FF}]/gu, '').replace(/\s+/g, ' ').trim();
  return text || fallback;
}
function fitText(ctx, value, maxWidth) {
  let text = String(value || '');
  while (text.length > 1 && ctx.measureText(text).width > maxWidth) text = text.slice(0, -2) + '…';
  return text;
}
function write(ctx, str, x, y, font, fill, align = 'left', shadow = true) {
  ctx.font = font; ctx.textAlign = align;
  if (shadow) { ctx.fillStyle = 'rgba(0,0,0,.30)'; ctx.fillText(str, x, y + 2); }
  ctx.fillStyle = fill; ctx.fillText(str, x, y);
}
// Diminui a fonte até o texto caber na largura.
function fitSize(ctx, str, family, maxWidth, start, min) {
  let size = start;
  ctx.font = `${size}pt ${family}`;
  while (size > min && ctx.measureText(str).width > maxWidth) { size -= 2; ctx.font = `${size}pt ${family}`; }
  return size;
}
const WHITE = '#ffffff';
const SOFT = 'rgba(232,240,255,.72)';
const MUTED = 'rgba(214,226,246,.55)';

// ===================== PIXELS: BLUR, FORMAS, VIDRO =====================
function boxBlurPass(src, dst, w, h, r, horizontal) {
  const len = horizontal ? w : h, lines = horizontal ? h : w;
  const stride = horizontal ? 4 : w * 4, lineStride = horizontal ? w * 4 : 4;
  const inv = 1 / (r + r + 1);
  for (let line = 0; line < lines; line++) {
    const base = line * lineStride;
    for (let c = 0; c < 3; c++) {
      const first = src[base + c], last = src[base + (len - 1) * stride + c];
      let acc = (r + 1) * first;
      for (let j = 0; j < r; j++) acc += src[base + Math.min(j, len - 1) * stride + c];
      for (let j = 0; j < len; j++) {
        const add = src[base + Math.min(j + r, len - 1) * stride + c];
        const sub = j - r - 1 >= 0 ? src[base + (j - r - 1) * stride + c] : first;
        acc += add - sub;
        dst[base + j * stride + c] = acc * inv;
      }
      void last;
    }
  }
}
function blurCopy(data, w, h, radius, passes = 3) {
  let a = new Uint8ClampedArray(data.length), b = new Uint8ClampedArray(data.length);
  for (let i = 0; i < data.length; i++) a[i] = data[i];
  const r = Math.max(1, Math.min(radius, (Math.min(w, h) >> 1) - 1));
  for (let p = 0; p < passes; p++) {
    boxBlurPass(a, b, w, h, r, true); [a, b] = [b, a];
    boxBlurPass(a, b, w, h, r, false); [a, b] = [b, a];
  }
  for (let i = 3; i < a.length; i += 4) a[i] = 255;
  return a;
}
function sdRR(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - (hw - r), qy = Math.abs(py - cy) - (hh - r);
  const ax = Math.max(qx, 0), ay = Math.max(qy, 0);
  return Math.sqrt(ax * ax + ay * ay) + Math.min(Math.max(qx, qy), 0) - r;
}
function bbox(W, H, x, y, w, h, pad) {
  return [Math.max(0, Math.floor(x - pad)), Math.min(W, Math.ceil(x + w + pad)), Math.max(0, Math.floor(y - pad)), Math.min(H, Math.ceil(y + h + pad))];
}
function dropShadow(d, W, H, x, y, w, h, r, { dy = 12, blur = 14, opacity = 0.27 } = {}) {
  const [x0, x1, y0, y1] = bbox(W, H, x, y + dy, w, h, blur * 3);
  const cx = x + w / 2, cy = y + dy + h / 2;
  const rr = Math.min(r, w / 2, h / 2);
  for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) {
    // miolo do cartão: será coberto depois, não precisa de sombra
    if ((px >= x + rr && px <= x + w - rr && py >= y + 2 && py <= y + h - 2) || (px >= x + 2 && px <= x + w - 2 && py >= y + rr && py <= y + h - rr)) continue;
    const ds = sdRR(px + 0.5, py + 0.5, cx, cy, w / 2, h / 2, r);
    const s = opacity * Math.exp(-Math.max(ds, 0) / blur);
    if (s < 0.004) continue;
    const i = (py * W + px) * 4, k = 1 - s;
    d[i] = px8(d[i] * k); d[i + 1] = px8(d[i + 1] * k); d[i + 2] = px8(d[i + 2] * k);
  }
}
// Cartão "liquid glass": fundo desfocado + tinta clara + luz na borda (mais forte no canto superior esquerdo).
function glassCard(d, glass, W, H, x, y, w, h, r, { tint = 0.11, nested = false, shadow = !nested, accent = null, accentAlpha = 0 } = {}) {
  if (shadow) dropShadow(d, W, H, x, y, w, h, r);
  const [x0, x1, y0, y1] = bbox(W, H, x, y, w, h, 2);
  const cx = x + w / 2, cy = y + h / 2, hw = w / 2, hh = h / 2, core = Math.max(r, 26);
  for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) {
    const sx = px + 0.5, sy = py + 0.5;
    // miolo (longe das bordas): só tinta e brilho, sem luz de borda
    const inCore = px >= x + core && px <= x + w - core && py >= y + core && py <= y + h - core;
    const dist = inCore ? -core : sdRR(sx, sy, cx, cy, hw, hh, r), cov = inCore ? 1 : clamp(0.5 - dist);
    if (cov <= 0) continue;
    const i = (py * W + px) * 4, depth = Math.max(0, -dist);
    const src = nested ? d : glass;
    let R = src[i], G = src[i + 1], B = src[i + 2];
    if (!nested) { const l = (R + G + B) / 3; R = l + (R - l) * 1.35; G = l + (G - l) * 1.35; B = l + (B - l) * 1.35; }
    const ty = (sy - y) / h, nx = (sx - cx) / hw, ny = (sy - cy) / hh;
    let t = tint * (1.35 - 0.7 * ty);
    if (accent && accentAlpha) { R += (accent[0] - R) * accentAlpha; G += (accent[1] - G) * accentAlpha; B += (accent[2] - B) * accentAlpha; }
    // brilho difuso no alto do vidro
    t += 0.07 * clamp(1 - ty * 2.4) * (0.6 + 0.4 * clamp(0.5 - nx * 0.5));
    // luz de borda: linha fina + halo interno
    let rim = 0, inner = 0;
    if (!inCore) {
      const lightDir = clamp(0.5 + (-nx * 0.7 - ny) / 2.4, 0, 1), backDir = clamp(0.5 + (nx * 0.6 + ny) / 2.4, 0, 1);
      const wgt = 0.28 + 0.72 * lightDir + 0.45 * backDir;
      rim = (Math.exp(-depth / 1.15) * 0.55 + Math.exp(-depth / 9) * 0.16) * wgt;
      inner = Math.exp(-depth / 12) * clamp(ny) * 0.10; // sombra interna na base (profundidade)
    }
    R = R + (255 - R) * clamp(t + rim); G = G + (255 - G) * clamp(t + rim); B = B + (255 - B) * clamp(t + rim);
    R *= 1 - inner; G *= 1 - inner; B *= 1 - inner;
    d[i] = px8(d[i] * (1 - cov) + R * cov); d[i + 1] = px8(d[i + 1] * (1 - cov) + G * cov); d[i + 2] = px8(d[i + 2] * (1 - cov) + B * cov); d[i + 3] = 255;
  }
}
function fillRR(d, W, H, x, y, w, h, r, rgb, alpha = 1, lift = 0) {
  const [x0, x1, y0, y1] = bbox(W, H, x, y, w, h, 1);
  const cx = x + w / 2, cy = y + h / 2;
  for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) {
    const cov = clamp(0.5 - sdRR(px + 0.5, py + 0.5, cx, cy, w / 2, h / 2, r));
    if (cov <= 0) continue;
    const ty = (py + 0.5 - y) / h, k = clamp(lift * (1 - ty * 2.2), 0, 1), a = cov * alpha, i = (py * W + px) * 4;
    d[i] = px8(d[i] * (1 - a) + (rgb[0] + (255 - rgb[0]) * k) * a);
    d[i + 1] = px8(d[i + 1] * (1 - a) + (rgb[1] + (255 - rgb[1]) * k) * a);
    d[i + 2] = px8(d[i + 2] * (1 - a) + (rgb[2] + (255 - rgb[2]) * k) * a);
  }
}
function orb(d, W, H, cx, cy, R, rgb, alpha) {
  const [x0, x1, y0, y1] = [Math.max(0, Math.floor(cx - R - 2)), Math.min(W, Math.ceil(cx + R + 2)), Math.max(0, Math.floor(cy - R - 2)), Math.min(H, Math.ceil(cy + R + 2))];
  for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) {
    const dx = px + 0.5 - cx, dy = py + 0.5 - cy, dist = Math.sqrt(dx * dx + dy * dy), cov = clamp(R - dist + 0.5);
    if (cov <= 0) continue;
    const t = (dx + dy) / (2 * R), k = 1 + 0.38 * -t, a = cov * alpha * (0.78 + 0.22 * smooth(1, 0.2, dist / R)), i = (py * W + px) * 4;
    d[i] = px8(d[i] * (1 - a) + clamp(rgb[0] * k, 0, 255) * a); d[i + 1] = px8(d[i + 1] * (1 - a) + clamp(rgb[1] * k, 0, 255) * a); d[i + 2] = px8(d[i + 2] * (1 - a) + clamp(rgb[2] * k, 0, 255) * a);
  }
}

// ===================== FUNDO =====================
function sampleBilinear(img, u, v) {
  const x = clamp(u, 0, img.width - 1.001), y = clamp(v, 0, img.height - 1.001), x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, W = img.width, s = img.data;
  const out = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const a = s[(y0 * W + x0) * 4 + c], b = s[(y0 * W + x0 + 1) * 4 + c], e = s[((y0 + 1) * W + x0) * 4 + c], f = s[((y0 + 1) * W + x0 + 1) * 4 + c];
    out[c] = (a * (1 - fx) + b * fx) * (1 - fy) + (e * (1 - fx) + f * fx) * fy;
  }
  return out;
}
function upscaleInto(src, sw, sh, d, W, H) {
  const fx = (sw - 1) / Math.max(1, W - 1), fy = (sh - 1) / Math.max(1, H - 1);
  for (let y = 0; y < H; y++) {
    const v = y * fy, y0 = v | 0, y1 = Math.min(sh - 1, y0 + 1), wy = v - y0;
    for (let x = 0; x < W; x++) {
      const u = x * fx, x0 = u | 0, x1 = Math.min(sw - 1, x0 + 1), wx = u - x0, o = (y * W + x) * 4;
      const a = (y0 * sw + x0) * 4, b = (y0 * sw + x1) * 4, c = (y1 * sw + x0) * 4, e = (y1 * sw + x1) * 4;
      for (let k = 0; k < 3; k++) d[o + k] = px8((src[a + k] * (1 - wx) + src[b + k] * wx) * (1 - wy) + (src[c + k] * (1 - wx) + src[e + k] * wx) * wy);
      d[o + 3] = 255;
    }
  }
}
// Desfoque barato: reduz pela metade, desfoca e amplia (o resultado é igual a olho nu).
function glassSource(d, W, H, radius) {
  const sw = W >> 1, sh = H >> 1, s = new Uint8ClampedArray(sw * sh * 4);
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    const o = (y * sw + x) * 4, a = ((y * 2) * W + x * 2) * 4, b = a + 4, c = a + W * 4, e = c + 4;
    for (let k = 0; k < 3; k++) s[o + k] = (d[a + k] + d[b + k] + d[c + k] + d[e + k]) >> 2;
    s[o + 3] = 255;
  }
  const blurred = blurCopy(s, sw, sh, Math.max(2, radius >> 1), 3), out = new Uint8ClampedArray(W * H * 4);
  upscaleInto(blurred, sw, sh, out, W, H);
  return out;
}
// Fundo estilo Apple Music: a foto vira um mar de cor desfocado (feito em 1/4 da resolução), com esferas por trás do vidro.
function paintBackground(d, W, H, accents, photo, orbs) {
  const f = 4, sw = Math.ceil(W / f), sh = Math.ceil(H / f), s = new Uint8ClampedArray(sw * sh * 4);
  const [c1, c2] = [[9, 13, 28], [26, 16, 48]];
  const scale = photo ? Math.max(sw / photo.width, sh / photo.height) : 1;
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    const i = (y * sw + x) * 4, tx = x / sw, ty = y / sh, t = clamp(tx * 0.3 + ty * 0.7);
    let r = c1[0] + (c2[0] - c1[0]) * t, g = c1[1] + (c2[1] - c1[1]) * t, b = c1[2] + (c2[2] - c1[2]) * t;
    if (photo) {
      const [pr, pg, pb] = sampleBilinear(photo, (x - sw / 2) / scale + photo.width / 2, (y - sh / 2) / scale + photo.height / 2), l = (pr + pg + pb) / 3;
      r = r * 0.45 + (l + (pr - l) * 1.7) * 0.38; g = g * 0.45 + (l + (pg - l) * 1.7) * 0.38; b = b * 0.45 + (l + (pb - l) * 1.7) * 0.38;
    }
    // lavagem de cor (garante um fundo colorido mesmo com foto sem cor)
    const wa = clamp(1 - Math.sqrt((tx - 0.1) ** 2 + (ty - 0.05) ** 2) * 1.3) * 0.5, wb = clamp(1 - Math.sqrt((tx - 0.95) ** 2 + (ty - 0.55) ** 2) * 1.4) * 0.45, wc = clamp(1 - Math.sqrt((tx - 0.2) ** 2 + (ty - 1) ** 2) * 1.3) * 0.45, keep = 1 - wa - wb - wc;
    const A = accents[0], B = accents[1 % accents.length], C = accents[2 % accents.length];
    s[i] = px8(r * keep + A[0] * wa + B[0] * wb + C[0] * wc); s[i + 1] = px8(g * keep + A[1] * wa + B[1] * wb + C[1] * wc); s[i + 2] = px8(b * keep + A[2] * wa + B[2] * wb + C[2] * wc); s[i + 3] = 255;
  }
  const soft = blurCopy(s, sw, sh, Math.max(2, Math.round(sw / 14)), 3);
  upscaleInto(soft, sw, sh, d, W, H);
  for (const [cx, cy, R, ci, a] of orbs) orb(d, W, H, cx, cy, R, accents[ci % accents.length], a);
}

// ===================== FOTOS E MEDALHAS =====================
// Reduz a foto (média por área) para no máximo `max` px: amostragem mais limpa e bem mais rápida.
const shrinkCache = new WeakMap();
function shrink(img, max = 384) {
  if (!img || Math.max(img.width, img.height) <= max) return img;
  if (shrinkCache.has(img)) return shrinkCache.get(img);
  const f = Math.ceil(Math.max(img.width, img.height) / max), nw = Math.floor(img.width / f), nh = Math.floor(img.height / f), out = new Uint8ClampedArray(nw * nh * 4), n = f * f;
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
    let r = 0, g = 0, b = 0;
    for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) { const o = ((y * f + j) * img.width + (x * f + i)) * 4; r += img.data[o]; g += img.data[o + 1]; b += img.data[o + 2]; }
    const o = (y * nw + x) * 4; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
  }
  const small = { width: nw, height: nh, data: out };
  shrinkCache.set(img, small);
  return small;
}
// Foto do usuário/grupo; se não houver (ou privacidade), usa a foto padrão.
async function photoOf(socket, jid, more = []) {
  const jids = [jid, ...more].filter((value) => typeof value === 'string' && value.includes('@'));
  const [found, fallback] = await Promise.all([jids.length ? getAvatar(socket, jids).catch(() => null) : null, getDefaultAvatar().catch(() => null)]);
  return shrink(found || fallback);
}
function drawPhoto(d, W, H, photo, x, y, size, r, shadow = true) {
  if (shadow) dropShadow(d, W, H, x, y, size, size, r, { dy: 12, blur: 14, opacity: 0.38 });
  const [x0, x1, y0, y1] = bbox(W, H, x, y, size, size, 1);
  const cx = x + size / 2, cy = y + size / 2;
  const side = photo ? Math.min(photo.width, photo.height) : 1, ox = photo ? (photo.width - side) / 2 : 0, oy = photo ? (photo.height - side) / 2 : 0;
  for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) {
    const dist = sdRR(px + 0.5, py + 0.5, cx, cy, size / 2, size / 2, r), cov = clamp(0.5 - dist);
    if (cov <= 0) continue;
    const i = (py * W + px) * 4;
    let rgb = [52, 67, 92];
    if (photo) rgb = sampleBilinear(photo, ox + (px + 0.5 - x) / size * side, oy + (py + 0.5 - y) / size * side);
    const depth = Math.max(0, -dist), edge = Math.exp(-depth / 1.2) * 0.5, gloss = clamp(1 - (py - y) / size * 2.2) * 0.07;
    const k = clamp(edge + gloss);
    d[i] = px8(d[i] * (1 - cov) + (rgb[0] + (255 - rgb[0]) * k) * cov); d[i + 1] = px8(d[i + 1] * (1 - cov) + (rgb[1] + (255 - rgb[1]) * k) * cov); d[i + 2] = px8(d[i + 2] * (1 - cov) + (rgb[2] + (255 - rgb[2]) * k) * cov);
  }
}
// Medalha de vidro colorido com estrela.
function drawMedal(im, d, W, H, cx, cy, size, index) {
  const rgb = toRGB(color(index)), R = size / 2;
  dropShadow(d, W, H, cx - R, cy - R, size, size, R, { dy: 6, blur: 8, opacity: 0.35 });
  for (let py = Math.max(0, Math.floor(cy - R - 2)); py < Math.min(H, Math.ceil(cy + R + 2)); py++) for (let px = Math.max(0, Math.floor(cx - R - 2)); px < Math.min(W, Math.ceil(cx + R + 2)); px++) {
    const dx = px + 0.5 - cx, dy = py + 0.5 - cy, dist = Math.sqrt(dx * dx + dy * dy), cov = clamp(R - dist + 0.5);
    if (cov <= 0) continue;
    const t = clamp((-dx * 0.55 - dy * 0.85) / R * 0.5 + 0.5), depth = R - dist;
    const base = 0.55 + 0.55 * t, rim = Math.exp(-depth / 1.3) * 0.75, halo = Math.exp(-depth / 7) * 0.18 * t;
    const sq = Math.sqrt((dx + R * 0.32) * (dx + R * 0.32) + (dy + R * 0.38) * (dy + R * 0.38)) / (R * 0.28), spec = Math.exp(-(sq * sq)) * 0.55;
    const k = clamp(rim + halo + spec);
    const i = (py * W + px) * 4;
    const r = clamp(rgb[0] * base, 0, 255), g = clamp(rgb[1] * base, 0, 255), b = clamp(rgb[2] * base, 0, 255);
    d[i] = px8(d[i] * (1 - cov) + (r + (255 - r) * k) * cov); d[i + 1] = px8(d[i + 1] * (1 - cov) + (g + (255 - g) * k) * cov); d[i + 2] = px8(d[i + 2] * (1 - cov) + (b + (255 - b) * k) * cov);
  }
  const ctx = im.getContext('2d'), points = 5 + Math.min(3, Math.floor(index / 7));
  ctx.fillStyle = 'rgba(14,20,38,.82)'; ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + i * Math.PI / points, rr = i % 2 === 0 ? R * 0.56 : R * 0.25;
    const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
    if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  }
  ctx.closePath(); ctx.fill();
}
function progressBar(d, W, H, x, y, w, h, progress, rgb) {
  fillRR(d, W, H, x, y, w, h, h / 2, [255, 255, 255], 0.16);
  const fillW = Math.max(h, w * clamp(progress || 0));
  fillRR(d, W, H, x, y, fillW, h, h / 2, rgb, 0.95, 0.45);
  const knobX = x + fillW - h / 2;
  fillRR(d, W, H, knobX - h * 0.15, y - h * 0.25, h * 1.3, h * 1.5, h * 0.65, [255, 255, 255], 0.9);
}

function encode(im) { return encodePngFast(im.data, im.width, im.height); }
const nf = (n) => Number(n || 0).toLocaleString('pt-BR');

function newScene(W, H, accents, photo, orbs) {
  const im = PImage.make(W, H), d = im.data;
  paintBackground(d, W, H, accents, photo, orbs);
  const glass = glassSource(d, W, H, 18);
  return { im, d, glass, ctx: im.getContext('2d') };
}
const chipLabel = (ctx, x, y, label) => write(ctx, label, x, y, '12pt RankBold', MUTED, 'left', false);

// ===================== RANK (LISTA) =====================
export async function renderLeaderboard({ socket, groupName, groupJid, requester, rows, page = 1, pageSize = 8, totalMembers = 0 }) {
  await loadFonts();
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  page = Math.max(1, Math.min(pages, page));
  const part = rows.slice((page - 1) * pageSize, page * pageSize);
  const W = 1000, rowH = 110, gap = 16, top = 232, H = top + part.length * (rowH + gap) + 56;
  const [groupPhoto, requesterPhoto, ...photos] = await Promise.all([
    photoOf(socket, groupJid),
    requester?.jid ? photoOf(socket, requester.jid, requester.alts || []) : null,
    ...part.map((user) => photoOf(socket, user.id))
  ]);
  const lead = part[0] || { rankIndex: 0 };
  const accents = [toRGB(color(lead.rankIndex)), [92, 140, 255], [190, 110, 255], [60, 210, 190]];
  const { im, d, glass, ctx } = newScene(W, H, accents, groupPhoto, [[120, 120, 150, 1, 0.5], [900, 330, 110, 2, 0.5], [90, H - 160, 130, 3, 0.45], [930, H - 120, 90, 0, 0.5], [560, 215, 55, 0, 0.45]]);

  // Cabeçalho (estilo "capa de playlist")
  glassCard(d, glass, W, H, 40, 40, 920, 164, 48, { tint: 0.12 });
  drawPhoto(d, W, H, groupPhoto, 66, 62, 120, 32);
  write(ctx, 'RANK DE MENSAGENS', 214, 98, '15pt RankBold', MUTED, 'left', false);
  ctx.font = '34pt RankBold'; write(ctx, fitText(ctx, clean(groupName, 'Grupo'), 400), 214, 142, '34pt RankBold', WHITE);
  write(ctx, `${nf(rows.length)} participantes  •  ${nf(totalMembers)} membros`, 214, 176, '17pt RankRegular', SOFT, 'left', false);
  // página + quem pediu o ranking (com a foto)
  glassCard(d, glass, W, H, 650, 64, 278, 44, 22, { tint: 0.14, shadow: false });
  write(ctx, `Página ${page}/${pages}`, 789, 94, '17pt RankBold', WHITE, 'center', false);
  if (requester?.jid) {
    glassCard(d, glass, W, H, 650, 122, 278, 62, 31, { tint: 0.14, shadow: false });
    drawPhoto(d, W, H, requesterPhoto, 659, 131, 44, 22, false);
    write(ctx, 'PEDIDO POR', 716, 146, '11pt RankBold', MUTED, 'left', false);
    ctx.font = '17pt RankBold';
    write(ctx, fitText(ctx, clean(requester.name, 'Usuário'), 196), 716, 168, '17pt RankBold', WHITE, 'left', false);
  }

  // Linhas (estilo faixas de música)
  part.forEach((user, pos) => {
    const y = top + pos * (rowH + gap), number = pos + (page - 1) * pageSize + 1, rgb = toRGB(color(user.rankIndex));
    glassCard(d, glass, W, H, 40, y, 920, rowH, 40, { tint: 0.10 });
    const numColor = number === 1 ? '#ffd36b' : number === 2 ? '#e3eaf6' : number === 3 ? '#f0a874' : 'rgba(255,255,255,.72)';
    write(ctx, String(number), 84, y + 66, `${number > 99 ? 20 : 26}pt RankBold`, numColor, 'center');
    drawPhoto(d, W, H, photos[pos], 118, y + 17, 76, 22);
    ctx.font = '23pt RankBold';
    write(ctx, fitText(ctx, clean(user.name, 'Usuário'), 430), 218, y + 40, '23pt RankBold', WHITE);
    // chip da patente
    ctx.font = '15pt RankBold';
    const chipW = Math.min(300, ctx.measureText(user.rank).width + 62);
    glassCard(d, glass, W, H, 218, y + 50, chipW, 30, 15, { nested: true, tint: 0.07, accent: rgb, accentAlpha: 0.22 });
    drawMedal(im, d, W, H, 235, y + 65, 20, user.rankIndex);
    write(ctx, user.rank, 252, y + 71, '15pt RankBold', WHITE, 'left', false);
    ctx.font = '14pt RankRegular';
    const nextText = user.nextRank ? `faltam ${nf(user.remaining)} para ${user.nextRank}` : 'patente máxima';
    write(ctx, fitText(ctx, nextText, 690 - (218 + chipW + 12)), 218 + chipW + 14, y + 71, '14pt RankRegular', MUTED, 'left', false);
    progressBar(d, W, H, 218, y + 90, 470, 6, user.progress, rgb);
    // contagem à direita
    write(ctx, nf(user.messages), 928, y + 56, '30pt RankBold', WHITE, 'right');
    write(ctx, 'mensagens', 928, y + 80, '14pt RankRegular', SOFT, 'right', false);
  });
  write(ctx, 'Hiyuki  •  Santuário de Gelo', W / 2, H - 24, '13pt RankRegular', MUTED, 'center', false);
  return encode(im);
}

// ===================== PERFIL =====================
export async function renderRankProfile({ socket, jid, name, number, rank, groupName, groupJid, totalMembers, dateParts, position }) {
  await loadFonts();
  const W = 1000, H = 740, rgb = toRGB(color(rank.rankIndex));
  const [photo, groupPhoto] = await Promise.all([photoOf(socket, jid), photoOf(socket, groupJid)]);
  const { im, d, glass, ctx } = newScene(W, H, [rgb, [92, 140, 255], [190, 110, 255], [60, 210, 190]], photo, [[110, 110, 140, 1, 0.5], [900, 200, 120, 2, 0.5], [850, 690, 140, 3, 0.45], [100, 640, 90, 0, 0.5]]);
  glassCard(d, glass, W, H, 40, 40, 920, 660, 60, { tint: 0.10 });
  drawPhoto(d, W, H, photo, 84, 84, 290, 66);
  drawMedal(im, d, W, H, 350, 350, 84, rank.rankIndex);

  write(ctx, 'PERFIL DE PATENTE', 410, 118, '15pt RankBold', MUTED, 'left', false);
  // grupo (foto + nome) no canto
  glassCard(d, glass, W, H, 640, 76, 276, 56, 28, { tint: 0.14, shadow: false });
  drawPhoto(d, W, H, groupPhoto, 649, 85, 38, 19, false);
  ctx.font = '16pt RankBold';
  write(ctx, fitText(ctx, clean(groupName, 'Grupo'), 200), 698, 111, '16pt RankBold', WHITE, 'left', false);
  const nameSize = fitSize(ctx, clean(name, 'Usuário'), 'RankBold', 500, 40, 24);
  write(ctx, fitText(ctx, clean(name, 'Usuário'), 500), 410, 176, `${nameSize}pt RankBold`, WHITE);
  write(ctx, `Número: ${number || 'Oculto'}`, 410, 214, '18pt RankRegular', SOFT, 'left', false);
  ctx.font = '24pt RankBold';
  const rankW = Math.min(500, ctx.measureText(rank.rank).width + 84);
  glassCard(d, glass, W, H, 410, 244, rankW, 58, 29, { nested: true, tint: 0.07, accent: rgb, accentAlpha: 0.26 });
  drawMedal(im, d, W, H, 441, 273, 34, rank.rankIndex);
  write(ctx, fitText(ctx, rank.rank, 440), 466, 282, '24pt RankBold', WHITE, 'left', false);
  if (position) write(ctx, `#${nf(position)} no ranking do grupo`, 410, 342, '17pt RankRegular', SOFT, 'left', false);

  // barra de progresso (estilo player)
  progressBar(d, W, H, 84, 410, 832, 10, rank.progress, rgb);
  write(ctx, `${nf(rank.messages)} msgs`, 84, 452, '15pt RankBold', SOFT, 'left', false);
  write(ctx, rank.nextRank ? `${rank.nextRank}  •  ${nf(rank.nextAt)}` : 'Patente máxima', 916, 452, '15pt RankBold', SOFT, 'right', false);

  const fields = [
    ['MENSAGENS', nf(rank.messages)],
    ['POSIÇÃO', position ? `#${nf(position)}` : '—'],
    ['PRÓXIMA PATENTE', rank.nextRank ? `${nf(rank.remaining)} • ${rank.nextRank}` : 'Rank máximo'],
    ['GRUPO', clean(groupName, 'Grupo')],
    ['MEMBROS', nf(totalMembers)],
    ['ATUALIZADO', `${dateParts?.dia || ''} ${String(dateParts?.mes || '').slice(0, 3)} ${dateParts?.ano || ''} • ${String(dateParts?.hora || '').slice(0, 5)}`.trim()]
  ];
  fields.forEach(([label, value], i) => {
    const col = i % 3, row = Math.floor(i / 3), x = 84 + col * 282, y = 490 + row * 100;
    glassCard(d, glass, W, H, x, y, 268, 84, 28, { nested: true, tint: 0.075 });
    chipLabel(ctx, x + 22, y + 30, label);
    ctx.font = '19pt RankBold';
    write(ctx, fitText(ctx, value, 226), x + 22, y + 62, '19pt RankBold', WHITE, 'left', false);
  });
  return encode(im);
}

// ===================== PROMOÇÃO DE PATENTE =====================
export async function renderRankPromotion({ socket, jid, name, rank, previousRank }) {
  await loadFonts();
  const W = 1100, H = 650, rgb = toRGB(color(rank.rankIndex));
  const photo = await photoOf(socket, jid);
  const { im, d, glass, ctx } = newScene(W, H, [rgb, [92, 140, 255], [190, 110, 255], [60, 210, 190]], photo, [[120, 100, 150, 1, 0.5], [1000, 150, 120, 2, 0.5], [960, 600, 150, 3, 0.45], [60, 580, 100, 0, 0.5]]);
  glassCard(d, glass, W, H, 34, 30, 1032, 590, 64, { tint: 0.10 });
  glassCard(d, glass, W, H, 330, 58, 440, 48, 24, { nested: true, tint: 0.09, accent: rgb, accentAlpha: 0.2 });
  write(ctx, 'CONQUISTA DESBLOQUEADA', 550, 91, '16pt RankBold', WHITE, 'center', false);

  drawPhoto(d, W, H, photo, 92, 152, 256, 64);
  drawMedal(im, d, W, H, 332, 396, 96, rank.rankIndex);

  write(ctx, 'PARABÉNS', 412, 184, '16pt RankBold', MUTED, 'left', false);
  const nameSize = fitSize(ctx, clean(name, 'Usuário'), 'RankBold', 610, 40, 24);
  write(ctx, fitText(ctx, clean(name, 'Usuário'), 610), 412, 238, `${nameSize}pt RankBold`, WHITE);
  write(ctx, 'Você alcançou a patente', 412, 282, '18pt RankRegular', SOFT, 'left', false);
  const rankSize = fitSize(ctx, rank.rank, 'RankBold', 620, 50, 26);
  write(ctx, rank.rank, 412, 282 + 20 + rankSize * 1.1, `${rankSize}pt RankBold`, `rgb(${px8(lighten(rgb, 0.25)[0])},${px8(lighten(rgb, 0.25)[1])},${px8(lighten(rgb, 0.25)[2])})`);
  if (previousRank) write(ctx, `Patente anterior: ${previousRank}`, 412, 282 + 20 + rankSize * 1.1 + 36, '16pt RankRegular', MUTED, 'left', false);

  const y = 456;
  glassCard(d, glass, W, H, 92, y, 440, 92, 30, { nested: true, tint: 0.08 });
  glassCard(d, glass, W, H, 560, y, 448, 92, 30, { nested: true, tint: 0.08 });
  chipLabel(ctx, 118, y + 32, 'MENSAGENS ENVIADAS');
  write(ctx, nf(rank.messages), 118, y + 72, '30pt RankBold', WHITE, 'left', false);
  chipLabel(ctx, 586, y + 33, rank.nextRank ? 'PRÓXIMO OBJETIVO' : 'JORNADA COMPLETA');
  ctx.font = '20pt RankBold';
  write(ctx, fitText(ctx, rank.nextRank ? `${nf(rank.remaining)} msgs até ${rank.nextRank}` : 'Patente máxima alcançada!', 400), 586, y + 72, '20pt RankBold', WHITE, 'left', false);
  progressBar(d, W, H, 92, 570, 916, 10, rank.progress, rgb);
  write(ctx, 'Continue participando para conquistar a próxima patente', W / 2, 606, '14pt RankRegular', MUTED, 'center', false);
  return encode(im);
}

// Aquecimento: carrega fontes e a foto padrão logo após ligar, para o 1º cartão já sair rápido.
setTimeout(() => { loadFonts().then(() => getDefaultAvatar()).catch(() => {}); }, 7000).unref?.();
