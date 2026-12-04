import { isModeOn, setMode } from '../../eventos/antilink.js';

export default {
name: 'antilinkhard',
description: 'Liga ou desliga o ANTILINK HARD neste grupo',
category: 'admin',
aliases: ['antilinktotal'],

async execute({ from, args, reply, reagir, isGroup, isAdm, isBotAdm, isDono, prefix }) {
if (!isGroup) return reply('❌ Este comando só pode ser usado em grupos!');
if (!isAdm && !isDono) return reply('❌ Apenas administradores podem usar este comando!');

const option = (args[0] || '').toLowerCase();
const isOn = isModeOn('hard', from);

if (['on', '1', 'ativar', 'ligar'].includes(option)) {
if (isOn) return reply('❄️ O ANTILINK HARD já está *ATIVO* neste grupo!');
setMode('hard', from, true);
await reagir('✅');
return reply(`❄️ *ANTILINK HARD ATIVADO!*

Bane qualquer tipo de link, sem exceção.

Quando alguém enviar, a Hiyuki vai:
⛩️ fechar o grupo
🗡️ apagar a mensagem
🚫 banir o usuário
🌸 reabrir o grupo

As punições valem só para membros comuns. Admins, donos e a própria Hiyuki não são afetados.

Prefere liberar redes sociais? Use antilinklite.${isBotAdm ? '' : '\n\n⚠️ Eu ainda *não sou admin* deste grupo. Me promova para a proteção funcionar!'}`);
}

if (['off', '0', 'desativar', 'desligar'].includes(option)) {
if (!isOn) return reply('🌸 O ANTILINK HARD já está *DESATIVADO* neste grupo!');
setMode('hard', from, false);
await reagir('✅');
return reply('🌸 *ANTILINK HARD DESATIVADO!*\n\nNão vou mais agir contra esse tipo de link neste grupo.');
}

return reply(`❄️ *ANTILINK HARD*

Bane qualquer tipo de link, sem exceção.

Status neste grupo: ${isOn ? '✅ ATIVADO' : '❌ DESATIVADO'}
Eu sou admin: ${isBotAdm ? '✅ sim' : '⚠️ não (preciso ser para funcionar)'}

▸ ${prefix}antilinkhard on - Ligar
▸ ${prefix}antilinkhard off - Desligar`);
}
};
