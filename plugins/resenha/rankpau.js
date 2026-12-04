import { randomInt } from 'node:crypto';

const imagem = 'https://raw.githubusercontent.com/MisheruModz/MisheruModz_Upload/main/uploads/1796312805614_209da79b.jpg';

function idsDoMembro(membro) {
    if (typeof membro === 'string') return [membro];
    return [membro?.id, membro?.jid, membro?.lid, membro?.phoneNumber]
        .filter((id) => typeof id === 'string')
        .map((id) => id.includes('@') ? id : (/^\+?\d+$/.test(id) ? `${id.replace(/\D/g, '')}@s.whatsapp.net` : null))
        .filter(Boolean);
}

function chaveJid(jid) {
    return jid.split('@')[0].split(':')[0];
}

function jidPraMencionar(membro) {
    const ids = idsDoMembro(membro);
    return ids.find((id) => id.endsWith('@s.whatsapp.net')) || ids[0] || null;
}

function mencionar(jid) {
    return `@${jid.split('@')[0]}`;
}

export default {
    name: 'rankpau',
    description: 'Faz um rank em centímetros do pau de até cinco pessoas sorteadas do grupo',
    category: 'resenha',
    aliases: ['rank-pau'],
    async execute({ columbina, from, info, reply, isGroup, groupMembers = [], commandManager }) {
        if (!isGroup || !from?.endsWith('@g.us')) {
            return reply('Esse comando é só pra grupo.');
        }
        if (!commandManager?.ResenhaAtiva?.get(from)) {
            return reply('Ativa o modo resenha nesse grupo primeiro.');
        }

        const idsDoBot = new Set(idsDoMembro(columbina?.user).map(chaveJid));
        const vistos = new Set();
        const pessoas = groupMembers
            .map((membro) => jidPraMencionar(membro))
            .filter((jid) => {
                if (!jid || idsDoBot.has(chaveJid(jid)) || vistos.has(chaveJid(jid))) return false;
                vistos.add(chaveJid(jid));
                return true;
            });

        if (pessoas.length === 0) {
            return reply('Não achei participantes pra sortear neste grupo.');
        }

        for (let i = pessoas.length - 1; i > 0; i -= 1) {
            const j = randomInt(i + 1);
            [pessoas[i], pessoas[j]] = [pessoas[j], pessoas[i]];
        }

        const rank = pessoas
            .slice(0, 5)
            .map((jid) => ({ jid, cm: randomInt(1, 51) }))
            .sort((a, b) => b.cm - a.cm);
        const linhas = rank.map(({ jid, cm }, i) => `${i + 1}. ${mencionar(jid)} — ${cm} cm`);
        const legenda = `📏 *RANK PAU*\n\n${linhas.join('\n')}\n\nE é o kid é?`;
        await columbina.sendMessage(from, {
            image: { url: imagem },
            caption: legenda,
            mentions: rank.map(({ jid }) => jid),
        }, { quoted: info });
    },
};