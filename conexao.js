import makeWASocket, {
DisconnectReason,
fetchLatestWaWebVersion,
makeCacheableSignalKeyStore,
Browsers
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import NodeCache from 'node-cache';
import pino from 'pino';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import qrcode from 'qrcode-terminal';
import { CyanLog, GreenLog, RedLog } from './arquivos/js/logger.js';
import { useSafeAuthState } from './arquivos/js/authState.js';
import { buildWelcomeCard } from './arquivos/js/welcomeCard.js';
import { getname as getSavedWhatsAppName } from './arquivos/js/userManager.js';

const PROJECT_DIR = path.dirname(fileURLToPath(import.meta.url));
const AUTH_DIR = path.join(PROJECT_DIR, 'database', 'Hiyuki-QR');
const msgRetryCounterCache = new NodeCache({ stdTTL: 300, checkperiod: 60 });
const groupCache = new NodeCache({ stdTTL: 300, useClones: false, checkperiod: 60 });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let stopped = false;
let activeSocket = null;
const contactNames = new Map();
// Arquivos internos ficam na pasta oculta .cache (fora da pasta database)
const NAMES_FILE = path.join(PROJECT_DIR, './database/users', 'contact-names.json');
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
migrateLegacy(path.join(PROJECT_DIR, './database', 'contact-names.json'), NAMES_FILE);
let namesSaveTimer = null;

try {
if (fs.existsSync(NAMES_FILE)) {
const saved = JSON.parse(fs.readFileSync(NAMES_FILE, 'utf8'));
for (const [key, value] of Object.entries(saved || {})) {
if (typeof value === 'string' && value.trim()) contactNames.set(key, value);
}
}
} catch {}

function scheduleNamesSave() {
if (namesSaveTimer) return;
namesSaveTimer = setTimeout(() => {
namesSaveTimer = null;
try {
fs.mkdirSync(path.dirname(NAMES_FILE), { recursive: true });
fs.writeFileSync(NAMES_FILE, JSON.stringify(Object.fromEntries(contactNames)));
} catch {}
}, 3000);
namesSaveTimer.unref?.();
}

function normalizeContactId(value) {
if (typeof value !== 'string' || !value.trim()) return '';
const clean = value.trim().toLowerCase();
return clean.replace(/:\d+@/, '@');
}

function isUsableName(value) {
if (typeof value !== 'string') return false;
const normalized = value.trim().toLocaleLowerCase('pt-BR').replace(/[.!…]+$/g, '');
return normalized.length > 0 && !['user', 'usuário', 'usuario', 'novo usuário', 'novo usuario', 'novo membro', 'unknown', 'undefined', 'null'].includes(normalized);
}

function rememberContactName(contact = {}) {
const name = [contact.pushName, contact.notify, contact.username, contact.name, contact.verifiedName, contact.displayName].find(isUsableName);
if (!isUsableName(name)) return;
for (const id of [contact.id, contact.jid, contact.lid, contact.phoneNumber, contact.participantAlt, contact.remoteJidAlt]) {
const key = normalizeContactId(id);
if (key && contactNames.get(key) !== name.trim()) {
contactNames.set(key, name.trim());
scheduleNamesSave();
}
}
}

export function rememberParticipantPushName(info, pushname) {
if (!info?.key || !isUsableName(pushname)) return;
rememberContactName({
id: info.key.participant || info.key.remoteJid,
phoneNumber: info.key.participantAlt || info.key.remoteJidAlt,
pushName: pushname
});
}

export function getParticipantName(participant = {}) {
const directName = [participant.pushName, participant.pushname, participant.push_name, participant.display_name, participant.notify, participant.username, participant.name, participant.verifiedName, participant.displayName].find(isUsableName);
if (isUsableName(directName)) return directName.trim();
const ids = [participant.lid, participant.id, participant.jid, participant.phoneNumber, participant.participantAlt, participant.phoneNumberAlt];
for (const id of ids) {
const key = normalizeContactId(id);
if (key && isUsableName(contactNames.get(key))) return contactNames.get(key);
}
// userManager persists pushName together with PN/LID aliases after messages.
// Participant-update events commonly carry no pushName themselves.
for (const id of ids) {
if (typeof id !== 'string' || !id.includes('@')) continue;
try {
const type = id.split('@')[1] === 'lid' ? 'lid' : 'jid';
const saved = getSavedWhatsAppName(id, type);
if (isUsableName(saved)) return saved.trim();
} catch {}
}
// A base salva o pushName associado ao LID quando o membro já interagiu com a bot.
for (const id of ids) {
if (typeof id !== 'string' || !id.split(':')[0].endsWith('@lid')) continue;
try {
const userFile = path.join(PROJECT_DIR, 'database', 'users', `${id.split(':')[0]}.json`);
const savedUser = JSON.parse(fs.readFileSync(userFile, 'utf8'));
if (isUsableName(savedUser.name)) return savedUser.name.trim();
} catch {}
}
return '';
}

export function cacheGroupMetadata(socket, groupJid, metadata) {
if (socket !== activeSocket || !groupJid?.endsWith('@g.us') || !metadata) return;
groupCache.set(groupJid, metadata);
}

function logCompleteError(label, error) {
const detail = error?.stack || (typeof error === 'string' ? error : JSON.stringify(error, null, 2)) || String(error);
console.error(`\n[${new Date().toISOString()}] ${label}\n${detail}\n`);
}

export default function startConnection(commandManager, config, options = {}, onSocket = () => {}) {
stopped = false;

const supervisor = async () => {
let attempt = 0;
let cachedVersion;
let requireManualPairingRetry = false;

while (!stopped && !requireManualPairingRetry) {
let socket;
let connectionOpenedAt = 0;
let disconnectStatusCode = null;
let pairingCodeWasIssued = false;
let pairingRequestStarted = false;
let pendingNotificationsWaitLogged = false;
let credentialsSaveQueue = Promise.resolve();
let closeConnection;
let offlineWatchdog = null;
let offlineSyncDone = false;
let offlineSyncWaiting = false;
const disconnected = new Promise((resolve) => { closeConnection = resolve; });

try {
fs.mkdirSync(AUTH_DIR, { recursive: true });
const { state, saveCreds } = await useSafeAuthState(AUTH_DIR);
const pairingNumber = String(options.phoneNumber || '').replace(/\D/g, '');
if (options.mode === 'pairing' && !state.creds.registered && !/^[1-9]\d{6,14}$/.test(pairingNumber)) {
throw new Error('Número de pareamento inválido; use de 7 a 15 dígitos com código internacional.');
}
if (!cachedVersion) {
    let versionTimeout;

    try {
        const latest = await Promise.race([
            fetchLatestWaWebVersion(),
            new Promise((_, reject) => {
                versionTimeout = setTimeout(
                    () => reject(new Error('Timeout ao consultar WhatsApp Web')),
                    15000
                );
            })
        ]);

        if (!latest.isLatest) {
            throw latest.error || new Error('WhatsApp Web não retornou uma versão válida');
        }

        cachedVersion = latest.version;

        CyanLog(
            `Versão obtida diretamente do WhatsApp Web: ${cachedVersion.join('.')}`
        );

    } catch (error) {
        logCompleteError(
            'Falha ao consultar a versão diretamente do WhatsApp Web',
            error
        );
    } finally {
        clearTimeout(versionTimeout);
    }
}

const logger = pino({ level: 'silent' });
socket = makeWASocket({
...(cachedVersion ? { version: cachedVersion } : {}),
logger,
auth: {
creds: state.creds,
keys: makeCacheableSignalKeyStore(state.keys, logger)
},
printQRInTerminal: false,
browser: Browsers.macOS('Chrome'),
msgRetryCounterCache,
connectTimeoutMs: 60000,
defaultQueryTimeoutMs: 30000,
keepAliveIntervalMs: 20000,
emitOwnEvents: true,
fireInitQueries: false,
generateHighQualityLinkPreview: false,
markOnlineOnConnect: false,
syncFullHistory: false,
// Não baixa/processa o histórico antigo de conversas (era isso que enchia a bot ao ligar).
shouldSyncHistoryMessage: () => false,
// Ignora status, listas de transmissão e canais: são o grosso do que chega acumulado quando a bot ficou off.
shouldIgnoreJid: (jid) => typeof jid === 'string' && (jid === 'status@broadcast' || jid.endsWith('@broadcast') || jid.endsWith('@newsletter')),
cachedGroupMetadata: async (jid) => groupCache.get(jid),
getMessage: async () => undefined
});

groupCache.flushAll();
activeSocket = socket;
onSocket(socket);
socket.ev.on('contacts.upsert', (contacts = []) => {
for (const contact of contacts) rememberContactName(contact);
});
socket.ev.on('contacts.update', (contacts = []) => {
for (const contact of contacts) rememberContactName(contact);
});
socket.ev.on('messages.upsert', ({ messages = [] } = {}) => {
for (const message of messages) {
if (!message?.pushName) continue;
rememberContactName({
id: message.key?.participant || message.key?.remoteJid,
phoneNumber: message.key?.participantAlt || message.key?.remoteJidAlt,
pushName: message.pushName
});
}
});
socket.ev.on('creds.update', () => {
credentialsSaveQueue = credentialsSaveQueue
.then(() => saveCreds())
.catch((error) => logCompleteError('Falha ao salvar credenciais da sessão', error));
});

socket.ev.on('group-participants.update', async ({ id, participants = [], action }) => {
groupCache.del(id);
try {
if (action !== 'add' && action !== 'remove') return;
const welcomesPath = path.resolve('./arquivos/json/welkon.json');
if (!fs.existsSync(welcomesPath)) return;
const welcomeGroups = JSON.parse(fs.readFileSync(welcomesPath, 'utf8'));
if (!Array.isArray(welcomeGroups) || !welcomeGroups.includes(id)) return;

const readJsonObject = (file) => {
try {
const data = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
} catch {
return {};
}
};
const welcomeLegend = String(readJsonObject('./arquivos/json/legendas.json')[id] || '').trim();
const farewellLegend = String(readJsonObject('./arquivos/json/legendasaiu.json')[id] || '').trim();
const isBot = (jid) => jid && jid.split(':')[0] === socket.user?.id?.split(':')[0];

// Baileys participant updates may contain only a LID. Resolve it
// against the current group roster before requesting the avatar.
let roster = [];
let groupName = '';
try {
const metadata = groupCache.get(id) || await socket.groupMetadata(id);
roster = Array.isArray(metadata?.participants) ? metadata.participants : [];
groupName = metadata?.subject || '';
if (metadata) groupCache.set(id, metadata);
} catch (error) {
console.warn(`[bemvindo] Não consegui consultar participantes de ${id}: ${error?.message || error}`);
}

for (const item of participants) {
const participant = typeof item === 'string' ? { id: item } : item;
const eventIds = [participant?.id, participant?.jid, participant?.lid, participant?.phoneNumber, participant?.phoneNumberAlt, participant?.participantAlt].filter((value) => typeof value === 'string' && value.includes('@'));
const rosterMember = roster.find((member) => {
const memberIds = [member?.id, member?.jid, member?.lid, member?.phoneNumber].filter((value) => typeof value === 'string' && value.includes('@'));
return eventIds.some((eventId) => memberIds.some((memberId) => normalizeContactId(eventId) === normalizeContactId(memberId)));
});
const resolvedParticipant = {
...rosterMember,
...participant,
phoneNumber: participant?.phoneNumber || rosterMember?.phoneNumber,
lid: participant?.lid || rosterMember?.lid,
username: participant?.username || rosterMember?.username,
name: participant?.name || rosterMember?.name,
imgUrl: participant?.imgUrl || rosterMember?.imgUrl
};
// Keep identifiers from both sources. In LID addressing mode the
// roster is usually the only place containing the PN alias.
const participantJids = [...new Set([
...eventIds,
rosterMember?.id, rosterMember?.jid, rosterMember?.lid, rosterMember?.phoneNumber
].filter((value) => typeof value === 'string' && value.includes('@')))];
const jid = [resolvedParticipant.phoneNumber, resolvedParticipant.phoneNumberAlt, resolvedParticipant.participantAlt, resolvedParticipant.id, resolvedParticipant.jid, resolvedParticipant.lid]
.find((value) => typeof value === 'string' && value.includes('@'));
if (!jid || isBot(jid)) continue;
if (action === 'add' || action === 'remove') {
const isFarewell = action === 'remove';
const phoneJid = participantJids.find((value) => value.endsWith('@s.whatsapp.net')) || jid;
const phone = phoneJid.split('@')[0].split(':')[0].replace(/\D/g, '');
const legend = isFarewell ? farewellLegend : welcomeLegend;
const caption = isFarewell
? `╭᯽༊·˚༊·˚˚₊‧꒰ა ᯽ ໒꒱ ‧₊˚˚༊·˚༊᯽╮\n            *SAYONARA*\n@${phone || 'membro'}\n╰᯽༊·˚༊·˚˚₊‧꒰ა ᯽ ໒꒱ ‧₊˚˚༊·˚༊᯽╯`
: `╭᯽༊·˚༊·˚˚₊‧꒰ა ᯽ ໒꒱ ‧₊˚˚༊·˚༊᯽╮\n            𝗕𝗲𝗺-𝘃𝗶𝗻𝗱𝗼(𝗮):\n@${phone || 'membro'}\n╰᯽༊·˚༊·˚˚₊‧꒰ა ᯽ ໒꒱ ‧₊˚˚༊·˚༊᯽╯`;
const card = await buildWelcomeCard({
socket,
participantJid: jid,
participantJids,
profilePictureUrl: resolvedParticipant.imgUrl,
number: phoneJid.endsWith('@s.whatsapp.net') && phone ? `+${phone}` : 'Número oculto',
legend,
mode: isFarewell ? 'farewell' : 'welcome',
groupName,
memberCount: roster.length
});
try {
if (!Buffer.isBuffer(card) || card.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
throw new TypeError('O cartão PureImage não foi gerado como PNG válido.');
}
CyanLog(`Enviando cartão PureImage PNG (${card.length} bytes) para ${jid}.`);
await socket.sendMessage(id, {
image: Buffer.from(card),
mimetype: 'image/png',
caption,
mentions: [jid]
});
} catch (error) {
logCompleteError('Falha ao enviar cartão de boas-vindas', error);
}
continue;
}
}
} catch (error) {
logCompleteError('Erro completo no evento de boas-vindas/saída', error);
}
});

socket.ev.on('connection.update', async (update) => {
const { connection, lastDisconnect, qr } = update;
if (update.receivedPendingNotifications === false) offlineSyncWaiting = true;
if (update.receivedPendingNotifications === true) {
offlineSyncDone = true;
if (offlineWatchdog) { clearTimeout(offlineWatchdog); offlineWatchdog = null; }
}
if (update.receivedPendingNotifications === false && !pendingNotificationsWaitLogged) {
pendingNotificationsWaitLogged = true;
CyanLog('Baileys está aguardando a sincronização inicial de notificações pendentes.');
}
if (update.receivedPendingNotifications === true) {
GreenLog('Baileys concluiu a sincronização das notificações pendentes/offline.');
}
if (qr && options.mode === 'qr') {
console.log('\nQR Code gerado. Escaneie-o no WhatsApp:');
qrcode.generate(qr, { small: true });
}

if (qr && options.mode === 'pairing' && !state.creds.registered && !pairingRequestStarted) {
pairingRequestStarted = true;
CyanLog('Servidor pronto para o pareamento; solicitando o código...');
try {
const code = await socket.requestPairingCode(pairingNumber);
pairingCodeWasIssued = true;
const formattedCode = code?.match(/.{1,4}/g)?.join('-') || code;
console.log(`\nCódigo de emparelhamento: ${formattedCode}\n`);
} catch (error) {
requireManualPairingRetry = true;
if (!state.creds.registered) {
delete state.creds.me;
delete state.creds.pairingCode;
try {
await saveCreds();
} catch (saveError) {
logCompleteError('Falha ao limpar credenciais provisórias de pareamento', saveError);
}
}
logCompleteError('WhatsApp/Baileys rejeitou a solicitação do código de pareamento', error);
socket.end?.(error);
}
}

if (connection === 'open') {
connectionOpenedAt = Date.now();
// Vigia: se a sincronização das mensagens acumuladas começar e não terminar em 5 min, reconecta sozinha.
if (offlineWatchdog) clearTimeout(offlineWatchdog);
offlineWatchdog = setTimeout(() => {
offlineWatchdog = null;
if (offlineSyncWaiting && !offlineSyncDone && !stopped) {
RedLog('A sincronização das mensagens acumuladas passou de 5 minutos; reconectando para destravar.');
try { socket.end(new Error('Timeout da sincronização offline')); } catch {}
}
}, 5 * 60 * 1000);
offlineWatchdog.unref?.();
GreenLog(`✅ ${config.NomeDoBot || 'Hiyuki'} conectada com sucesso!`);
GreenLog('🌸 Sistema de bem-vindo v5 (cartão vidro + legendas por grupo) carregado.');
GreenLog(`📱 Número conectado: ${socket.user?.id?.split(':')[0] || 'indisponível'}`);
if (!fs.existsSync('./arquivos/json/welkon.json')) {
fs.writeFileSync('./arquivos/json/welkon.json', '[]\n');
}
if (!fs.existsSync('./arquivos/json/legendasaiu.json')) {
fs.writeFileSync('./arquivos/json/legendasaiu.json', '{}\n');
}
if (!fs.existsSync('./arquivos/json/legendas.json')) {
fs.writeFileSync('./arquivos/json/legendas.json', '{}\n');
}
}

if (connection === 'close') {
if (offlineWatchdog) { clearTimeout(offlineWatchdog); offlineWatchdog = null; }
const error = lastDisconnect?.error;
const statusCode = new Boom(error)?.output?.statusCode;
disconnectStatusCode = statusCode ?? null;
if (statusCode === DisconnectReason.restartRequired) {
GreenLog('Pareamento aceito pelo WhatsApp; reiniciando o socket para concluir o login.');
} else {
RedLog(`Conexão encerrada (código ${statusCode ?? 'desconhecido'}).`);
if (error) logCompleteError('Erro completo informado pelo WhatsApp/Baileys', error);
}
if (statusCode === DisconnectReason.loggedOut) {
RedLog('A sessão foi desconectada pelo WhatsApp. As tentativas automáticas foram pausadas; apague a sessão pela opção 3 e refaça o pareamento.');
requireManualPairingRetry = true;
}
closeConnection();
}
});

await disconnected;
await credentialsSaveQueue;
if (options.mode === 'pairing' && pairingCodeWasIssued && !state.creds.registered && !connectionOpenedAt && disconnectStatusCode !== DisconnectReason.restartRequired) {
delete state.creds.me;
delete state.creds.pairingCode;
try {
await saveCreds();
} catch (saveError) {
logCompleteError('Falha ao limpar credenciais provisórias após desconexão do pareamento', saveError);
}
console.error('\nO WhatsApp encerrou a conexão depois de gerar o código de pareamento (428). Para evitar códigos em loop, a tentativa automática foi pausada. Confira a conexão de internet e, se o código já expirou, reinicie a bot e gere um novo código.\n');
requireManualPairingRetry = true;
}
} catch (error) {
logCompleteError('Falha completa ao iniciar/manter a conexão do WhatsApp', error);
try { socket?.end?.(error); } catch (closeError) {
logCompleteError('Falha adicional ao fechar o socket com erro', closeError);
}
}

if (stopped || requireManualPairingRetry) break;
if (connectionOpenedAt && Date.now() - connectionOpenedAt > 30000) attempt = 0;
attempt += 1;
const delayMs = Math.min(60000, 1500 * (2 ** Math.min(attempt - 1, 6)));
if (disconnectStatusCode !== DisconnectReason.restartRequired) {
RedLog(`Nova tentativa de conexão em ${Math.ceil(delayMs / 1000)}s (tentativa ${attempt}). O processo permanecerá ativo; detalhes completos estão acima.`);
}
await sleep(delayMs);
}
};

supervisor().catch((error) => logCompleteError('Erro fatal não tratado no supervisor de conexão', error));
return () => { stopped = true; };
}