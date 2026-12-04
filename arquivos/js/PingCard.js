import * as PImage from 'pureimage';
import axios from 'axios';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const W = 1100;
const H = 845;
const BG_URL = 'https://raw.githubusercontent.com/MisheruModz/MisheruModz_Upload/main/uploads/1795142789954_1ce37940.jpg';
const ART_URL = 'https://raw.githubusercontent.com/MisheruModz/MisheruModz_Upload/main/uploads/1795234397582_de9aa0a0.jpg';
const ART_SIZE = 280;

const CACHE_DIR = path.join(__dirname, '../imagem');
const BG_CACHE = path.join(CACHE_DIR, `ping-fundo-${W}x${H}.png`);
const ART_CACHE = path.join(CACHE_DIR, `ping-arte-${ART_SIZE}.png`);
function migrateLegacy(oldFile, newFile) {
try {
if (!fs.existsSync(oldFile)) return;
if (!fs.existsSync(newFile)) {
fs.mkdirSync(path.dirname(newFile), { recursive: true });
fs.renameSync(oldFile, newFile);
} else {
fs.unlinkSync(oldFile);
}
} catch {}
}
for (const legacy of [`ping-fundo-${W}x${H}.png`, `ping-arte-${ART_SIZE}.png`]) migrateLegacy(path.join(__dirname, '../../database', legacy), path.join(CACHE_DIR, legacy));
try { fs.unlinkSync(path.join(__dirname, '../../database/ping-fundo.jpg')); } catch {}

// Tema: vermelho de templo japonês (shu-iro), creme e dourado
const RED = '#d3381c';
const RED_LIGHT = '#e8553b';
const RED_DEEP = '#9e1b1b';
const INK = '#2b1411';
const GRAY = '#8a6f68';
const GOLD = '#d4a64a';
const CREAM = [255, 244, 232];

let fontsReady;
let templatePromise = null;
let templateInfo = { degraded: false, builtAt: 0 };

async function loadFonts() {
if (!fontsReady) {
const regular = PImage.registerFont(path.join(__dirname, '../fonts/Carlito-Regular.ttf'), 'PingSans');
const bold = PImage.registerFont(path.join(__dirname, '../fonts/Carlito-Bold.ttf'), 'PingSansBold');
fontsReady = Promise.all([regular.loadPromise(), bold.loadPromise()]);
}
return fontsReady;
}

// ===== PNG rápido (zlib nível 4): o encoder padrão do PureImage usa nível 9 e demora muito =====
const crcTable = (() => {
const table = new Int32Array(256);
for (let n = 0; n < 256; n++) {
let c = n;
for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
table[n] = c;
}
return table;
})();

