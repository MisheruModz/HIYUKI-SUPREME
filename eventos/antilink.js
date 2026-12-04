import fs from 'fs';
import path from 'path';
import { normalizeId, digitsOf, botIsGroupAdmin, classifySender } from '../arquivos/js/groupGuard.js';

const CONFIG_PATH = path.resolve('./arquivos/json/antilink.json');
const MODES = ['gp', 'lite', 'hard'];
const WRAPPERS = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'documentWithCaptionMessage', 'editedMessage'];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const queues = new Map();
const recentlyRemoved = new Map();
const log = (text) => console.log(`[antilink] ${text}`);
log('módulo carregado.');

const LABELS = {
gp: { nome: 'ANTILINK GP', motivo: 'divulgação de grupo/canal do WhatsApp' },
lite: { nome: 'ANTILINK LITE', motivo: 'envio de link não permitido' },
hard: { nome: 'ANTILINK HARD', motivo: 'envio de link' }
};

// Sites que o modo LITE deixa passar (o link precisa ser do próprio site).
const LITE_ALLOWED = [
'tiktok.com', 'tiktokv.com', 'tiktokcdn.com', 'youtube.com', 'youtu.be', 'youtube-nocookie.com',
'instagram.com', 'instagr.am', 'facebook.com', 'fb.watch', 'fb.com', 'fb.me',
'x.com', 'twitter.com', 't.co', 'reddit.com', 'redd.it',
'kwai.com', 'kw.ai', 'kwai-video.com', 'sck.io'
];
// Links do WhatsApp que servem para divulgar grupos/canais.
const WA_DOMAINS = ['whatsapp.com', 'wa.me', 'wa.link', 'whats.app', 'whatsapp.net'];

const TLDS = 'com|net|org|info|biz|edu|gov|br|io|me|gg|tv|co|app|xyz|link|site|online|club|store|shop|ly|be|gl|to|cc|ws|us|ai|dev|cloud|top|vip|live|fun|pro|im|tk|ml|ga|cf|ru|cn|in|uk|de|fr|es|pt|ar|mx|cl|pe|co|ch|nl|it|jp|kr|id|ng|za|tech|website|page|space|world|zone|blog|click|win|bet|cam|lol|ink|wtf|sh|so|bio|one|rocks|digital|media|news|chat|group|team|gift|cash|money|ltd';
const LINK_RE = new RegExp(`(?:(?:https?:\\/\\/|www\\.)[^\\s<>"']+)|(?:(?<![@\\w.-])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+(?:${TLDS})(?![a-z0-9@-])(?:[\\/:?#][^\\s<>"']*)?)`, 'gi');

// ===== CONFIG (por grupo, por modo) =====
let cache = null;
let cacheAt = 0;

function readConfig() {
if (cache && Date.now() - cacheAt < 2000) return cache;
let data = {};
try {
data = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
} catch {}
cache = {};
for (const mode of MODES) cache[mode] = Array.isArray(data?.[mode]) ? data[mode] : [];
cacheAt = Date.now();
return cache;
}

export function isModeOn(mode, groupJid) {
return readConfig()[mode].includes(groupJid);
}

export function setMode(mode, groupJid, enabled) {
const config = { ...readConfig() };
const set = new Set(config[mode]);
if (enabled) set.add(groupJid);
else set.delete(groupJid);
config[mode] = [...set];
fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
cache = config;
cacheAt = Date.now();
}

// ===== DETECÇÃO =====
function unwrapMessage(message) {
let current = message;
for (let depth = 0; depth < 6 && current; depth++) {
const wrapper = WRAPPERS.find((key) => current[key]);
if (!wrapper) break;
const inner = current[wrapper];
current = wrapper === 'editedMessage' ? inner?.message?.protocolMessage?.editedMessage || inner?.message : inner?.message;
}
return current || {};
}

function textsOf(message) {
const texts = [
message.conversation,
message.extendedTextMessage?.text,
message.extendedTextMessage?.matchedText,
message.imageMessage?.caption,
message.videoMessage?.caption,
message.documentMessage?.caption,
message.buttonsMessage?.contentText,
message.templateMessage?.hydratedTemplate?.hydratedContentText
];
return texts.filter((value) => typeof value === 'string' && value);
}

function normalizeText(text) {
return String(text).normalize('NFKC').replace(/[​-‏⁠﻿]/g, '').replace(/[。｡．]/g, '.');
}

