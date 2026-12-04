import os from 'os';
import { buildPingCard, warmUpPingCard } from '../../arquivos/js/PingCard.js';

const TZ = 'America/Sao_Paulo';

// Prepara o fundo e as imagens em segundo plano logo depois que a bot inicia,
// assim o primeiro /ping já sai rápido.
setTimeout(() => {
warmUpPingCard().catch((error) => console.warn('[ping] Pré-carregamento falhou:', error?.message || error));
}, 8000).unref?.();

function digitsOf(jid) {
return String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, '');
}

function getLatencySeconds(info, startedAt) {
const raw = info?.messageTimestamp;
const seconds = Number(raw?.toNumber ? raw.toNumber() : raw);
const base = seconds ? Date.now() - seconds * 1000 : Date.now() - startedAt;
return (Math.max(base, 1) / 1000).toFixed(3);
}

export default {
name: 'ping',
description: 'Mostra o status da bot (latência, RAM, uptime e sistema) em um cartão',
category: 'cmds-aleatorios',
aliases: ['latencia', 'botstatus'],

async execute({ columbina, from, info, reply, reagir, pushname, sender, isGroup, config }) {
const startedAt = Date.now();
await reagir('🏓').catch(() => {});

const nome = pushname || info?.pushName || 'Usuário';
const pnJid = [sender, info?.key?.participantAlt, info?.key?.participant, info?.key?.remoteJid].find((jid) => typeof jid === 'string' && jid.endsWith('@s.whatsapp.net'));
const numero = pnJid ? `+${digitsOf(pnJid)}` : 'Oculto';

const totalBytes = os.totalmem();
const usedBytes = totalBytes - os.freemem();
const memoriaUsada = Math.round(usedBytes / 1024 / 1024);
const memoriaTotal = (totalBytes / 1024 / 1024 / 1024).toFixed(1);

const up = Math.floor(process.uptime());
const horas = Math.floor(up / 3600);
const minutos = Math.floor((up % 3600) / 60);
const segundos = up % 60;
const data = new Date().toLocaleString('pt-BR', { timeZone: TZ }).replace(', ', ' ');
const pingFinal = getLatencySeconds(info, startedAt);

const caption = `╭──────────────────᯽
│᯽│Grupo: ${isGroup ? 'Sim✅️' : 'Não❌️'}
│᯽│Status: Online 🟢
│᯽│Usuário: ${nome}
│᯽│Número: ${numero}
│᯽│Latência: ${pingFinal}s
│᯽│RAM usada: ${memoriaUsada} MB
│᯽│RAM total: ${memoriaTotal} GB
│᯽│Uptime: ${horas}h ${minutos}m ${segundos}s
│᯽│Plataforma: ${process.platform}
│᯽│Arquitetura: ${process.arch}
│᯽│Node: ${process.version}
│᯽│🕒 Data: ${data}
╰──────────────────᯽`;

try {
const image = await buildPingCard({
socket: columbina,
jids: [sender, info?.key?.participantAlt, info?.key?.participant, isGroup ? null : from],
status: 'Online',
latencia: pingFinal,
nome,
numero,
data,
ramUsadaMB: memoriaUsada,
ramTotalGB: memoriaTotal,
uptime: `${horas}h ${minutos}m ${segundos}s`,
grupo: isGroup ? 'Sim' : 'Não',
plataforma: process.platform,
arquitetura: process.arch,
node: process.version,
bot: config?.NomeDoBot
});
await columbina.sendMessage(from, { image, caption }, { quoted: info });
} catch (error) {
console.error('[ping] Falha ao gerar o cartão:', error?.stack || error);
await reply(caption);
}
}
};
