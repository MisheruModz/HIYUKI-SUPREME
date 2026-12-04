import fs from 'fs';

const WELKON_PATH = './arquivos/json/welkon.json';

export default {
name: 'bemvindo',
description: 'Liga ou desliga o bem-vindo e a despedida com foto neste grupo',
category: 'admin',
aliases: ['welcome', 'boasvindas'],

async execute({ from, args, reply, reagir, isGroup, isAdm, isDono, prefix }) {
if (!isGroup) return reply('❌ Este comando só pode ser usado em grupos!');
if (!isAdm && !isDono) return reply('❌ Apenas administradores podem usar este comando!');

if (!fs.existsSync(WELKON_PATH)) fs.writeFileSync(WELKON_PATH, '[]\n');
let groups = [];
try {
const data = JSON.parse(fs.readFileSync(WELKON_PATH, 'utf8'));
groups = Array.isArray(data) ? data : [];
} catch {
groups = [];
}

const option = (args[0] || '').toLowerCase();
const isOn = groups.includes(from);

if (['on', '1', 'ativar', 'ligar'].includes(option)) {
if (isOn) return reply('🌕 O Bem Vindo já está *ATIVO* neste grupo!');
groups.push(from);
fs.writeFileSync(WELKON_PATH, JSON.stringify(groups, null, 2));
await reagir('✅');
return reply(`🌕 *BEM VINDO ATIVADO!*

Sempre que alguém entrar ou sair, a bot envia um cartão com a foto e o número da pessoa.

💡 Quer colocar uma mensagem no cartão de quem entra?
Use: ${prefix}legendabv sua mensagem aqui`);
}

if (['off', '0', 'desativar', 'desligar'].includes(option)) {
if (!isOn) return reply('❄️ O Bem Vindo já está *DESATIVADO* neste grupo!');
groups = groups.filter((group) => group !== from);
fs.writeFileSync(WELKON_PATH, JSON.stringify(groups, null, 2));
await reagir('✅');
return reply('❄️ *BEM VINDO DESATIVADO!*\n\nNão vou mais enviar cartões de entrada e saída neste grupo.');
}

return reply(`🌕 *BEM VINDO*

Status neste grupo: ${isOn ? '✅ ATIVADO' : '❌ DESATIVADO'}

▸ ${prefix}bemvindo on - Ligar
▸ ${prefix}bemvindo off - Desligar

💡 Depois de ligar, use ${prefix}legendabv para colocar uma mensagem no cartão de quem entra.`);
}
};
