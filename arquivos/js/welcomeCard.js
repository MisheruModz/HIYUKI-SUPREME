import * as PImage from 'pureimage';
import webpmux from 'node-webpmux';
import axios from 'axios';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let fontsReady;
let webpDecoderReady;
const WebPImage = webpmux.Image;
const DEFAULT_AVATAR_URL = 'https://raw.githubusercontent.com/MisheruModz/MisheruModz_Upload/main/uploads/1794976874133_cf582b5c.jpg';

const DEFAULT_AVATAR_CACHE = path.join(__dirname, '../imagem/avatar-padrao.jpg');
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
migrateLegacy(path.join(__dirname, '../../database/avatar-padrao.jpg'), DEFAULT_AVATAR_CACHE);
let defaultAvatarPromise;

async function loadFonts() {
if (!fontsReady) {
const regular = PImage.registerFont(path.join(__dirname, '../fonts/Carlito-Regular.ttf'), 'HiyukiSans');
const bold = PImage.registerFont(path.join(__dirname, '../fonts/Carlito-Bold.ttf'), 'HiyukiSansBold');
fontsReady = Promise.all([regular.loadPromise(), bold.loadPromise()]);
}
return fontsReady;
}

function wrapText(ctx, text, maxWidth) {
const words = String(text || '').trim().split(/\s+/).filter(Boolean);
const lines = [];
let line = '';
for (const word of words) {
const candidate = line ? `${line} ${word}` : word;
if (line && ctx.measureText(candidate).width > maxWidth) {
lines.push(line);
line = word;
} else {
line = candidate;
}
}
if (line) lines.push(line);
return lines;
}

async function decodeAvatar(buffer) {
if (!buffer?.length) return null;
if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
try {
if (!webpDecoderReady) {
const originalFetch = globalThis.fetch;
const hadOwnFetch = Object.prototype.hasOwnProperty.call(globalThis, 'fetch');
globalThis.fetch = async (input, ...args) => {
const url = typeof input === 'string' ? input : input?.url;
if (typeof url === 'string' && url.startsWith('/') && url.endsWith('/libwebp.wasm')) {
return new Response(fs.readFileSync(url), { headers: { 'content-type': 'application/wasm' } });
}
if (typeof originalFetch !== 'function') throw new Error('fetch indisponível para a rede');
return originalFetch(input, ...args);
};
webpDecoderReady = WebPImage.initLib().finally(() => {
if (hadOwnFetch) globalThis.fetch = originalFetch;
else delete globalThis.fetch;
});
}
await webpDecoderReady;
const webpImage = new WebPImage();
await webpImage.load(buffer);
const width = Number(webpImage.width);
const height = Number(webpImage.height);
if (!width || !height || width > 2048 || height > 2048) throw new Error(`dimensões WebP inválidas: ${width}x${height}`);
const rgba = await webpImage.getImageData();
if (rgba.length !== width * height * 4) throw new Error('buffer RGBA WebP incompleto');
const decoded = PImage.make(width, height);
decoded.data.set(rgba);
return decoded;
} catch (error) {
throw new Error(`não foi possível decodificar a foto WebP: ${error?.message || error}`);
}
}
const stream = Readable.from([buffer]);
try {
if (buffer[0] === 0x89 && buffer[1] === 0x50) return await PImage.decodePNGFromStream(stream);
} catch {}
try {
if (buffer[0] === 0xff && buffer[1] === 0xd8) return await PImage.decodeJPEGFromStream(Readable.from([buffer]));
} catch {
return null;
}
return null;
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

// ===== fotos de perfil: busca em paralelo, timeouts curtos e cache em memória =====
const avatarCache = new Map();
const AVATAR_TTL = 10 * 60 * 1000;
const AVATAR_MISS_TTL = 60 * 1000;

function cacheGet(keys) {
for (const key of keys) {
const hit = avatarCache.get(key);
if (hit && Date.now() - hit.at < hit.ttl) return hit;
}
return null;
}

