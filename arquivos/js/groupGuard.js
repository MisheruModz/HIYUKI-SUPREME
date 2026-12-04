// Utilitários compartilhados pelos eventos de proteção (antilink / antipayment).

export function normalizeId(value) {
return typeof value === 'string' ? value.trim().toLowerCase().replace(/:\d+@/, '@') : '';
}

export function idsOf(entry) {
const list = typeof entry === 'string' ? [entry] : [entry?.id, entry?.jid, entry?.lid, entry?.phoneNumber, entry?.participantAlt];
return list.map(normalizeId).filter((value) => value.includes('@'));
}

export function sameUser(a, b) {
const right = new Set(idsOf(b));
return idsOf(a).some((id) => right.has(id));
}

export function digitsOf(jid) {
return String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, '');
}

export function isBotId(columbina, id) {
const botIds = [columbina?.user?.id, columbina?.user?.lid].filter(Boolean);
if (botIds.some((botId) => sameUser(id, botId))) return true;
const botDigits = botIds.map(digitsOf).filter(Boolean);
return !!botDigits.length && botDigits.includes(digitsOf(id));
}

export function botIsGroupAdmin(columbina, metadata) {
const participants = Array.isArray(metadata?.participants) ? metadata.participants : [];
return participants.some((member) => !!member?.admin && (isBotId(columbina, member) || idsOf(member).some((id) => isBotId(columbina, id))));
}

// Descobre quem enviou a mensagem: a própria bot, o dono, um admin ou um membro comum.
// Se a classificação do cache disser "membro comum", confirma com metadados novos antes de punir
// (o cache dura minutos: um admin recém-promovido ainda apareceria como membro comum).
export async function classifySender({ columbina, info, from, metadata, isDono }) {
const senderIds = [info.key.participant, info.key.participantAlt].filter(Boolean);
const sender = { id: info.key.participant, participantAlt: info.key.participantAlt };

const evaluate = (meta) => {
const participants = Array.isArray(meta?.participants) ? meta.participants : [];
const member = participants.find((entry) => sameUser(entry, sender));
const ids = [...senderIds, ...idsOf(member || {})];
return {
member,
metadata: meta,
isBot: !!info.key.fromMe || ids.some((id) => isBotId(columbina, id)),
isOwner: ids.some((id) => isDono?.(id)),
isAdmin: !!member?.admin
};
};

let result = evaluate(metadata);
if (result.isBot || result.isOwner || result.isAdmin) return result;

try {
const fresh = await columbina.groupMetadata(from);
if (fresh?.participants) result = evaluate(fresh);
} catch (error) {
console.warn(`[groupGuard] Não consegui atualizar os metadados de ${from}:`, error?.message || error);
}
return result;
}