function hostOf(raw) {
let value = raw.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
value = value.split(/[\/?#]/)[0];
value = value.slice(value.lastIndexOf('@') + 1).replace(/:\d*$/, '');
return value.toLowerCase().replace(/\.+$/, '');
}

function hostMatches(host, domains) {
return domains.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

export function extractLinks(info) {
const message = unwrapMessage(info?.message);
const hosts = [];
for (const text of textsOf(message)) {
for (const match of normalizeText(text).matchAll(LINK_RE)) {
const host = hostOf(match[0]);
if (host.includes('.')) hosts.push(host);
}
}
// Convite de grupo enviado como cartão do WhatsApp
const hasInviteCard = !!message.groupInviteMessage;
return { hosts, hasInviteCard };
}

// Descobre qual modo ligado neste grupo foi violado (o mais rígido tem prioridade).
export function findViolation(info, groupJid) {
const { hosts, hasInviteCard } = extractLinks(info);
if (!hosts.length && !hasInviteCard) return null;
if (isModeOn('hard', groupJid)) return 'hard';
if (isModeOn('lite', groupJid) && (hasInviteCard || hosts.some((host) => !hostMatches(host, LITE_ALLOWED)))) return 'lite';
if (isModeOn('gp', groupJid) && (hasInviteCard || hosts.some((host) => hostMatches(host, WA_DOMAINS)))) return 'gp';
return null;
}

// ===== AÇÃO: fecha o grupo, apaga a mensagem, bane e reabre =====
async function protect({ columbina, info, from, metadata: cachedMetadata, isDono, mode }) {
// Punições só valem para membros comuns: a bot, o dono e os admins nunca são banidos nem têm a mensagem apagada.
const who = await classifySender({ columbina, info, from, metadata: cachedMetadata, isDono });
if (who.isBot || who.isOwner || who.isAdmin) {
log(`ignorado: quem enviou é ${who.isBot ? 'a própria bot' : who.isOwner ? 'dono da bot' : 'admin do grupo'}.`);
return false;
}
if (!who.member) {
log(`ignorado: não encontrei ${info.key.participant} na lista de participantes de ${from}; por segurança não vou agir.`);
return false;
}

const metadata = who.metadata;
const offenderMember = who.member;
if (!botIsGroupAdmin(columbina, metadata)) {
log(`não vou agir em ${from}: a bot não aparece como admin.`);
return false;
}

const label = LABELS[mode];
const pnJid = [offenderMember?.phoneNumber, info.key.participantAlt, info.key.participant].find((id) => typeof id === 'string' && id.endsWith('@s.whatsapp.net'));
const mentionJid = pnJid || info.key.participant;
const removeJid = info.key.participant || mentionJid;
const key = `${from}:${normalizeId(removeJid)}`;
const alreadyHandled = Date.now() - (recentlyRemoved.get(key) || 0) < 60000;
log(`${label.nome}: agindo contra ${removeJid} em ${from}.`);

// 1) Fecha o grupo (só se estava aberto)
const wasOpen = metadata?.announce !== true;
let closed = false;
if (wasOpen && !alreadyHandled) {
try {
await columbina.groupSettingUpdate(from, 'announcement');
closed = true;
} catch (error) {
console.error('[antilink] Não consegui fechar o grupo:', error?.message || error);
}
}

// 2) Apaga a mensagem
try {
await columbina.sendMessage(from, { delete: { remoteJid: from, fromMe: false, id: info.key.id, participant: info.key.participant } });
} catch (error) {
console.error('[antilink] Não consegui apagar a mensagem:', error?.message || error);
}

// 3) Bane (uma vez só por usuário a cada minuto)
let removed = false;
if (!alreadyHandled) {
recentlyRemoved.set(key, Date.now());
try {
await columbina.groupParticipantsUpdate(from, [removeJid], 'remove');
removed = true;
} catch (error) {
console.error('[antilink] Não consegui remover o usuário:', error?.message || error);
}
}

// 4) Reabre o grupo
if (closed) {
try {
await columbina.groupSettingUpdate(from, 'not_announcement');
} catch (error) {
console.error('[antilink] Não consegui reabrir o grupo:', error?.message || error);
}
}

if (alreadyHandled) return true;
await sleep(800);
const text = `❄️ *SANTUÁRIO DE GELO • ${label.nome}* ❄️\n\n` +
`A *Hiyuki* congelou um link proibido neste grupo.\n\n` +
`🌸 *Usuário:* @${digitsOf(mentionJid)}\n` +
`🚫 *Motivo:* ${label.motivo}\n` +
`🗡️ *Ação:* mensagem apagada e ${removed ? 'usuário removido do grupo' : 'tentativa de remoção (verifique se sou admin)'}.\n\n` +
`⛩️ _O grupo está sob a guarda da miko de gelo._`;
try {
await columbina.sendMessage(from, { text, mentions: [mentionJid] });
} catch (error) {
console.error('[antilink] Não consegui enviar o aviso:', error?.message || error);
}
return true;
}

// Retorna true quando a mensagem foi tratada (o processador de mensagens para por aqui).
async function handleAntiLink({ columbina, info, from, isDono, getGroupMetadata }) {
try {
if (!from?.endsWith('@g.us') || info?.key?.fromMe) return false;
const mode = findViolation(info, from);
if (!mode) return false;
const metadata = await getGroupMetadata?.(from);
if (!metadata) {
console.warn(`[antilink] Sem metadados de ${from}; não consegui verificar admins.`);
return false;
}
const run = (queues.get(from) || Promise.resolve()).then(() => protect({ columbina, info, from, metadata, isDono: (id) => isDono?.(id), mode }));
queues.set(from, run.catch(() => {}));
return await run;
} catch (error) {
console.error('[antilink] Erro:', error?.stack || error);
return false;
}
}

export default {
name: 'antilink',
event: 'message',
async execute(ctx) {
return handleAntiLink(ctx);
}
};