function cacheSet(keys, avatar) {
const entry = { at: Date.now(), ttl: avatar ? AVATAR_TTL : AVATAR_MISS_TTL, avatar };
for (const key of keys) avatarCache.set(key, entry);
while (avatarCache.size > 40) avatarCache.delete(avatarCache.keys().next().value);
}

function firstValid(tasks) {
return new Promise((resolve) => {
let pending = tasks.length;
if (!pending) return resolve(null);
for (const task of tasks) {
task.then((value) => {
if (value) resolve(value);
else if (--pending === 0) resolve(null);
}, () => {
if (--pending === 0) resolve(null);
});
}
});
}

export async function getAvatar(socket, participantJids, knownUrl) {
const jids = [...new Set((participantJids || []).filter((value) => typeof value === 'string' && value.includes('@')))].slice(0, 3);
const keys = jids.map((jid) => jid.split(':')[0].split('@')[0]);
const cached = cacheGet(keys);
if (cached) return cached.avatar;
const reasons = [];
const triedUrls = new Set();
const decodeUrl = async (url, source) => {
if (typeof url !== 'string' || !/^https?:\/\//i.test(url) || triedUrls.has(url)) return null;
triedUrls.add(url);
try {
const response = await axios.get(url, {
responseType: 'arraybuffer',
timeout: 8000,
maxContentLength: 8 * 1024 * 1024,
headers: {
'User-Agent': 'Mozilla/5.0 (compatible; HiyukiBot/2.0)',
Accept: 'image/*,*/*;q=0.8'
}
});
const contentType = response.headers?.['content-type'] || 'desconhecido';
const buffer = Buffer.from(response.data);
const decoded = await decodeAvatar(buffer);
if (decoded) return decoded;
reasons.push(`${source}: formato ${contentType} não reconhecido (${buffer.length} bytes)`);
} catch (error) {
reasons.push(`${source}: ${error?.message || error}`);
}
return null;
};
const tasks = [];
if (typeof knownUrl === 'string' && /^https?:\/\//i.test(knownUrl)) tasks.push(decodeUrl(knownUrl, 'imgUrl do contato'));
for (const jid of jids) {
tasks.push((async () => {
try {
const url = await socket.profilePictureUrl(jid, 'image', 5000);
if (!url) {
reasons.push(`${jid}: sem foto ou privacidade`);
return null;
}
return await decodeUrl(url, `foto do JID ${jid}`);
} catch (error) {
reasons.push(`${jid}: ${error?.output?.statusCode || error?.message || 'consulta negada'}`);
return null;
}
})());
}
const avatar = await firstValid(tasks);
cacheSet(keys, avatar);
if (!avatar) console.warn(`[bemvindo] Foto de perfil não carregada; usando a foto padrão. ${reasons.join(' | ') || 'Baileys não retornou URL de perfil.'}`);
return avatar;
}

export async function getDefaultAvatar() {
if (!defaultAvatarPromise) {
defaultAvatarPromise = (async () => {
try {
let buffer;
if (fs.existsSync(DEFAULT_AVATAR_CACHE)) {
buffer = fs.readFileSync(DEFAULT_AVATAR_CACHE);
} else {
const response = await axios.get(DEFAULT_AVATAR_URL, { responseType: 'arraybuffer', timeout: 15000, maxContentLength: 8 * 1024 * 1024 });
buffer = Buffer.from(response.data);
try {
fs.mkdirSync(path.dirname(DEFAULT_AVATAR_CACHE), { recursive: true });
fs.writeFileSync(DEFAULT_AVATAR_CACHE, buffer);
} catch {}
}
const decoded = await decodeAvatar(buffer);
if (!decoded) throw new Error('formato da foto padrão não reconhecido (use JPEG baseline ou PNG)');
return decoded;
} catch (error) {
console.warn(`[bemvindo] Não consegui carregar a foto padrão: ${error?.message || error}`);
defaultAvatarPromise = null;
return null;
}
})();
}
return defaultAvatarPromise;
}

// Média por área ao reduzir (rápido e sem serrilhado), bilinear ao ampliar. Recorta no centro (cover).
function resizeCover(src, tw, th) {
const sw = src.width;
const sh = src.height;
const sd = src.data;
const scale = Math.max(tw / sw, th / sh);
const cw = tw / scale;
const ch = th / scale;
const ox = (sw - cw) / 2;
const oy = (sh - ch) / 2;
const fx = cw / tw;
const fy = ch / th;
const out = new Uint8ClampedArray(tw * th * 4);
let o = 0;
for (let ty = 0; ty < th; ty++) {
const sy0 = oy + ty * fy;
for (let tx = 0; tx < tw; tx++, o += 4) {
const sx0 = ox + tx * fx;
let r = 0;
let g = 0;
let b = 0;
if (fx > 1 || fy > 1) {
const xa = Math.max(0, Math.floor(sx0));
const xb = Math.min(sw, Math.max(xa + 1, Math.ceil(sx0 + fx)));
const ya = Math.max(0, Math.floor(sy0));
const yb = Math.min(sh, Math.max(ya + 1, Math.ceil(sy0 + fy)));
let n = 0;
for (let y = ya; y < yb; y++) {
let i = (y * sw + xa) * 4;
for (let x = xa; x < xb; x++, i += 4) {
r += sd[i];
g += sd[i + 1];
b += sd[i + 2];
n++;
}
}
r /= n;
g /= n;
b /= n;
} else {
const cx = Math.min(sw - 1, Math.max(0, sx0 + fx / 2 - 0.5));
const cy = Math.min(sh - 1, Math.max(0, sy0 + fy / 2 - 0.5));
const x0 = Math.floor(cx);
const y0 = Math.floor(cy);
const x1 = Math.min(sw - 1, x0 + 1);
const y1 = Math.min(sh - 1, y0 + 1);
const wx = cx - x0;
const wy = cy - y0;
for (let c = 0; c < 3; c++) {
const top = sd[(y0 * sw + x0) * 4 + c] * (1 - wx) + sd[(y0 * sw + x1) * 4 + c] * wx;
const bottom = sd[(y1 * sw + x0) * 4 + c] * (1 - wx) + sd[(y1 * sw + x1) * 4 + c] * wx;
const v = top * (1 - wy) + bottom * wy;
if (c === 0) r = v;
else if (c === 1) g = v;
else b = v;
}
}
out[o] = r;
out[o + 1] = g;
out[o + 2] = b;
out[o + 3] = 255;
}
}
return { width: tw, height: th, data: out };
}

// Box blur em RGBA (várias passadas ≈ gaussiano). Roda só na imagem pequena.
function boxBlur(data, w, h, radius, passes = 3) {
const tmp = new Uint8ClampedArray(data.length);
const size = radius * 2 + 1;
for (let pass = 0; pass < passes; pass++) {
for (let y = 0; y < h; y++) {
const row = y * w * 4;
for (let c = 0; c < 3; c++) {
let sum = 0;
for (let i = -radius; i <= radius; i++) sum += data[row + Math.min(w - 1, Math.max(0, i)) * 4 + c];
for (let x = 0; x < w; x++) {
tmp[row + x * 4 + c] = sum / size;
const out = Math.max(0, x - radius);
const inn = Math.min(w - 1, x + radius + 1);
sum += data[row + inn * 4 + c] - data[row + out * 4 + c];
}
}
}
for (let x = 0; x < w; x++) {
for (let c = 0; c < 3; c++) {
let sum = 0;
for (let i = -radius; i <= radius; i++) sum += tmp[Math.min(h - 1, Math.max(0, i)) * w * 4 + x * 4 + c];
for (let y = 0; y < h; y++) {
data[y * w * 4 + x * 4 + c] = sum / size;
const out = Math.max(0, y - radius);
const inn = Math.min(h - 1, y + radius + 1);
sum += tmp[inn * w * 4 + x * 4 + c] - tmp[out * w * 4 + x * 4 + c];
}
}
}
}
for (let i = 3; i < data.length; i += 4) data[i] = 255;
}

// Amplia a imagem pequena (bilinear) direto para o buffer final.
function upscaleInto(small, sw, sh, target, W, H) {
const xi0 = new Int32Array(W);
const xi1 = new Int32Array(W);
const xw = new Float32Array(W);
for (let x = 0; x < W; x++) {
const c = Math.min(sw - 1, Math.max(0, ((x + 0.5) * sw) / W - 0.5));
xi0[x] = Math.floor(c);
xi1[x] = Math.min(sw - 1, xi0[x] + 1);
xw[x] = c - xi0[x];
}
for (let y = 0; y < H; y++) {
const c = Math.min(sh - 1, Math.max(0, ((y + 0.5) * sh) / H - 0.5));
const y0 = Math.floor(c);
const y1 = Math.min(sh - 1, y0 + 1);
const wy = c - y0;
const r0 = y0 * sw * 4;
const r1 = y1 * sw * 4;
let o = y * W * 4;
for (let x = 0; x < W; x++, o += 4) {
const a = xi0[x] * 4;
const b = xi1[x] * 4;
const wx = xw[x];
for (let k = 0; k < 3; k++) {
const top = small[r0 + a + k] * (1 - wx) + small[r0 + b + k] * wx;
const bottom = small[r1 + a + k] * (1 - wx) + small[r1 + b + k] * wx;
target[o + k] = top * (1 - wy) + bottom * wy;
}
target[o + 3] = 255;
}
}
}


const TZ = 'America/Sao_Paulo';

function clamp01(v) {
return v < 0 ? 0 : v > 1 ? 1 : v;
}

function mixPixel(data, index, r, g, b, alpha) {
if (alpha <= 0) return;
data[index] = data[index] + (r - data[index]) * alpha;
data[index + 1] = data[index + 1] + (g - data[index + 1]) * alpha;
data[index + 2] = data[index + 2] + (b - data[index + 2]) * alpha;
data[index + 3] = 255;
}

function roundRectDistance(px, py, x, y, rw, rh, r) {
const qx = Math.abs(px - (x + rw / 2)) - (rw / 2 - r);
const qy = Math.abs(py - (y + rh / 2)) - (rh / 2 - r);
return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function disc(canvas, cx, cy, radius, color, alpha) {
const { width: w, height: h, data } = canvas;
for (let py = Math.max(0, Math.floor(cy - radius - 2)); py <= Math.min(h - 1, Math.ceil(cy + radius + 2)); py++) {
for (let px = Math.max(0, Math.floor(cx - radius - 2)); px <= Math.min(w - 1, Math.ceil(cx + radius + 2)); px++) {
const cover = clamp01(radius - Math.hypot(px + 0.5 - cx, py + 0.5 - cy) + 0.5);
mixPixel(data, (py * w + px) * 4, color[0], color[1], color[2], cover * alpha);
}
}
}

function cleanText(value) {
return String(value || '').normalize('NFKC').replace(/[\p{Extended_Pictographic}\u200d\ufe0f\u{1F3FB}-\u{1F3FF}]/gu, '').replace(/\s+/g, ' ').trim();
}

function fitText(ctx, text, maxWidth) {
let value = String(text || '');
if (ctx.measureText(value).width <= maxWidth) return value;
while (value.length > 1 && ctx.measureText(`${value}…`).width > maxWidth) value = value.slice(0, -1);
return `${value.trimEnd()}…`;
}


function formatMoment(date = new Date()) {
const part = (options) => new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, ...options }).format(date);
const weekday = part({ weekday: 'long' });
const month = part({ month: 'long' });
return {
day: part({ day: '2-digit' }),
weekdayShort: weekday.slice(0, 3).toUpperCase(),
monthShort: month.slice(0, 3).toUpperCase(),
year: part({ year: 'numeric' }),
time: part({ hour: '2-digit', minute: '2-digit', hour12: false })
};
}

const GLASS = {
main: { tint: [238, 246, 252], tintA: 0.42, whiteTop: 0.30, whiteBottom: 0.08, shadowA: 0.30, shadowColor: [18, 48, 86], shadowSpread: 34, shadowDx: 8, shadowDy: 14, borderA: 0.95 },
pill: { tint: [255, 255, 255], tintA: 0.36, whiteTop: 0.26, whiteBottom: 0.06, shadowA: 0.16, shadowColor: [30, 60, 100], shadowSpread: 16, shadowDx: 3, shadowDy: 7, borderA: 0.85 },
cyan: { tint: [150, 236, 242], tintA: 0.72, whiteTop: 0.30, whiteBottom: 0.05, shadowA: 0.18, shadowColor: [20, 90, 110], shadowSpread: 16, shadowDx: 3, shadowDy: 7, borderA: 0.9 }
};

// Painel de "liquid glass": sombra deslocada, véu translúcido claro, brilho no topo e borda luminosa.
function glassPanel(canvas, x, y, rw, rh, r, style = GLASS.pill) {
const { width: w, height: h, data } = canvas;
const o = style;
const x0 = Math.max(0, Math.floor(x - o.shadowSpread));
const x1 = Math.min(w - 1, Math.ceil(x + rw + o.shadowSpread + o.shadowDx));
const y0 = Math.max(0, Math.floor(y - o.shadowSpread));
const y1 = Math.min(h - 1, Math.ceil(y + rh + o.shadowSpread + o.shadowDy));
for (let py = y0; py <= y1; py++) {
for (let px = x0; px <= x1; px++) {
const index = (py * w + px) * 4;
const d = roundRectDistance(px + 0.5, py + 0.5, x, y, rw, rh, r);
if (d > 0) {
const sd = roundRectDistance(px + 0.5 - o.shadowDx, py + 0.5 - o.shadowDy, x, y, rw, rh, r);
if (sd < o.shadowSpread && sd > -2) mixPixel(data, index, o.shadowColor[0], o.shadowColor[1], o.shadowColor[2], o.shadowA * Math.pow(clamp01(1 - sd / o.shadowSpread), 2));
continue;
}
const edge = clamp01(0.5 - d);
const t = clamp01((py - y) / rh);
mixPixel(data, index, o.tint[0], o.tint[1], o.tint[2], o.tintA * edge);
mixPixel(data, index, 255, 255, 255, (o.whiteTop + (o.whiteBottom - o.whiteTop) * t) * edge * (1 - 0.5 * clamp01((px - x) / rw)));
const inside = -d;
if (inside < 3.2) {
const side = clamp01(((px - x) / rw + (1 - (py - y) / rh)) / 2 + 0.2);
mixPixel(data, index, 255, 255, 255, clamp01(3.2 - inside) / 3.2 * o.borderA * (0.45 + 0.55 * side) * edge);
} else if (inside < 7) {
mixPixel(data, index, 255, 255, 255, 0.10 * (1 - (inside - 3.2) / 3.8) * edge);
}
}
}
}


// ===== layout (posições) =====
const W = 1000;

function layoutFor(hasLegend, hasMembers) {
const left = 95;
const right = 905;
const tileY = 215;
const tileSize = 300;
const pillCount = hasMembers ? 3 : 2;
const gap = 20;
const pillX = left + tileSize + 36;
const pillHeight = (tileSize - gap * (pillCount - 1)) / pillCount;
const chipLabelY = tileY + tileSize + 62;
const chipY = chipLabelY + 24;
const chipH = 80;
const chips = [];
let chipX = left + 220 + 18;
for (const width of [84, 108, 108, 120]) {
chips.push({ x: chipX, w: width });
chipX += width + 18;
}
const legendLabelY = chipY + chipH + 66;
return {
key: `${hasLegend ? 1 : 0}${hasMembers ? 1 : 0}`,
W,
H: hasLegend ? 1010 : 760,
hasLegend,
left,
right,
tileY,
tileSize,
tileRadius: 60,
pillCount,
pillX,
pillWidth: right - pillX,
pillHeight,
pillGap: gap,
chipLabelY,
chipY,
chipH,
chips,
legendLabelY,
legendY: legendLabelY + 22
};
}

// Desenha todos os painéis de vidro (sem texto e sem a foto).
function paintPanels(canvas, L) {
const { W: w, H: h, left, right } = L;
glassPanel(canvas, 50, 50, w - 100, h - 100, 46, GLASS.main);
for (const [cx, cy] of [[82, 82], [w - 82, 82], [82, h - 82], [w - 82, h - 82]]) cornerDot(canvas, cx, cy);
const pillW = 290;
glassPanel(canvas, right - pillW, 95, pillW, 56, 28, GLASS.pill);
const dividerY = 178;
for (let px = left; px < right; px++) {
mixPixel(canvas.data, (dividerY * w + px) * 4, 255, 255, 255, 0.85);
mixPixel(canvas.data, ((dividerY + 1) * w + px) * 4, 60, 100, 150, 0.12);
}
glassPanel(canvas, left, L.tileY, L.tileSize, L.tileSize, L.tileRadius, TILE_BASE);
for (let i = 0; i < L.pillCount; i++) {
glassPanel(canvas, L.pillX, L.tileY + i * (L.pillHeight + L.pillGap), L.pillWidth, L.pillHeight, Math.min(44, L.pillHeight / 2), GLASS.pill);
}
glassPanel(canvas, left, L.chipY, 220, L.chipH, 40, GLASS.cyan);
for (const chip of L.chips) glassPanel(canvas, chip.x, L.chipY, chip.w, L.chipH, 28, GLASS.pill);
if (L.hasLegend) glassPanel(canvas, left, L.legendY, right - left, 170, 44, GLASS.pill);
}

const TILE_BASE = { tint: [255, 255, 255], tintA: 0.3, whiteTop: 0.2, whiteBottom: 0.05, shadowA: 0.28, shadowColor: [20, 60, 110], shadowSpread: 26, shadowDx: 6, shadowDy: 12, borderA: 0 };

// Brilho de vidro por cima da foto (borda interna + reflexo diagonal), relativo ao tile (0,0).
function paintBevel(canvas, size, radius) {
const inner = size - 16;
const innerRadius = radius - 8;
const { width: w, data } = canvas;
for (let py = 0; py < size; py++) {
for (let px = 0; px < size; px++) {
const d = roundRectDistance(px + 0.5, py + 0.5, 8, 8, inner, inner, innerRadius);
const index = (py * w + px) * 4;
if (d < 0 && d > -4) mixPixel(data, index, 255, 255, 255, (1 - clamp01(-d / 4)) * 0.55);
const diagonal = (px + py) / (size * 2);
if (d < 0 && diagonal < 0.32) mixPixel(data, index, 255, 255, 255, 0.22 * (1 - diagonal / 0.32));
}
}
}

function cornerDot(canvas, cx, cy) {
disc(canvas, cx, cy, 8, [255, 255, 255], 0.9);
disc(canvas, cx, cy, 5, [150, 178, 205], 0.9);
}

// Os painéis não dependem da foto nem dos textos. Calcula uma vez por layout:
// pinta sobre preto e sobre branco para descobrir a opacidade (A) e a cor (C) de cada pixel,
// depois cada cartão só faz  saída = fundo*(1-A) + C.
const overlayCache = new Map();

function getOverlay(L) {
let entry = overlayCache.get(L.key);
if (entry) return entry;
const n = L.W * L.H;
const black = { width: L.W, height: L.H, data: new Float32Array(n * 4) };
const white = { width: L.W, height: L.H, data: new Float32Array(n * 4).fill(255) };
paintPanels(black, L);
paintPanels(white, L);
const panels = new Uint8ClampedArray(n * 4);
for (let i = 0; i < n * 4; i += 4) {
const alpha = clamp01(1 - (white.data[i + 1] - black.data[i + 1]) / 255);
panels[i] = black.data[i];
panels[i + 1] = black.data[i + 1];
panels[i + 2] = black.data[i + 2];
panels[i + 3] = Math.round(alpha * 255);
}
const size = L.tileSize;
const mini = { width: size, height: size, data: new Float32Array(size * size * 4) };
paintBevel(mini, size, L.tileRadius);
const bevel = new Uint8ClampedArray(size * size);
for (let i = 0; i < size * size; i++) bevel[i] = mini.data[i * 4];
const inner = size - 16;
const innerRadius = L.tileRadius - 8;
const mask = new Uint8ClampedArray(inner * inner);
for (let py = 0; py < inner; py++) {
for (let px = 0; px < inner; px++) {
mask[py * inner + px] = clamp01(0.5 - roundRectDistance(px + 0.5, py + 0.5, 0, 0, inner, inner, innerRadius)) * 255;
}
}
entry = { panels, bevel, mask, inner };
overlayCache.set(L.key, entry);
return entry;
}

// Fundo: foto reduzida, desfocada na imagem pequena e ampliada (o resultado é igual ao blur grande, bem mais rápido).
function paintBackground(target, W, H, avatar) {
const sw = 125;
const sh = Math.round((H * sw) / W);
let small;
if (avatar) {
small = resizeCover(avatar, sw, sh).data;
boxBlur(small, sw, sh, 5, 3);
for (let i = 0; i < small.length; i += 4) {
small[i] += (214 - small[i]) * 0.58;
small[i + 1] += (230 - small[i + 1]) * 0.58;
small[i + 2] += (245 - small[i + 2]) * 0.58;
}
} else {
small = new Uint8ClampedArray(sw * sh * 4);
for (let py = 0; py < sh; py++) {
for (let px = 0; px < sw; px++) {
const t = py / sh;
const i = (py * sw + px) * 4;
small[i] = 214 - 34 * t;
small[i + 1] = 230 - 30 * t;
small[i + 2] = 246 - 20 * t;
small[i + 3] = 255;
}
}
}
// Feixe de luz no canto superior direito.
for (let py = 0; py < sh; py++) {
for (let px = 0; px < sw; px++) {
const t = clamp01((((px + 0.5) / sw) + (1 - (py + 0.5) / sh)) / 2);
const k = clamp01((t - 0.5) / 0.5);
const a = 0.42 * k * k;
if (a <= 0) continue;
const i = (py * sw + px) * 4;
small[i] += (24 - small[i]) * a;
small[i + 1] += (56 - small[i + 1]) * a;
small[i + 2] += (92 - small[i + 2]) * a;
}
}
upscaleInto(small, sw, sh, target, W, H);
}

function compose(canvas, L, avatar) {
const { data } = canvas;
const W = L.W;
const H = L.H;
paintBackground(data, W, H, avatar);
const ov = getOverlay(L);
const panels = ov.panels;
for (let i = 0; i < W * H * 4; i += 4) {
const a = panels[i + 3];
if (!a) continue;
const k = 1 - a / 255;
data[i] = data[i] * k + panels[i];
data[i + 1] = data[i + 1] * k + panels[i + 1];
data[i + 2] = data[i + 2] * k + panels[i + 2];
}
const inner = ov.inner;
const photo = avatar ? resizeCover(avatar, inner, inner).data : null;
const px0 = L.left + 8;
const py0 = L.tileY + 8;
for (let y = 0; y < inner; y++) {
let o = ((py0 + y) * W + px0) * 4;
let m = y * inner;
for (let x = 0; x < inner; x++, o += 4, m++) {
const a = ov.mask[m] / 255;
if (!a) continue;
const p = (y * inner + x) * 4;
const r = photo ? photo[p] : 157;
const g = photo ? photo[p + 1] : 184;
const b = photo ? photo[p + 2] : 216;
data[o] += (r - data[o]) * a;
data[o + 1] += (g - data[o + 1]) * a;
data[o + 2] += (b - data[o + 2]) * a;
}
}
const size = L.tileSize;
for (let y = 0; y < size; y++) {
let o = ((L.tileY + y) * W + L.left) * 4;
for (let x = 0; x < size; x++, o += 4) {
const a = ov.bevel[y * size + x] / 255;
if (!a) continue;
data[o] += (255 - data[o]) * a;
data[o + 1] += (255 - data[o + 1]) * a;
data[o + 2] += (255 - data[o + 2]) * a;
}
}
}

export async function renderWelcomeCanvas({ avatar, groupName, memberCount, number, legend, mode = 'welcome', when }) {
await loadFonts();
const isFarewell = mode === 'farewell';
const visibleNumber = String(number || '').trim() || 'Número oculto';
const visibleLegend = String(legend || '').trim().slice(0, 200);
const moment = formatMoment(when);
const L = layoutFor(Boolean(visibleLegend), Number(memberCount) > 0);
const canvas = PImage.make(L.W, L.H);
compose(canvas, L, avatar);
const ctx = canvas.getContext('2d');
const ink = '#16263a';
const soft = '#5b708a';
const { left, right } = L;

ctx.textAlign = 'left';
ctx.textBaseline = 'alphabetic';
ctx.font = '40pt HiyukiSansBold';
ctx.fillStyle = ink;
ctx.fillText(isFarewell ? 'Sayonara' : 'Bem Vindo(a)', left, 138);
const pillW = 290;
ctx.font = '18pt HiyukiSansBold';
ctx.fillStyle = soft;
ctx.textAlign = 'center';
ctx.fillText(fitText(ctx, cleanText(groupName) || 'Hiyuki Bot', pillW - 40), right - pillW / 2, 130);

const pills = [
{ label: 'USUÁRIO', text: visibleNumber },
{ text: isFarewell ? 'Saiu do grupo' : 'Entrou no grupo' }
];
if (L.pillCount === 3) pills.push({ text: `${memberCount} membros` });
pills.forEach((item, index) => {
const py = L.tileY + index * (L.pillHeight + L.pillGap);
ctx.textAlign = 'left';
if (item.label) {
ctx.font = '15pt HiyukiSansBold';
ctx.fillStyle = soft;
ctx.fillText(item.label, L.pillX + 34, py + L.pillHeight / 2 - 14);
ctx.font = '31pt HiyukiSansBold';
ctx.fillStyle = ink;
ctx.fillText(fitText(ctx, item.text, L.pillWidth - 68), L.pillX + 34, py + L.pillHeight / 2 + 28);
} else {
ctx.font = '25pt HiyukiSansBold';
ctx.fillStyle = ink;
ctx.fillText(item.text, L.pillX + 34, py + L.pillHeight / 2 + 9);
}
});

ctx.textAlign = 'left';
ctx.font = '20pt HiyukiSansBold';
ctx.fillStyle = soft;
ctx.fillText(isFarewell ? 'Horário da saída' : 'Horário da entrada', left, L.chipLabelY);
ctx.textAlign = 'center';
ctx.font = '33pt HiyukiSansBold';
ctx.fillStyle = '#0b4f60';
ctx.fillText(moment.time, left + 110, L.chipY + 54);
[moment.day, moment.weekdayShort, moment.monthShort, moment.year].forEach((text, index) => {
const chip = L.chips[index];
ctx.font = '26pt HiyukiSansBold';
ctx.fillStyle = ink;
ctx.fillText(text, chip.x + chip.w / 2, L.chipY + 53);
});

if (L.hasLegend) {
ctx.textAlign = 'left';
ctx.font = '20pt HiyukiSansBold';
ctx.fillStyle = soft;
ctx.fillText(isFarewell ? 'Despedida' : 'Mensagem', left, L.legendLabelY);
ctx.font = '22pt HiyukiSans';
ctx.fillStyle = ink;
wrapText(ctx, visibleLegend, right - left - 70).slice(0, 4).forEach((line, index) => ctx.fillText(line, left + 35, L.legendY + 52 + index * 32));
}
return canvas;
}

export async function buildWelcomeCard({ socket, participantJid, participantJids = [], profilePictureUrl, number, legend, mode = 'welcome', groupName, memberCount }) {
const [found, fallback] = await Promise.all([
getAvatar(socket, [participantJid, ...participantJids], profilePictureUrl),
getDefaultAvatar()
]);
const canvas = await renderWelcomeCanvas({ avatar: found || fallback, groupName, memberCount, number, legend, mode });
return encodePngFast(canvas.data, canvas.width, canvas.height);
}

// Aquecimento: carrega fontes, foto padrão e os painéis logo após ligar, para o 1º cartão já sair rápido.
export function warmUpWelcomeCard() {
return loadFonts()
.then(() => getDefaultAvatar())
.then(() => {
getOverlay(layoutFor(false, true));
return new Promise((resolve) => setTimeout(resolve, 1500));
})
.then(() => {
getOverlay(layoutFor(true, true));
})
.catch(() => {});
}
setTimeout(() => { warmUpWelcomeCard(); }, 6000).unref?.();
