import fs from 'fs';
import path from 'path';
import { normalizeId, digitsOf, botIsGroupAdmin, classifySender } from '../arquivos/js/groupGuard.js';

const CONFIG_PATH = path.resolve('./arquivos/json/antipayment.json');
const WRAPPERS = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'documentWithCaptionMessage', 'editedMessage'];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const queues = new Map();
const recentlyRemoved = new Map();
const PAYMENT_BUTTONS = ['review_and_pay', 'payment_info', 'review_order', 'order_details'];
const IGNORED_KEYS = ['messageContextInfo', 'senderKeyDistributionMessage'];
let hookConfirmed = false;
const log = (text) => console.log(`[antipayment] ${text}`);
log('módulo carregado.');

// ===== CONFIG (por grupo) =====
export function readAntiPaymentGroups() {
try {
const data = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
return Array.isArray(data) ? data : [];
} catch {
return [];
}
}

export function writeAntiPaymentGroups(groups) {
fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
fs.writeFileSync(CONFIG_PATH, JSON.stringify([...new Set(groups)], null, 2));
}

export function isAntiPaymentOn(groupJid) {
return readAntiPaymentGroups().includes(groupJid);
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

export function getPaymentRequest(info) {
const message = unwrapMessage(info?.message);
if (message.requestPaymentMessage) return message.requestPaymentMessage;
const buttons = message.interactiveMessage?.nativeFlowMessage?.buttons;
if (Array.isArray(buttons) && buttons.some((button) => PAYMENT_BUTTONS.includes(button?.name))) return message.interactiveMessage;
return null;
}

export function isPaymentMessage(info) {
return !!getPaymentRequest(info);
}

// Tipos comuns de mensagem; qualquer outro tipo é registrado no console para diagnóstico.
const COMMON_TYPES = ['conversation', 'extendedTextMessage', 'imageMessage', 'videoMessage', 'audioMessage', 'stickerMessage', 'documentMessage', 'reactionMessage', 'protocolMessage', 'pollCreationMessage', 'pollCreationMessageV2', 'pollCreationMessageV3', 'pollUpdateMessage', 'contactMessage', 'contactsArrayMessage', 'locationMessage', 'liveLocationMessage', 'ptvMessage', 'albumMessage', 'eventMessage', 'lottieStickerMessage', 'buttonsResponseMessage', 'listResponseMessage', 'interactiveResponseMessage', 'templateButtonReplyMessage', 'groupInviteMessage', 'keepInChatMessage', 'pinInChatMessage', 'messageHistoryBundle'];

function debugMessage(info, from) {
const message = unwrapMessage(info?.message);
const keys = Object.keys(message).filter((key) => !IGNORED_KEYS.includes(key));
const unknown = keys.filter((key) => !COMMON_TYPES.includes(key));
if ((keys.length === 0 || unknown.length) && !isPaymentMessage(info)) log(`mensagem de tipo incomum em ${from} (não reconhecida como pagamento). Tipos recebidos: ${keys.join(', ') || '(vazio)'}`);
}

// ===== AÇÃO =====
// Mensagens de pagamento não podem ser apagadas direto: o jeito é EDITAR a mensagem.
// editaaa: criada pelo amigo do dono; usa o id da mensagem de pagamento como messageId da edição.
async function editaaa(stanzaId, text, columbina, from) {
if (!stanzaId) throw new Error('nenhuma mensagem foi marcada.');
let tempMessage;
try {
tempMessage = await columbina.sendMessage(from, { text: '' });
} catch {
tempMessage = await columbina.sendMessage(from, { text: '\u200e' });
}
const tempId = tempMessage?.key?.id;
if (!tempId) throw new Error('falha ao gerar ID da mensagem.');
await columbina.sendMessage(from, { text, edit: { id: tempId } }, { messageId: stanzaId });
await columbina.sendMessage(from, { delete: { id: tempId } });
return true;
}

// Edita a solicitação de pagamento; se a edição falhar, tenta apagar normalmente.
async function neutralizePayment({ columbina, from, info, number }) {
const stanzaId = info.key.id;
const text = `❄️ *SANTUÁRIO DE GELO* ❄️\n\nEsta mensagem foi editada automaticamente pela *Hiyuki*.\n\n🚫 *Motivo:* envio de solicitação de pagamento indevida.\n👤 *Usuário:* +${number}\n🗡️ *Ação:* mensagem congelada e usuário removido.`;
try {
await editaaa(stanzaId, text, columbina, from);
log('solicitação de pagamento editada com sucesso.');
return true;
} catch (error) {
log(`não consegui editar a solicitação (${error?.message || error}); vou tentar apagar.`);
}
try {
await columbina.sendMessage(from, { delete: { remoteJid: from, fromMe: false, id: info.key.id, participant: info.key.participant } });
log('solicitação apagada (fallback).');
} catch (error) {
console.error('[antipayment] Não consegui apagar a mensagem:', error?.message || error);
}
return false;
}

// Remove o usuário e confere o resultado (o WhatsApp pode recusar sem lançar erro).
async function removeMember(columbina, from, jid) {
const result = await columbina.groupParticipantsUpdate(from, [jid], 'remove');
return Array.isArray(result) ? result.every((item) => String(item?.status ?? '200').startsWith('2')) : true;
}

async function protect({ columbina, info, from, metadata: cachedMetadata, isDono }) {
// Anti-payment vale para TODOS, inclusive admins. Só a bot e o dono ficam de fora.
const who = await classifySender({ columbina, info, from, metadata: cachedMetadata, isDono });
if (who.isBot || who.isOwner) {
log(`ignorado: quem enviou é ${who.isBot ? 'a própria bot' : 'dono da bot'}.`);
return false;
}
if (!who.member) {
log(`ignorado: não encontrei ${info.key.participant} na lista de participantes de ${from}; por segurança não vou agir.`);
return false;
}

const metadata = who.metadata;
const offenderMember = who.member;
const offenderIsAdmin = who.isAdmin;
if (!botIsGroupAdmin(columbina, metadata)) {
log(`não vou agir em ${from}: a bot não aparece como admin na lista de participantes.`);
return false;
}
log(`agindo contra ${info.key.participant}${offenderIsAdmin ? ' (admin)' : ''}: editar, remover e avisar.`);

const pnJid = [offenderMember?.phoneNumber, info.key.participantAlt, info.key.participant].find((id) => typeof id === 'string' && id.endsWith('@s.whatsapp.net'));
const mentionJid = pnJid || info.key.participant;
const removeJid = info.key.participant || mentionJid;
const key = `${from}:${normalizeId(removeJid)}`;
const alreadyHandled = Date.now() - (recentlyRemoved.get(key) || 0) < 60000;

// 1) Edita a solicitação de pagamento (fallback: apagar)
await neutralizePayment({ columbina, from, info, number: digitsOf(pnJid || mentionJid) });
if (alreadyHandled) return true;
recentlyRemoved.set(key, Date.now());

// 2) Fecha o grupo (só se estava aberto) enquanto remove o usuário
const wasOpen = metadata?.announce !== true;
let closed = false;
if (wasOpen) {
try {
await columbina.groupSettingUpdate(from, 'announcement');
closed = true;
} catch (error) {
console.error('[antipayment] Não consegui fechar o grupo:', error?.message || error);
}
}

let removed = false;
try {
removed = await removeMember(columbina, from, removeJid);
if (!removed) throw new Error('o WhatsApp recusou a remoção');
} catch (error) {
console.error('[antipayment] Não consegui remover o usuário:', error?.message || error);
// Admin às vezes só sai depois de ser rebaixado.
if (offenderIsAdmin) {
try {
await columbina.groupParticipantsUpdate(from, [removeJid], 'demote');
removed = await removeMember(columbina, from, removeJid);
} catch (demoteError) {
console.error('[antipayment] Não consegui rebaixar/remover o admin:', demoteError?.message || demoteError);
}
}
} finally {
// 3) Reabre o grupo
if (closed) {
try {
await columbina.groupSettingUpdate(from, 'not_announcement');
} catch (error) {
console.error('[antipayment] Não consegui reabrir o grupo:', error?.message || error);
}
}
}

// 4) Aviso
await sleep(800);
const number = digitsOf(mentionJid);
const text = `❄️ *SANTUÁRIO DE GELO • ANTI-PAYMENT* ❄️\n\n` +
`A *Hiyuki* congelou uma solicitação de pagamento indevida neste grupo.\n\n` +
`🌸 *Usuário:* @${number}\n` +
`🚫 *Motivo:* envio de solicitação de pagamento\n` +
`🗡️ *Ação:* mensagem apagada e ${removed ? 'usuário removido do grupo' : 'tentativa de remoção (verifique se sou admin)'}.\n\n` +
`⛩️ _O grupo está sob a guarda da miko de gelo._`;
try {
await columbina.sendMessage(from, { text, mentions: [mentionJid] });
} catch (error) {
console.error('[antipayment] Não consegui enviar o aviso:', error?.message || error);
}
return true;
}

// Retorna true quando a mensagem foi tratada (o processador de mensagens para por aqui).
async function handleAntiPayment({ columbina, info, from, isDono, getGroupMetadata }) {
try {
if (!from?.endsWith('@g.us')) return false;
if (!hookConfirmed) {
hookConfirmed = true;
log('ativo: estou recebendo as mensagens dos grupos.');
}
debugMessage(info, from);
if (!isPaymentMessage(info)) return false;
const enabled = isAntiPaymentOn(from);
log(`solicitação de pagamento detectada em ${from} (anti-payment ${enabled ? 'LIGADO' : 'DESLIGADO'} neste grupo).`);
if (!enabled) return false;
const metadata = await getGroupMetadata?.(from);
if (!metadata) {
console.warn(`[antipayment] Sem metadados de ${from}; não consegui verificar admins.`);
return false;
}
const run = (queues.get(from) || Promise.resolve()).then(() => protect({ columbina, info, from, metadata, isDono: (id) => isDono?.(id) }));
queues.set(from, run.catch(() => {}));
return await run;
} catch (error) {
console.error('[antipayment] Erro:', error?.stack || error);
return false;
}
}

export default {
name: 'antipayment',
event: 'message',
async execute(ctx) {
return handleAntiPayment(ctx);
}
};
