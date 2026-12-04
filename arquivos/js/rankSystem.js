import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../database/rankmsg');
const dataByGroup = new Map();
const writeTimers = new Map();
const seenMessages = new Map();

export const RANKS = [
  ['Bronze I', 0], ['Bronze II', 250], ['Bronze III', 500], ['Ouro I', 1000],
  ['Ouro II', 2000], ['Ouro III', 3000], ['Ouro IV', 4000], ['Platina I', 5500],
  ['Platina II', 6000], ['Platina III', 7250], ['Platina IV', 8600], ['Diamante I', 10000],
  ['Diamante II', 12000], ['Diamante III', 15500], ['Diamante IV', 17500], ['Mestre I', 20000],
  ['Mestre II', 25000], ['Mestre III', 30250], ['Mestre IV', 37691], ['Mestre V', 45000],
  ['Ascendente', 50000], ['Celestial', 67000], ['Celestial Angelical', 70000],
  ['Arcanjo Celestial', 77777], ['Regente dos 7 pilares', 100000],
  ['Guardião primordial', 120000], ['Soberano da criação', 150000], ['Arquiteto da existência', 200000]
].map(([name, min], index, all) => ({ name, min, max: all[index + 1]?.[1] ?? null }));

// ===== Identidade: o mesmo usuário pode aparecer como LID (@lid) ou telefone (@s.whatsapp.net).
// A contagem fica sempre no telefone; o LID vira apelido (alias) para não dividir os pontos.
const normId = (value) => (typeof value === 'string' ? value.trim().toLowerCase().replace(/:\d+@/, '@') : '');
const isPhoneId = (id) => id.endsWith('@s.whatsapp.net');
function resolveKey(data, ids) {
  const list = [].concat(ids).map(normId).filter(Boolean);
  const phone = list.find(isPhoneId);
  if (phone) return phone;
  for (const id of list) if (data.aliases?.[id]) return data.aliases[id];
  return list[0] || '';
}
export function rankKeyFor(groupId, ids) { return resolveKey(load(groupId), ids); }
// Aprende que um LID e um telefone são a mesma pessoa e junta as contagens já registradas.
export function linkRankIds(groupId, ids) {
  const list = [...new Set([].concat(ids).map(normId).filter(Boolean))];
  const phone = list.find(isPhoneId);
  if (!phone || list.length < 2) return;
  const data = load(groupId);
  let changed = false;
  for (const lid of list.filter((id) => id !== phone && !isPhoneId(id))) {
    if (data.aliases[lid] !== phone) { data.aliases[lid] = phone; changed = true; }
    const old = data.users[lid];
    if (old) {
      const target = data.users[phone] || { messages: 0, name: old.name };
      data.users[phone] = { messages: (Number(target.messages) || 0) + (Number(old.messages) || 0), name: target.name || old.name };
      delete data.users[lid];
      changed = true;
    }
  }
  if (changed) write(groupId, true);
}

function fileFor(groupId) { return path.join(ROOT, `${encodeURIComponent(groupId)}.json`); }
function load(groupId) {
  if (dataByGroup.has(groupId)) return dataByGroup.get(groupId);
  let data = { enabled: false, groupId, users: {}, aliases: {} };
  try {
    const parsed = JSON.parse(fs.readFileSync(fileFor(groupId), 'utf8'));
    if (parsed && typeof parsed === 'object') data = { ...data, ...parsed, users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {}, aliases: parsed.aliases && typeof parsed.aliases === 'object' ? parsed.aliases : {} };
  } catch {}
  dataByGroup.set(groupId, data);
  return data;
}
function write(groupId, immediate = false) {
  if (writeTimers.has(groupId)) {
    if (!immediate) return;
    clearTimeout(writeTimers.get(groupId));
    writeTimers.delete(groupId);
  }
  const save = () => {
    writeTimers.delete(groupId);
    try {
      fs.mkdirSync(ROOT, { recursive: true });
      const file = fileFor(groupId), temp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(temp, `${JSON.stringify(load(groupId), null, 2)}\n`);
      fs.renameSync(temp, file);
    } catch (error) { console.error(`[rankmsg] Falha ao salvar ${groupId}:`, error?.message || error); }
  };
  if (immediate) return save();
  const timer = setTimeout(save, 1800);
  timer.unref?.();
  writeTimers.set(groupId, timer);
}
export function isRankEnabled(groupId) { return !!load(groupId).enabled; }
export function setRankEnabled(groupId, enabled) {
  const data = load(groupId);
  data.enabled = !!enabled;
  write(groupId, true);
  return data.enabled;
}
export function countRankMessage(groupId, userIds, name, messageId) {
  const ids = [].concat(userIds).filter(Boolean);
  if (!groupId?.endsWith('@g.us') || !ids.length || ids.some((id) => String(id).endsWith('@g.us'))) return false;
  const data = load(groupId);
  if (!data.enabled) return false;
  if (messageId) {
    const dedupeKey = `${groupId}:${messageId}`;
    const now = Date.now(), previous = seenMessages.get(dedupeKey);
    if (previous && now - previous < 10 * 60 * 1000) return false;
    seenMessages.set(dedupeKey, now);
    if (seenMessages.size > 20000) {
      for (const [key, at] of seenMessages) {
        if (now - at > 10 * 60 * 1000 || seenMessages.size > 16000) seenMessages.delete(key);
        else break;
      }
    }
  }
  linkRankIds(groupId, ids);
  const key = resolveKey(data, ids);
  if (!key) return false;
  const old = data.users[key] || { messages: 0, name: '' };
  data.users[key] = { messages: Math.max(0, Number(old.messages) || 0) + 1, name: String(name || old.name || 'Usuário').slice(0, 80) };
  write(groupId);
  return key;
}
export function rememberRankName(groupId, userIds, name) {
  if (!groupId || !userIds || !name) return;
  const data = load(groupId), user = data.users[resolveKey(data, userIds)];
  if (user && user.name !== name) { user.name = String(name).slice(0, 80); write(groupId); }
}
export function getRank(groupId, userId) {
  const data = load(groupId), key = resolveKey(data, userId), user = data.users[key] || { messages: 0, name: 'Usuário' };
  const count = Math.max(0, Number(user.messages) || 0);
  let index = 0;
  for (let i = 1; i < RANKS.length; i++) { if (count >= RANKS[i].min) index = i; else break; }
  const rank = RANKS[index], next = RANKS[index + 1] || null;
  return { ...user, id: key, messages: count, rank: rank.name, rankIndex: index, nextRank: next?.name || null, nextAt: next?.min ?? null, remaining: next ? Math.max(0, next.min - count) : 0, progress: next ? (count - rank.min) / (next.min - rank.min) : 1 };
}
export function getRankLeaderboard(groupId) {
  const data = load(groupId);
  return Object.entries(data.users).map(([id, user]) => ({ id, ...getRank(groupId, id), name: user.name || 'Usuário' }))
    .sort((a, b) => b.messages - a.messages || a.name.localeCompare(b.name, 'pt-BR'));
}
export function getRankPosition(groupId, userId) {
  const board = getRankLeaderboard(groupId), key = resolveKey(load(groupId), userId), index = board.findIndex((user) => user.id === key);
  return { position: index >= 0 ? index + 1 : 0, total: board.length };
}
export function flushRankData() {
  for (const groupId of [...writeTimers.keys()]) write(groupId, true);
}
// Garante que a contagem recente seja salva ao desligar a bot.
process.on('exit', flushRankData);
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { flushRankData(); process.kill(process.pid, signal); });
export function getRankStatus(groupId) { return isRankEnabled(groupId); }