function crc32(buffer) {
if (typeof zlib.crc32 === 'function') return zlib.crc32(buffer) >>> 0;
let c = -1;
for (let i = 0; i < buffer.length; i++) c = crcTable[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
return (c ^ -1) >>> 0;
}

function pngChunk(type, data) {
const out = Buffer.alloc(12 + data.length);
out.writeUInt32BE(data.length, 0);
out.write(type, 4, 'ascii');
data.copy(out, 8);
out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
return out;
}

export function encodePngFast(rgba, width, height) {
const stride = width * 3 + 1;
const raw = Buffer.alloc(stride * height);
let o = 0;
for (let y = 0; y < height; y++) {
raw[o++] = 0;
let i = y * width * 4;
for (let x = 0; x < width; x++, i += 4) {
raw[o++] = rgba[i];
raw[o++] = rgba[i + 1];
raw[o++] = rgba[i + 2];
}
}
const header = Buffer.alloc(13);
header.writeUInt32BE(width, 0);
header.writeUInt32BE(height, 4);
header[8] = 8;
header[9] = 2;
return Buffer.concat([
Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
pngChunk('IHDR', header),
pngChunk('IDAT', zlib.deflateSync(raw, { level: 4 })),
pngChunk('IEND', Buffer.alloc(0))
]);
}

// ===== imagens: baixa 1 vez, reduz e guarda em disco (nas próximas vezes não decodifica a imagem grande) =====
async function decodeImage(buffer) {
if (!buffer?.length) return null;
try {
if (buffer[0] === 0x89 && buffer[1] === 0x50) return await PImage.decodePNGFromStream(Readable.from([buffer]));
if (buffer[0] === 0xff && buffer[1] === 0xd8) return await PImage.decodeJPEGFromStream(Readable.from([buffer]));
} catch {}
return null;
}

async function downloadDecoded(url, timeout = 20000) {
try {
const response = await axios.get(url, { responseType: 'arraybuffer', timeout, maxContentLength: 25 * 1024 * 1024, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; HiyukiBot/2.0)' } });
const decoded = await decodeImage(Buffer.from(response.data));
if (!decoded) throw new Error('formato não reconhecido (use JPEG normal ou PNG)');
return decoded;
} catch (error) {
console.warn(`[ping] Não consegui carregar a imagem ${url}: ${error?.message || error}`);
return null;
}
}

// Foto de perfil de quem pediu o ping (miniatura de ~96px: baixa e decodifica rápido), com cache de 10 min.
const AVATAR_SIZE = 54;
const avatarCache = new Map();

async function getRequesterAvatar(socket, jids) {
const list = [...new Set((jids || []).filter((jid) => typeof jid === 'string' && jid.includes('@')))].slice(0, 3);
const key = list[0];
if (!socket || !key) return null;
const hit = avatarCache.get(key);
if (hit && hit.expires > Date.now()) return hit.data;
const work = (async () => {
for (const jid of list) {
try {
const url = await socket.profilePictureUrl(jid, 'preview', 4000);
if (!url) continue;
const decoded = await downloadDecoded(url, 4000);
if (decoded) return resizeCover(decoded, AVATAR_SIZE, AVATAR_SIZE, 0.5, 0.4);
} catch {}
}
return null;
})();
const data = await Promise.race([work, new Promise((resolve) => setTimeout(() => resolve(null), 5000))]);
avatarCache.set(key, { data, expires: Date.now() + (data ? 10 * 60 * 1000 : 60 * 1000) });
return data;
}

// Recorta (cover) e reduz por média de área; devolve RGBA width x height.
function resizeCover(src, tw, th, fx = 0.5, fy = 0.5) {
const out = new Uint8ClampedArray(tw * th * 4);
const scale = Math.max(tw / src.width, th / src.height);
const cropW = tw / scale;
const cropH = th / scale;
const ox = (src.width - cropW) * fx;
const oy = (src.height - cropH) * fy;
const step = 1 / scale;
const data = src.data;
for (let y = 0; y < th; y++) {
const sy0 = oy + y * step;
const sy1 = sy0 + step;
for (let x = 0; x < tw; x++) {
const sx0 = ox + x * step;
const sx1 = sx0 + step;
let r = 0, g = 0, b = 0, n = 0;
const ya = Math.max(0, Math.floor(sy0));
const yb = Math.min(src.height, Math.max(ya + 1, Math.ceil(sy1)));
const xa = Math.max(0, Math.floor(sx0));
const xb = Math.min(src.width, Math.max(xa + 1, Math.ceil(sx1)));
for (let yy = ya; yy < yb; yy++) {
let i = (yy * src.width + xa) * 4;
for (let xx = xa; xx < xb; xx++, i += 4) {
r += data[i];
g += data[i + 1];
b += data[i + 2];
n++;
}
}
const k = (y * tw + x) * 4;
out[k] = r / n;
out[k + 1] = g / n;
out[k + 2] = b / n;
out[k + 3] = 255;
}
}
return out;
}

async function loadScaled(url, cacheFile, tw, th, fy) {
try {
if (fs.existsSync(cacheFile)) {
const cachedImage = await decodeImage(fs.readFileSync(cacheFile));
if (cachedImage && cachedImage.width === tw && cachedImage.height === th) return new Uint8ClampedArray(cachedImage.data);
}
} catch {}
const source = await downloadDecoded(url);
if (!source) return null;
const scaled = resizeCover(source, tw, th, 0.5, fy);
try {
fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
fs.writeFileSync(cacheFile, encodePngFast(scaled, tw, th));
} catch {}
return scaled;
}

// ===== desenho por pixels =====
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const hex = (value) => [parseInt(value.slice(1, 3), 16), parseInt(value.slice(3, 5), 16), parseInt(value.slice(5, 7), 16)];

function mix(data, index, r, g, b, alpha) {
if (alpha <= 0) return;
data[index] += (r - data[index]) * alpha;
data[index + 1] += (g - data[index + 1]) * alpha;
data[index + 2] += (b - data[index + 2]) * alpha;
data[index + 3] = 255;
}

function sdRound(px, py, x, y, w, h, r) {
const qx = Math.abs(px - (x + w / 2)) - (w / 2 - r);
const qy = Math.abs(py - (y + h / 2)) - (h / 2 - r);
return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function box(canvas, x, y, w, h, r, o = {}) {
const { width, height, data } = canvas;
const c1 = hex(o.c1 || '#ffffff');
const c2 = hex(o.c2 || o.c1 || '#ffffff');
const alpha = o.alpha ?? 1;
const spread = o.shadow ? 22 : 0;
const x0 = Math.max(0, Math.floor(x - spread));
const x1 = Math.min(width - 1, Math.ceil(x + w + spread));
const y0 = Math.max(0, Math.floor(y - spread));
const y1 = Math.min(height - 1, Math.ceil(y + h + spread + 8));
const border = o.border ? hex(o.border) : null;
for (let py = y0; py <= y1; py++) {
for (let px = x0; px <= x1; px++) {
const index = (py * width + px) * 4;
const d = sdRound(px + 0.5, py + 0.5, x, y, w, h, r);
if (d > 0) {
if (spread) {
const sd = sdRound(px + 0.5, py + 0.5 - 7, x, y, w, h, r);
if (sd < spread) mix(data, index, 70, 20, 14, o.shadow * Math.pow(clamp01(1 - sd / spread), 2));
}
continue;
}
const cover = clamp01(0.5 - d);
const t = clamp01(((px - x) / w + (py - y) / h) / 2);
mix(data, index, c1[0] + (c2[0] - c1[0]) * t, c1[1] + (c2[1] - c1[1]) * t, c1[2] + (c2[2] - c1[2]) * t, alpha * cover);
if (o.gloss) mix(data, index, 255, 255, 255, o.gloss * (1 - clamp01((py - y) / (h * 0.55))) * cover);
if (border && d > -(o.borderWidth || 2.5)) mix(data, index, border[0], border[1], border[2], (o.borderAlpha ?? 1) * cover);
}
}
}

function disc(canvas, cx, cy, radius, color, alpha = 1, clip = null) {
const { width, height, data } = canvas;
const rgb = hex(color);
for (let py = Math.max(0, Math.floor(cy - radius - 2)); py <= Math.min(height - 1, Math.ceil(cy + radius + 2)); py++) {
for (let px = Math.max(0, Math.floor(cx - radius - 2)); px <= Math.min(width - 1, Math.ceil(cx + radius + 2)); px++) {
let cover = clamp01(radius - Math.hypot(px + 0.5 - cx, py + 0.5 - cy) + 0.5);
if (clip) cover *= clamp01(0.5 - sdRound(px + 0.5, py + 0.5, clip.x, clip.y, clip.w, clip.h, clip.r));
mix(data, (py * width + px) * 4, rgb[0], rgb[1], rgb[2], cover * alpha);
}
}
}

function ring(canvas, cx, cy, radius, thickness, color, alpha = 1) {
const { width, height, data } = canvas;
const rgb = hex(color);
for (let py = Math.floor(cy - radius - 3); py <= Math.ceil(cy + radius + 3); py++) {
for (let px = Math.floor(cx - radius - 3); px <= Math.ceil(cx + radius + 3); px++) {
if (px < 0 || py < 0 || px >= width || py >= height) continue;
const dist = Math.hypot(px + 0.5 - cx, py + 0.5 - cy);
const cover = clamp01(thickness / 2 - Math.abs(dist - (radius - thickness / 2)) + 0.5);
mix(data, (py * width + px) * 4, rgb[0], rgb[1], rgb[2], cover * alpha);
}
}
}

function bar(canvas, x, y, w, h, color, alpha = 1) {
box(canvas, x, y, w, h, Math.min(w, h) / 2, { c1: color, alpha });
}

function fit(ctx, value, maxWidth) {
let out = String(value ?? '');
if (ctx.measureText(out).width <= maxWidth) return out;
while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) out = out.slice(0, -1);
return `${out.trimEnd()}…`;
}

function clean(value) {
return String(value ?? '').normalize('NFKC').replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}‍️]/gu, '').replace(/\s+/g, ' ').trim();
}

