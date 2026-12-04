import { countRankMessage, getRank, isRankEnabled, linkRankIds, rankKeyFor, rememberRankName } from '../arquivos/js/rankSystem.js';
import { renderRankPromotion } from '../arquivos/js/RankCards.js';

function digits(jid) { return String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, ''); }
const normId = (value) => (typeof value === 'string' ? value.trim().toLowerCase().replace(/:\d+@/, '@') : '');

// Só conta mensagens de verdade (texto, mídia, figurinha, áudio...). Reações, edições, exclusões e
// avisos internos do WhatsApp não entram na contagem.
const WRAPPERS = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'documentWithCaptionMessage'];
const NOT_CONTENT = new Set(['protocolMessage', 'reactionMessage', 'encReactionMessage', 'senderKeyDistributionMessage', 'messageContextInfo', 'pollUpdateMessage', 'keepInChatMessage', 'pinInChatMessage', 'editedMessage', 'requestPhoneNumberMessage', 'peerDataOperationRequestMessage', 'bcallMessage', 'callLogMesssage']);
function isRealMessage(info) {
  let current = info?.message;
  for (let depth = 0; depth < 5 && current; depth++) {
    const wrapper = WRAPPERS.find((key) => current[key]);
    if (!wrapper) break;
    current = current[wrapper]?.message;
  }
  return !!current && Object.keys(current).some((key) => !NOT_CONTENT.has(key));
}

// Quando só temos o LID do usuário, descobre o telefone dele pela lista de participantes do grupo.
async function phoneFromMetadata(getGroupMetadata, from, ids) {
  try {
    const metadata = await getGroupMetadata?.(from);
    const wanted = new Set(ids.map(normId));
    const member = (metadata?.participants || []).find((entry) => [entry?.id, entry?.lid, entry?.jid].map(normId).some((id) => wanted.has(id)));
    return [member?.phoneNumber, member?.id, member?.jid].map(normId).find((id) => id.endsWith('@s.whatsapp.net')) || null;
  } catch { return null; }
}

export default {
  name: 'rankmsg-counter',
  event: 'message',
  async execute({ columbina, info, from, isGroup, getGroupMetadata }) {
    if (!isGroup || !info?.message || info.key?.fromMe) return false;
    if (!isRankEnabled(from) || !isRealMessage(info)) return false;

    const ids = [info.key.participantAlt, info.key.participant].map(normId).filter((id) => id && !id.endsWith('@g.us'));
    if (!ids.length) return false;
    if (rankKeyFor(from, ids).endsWith('@lid')) {
      const phone = await phoneFromMetadata(getGroupMetadata, from, ids);
      if (phone) ids.unshift(phone);
    }

    const name = info.pushName || 'Usuário';
    linkRankIds(from, ids);
    const previous = getRank(from, ids);
    const key = countRankMessage(from, ids, name, info.key.id);
    if (!key) return false;
    rememberRankName(from, key, name);
    const current = getRank(from, key);

    // Subiu de patente exatamente na mensagem que atingiu o número mínimo (ou na primeira mensagem).
    const firstRank = previous.messages === 0 && current.messages === 1;
    if (!firstRank && current.rankIndex <= previous.rankIndex) return false;

    const socket = columbina;
    const mentionJid = key;
    const number = digits(mentionJid);
    const caption = `🎉 Parabéns, @${number}! Você alcançou a patente *${current.rank}* com ${current.messages.toLocaleString('pt-BR')} mensagens!`;
    const mentions = [mentionJid];
    setImmediate(async () => {
      try {
        const image = await renderRankPromotion({ socket, jid: mentionJid, name, rank: current, previousRank: previous.messages > 0 ? previous.rank : null });
        await socket.sendMessage(from, { image, caption, mentions }, { quoted: info });
      } catch (error) {
        console.error(`[rankmsg] Falha no cartão de promoção de ${key}; enviando só o texto:`, error?.stack || error);
        try { await socket.sendMessage(from, { text: caption, mentions }, { quoted: info }); }
        catch (fallbackError) { console.error(`[rankmsg] Também não consegui enviar o texto para ${key}:`, fallbackError?.stack || fallbackError); }
      }
    });
    return false;
  }
};
