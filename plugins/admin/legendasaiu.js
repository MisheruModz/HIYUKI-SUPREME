import fs from 'fs';

const WELKON_PATH = './arquivos/json/welkon.json';
const LEGENDAS_PATH = './arquivos/json/legendasaiu.json';
const MAX_CHARS = 200;

function readJson(file, fallback) {
try {
const data = JSON.parse(fs.readFileSync(file, 'utf8'));
return data ?? fallback;
} catch {
return fallback;
}
}

export default {
name: 'legendasaiu',
description: 'Define a legenda do cartão de despedida (por grupo)',
category: 'admin',
aliases: ['legendasaida'],

async execute({ from, args, q, reply, reagir, isGroup, isAdm, isDono, prefix }) {
if (!isGroup) return reply('❌ Este comando só pode ser usado em grupos!');
if (!isAdm && !isDono) return reply('❌ Apenas administradores podem usar este comando!');

const welcomeGroups = readJson(WELKON_PATH, []);
if (!Array.isArray(welcomeGroups) || !welcomeGroups.includes(from)) {
return reply(`❌ Ative o Bem Vindo primeiro!\n\nUse: ${prefix}bemvindo on`);
}

if (!fs.existsSync(LEGENDAS_PATH)) fs.writeFileSync(LEGENDAS_PATH, '{}\n');
const legendas = readJson(LEGENDAS_PATH, {});
const text = String(q || args.join(' ') || '').trim();

if (!text) {
const current = String(legendas[from] || '').trim();
return reply(`📝 *LEGENDA DE SAÍDA*

Legenda atual: ${current ? `"${current}"` : 'nenhuma (o cartão de saída fica sem a área de legenda)'}

▸ ${prefix}legendasaiu sua mensagem (máx: ${MAX_CHARS} caracteres)
▸ ${prefix}legendasaiu remover - Tira a legenda`);
}

if (['remover', 'remove', 'off', 'apagar'].includes(text.toLowerCase())) {
if (!legendas[from]) return reply('📝 Este grupo não tem legenda de saída.');
delete legendas[from];
fs.writeFileSync(LEGENDAS_PATH, JSON.stringify(legendas, null, 2));
await reagir('✅');
return reply('📝 Legenda removida! O cartão de saída agora fica sem a área de legenda.');
}

if (text.length > MAX_CHARS) {
return reply(`❌ A legenda pode ter no máximo ${MAX_CHARS} caracteres! A sua tem ${text.length}.`);
}

legendas[from] = text;
fs.writeFileSync(LEGENDAS_PATH, JSON.stringify(legendas, null, 2));
await reagir('✅');
return reply(`📝 *LEGENDA DEFINIDA!*

"${text}"

Ela vai aparecer no cartão de quem sair deste grupo.`);
}
};