function text(ctx, value, x, y, font, color, align = 'left', maxWidth = 0) {
ctx.textAlign = align;
ctx.font = font;
ctx.fillStyle = color;
ctx.fillText(maxWidth ? fit(ctx, value, maxWidth) : String(value ?? ''), x, y);
}

function userIcon(canvas, cx, cy, color) {
disc(canvas, cx, cy - 6, 8, color);
box(canvas, cx - 13, cy + 5, 26, 14, 7, { c1: color });
}

function plusIcon(canvas, cx, cy, color) {
bar(canvas, cx - 12, cy - 2, 24, 4, color);
bar(canvas, cx - 2, cy - 12, 4, 24, color);
}

function xIcon(canvas, cx, cy, color) {
for (let i = -7; i <= 7; i += 0.7) {
disc(canvas, cx + i, cy + i, 2.2, color);
disc(canvas, cx + i, cy - i, 2.2, color);
}
}

function searchIcon(canvas, cx, cy, color, bg) {
disc(canvas, cx - 2, cy - 2, 7.5, color);
disc(canvas, cx - 2, cy - 2, 5, bg);
const { width, data } = canvas;
const rgb = hex(color);
for (let i = 0; i < 9; i++) {
const px = Math.round(cx + 4 + i * 0.7);
const py = Math.round(cy + 4 + i * 0.7);
for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) mix(data, ((py + dy) * width + px + dx) * 4, rgb[0], rgb[1], rgb[2], 1);
}
}

