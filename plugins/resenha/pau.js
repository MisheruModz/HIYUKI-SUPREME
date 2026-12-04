import { randomInt } from 'node:crypto';

const imagem = 'https://raw.githubusercontent.com/MisheruModz/MisheruModz_Upload/main/uploads/1796312805614_209da79b.jpg';

function idsDoMembro(membro) {
    if (typeof membro === 'string') return [membro];
    return [membro?.id, membro?.jid, membro?.lid, membro?.phoneNumber]
        .filter((id) => typeof id === 'string' && id.includes('@'));
}

function membroDoGrupo(jid, membros) {
    return membros.find((membro) => idsDoMembro(membro).includes(jid));
}

function mencionar(jid) {
    return `@${jid.split('@')[0]}`;
}

function gerarTamanhoEnviesado() {
    // Bem mais chance de sair baixo
    const r = randomInt(0, 1_000_000) / 1_000_000;
    return Math.floor(Math.pow(r, 2.2) * 50) + 1;
}

export default {
    name: 'pau',
    description: 'Mostra a medida da rola de quem pediu ou de alguém marcado',
    category: 'resenha',
    aliases: [],
    async execute({ columbina, from, info, reply, sender, isGroup, groupMembers = [], commandManager }) {
        if (!isGroup || !from?.endsWith('@g.us')) {
            return reply('Esse comando é só pra grupo.');
        }
        if (!commandManager?.ResenhaAtiva?.get(from)) {
            return reply('Ativa o modo resenha nesse grupo primeiro.');
        }

        const mencionados = info?.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
        const unicos = [...new Set(mencionados.filter((jid) => typeof jid === 'string'))];
        if (unicos.length > 1) {
            return reply('Aqui é uma pessoa por vez. Marca só um @ ou usa sem marcar pra ver o seu.');
        }

        const alvo = unicos[0] || sender;
        if (!alvo || !membroDoGrupo(alvo, groupMembers)) {
            return reply('Não achei essa pessoa entre os membros do grupo.');
        }

        const cm = gerarTamanhoEnviesado();

        let comentario;
        if (cm <= 10) {
            comentario = 'Asiático 🥢';
        } else if (cm < 20) {
            comentario = 'Normal';
        } else if (cm < 30) {
            comentario = 'É uma vara 🔥';
        } else {
            comentario = 'Quer pescar? 🎣';
        }

        const legenda = `📏 ${mencionar(alvo)} tem *${cm} cm* de rola\n${comentario}`;

        await columbina.sendMessage(from, {
            image: { url: imagem },
            caption: legenda,
            mentions: [alvo],
        }, { quoted: info });
    },
};
