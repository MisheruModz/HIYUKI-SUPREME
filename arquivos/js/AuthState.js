import fs from 'node:fs';
import path from 'node:path';
import { BufferJSON, initAuthCreds, proto } from '@whiskeysockets/baileys';

// Substituto seguro do useMultiFileAuthState do Baileys.
// Mesmos nomes de arquivo (a sessão atual continua valendo), mas:
// - grava de forma atômica (arquivo temporário + rename): se a bot for fechada no meio da gravação, o arquivo antigo continua inteiro;
// - arquivo corrompido não derruba mais a sessão: ele é descartado e a bot segue;
// - creds.json ganha uma cópia de segurança (creds.json.bak) usada se o principal estragar.

const fixFileName = (file) => String(file).replace(/\//g, '__').replace(/:/g, '-');
const locks = new Map();

function withLock(filePath, task) {
const previous = locks.get(filePath) || Promise.resolve();
const next = previous.catch(() => {}).then(task);
locks.set(filePath, next);
next.finally(() => {
if (locks.get(filePath) === next) locks.delete(filePath);
}).catch(() => {});
return next;
}

export async function useSafeAuthState(folder) {
fs.mkdirSync(folder, { recursive: true });
const pathOf = (file) => path.join(folder, fixFileName(file));

const readRaw = (filePath) => {
try {
return JSON.parse(fs.readFileSync(filePath, 'utf8'), BufferJSON.reviver);
} catch (error) {
if (error?.code === 'ENOENT') return null;
console.warn(`[sessão] Arquivo ilegível descartado: ${path.basename(filePath)} (${error?.message || error})`);
try { fs.unlinkSync(filePath); } catch {}
return null;
}
};

const writeData = (data, file) => {
const filePath = pathOf(file);
return withLock(filePath, async () => {
const tmpPath = `${filePath}.${process.pid}.tmp`;
const text = JSON.stringify(data, BufferJSON.replacer);
await fs.promises.writeFile(tmpPath, text);
await fs.promises.rename(tmpPath, filePath);
});
};

const readData = (file) => {
const filePath = pathOf(file);
return withLock(filePath, async () => readRaw(filePath));
};

const removeData = (file) => {
const filePath = pathOf(file);
return withLock(filePath, async () => {
try { await fs.promises.unlink(filePath); } catch {}
});
};

const credsPath = pathOf('creds.json');
let creds = readRaw(credsPath);
if (!creds) {
const backup = readRaw(`${credsPath}.bak`);
if (backup) {
console.warn('[sessão] creds.json estava ausente ou corrompido; restaurado da cópia de segurança (creds.json.bak).');
creds = backup;
try { fs.copyFileSync(`${credsPath}.bak`, credsPath); } catch {}
}
}
if (!creds) creds = initAuthCreds();

return {
state: {
creds,
keys: {
get: async (type, ids) => {
const data = {};
await Promise.all(ids.map(async (id) => {
let value = await readData(`${type}-${id}.json`);
if (type === 'app-state-sync-key' && value) value = proto.Message.AppStateSyncKeyData.fromObject(value);
data[id] = value;
}));
return data;
},
set: async (data) => {
const tasks = [];
for (const category of Object.keys(data)) {
for (const id of Object.keys(data[category])) {
const value = data[category][id];
const file = `${category}-${id}.json`;
tasks.push(value ? writeData(value, file) : removeData(file));
}
}
await Promise.all(tasks);
}
}
},
saveCreds: async () => {
// Guarda a versão anterior como backup (só se ela for válida) antes de gravar a nova.
await withLock(credsPath, async () => {
try {
const previous = fs.readFileSync(credsPath, 'utf8');
JSON.parse(previous);
await fs.promises.writeFile(`${credsPath}.bak`, previous);
} catch {}
});
await writeData(creds, 'creds.json');
}
};
}