// ===== layout =====
const ROW_Y = 438;
const BANNER = { x: 40, y: 112, w: 1020, h: 285, r: 46 };
const ART = { x: 755, y: 100, size: ART_SIZE };
const PILL_COLORS = [['#f7c9b8', INK], ['#e8836a', '#ffffff'], ['#b8372b', '#ffffff'], ['#5e1d18', '#ffffff'], ['#ffffff', INK]];
const TALL = [
{ x: 40, c1: '#f08a6e', c2: '#b3261e', label: 'RAM usada', unit: 'MB' },
{ x: 177, c1: '#b25a4a', c2: '#4a1410', label: 'RAM total', unit: 'GB' }
];

// Parte estática (fundo, formas, textos fixos): desenhada UMA vez e guardada em memória.
async function buildTemplate() {
await loadFonts();
const canvas = PImage.make(W, H);
const ctx = canvas.getContext('2d');
ctx.textBaseline = 'alphabetic';
let degraded = false;

const bg = await loadScaled(BG_URL, BG_CACHE, W, H, 0.5);
if (bg) {
canvas.data.set(bg);
for (let i = 0; i < canvas.data.length; i += 4) mix(canvas.data, i, CREAM[0], CREAM[1], CREAM[2], 0.38);
} else {
degraded = true;
for (let py = 0; py < H; py++) {
for (let px = 0; px < W; px++) {
const t = py / H;
const index = (py * W + px) * 4;
canvas.data[index] = 255 - 8 * t;
canvas.data[index + 1] = 244 - 26 * t;
canvas.data[index + 2] = 232 - 34 * t;
canvas.data[index + 3] = 255;
}
}
}

// barra superior
disc(canvas, 74, 56, 27, '#7a2b24');
userIcon(canvas, 74, 56, '#ffffff');
disc(canvas, 146, 56, 27, RED);
plusIcon(canvas, 146, 56, '#ffffff');
text(ctx, 'Ping', 470, 66, '27pt PingSansBold', INK, 'center');
bar(canvas, 432, 78, 76, 4, RED);
text(ctx, 'Status', 600, 66, '27pt PingSans', INK, 'center');
text(ctx, 'Sistema', 725, 66, '27pt PingSans', INK, 'center');
box(canvas, 810, 32, 130, 48, 24, { c1: '#ffffff', alpha: 0.92, border: INK, borderWidth: 2.4 });
disc(canvas, 840, 56, 8, '#22c55e');
text(ctx, 'Online', 856, 65, '20pt PingSansBold', INK);
box(canvas, 955, 32, 105, 48, 24, { c1: RED, shadow: 0.14 });
text(ctx, 'Hiyuki', 1007, 65, '20pt PingSansBold', '#ffffff', 'center');

// banner
box(canvas, BANNER.x, BANNER.y, BANNER.w, BANNER.h, BANNER.r, { c1: RED_LIGHT, c2: RED_DEEP, shadow: 0.22, gloss: 0.18 });
disc(canvas, 150, 480, 240, '#ffffff', 0.12, BANNER);
disc(canvas, 640, 90, 120, GOLD, 0.16, BANNER);
for (let i = 0; i < 38; i++) {
const px = 70 + ((i * 197) % 700);
const py = 130 + ((i * 89) % 250);
disc(canvas, px, py, 1.6 + (i % 3) * 0.9, i % 4 === 0 ? '#ffd9cf' : '#ffffff', 0.75, BANNER);
}
text(ctx, 'Ping', 100, 252, '84pt PingSansBold', '#fff4e6');
text(ctx, 'Hiyuki Bot está online e respondendo normalmente.', 102, 296, '21pt PingSans', '#fff4e6');
bar(canvas, 102, 366, 270, 4, GOLD);
bar(canvas, 102, 382, 60, 4, '#ffffff', 0.95);
bar(canvas, 172, 382, 60, 4, '#ffffff', 0.55);
bar(canvas, 242, 382, 60, 4, '#ffffff', 0.55);

// foto menor (arte do banner)
box(canvas, ART.x - 8, ART.y - 8, ART.size + 16, ART.size + 16, 62, { c1: '#ffffff', alpha: 0.92, shadow: 0.24 });
const art = await loadScaled(ART_URL, ART_CACHE, ART.size, ART.size, 0.2);
if (!art) degraded = true;
for (let py = 0; py < ART.size; py++) {
for (let px = 0; px < ART.size; px++) {
const cover = clamp01(0.5 - sdRound(px + 0.5, py + 0.5, 0, 0, ART.size, ART.size, 54));
if (cover <= 0) continue;
const index = ((ART.y + py) * W + ART.x + px) * 4;
if (art) {
const k = (py * ART.size + px) * 4;
mix(canvas.data, index, art[k], art[k + 1], art[k + 2], cover);
} else {
mix(canvas.data, index, 214, 80, 56, cover);
}
}
}

// seção Recursos
text(ctx, 'Recursos  >', 40, ROW_Y + 20, '28pt PingSansBold', INK);
for (const card of TALL) {
box(canvas, card.x, ROW_Y + 50, 125, 205, 36, { c1: card.c1, c2: card.c2, shadow: 0.18, gloss: 0.2 });
text(ctx, card.label, card.x + 62, ROW_Y + 92, '17pt PingSansBold', '#ffffff', 'center');
text(ctx, card.unit, card.x + 62, ROW_Y + 190, '19pt PingSans', '#ffffff', 'center');
bar(canvas, card.x + 18, ROW_Y + 218, 89, 8, '#ffffff', 0.35);
}
box(canvas, 40, ROW_Y + 280, 262, 58, 29, { c1: '#ffffff', shadow: 0.16 });

// seção Sistema
text(ctx, 'Sistema', 332, ROW_Y + 20, '28pt PingSansBold', INK);
PILL_COLORS.forEach(([color, fg], index) => {
const py = ROW_Y + 50 + index * 66;
box(canvas, 332, py, 262, 52, 20, { c1: color, shadow: 0.14 });
searchIcon(canvas, 360, py + 26, fg, color);
});

// cartões pequenos com X
for (const [y, label] of [[ROW_Y + 50, 'Uptime'], [ROW_Y + 205, 'Grupo']]) {
box(canvas, 612, y, 152, 140, 34, { c1: '#ffffff', shadow: 0.18 });
disc(canvas, 612, y + 4, 21, RED);
xIcon(canvas, 612, y + 4, '#ffffff');
text(ctx, label, 688, y + 56, '19pt PingSansBold', GRAY, 'center');
}

// cartões brancos da direita
['Usuário', 'Número', 'Data'].forEach((title, index) => {
const cy = ROW_Y + 50 + index * 114;
box(canvas, 790, cy, 270, 100, 30, { c1: '#ffffff', shadow: 0.18 });
disc(canvas, 842, cy + 50, 27, '#fde8e0');
ring(canvas, 842, cy + 50, 27, 4, RED);
text(ctx, `0${index + 1}`, 842, cy + 61, '23pt PingSansBold', RED_DEEP, 'center');
text(ctx, title, 886, cy + 38, '23pt PingSansBold', INK);
});

templateInfo = { degraded, builtAt: Date.now() };
return canvas.data;
}

