import { isModeOn, setMode } from '../../eventos/antilink.js';

export default {
name: 'antilinkgp',
description: 'Liga ou desliga o ANTILINK GP neste grupo',
category: 'admin',
aliases: ['antilinkgrupo'],

async execute({ from, args, reply, reagir, isGroup, isAdm, isBotAdm, isDono, prefix }) {
if (!isGroup) return reply('❌ Este comando só pode ser usado em grupos!');
if (!isAdm && !isDono) return reply('❌ Apenas administradores podem usar este comando!');

const option = (args[0] || '').toLowerCase();
const isOn = isModeOn('gp', from);

if (['on', '1', 'ativar', 'ligar'].includes(option)) {
if (isOn) return reply('❄️ O ANTILINK GP já está *ATIVO* neste grupo!');
setMode('gp', from, true);
await reagir('✅');
return reply(`❄️ *ANTILINK GP ATIVADO!*

Detecta links do WhatsApp usados para divulgar grupos e canais (chat.whatsapp.com, whatsapp.com/channel, wa.me e similares).

Quando alguém enviar, a Hiyuki vai:
⛩️ fechar o grupo
🗡️ apagar a mensagem
🚫 banir o usuário
🌸 reabrir o grupo

As punições valem só para membros comuns. Admins, donos e a própria Hiyuki não são afetados.

Quer algo mais forte? Use antilinklite ou antilinkhard.${isBotAdm ? '' : '\n\n⚠️ Eu ainda *não sou admin* deste grupo. Me promova para a proteção funcionar!'}`);
}

if (['off', '0', 'desativar', 'desligar'].includes(option)) {
if (!isOn) return reply('🌸 O ANTILINK GP já está *DESATIVADO* neste grupo!');
setMode('gp', from, false);
await reagir('✅');
return reply('🌸 *ANTILINK GP DESATIVADO!*\n\nNão vou mais agir contra esse tipo de link neste grupo.');
}

return reply(`❄️ *ANTILINK GP*

Detecta links do WhatsApp usados para divulgar grupos e canais (chat.whatsapp.com, whatsapp.com/channel, wa.me e similares).

Status neste grupo: ${isOn ? '✅ ATIVADO' : '❌ DESATIVADO'}
Eu sou admin: ${isBotAdm ? '✅ sim' : '⚠️ não (preciso ser para funcionar)'}

▸ ${prefix}antilinkgp on - Ligar
▸ ${prefix}antilinkgp off - Desligar`);
}
};
