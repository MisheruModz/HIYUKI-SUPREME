import { isAntiPaymentOn, readAntiPaymentGroups, writeAntiPaymentGroups } from '../../eventos/antipayment.js';

export default {
name: 'antipayment',
description: 'Liga ou desliga a proteção contra solicitações de pagamento neste grupo',
category: 'admin',
aliases: ['antipay', 'antipagamento'],

async execute({ from, args, reply, reagir, isGroup, isAdm, isBotAdm, isDono, prefix }) {
if (!isGroup) return reply('❌ Este comando só pode ser usado em grupos!');
if (!isAdm && !isDono) return reply('❌ Apenas administradores podem usar este comando!');

const option = (args[0] || '').toLowerCase();
const isOn = isAntiPaymentOn(from);

if (['on', '1', 'ativar', 'ligar'].includes(option)) {
if (isOn) return reply('❄️ O Anti-Payment já está *ATIVO* neste grupo!');
writeAntiPaymentGroups([...readAntiPaymentGroups(), from]);
await reagir('✅');
return reply(`❄️ *ANTI-PAYMENT ATIVADO!*

Se alguém enviar uma solicitação de pagamento aqui, a Hiyuki vai:
🗡️ apagar a mensagem
🚫 remover o usuário
⛩️ fechar o grupo só durante a remoção e reabrir em seguida

Vale para todos, inclusive admins. Só o dono da bot e a própria Hiyuki não são afetados.${isBotAdm ? '' : '\n\n⚠️ Eu ainda *não sou admin* deste grupo. Me promova para a proteção funcionar!'}`);
}

if (['off', '0', 'desativar', 'desligar'].includes(option)) {
if (!isOn) return reply('🌸 O Anti-Payment já está *DESATIVADO* neste grupo!');
writeAntiPaymentGroups(readAntiPaymentGroups().filter((group) => group !== from));
await reagir('✅');
return reply('🌸 *ANTI-PAYMENT DESATIVADO!*\n\nNão vou mais agir contra solicitações de pagamento neste grupo.');
}

return reply(`❄️ *ANTI-PAYMENT*

Status neste grupo: ${isOn ? '✅ ATIVADO' : '❌ DESATIVADO'}
Eu sou admin: ${isBotAdm ? '✅ sim' : '⚠️ não (preciso ser para funcionar)'}

▸ ${prefix}antipayment on - Ligar
▸ ${prefix}antipayment off - Desligar`);
}
};