function getTemplate() {
const stale = templatePromise && templateInfo.degraded && Date.now() - templateInfo.builtAt > 5 * 60 * 1000;
if (!templatePromise || stale) {
templatePromise = buildTemplate().catch((error) => {
templatePromise = null;
throw error;
});
}
return templatePromise;
}

export function warmUpPingCard() {
return getTemplate();
}

// Parte dinâmica: só os textos e barras que mudam a cada /ping.
export async function renderPingCard(info) {
const template = await getTemplate();
await loadFonts();
const canvas = PImage.make(W, H);
canvas.data.set(template);
const ctx = canvas.getContext('2d');
ctx.textBaseline = 'alphabetic';

const requesterAvatar = await getRequesterAvatar(info.socket, info.jids);
if (requesterAvatar) {
disc(canvas, 74, 56, 30, '#ffffff', 0.95);
for (let py = 0; py < AVATAR_SIZE; py++) {
for (let px = 0; px < AVATAR_SIZE; px++) {
const cover = clamp01(AVATAR_SIZE / 2 - Math.hypot(px + 0.5 - AVATAR_SIZE / 2, py + 0.5 - AVATAR_SIZE / 2) + 0.5);
if (cover <= 0) continue;
const k = (py * AVATAR_SIZE + px) * 4;
mix(canvas.data, ((29 + py) * W + 47 + px) * 4, requesterAvatar[k], requesterAvatar[k + 1], requesterAvatar[k + 2], cover);
}
}
}

text(ctx, `Latência: ${info.latencia}s`, 102, 354, '28pt PingSansBold', '#fff4e6');

const name = clean(info.nome) || 'Usuário';
ctx.font = '22pt PingSansBold';
const shownName = fit(ctx, name, 250);
const nameWidth = Math.min(280, ctx.measureText(shownName).width + 44);
box(canvas, ART.x + ART.size / 2 - nameWidth / 2, ART.y + ART.size + 14, nameWidth, 42, 21, { c1: '#ffffff', alpha: 0.95, shadow: 0.14 });
text(ctx, shownName, ART.x + ART.size / 2, ART.y + ART.size + 43, '22pt PingSansBold', INK, 'center');

const used = Number(info.ramUsadaMB) || 0;
const totalMB = (Number(info.ramTotalGB) || 1) * 1024;
const percent = Math.round(clamp01(used / totalMB) * 100);
const values = [[`${info.ramUsadaMB}`, percent / 100], [`${info.ramTotalGB}`, 1]];
TALL.forEach((card, index) => {
text(ctx, values[index][0], card.x + 62, ROW_Y + 160, '33pt PingSansBold', '#ffffff', 'center', 105);
bar(canvas, card.x + 18, ROW_Y + 218, Math.max(8, 89 * values[index][1]), 8, '#ffffff', 0.95);
});
text(ctx, `Uso de RAM: ${percent}%`, 171, ROW_Y + 318, '23pt PingSansBold', INK, 'center');

const pills = [`Plataforma: ${info.plataforma}`, `Arquitetura: ${info.arquitetura}`, `Node: ${info.node}`, `Bot: ${clean(info.bot) || 'Hiyuki'}`, `Status: ${info.status}`];
pills.forEach((label, index) => text(ctx, label, 384, ROW_Y + 50 + index * 66 + 34, '18pt PingSansBold', PILL_COLORS[index][1], 'left', 200));

text(ctx, info.uptime, 688, ROW_Y + 50 + 104, '25pt PingSansBold', INK, 'center', 132);
text(ctx, info.grupo, 688, ROW_Y + 205 + 104, '25pt PingSansBold', INK, 'center', 132);

const dateLines = String(info.data).split(/,?\s+(?=\d{2}:\d{2})/).slice(0, 2);
const rows = [[clean(info.nome) || 'Usuário'], [info.numero], dateLines];
rows.forEach((lines, index) => {
const cy = ROW_Y + 50 + index * 114;
lines.forEach((line, i) => text(ctx, line, 886, cy + 62 + i * 21, '17pt PingSans', GRAY, 'left', 158));
});
return canvas;
}

export async function buildPingCard(info) {
const canvas = await renderPingCard(info);
return encodePngFast(canvas.data, W, H);
}
