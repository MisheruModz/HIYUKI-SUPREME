import pkg from 'youtube-sr';
const YouTube = pkg.default || pkg;

import { Executar, ArrumarLinkYoutube } from '../../arquivos/js/scraper.js';

const NEWSLETTER_JID = '120363403916707447@newsletter';
const NEWSLETTER_NAME = '⛩️🌸 HIYUKI SUPREME 🌸⛩️';

async function pegarOEmbed(videoUrl) {
const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(videoUrl)}&format=json`;
const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
if (!r.ok) throw new Error(`oEmbed falhou (HTTP ${r.status})`);
return r.json();
}

async function buscarPrimeiroVideo(consulta) {
if (typeof YouTube.searchOne === 'function') {
return await YouTube.searchOne(consulta);
}
if (typeof YouTube.search === 'function') {
const lista = await YouTube.search(consulta, { limit: 1, type: 'video' });
return lista?.[0] || null;
}
throw new Error('youtube-sr não expõe searchOne nem search.');
}

export default {
name: 'playvid',
description: 'Baixa vídeo (MP4) do YouTube via busca ou link',
category: 'downloads',
aliases: ['playvideo', 'ytvideo', 'playmp4', 'ytmp4'],
async execute({ columbina, from, info, args, q, reply, reagir, prefix }) {
const consulta = (q || args.join(' ')).trim();

if (!consulta) {
return reply(`❌ Use: ${prefix}playvid <nome ou link do YouTube>
Exemplo: ${prefix}playvid young girl a funk`);
}

await reagir('⏳');

let videoUrl = null;
let titulo = null;
let canal = 'Desconhecido';
let thumb = null;

try {
if (/^https?:\/\//i.test(consulta)) {
videoUrl = ArrumarLinkYoutube(consulta);
} else {
const resultado = await buscarPrimeiroVideo(consulta);
if (!resultado?.url) {
await reagir('❌');
return reply(`❌ Nenhum vídeo encontrado para: *${consulta}*`);
}
videoUrl = ArrumarLinkYoutube(resultado.url);
titulo = resultado.title || null;
canal = resultado.channel?.name || 'Desconhecido';
thumb = resultado.thumbnail?.url || null;
}

if (!titulo || !thumb) {
const oe = await pegarOEmbed(videoUrl);
titulo = titulo || oe.title;
canal = canal !== 'Desconhecido' ? canal : (oe.author_name || 'Desconhecido');
thumb = thumb || oe.thumbnail_url;
}
} catch (e) {
await reagir('❌');
return reply(`❌ Erro na busca: ${e.message}`);
}

if (!videoUrl || !titulo) {
await reagir('❌');
return reply('❌ Não consegui obter informações do vídeo.');
}

const videoId = new URL(videoUrl).searchParams.get('v');
if (!thumb && videoId) {
thumb = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}
if (!thumb) {
await reagir('❌');
return reply('❌ Não consegui obter a thumbnail desse vídeo.');
}

const legenda = `╭⛩━─━メ─━❄━─メ━─━⛩╮

    『 𝗛𝗜𝗬𝗨𝗞𝗜 𝗦𝗨𝗣𝗥𝗘𝗠𝗘 𝐕2 』

╰⛩━─━メ─━❄━─メ━─━⛩╯
        ❱❱ 𝐕𝐢𝐝𝐞𝐨 🎬 ❰❰
╭🌸━─━─━─🌸─━─━─━🌸╮
│❄╭─⛩༺ヒユキ༻⛩─╮
│❄│ 𝐓𝐢𝐭𝐮𝐥𝐨: ${titulo}
│❄│ 𝐂𝐚𝐧𝐚𝐥: ${canal}
│❄│ 𝐓𝐢𝐩𝐨: 𝐕𝐢𝐝𝐞𝐨 🎬
│❄│ 𝐋𝐢𝐧𝐤: ${videoUrl}
│❄│ 𝐒𝐭𝐚𝐭𝐮𝐬: Preparando ⏳
│❄╰─⛩༺ヒユキ༻⛩─╯
╰🌸━─━─━─🌸─━─━─━🌸╯`;

const ctxNewsletter = {
forwardingScore: 999,
isForwarded: true,
forwardedNewsletterMessageInfo: {
newsletterJid: NEWSLETTER_JID,
newsletterName: NEWSLETTER_NAME,
serverMessageId: -1,
},
};

try {
await columbina.sendMessage(
from,
{
image: { url: thumb },
caption: legenda,
contextInfo: ctxNewsletter,
},
{ quoted: info }
);
} catch (e) {
await reagir('❌');
return reply(`❌ Erro ao enviar preview: ${e.message}`);
}

let resultado;
try {
resultado = await Executar(videoUrl, {
format: 'mp4',
quality: 'default',
});
if (!resultado?.ok || !resultado.downloadUrl) {
throw new Error('Scraper não retornou link de download.');
}
} catch (e) {
await reagir('❌');
return reply(`❌ Falha no download: ${e.message}`);
}

const nomeArquivo = `${(resultado.title || titulo || 'video')
.replace(/[^\w\s-]/g, '')
.trim()}.mp4`;

const legendaFinal = `╭⛩━─━メ─━❄━─メ━─━⛩╮

    『 𝗛𝗜𝗬𝗨𝗞𝗜 𝗦𝗨𝗣𝗥𝗘𝗠𝗘 𝐕2 』

╰⛩━─━メ─━❄━─メ━─━⛩╯
        ❱❱ 𝐕𝐢𝐝𝐞𝐨 🎬 ❰❰
╭🌸━─━─━─🌸─━─━─━🌸╮
│❄╭─⛩༺ヒユキ༻⛩─╮
│❄│ 𝐓𝐢𝐭𝐮𝐥𝐨: ${resultado.title || titulo}
│❄│ 𝐐𝐮𝐚𝐥𝐢𝐝𝐚𝐝𝐞: ${resultado.quality}
│❄│ 𝐅𝐨𝐫𝐦𝐚𝐭𝐨: MP4
│❄│ 𝐒𝐭𝐚𝐭𝐮𝐬: Enviado ✅
│❄╰─⛩༺ヒユキ༻⛩─╯
╰🌸━─━─━─🌸─━─━─━🌸╯`;

try {
await columbina.sendMessage(
from,
{
video: { url: resultado.downloadUrl },
mimetype: 'video/mp4',
fileName: nomeArquivo,
caption: legendaFinal,
contextInfo: ctxNewsletter,
},
{ quoted: info }
);
await reagir('✅');
} catch (e) {
await reagir('❌');
await reply(`❌ Erro ao enviar mídia: ${e.message}`);
}
},
};