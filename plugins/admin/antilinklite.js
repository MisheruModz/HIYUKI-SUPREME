import { isModeOn, setMode } from '../../eventos/antilink.js';

export default {
name: 'antilinklite',
description: 'Liga ou desliga o ANTILINK LITE neste grupo',
category: 'admin',
aliases: ['antilinkleve'],

async execute({ from, args, reply, reagir, isGroup, isAdm, isBotAdm, isDono, prefix }) {
if (!isGroup) return reply('❌ Este comando só pode ser usado em grupos!');
if (!isAdm && !isDono) return reply('❌ Apenas administradores podem usar este comando!');

const option = (args[0] || '').toLowerCase();
const isOn = isModeOn('lite', from);

if (['on', '1', 'ativar', 'ligar'].includes(option)) {
if (isOn) return reply('❄️ O ANTILINK LITE já está *ATIVO* neste grupo!');
setMode('lite', from, true);
await reagir('✅');
return reply(`❄️ *ANTILINK LITE ATIVADO!*

Bane links em geral, mas libera TikTok (e TikTok Lite), YouTube, Instagram, Facebook, X/Twitter, Reddit e Kwai.

Quando alguém enviar, a Hiyuki vai:
⛩️ fechar o grupo
🗡️ apagar a mensagem
🚫 banir o usuário
🌸 reabrir o grupo

As punições valem só para membros comuns. Admins, donos e a própria Hiyuki não são afetados.${isBotAdm ? '' : '\n\n⚠️ Eu ainda *não sou admin* deste grupo. Me promova para a proteção funcionar!'}`);
}

if (['off', '0', 'desativar', 'desligar'].includes(option)) {
if (!isOn) return reply('🌸 O ANTILINK LITE já está *DESATIVADO* neste grupo!');
setMode('lite', from, false);
await reagir('✅');
return reply('🌸 *ANTILINK LITE DESATIVADO!*\n\nNão vou mais agir contra esse tipo de link neste grupo.');
}

return reply(`❄️ *ANTILINK LITE*

Bane links em geral, mas libera TikTok (e TikTok Lite), YouTube, Instagram, Facebook, X/Twitter, Reddit e Kwai.

Status neste grupo: ${isOn ? '✅ ATIVADO' : '❌ DESATIVADO'}
Eu sou admin: ${isBotAdm ? '✅ sim' : '⚠️ não (preciso ser para funcionar)'}

▸ ${prefix}antilinklite on - Ligar
▸ ${prefix}antilinklite off - Desligar`);
}
};
