import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

// Carrega automaticamente tudo que está na pasta /eventos (igual aos plugins).
// Cada arquivo exporta por padrão: { name, event, execute(ctx) }.
// Se execute() devolver true, o processador de mensagens para de processar aquela mensagem.
const EVENTS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../eventos');
const registry = new Map();
let lastScan = 0;
let scanning = null;

async function loadFile(file) {
const full = path.join(EVENTS_DIR, file);
const mtime = fs.statSync(full).mtimeMs;
if (registry.get(file)?.mtime === mtime) return;
try {
const module = await import(`${pathToFileURL(full).href}?v=${mtime}`);
const handler = module.default;
if (!handler || typeof handler.execute !== 'function' || !handler.event) {
console.warn(`[eventos] ${file} ignorado: precisa exportar { name, event, execute }.`);
registry.delete(file);
return;
}
registry.set(file, { mtime, handler });
console.log(`[eventos] carregado: ${handler.name || file} (${handler.event})`);
} catch (error) {
console.error(`[eventos] erro ao carregar ${file}:`, error?.stack || error);
}
}

async function scan() {
if (Date.now() - lastScan < 5000) return;
lastScan = Date.now();
if (!fs.existsSync(EVENTS_DIR)) fs.mkdirSync(EVENTS_DIR, { recursive: true });
const files = fs.readdirSync(EVENTS_DIR).filter((file) => file.endsWith('.js'));
for (const file of [...registry.keys()]) if (!files.includes(file)) registry.delete(file);
for (const file of files) await loadFile(file);
}

export async function runEventos(event, ctx) {
if (!scanning) scanning = scan().finally(() => { scanning = null; });
await scanning;
for (const { handler } of registry.values()) {
if (handler.event !== event) continue;
try {
if ((await handler.execute(ctx)) === true) return true;
} catch (error) {
console.error(`[eventos] erro em ${handler.name}:`, error?.stack || error);
}
}
return false;
}
