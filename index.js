/*   ⚠ ANTES DE TUDO QUERO QUE LEMBRE QUE NAO DEIXO DAREM CONTINUIDADE NA COLUMBINA NEM NA HIYUKI, POIS A COLUMBINA É MINHA BOT ATUAL QUE JÁ ESTÁ NA V2 QUE INCLUSIVE ESSA É A VERSÃO BASE DELA. JÁ A HIYUKI É OUTRA BOT MINHA QUE USEI PRA TEMA DA BASE E PRETENDO DAR CONTINUIDADE POR EU MESMO! ENTÃO USE A BASE PARA FAZER SEU PRÓPRIO BOT COM SEU PRÓPRIO TEMA. ⚠️

            HIYUKI SUPREME V1 

[=====/=====/=====/=====/=====/=====/=====/]
Uma base de bot criada totalmente do zero por mim, MisheruModz</>, focada em desempenho, organizacao e facilidade na criacao de comandos via plugins.

A estrutura foi desenvolvida para deixar tudo mais simples e pratico, permitindo adicionar novas funcoes sem baguncar o sistema. Cada comando funciona em modulos/plugins independentes, deixando a base mais limpa, rapida e facil de editar.

Uma base feita para quem quer criar e evoluir sua bot sem complicacao.

Tudo que peço é que deixem os direitos autorais da base usada na criação do seu/sua bot e o devido criador da base vulgo MisheruModz</>

Criador: MisheruModz</>
Numero: +55 12 98804-7370

Faça um bom proveito da base 😉🌸
[=====/=====/=====/=====/=====/=====/=====/]
*/

import fs from 'fs';
import path from 'path';
import colors from 'colors';
import moment from 'moment';
import { exec } from 'child_process';
import chokidar from 'chokidar';
import axios from 'axios';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Torna configs, plugins e arquivos de dados independentes do CWD de quem iniciou Node.
process.chdir(__dirname);

const CONFIG_PATH = path.join(__dirname, 'database', 'config.json');
export const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
export let API_URL = config.API_URL || '';
export let API_KEY = config.API_KEY || '';
import GerenciadorDeCmds from './comandos.js';
import startConnection, { cacheGroupMetadata, rememberParticipantPushName } from './conexao.js';
import { AddWhatsAppuser, convertWhatsAppUser, getname } from './arquivos/js/userManager.js';
import { getGroupAdmins, getMembros, getPhoneNumberFromId, getMemberName, getFileBuffer, sleep, fetchJson, getRandom, addNumberMais, identArroba, inputToJid } from './arquivos/js/exports.js';
import { CyanLog, RedLog, GreenLog } from './arquivos/js/logger.js';
import { sendImageAsSticker2, sendVideoAsSticker2 } from './arquivos/js/exif2.js';
import { showStartupMenu } from './arquivos/js/startup-menu.js';
import { runEventos } from './arquivos/js/eventos.js';

const gerenciadorComandos = new GerenciadorDeCmds();
await gerenciadorComandos.carregarPlugins();

let donoJid = identArroba(config.NumeroDoDono);
const SUBOWNERS_FILE = path.join(__dirname, 'database', 'subdonos.json');
if (!fs.existsSync(SUBOWNERS_FILE)) fs.writeFileSync(SUBOWNERS_FILE, '[]\n');

function digitsFromWhatsAppId(value) {
  if (!value) return '';
  let candidate = String(value);
  try {
    const converted = convertWhatsAppUser(candidate, 'jid');
    if (typeof converted === 'string' && converted.includes('@s.whatsapp.net')) candidate = converted;
  } catch {}
  const digits = candidate.split('@')[0].split(':')[0].replace(/\D/g, '');
  return /^[1-9]\d{6,14}$/.test(digits) ? digits : '';
}

function isOriginalDono(sender) {
  const senderDigits = digitsFromWhatsAppId(sender);
  const ownerDigits = digitsFromWhatsAppId(config.NumeroDoDono);
  return !!senderDigits && !!ownerDigits && senderDigits === ownerDigits;
}

function getSubowners() {
  try {
    const data = JSON.parse(fs.readFileSync(SUBOWNERS_FILE, 'utf8'));
    return Array.isArray(data) ? data.map(digitsFromWhatsAppId).filter(Boolean) : [];
  } catch (error) {
    RedLog(`Não foi possível ler subdonos.json: ${error.stack || error}`);
    return [];
  }
}

let columbina = null;

// Evita consultas repetidas de metadados em cada mensagem do mesmo grupo.
const GROUP_METADATA_TTL_MS = 5 * 60 * 1000;
const GROUP_METADATA_TIMEOUT_MS = 12000;
const groupMetadataCache = new Map();
const groupMetadataInFlight = new Map();
let metadataCooldownUntil = 0;
let metadataBackoffMs = 5000;

function isRateOverLimit(error) {
  const text = `${error?.message || ''} ${error?.data || ''} ${error?.output?.statusCode || ''}`.toLowerCase();
  return text.includes('rate-overlimit') || text.includes('429') || text.includes('rate limit');
}

async function getCachedGroupMetadata(conn, groupJid) {
  const now = Date.now();
  const cached = groupMetadataCache.get(groupJid);
  if (cached && cached.conn === conn && cached.expiresAt > now) return cached.value;
  if (cached) groupMetadataCache.delete(groupJid);
  if (now < metadataCooldownUntil) return null;
  const pending = groupMetadataInFlight.get(groupJid);
  if (pending?.conn === conn) return pending.promise;

  let timeoutId;
  let request;
  request = (async () => {
    try {
      const value = await Promise.race([
        conn.groupMetadata(groupJid),
        new Promise((_, reject) => {
          timeoutId = setTimeout(() => reject(new Error('groupMetadata timeout')), GROUP_METADATA_TIMEOUT_MS);
          timeoutId.unref?.();
        })
      ]);
      metadataBackoffMs = 5000;
      groupMetadataCache.set(groupJid, { conn, value, expiresAt: Date.now() + GROUP_METADATA_TTL_MS });
      cacheGroupMetadata(conn, groupJid, value);
      return value;
    } catch (error) {
      const waitMs = metadataBackoffMs;
      metadataCooldownUntil = Date.now() + waitMs;
      metadataBackoffMs = Math.min(metadataBackoffMs * 2, 5 * 60 * 1000);
      const reason = isRateOverLimit(error) ? 'rate-overlimit' : (error?.message || 'falha de consulta');
      console.warn(`Metadados de grupo indisponíveis (${reason}); consultas em pausa por ${Math.ceil(waitMs / 1000)}s.`);
      return null;
    } finally {
      clearTimeout(timeoutId);
      if (groupMetadataInFlight.get(groupJid)?.promise === request) groupMetadataInFlight.delete(groupJid);
    }
  })();
  groupMetadataInFlight.set(groupJid, { conn, promise: request });
  return request;
}

const userRegistrationQueue = new Map();
const userRegistrationInFlight = new Set();
const userRegistrationCooldown = new Map();
let userRegistrationWorkerRunning = false;

function startUserRegistrationWorker() {
  if (userRegistrationWorkerRunning) return;
  userRegistrationWorkerRunning = true;
  setImmediate(async () => {
    try {
      while (userRegistrationQueue.size) {
        const [jobKey, job] = userRegistrationQueue.entries().next().value;
        userRegistrationQueue.delete(jobKey);
        if (userRegistrationInFlight.has(jobKey)) continue;
        userRegistrationInFlight.add(jobKey);
        try {
          await AddWhatsAppuser(job.conn, job.message);
        } catch (error) {
          console.error(`Falha no cadastro auxiliar (não bloqueou mensagem): ${error?.stack || error}`);
        } finally {
          userRegistrationInFlight.delete(jobKey);
        }
        if (userRegistrationQueue.size) await sleep(250);
      }
    } finally {
      userRegistrationWorkerRunning = false;
      if (userRegistrationQueue.size) startUserRegistrationWorker();
    }
  });
}

function scheduleUserRegistration(conn, message) {
  const remoteJid = message?.key?.remoteJid;
  if (!remoteJid) return;
  const senderJid = message?.key?.participant || message?.key?.participantAlt || message?.key?.remoteJidAlt || remoteJid;
  const jobKey = `${remoteJid}:${senderJid}`;
  const now = Date.now();
  const lastScheduledAt = userRegistrationCooldown.get(jobKey) || 0;
  if (userRegistrationInFlight.has(jobKey) || now - lastScheduledAt < 60 * 60 * 1000) return;
  userRegistrationCooldown.set(jobKey, now);
  while (userRegistrationCooldown.size > 5000) {
    userRegistrationCooldown.delete(userRegistrationCooldown.keys().next().value);
  }
  userRegistrationQueue.set(jobKey, { conn, message });
  while (userRegistrationQueue.size > 500) {
    const oldestKey = userRegistrationQueue.keys().next().value;
    userRegistrationQueue.delete(oldestKey);
    userRegistrationCooldown.delete(oldestKey);
  }
  startUserRegistrationWorker();
}

const MAX_APPEND_AGE_MS = 5 * 60 * 1000;

function getMessageTimestampMs(message) {
  const rawTimestamp = message?.messageTimestamp;
  let timestamp;
  try {
    timestamp = typeof rawTimestamp?.toNumber === 'function' ? rawTimestamp.toNumber() : Number(rawTimestamp);
  } catch {
    return null;
  }
  if (!Number.isFinite(timestamp) || timestamp <= 0) return null;
  return timestamp < 1e12 ? timestamp * 1000 : timestamp;
}

function isRecentAppendMessage(message, now = Date.now()) {
  const timestampMs = getMessageTimestampMs(message);
  return timestampMs !== null && now - timestampMs <= MAX_APPEND_AGE_MS;
}

async function verificarAgendamentos(conn) {
try {
const AGENDAMENTOS_FILE = './database/agendamentos.json';
if (!fs.existsSync(AGENDAMENTOS_FILE)) return;

const data = fs.readFileSync(AGENDAMENTOS_FILE);
const agendamentos = JSON.parse(data);
const agora = moment();
let alterado = false;
const TRANSMISSAO_FILE = './database/transmissao.json';

for (const agend of agendamentos) {
if (agend.tipo === 'sempre') {

const horaAtual = agora.hours();
const minutoAtual = agora.minutes();
const horaAgend = agend.hora;
const minutoAgend = agend.minuto;

const diffMinutos = (horaAtual * 60 + minutoAtual) - (horaAgend * 60 + minutoAgend);

if (diffMinutos >= 0 && diffMinutos < 2) {

const hoje = agora.format('YYYY-MM-DD');
if (agend.ultimoEnvio && moment(agend.ultimoEnvio).format('YYYY-MM-DD') === hoje) {
continue;
}

if (!fs.existsSync(TRANSMISSAO_FILE)) continue;
const transmissao = JSON.parse(fs.readFileSync(TRANSMISSAO_FILE));

for (const grupoId of transmissao.grupos) {
try {
await conn.sendMessage(grupoId, { text: agend.mensagem });
} catch(e) {}
}

for (const numero of transmissao.numeros) {
try {
await conn.sendMessage(numero, { text: agend.mensagem });
} catch(e) {}
}

agend.ultimoEnvio = agora.toISOString();
alterado = true;
}
continue;
}

if (agend.tipo === 'agendado' && !agend.enviado) {
const dataAgend = moment(agend.data);
if (dataAgend <= agora) {
if (!fs.existsSync(TRANSMISSAO_FILE)) continue;
const transmissao = JSON.parse(fs.readFileSync(TRANSMISSAO_FILE));

for (const grupoId of transmissao.grupos) {
try {
await conn.sendMessage(grupoId, { text: agend.mensagem });
} catch(e) {}
}

for (const numero of transmissao.numeros) {
try {
await conn.sendMessage(numero, { text: agend.mensagem });
} catch(e) {}
}

agend.enviado = true;
alterado = true;
}
}
}

if (alterado) {
fs.writeFileSync(AGENDAMENTOS_FILE, JSON.stringify(agendamentos, null, 2));
}
} catch (e) {
console.error('Erro ao verificar agendamentos:', e);
}
}

let recargaPluginsPendente = Promise.resolve();
function recarregarPlugins() {
  recargaPluginsPendente = recargaPluginsPendente.then(async () => {
    CyanLog('🔄 Recarregando plugins (ESM)...');
    await gerenciadorComandos.carregarPlugins(true);
    CyanLog('✅ Plugins recarregados com sucesso!');
    const comandos = gerenciadorComandos.ObterTodosComandos();
    const nomes = comandos.map(c => c.name).join(', ');
    CyanLog(`📋 Comandos disponíveis: ${nomes || 'nenhum'}`);
  }).catch((error) => {
    console.error(`Erro completo ao recarregar plugins:\n${error?.stack || error}`);
  });
  return recargaPluginsPendente;
}

/* MONITORAMENTO DINÂMICO DE CONFIGURAÇÃO E ARQUIVOS-BASE */
const criticalFiles = [
  'index.js', 'database/config.json', 'conexao.js',
  'arquivos/js/exports.js', 'comandos.js',
  'arquivos/js/userManager.js', 'arquivos/js/logger.js',
  'arquivos/js/exif2.js'
].map((file) => path.join(__dirname, file));
const watcherUsesPolling = __dirname.startsWith('/storage/') || process.platform === 'android';
const watcherFsOptions = watcherUsesPolling ? { usePolling: true, interval: 1000, binaryInterval: 2000 } : {};

const criticalWatcher = chokidar.watch(criticalFiles, {
  ...watcherFsOptions,
  persistent: true,
  ignoreInitial: true,
  awaitWriteFinish: { stabilityThreshold: 700, pollInterval: 100 }
});
criticalWatcher.on('change', (filePath) => {
  const fileName = path.basename(filePath);
  if (path.resolve(filePath) === CONFIG_PATH) {
    try {
      const nextConfig = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
      Object.assign(config, nextConfig);
      API_URL = config.API_URL || '';
      API_KEY = config.API_KEY || '';
      donoJid = identArroba(config.NumeroDoDono);
      CyanLog('⚙️ Configuração atualizada em tempo real (incluindo API_URL/API_KEY e dono).');
    } catch (error) {
      console.error(`Erro completo ao recarregar database/config.json:
${error.stack || error}`);
    }
    return;
  }
  CyanLog(`📝 Arquivo-base alterado: ${fileName}. O monitoramento continua ativo; plugins e config.json são recarregados sem reinício. Mudanças no código-base entram em vigor após reiniciar o processo.`);
});
criticalWatcher.on('error', (error) => console.error(`Erro completo no monitor de arquivos-base:
${error.stack || error}`));

/*CHOKIDAR PARA PLUGINS - COM RECARREGAMENTO FORÇADO*/
const pluginsDir = path.join(__dirname, 'plugins');
const watcher = chokidar.watch(pluginsDir, {
...watcherFsOptions,
persistent: true,
ignoreInitial: true,
depth: 99,
awaitWriteFinish: { stabilityThreshold: 700, pollInterval: 100 }
});

watcher.on('add', async (filePath) => {
if (filePath.endsWith('.js')) {
CyanLog(`📁 Plugin adicionado: ${path.basename(filePath)}`);
await recarregarPlugins();
}
});

watcher.on('change', async (filePath) => {
if (filePath.endsWith('.js')) {
CyanLog(`📝 Plugin alterado: ${path.basename(filePath)}`);
await recarregarPlugins();
}
});

watcher.on('unlink', async (filePath) => {
if (filePath.endsWith('.js')) {
CyanLog(`🗑️ Plugin removido: ${path.basename(filePath)}`);
await recarregarPlugins();
}
});
watcher.on('error', (error) => console.error(`Erro completo no monitor dinâmico de plugins:
${error?.stack || error}`));

/*LOGS COLORIDOS*/
const logMessage = (type, data) => {
const agora = new Date();
const dataStr = agora.toLocaleDateString('pt-BR');
const horaStr = agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

const logTemplate = (nome, grupo, pv, comando, mensagem) => {
const NomeColorido = `\x1b[34m${nome}\x1b[0m`;
const GrupoColorido = grupo ? `\x1b[32m${grupo}\x1b[0m` : '';
const PvColorido = pv ? `\x1b[34mPV\x1b[0m` : '';
const ComandoColorido = comando ? `\x1b[33m${comando}\x1b[0m` : '';
const MensagemColorida = mensagem ? `\x1b[34m${mensagem}\x1b[0m` : '';
const DataColorida = `\x1b[34m${dataStr}\x1b[0m`;
const HoraColorida = `\x1b[34m${horaStr}\x1b[0m`;

if (type === 'comando_grupo') {
console.log(`
╭──────────────────᯽
│🌕╭─────────────ᝰ
│🌕│NOME: ${NomeColorido}
│🌕│GRUPO: ${GrupoColorido}
│🌕│COMANDO: ${ComandoColorido}
│🌕│DATA: ${DataColorida}
│🌕│HORA: ${HoraColorida}
│🌕╰────────────ᝰ
╰──────────────────᯽`);
} else if (type === 'comando_pv') {
console.log(`
╭──────────────────᯽
│🌕╭─────────────ᝰ
│🌕│NOME: ${NomeColorido}
│🌕│PV: ${PvColorido}
│🌕│COMANDO: ${ComandoColorido}
│🌕│DATA: ${DataColorida}
│🌕│HORA: ${HoraColorida}
│🌕╰────────────ᝰ
╰──────────────────᯽`);
} else if (type === 'msg_grupo') {
console.log(`
╭──────────────────᯽
│🌕╭─────────────ᝰ
│🌕│NOME: ${NomeColorido}
│🌕│GRUPO: ${GrupoColorido}
│🌕│MENSAGEM: ${MensagemColorida}
│🌕│DATA: ${DataColorida}
│🌕│HORA: ${HoraColorida}
│🌕╰────────────ᝰ
╰──────────────────᯽`);
} else if (type === 'msg_pv') {
console.log(`
╭──────────────────᯽
│🌕╭─────────────ᝰ
│🌕│NOME: ${NomeColorido}
│🌕│PV: ${PvColorido}
│🌕│MENSAGEM: ${MensagemColorida}
│🌕│DATA: ${DataColorida}
│🌕│HORA: ${HoraColorida}
│🌕╰────────────ᝰ
╰──────────────────᯽`);
}
};

if (type === 'comando_grupo') {
logTemplate(data.nome, data.grupo, null, data.comando, null);
} else if (type === 'comando_pv') {
logTemplate(data.nome, null, 'PV', data.comando, null);
} else if (type === 'msg_grupo') {
logTemplate(data.nome, data.grupo, null, null, data.mensagem);
} else if (type === 'msg_pv') {
logTemplate(data.nome, null, 'PV', null, data.mensagem);
}
};

const AudioMisheru = async (source, quotedMsg, from) => {
if (!columbina || !from) return;
try {
if (!fs.existsSync('./temp')) fs.mkdirSync('./temp');
let inputFile;
if (source.includes("http")) {
const response = await axios({ url: source, method: 'GET', responseType: 'arraybuffer' });
inputFile = `./temp/src_${Date.now()}.mp3`;
fs.writeFileSync(inputFile, response.data);
} else {
inputFile = path.resolve(source);
}
const outputFile = `./temp/voice_${Date.now()}.ogg`;
await new Promise((resolve, reject) => {
exec(`ffmpeg -i "${inputFile}" -vn -c:a libopus -b:a 128k "${outputFile}"`, (err) => {
if (err) return reject(err);
resolve();
});
});
const audioBuffer = fs.readFileSync(outputFile);
await columbina.sendMessage(from, {audio: audioBuffer, mimetype: 'audio/ogg; codecs=opus', ptt: true}, {quoted: quotedMsg});
if (inputFile.includes('./temp/') && fs.existsSync(inputFile)) fs.unlinkSync(inputFile);
if (fs.existsSync(outputFile)) fs.unlinkSync(outputFile);
} catch (err) { RedLog(`AudioMisheru error: ${err}`); }
};

const reagir = async (emj, from, info) => {
if (!columbina || !from) return;
try {
await columbina.sendMessage(from, {react: {text: emj, key: info.key}});
} catch (e) {}
};

const reply = (text, from, info) => {
if (!columbina || !from) return;
return columbina.sendMessage(from, {text}, {quoted: info});
};

const enviar = reply;

const mencionarIMG = async (teks, Url, ms, from, columbina) => {
let memberr = [];
let vy = teks.includes('\n') ? teks.split('\n') : [teks];
for (let vz of vy) {
for (let zn of vz.split(' ')) {
if (zn.includes('@')) memberr.push(identArroba(zn.split('@')[1]));
}
}
await columbina.sendMessage(from, {image: {url: Url}, caption: teks.trim(), mentions: memberr}, {quoted: ms});
};

const getBotNumber = () => columbina?.user?.id?.split(':')[0] || '';

const isDono = (sender) => {
const senderDigits = digitsFromWhatsAppId(sender);
return !!senderDigits && (isOriginalDono(sender) || getSubowners().includes(senderDigits));
};

const isAdm = (sender, groupAdmins) => {
if (isDono(sender)) return true;
return groupAdmins?.includes(sender) || false;
};

process.on('uncaughtException', (err) => console.error(`\n[uncaughtException] Erro completo:\n${err?.stack || err}\n`));
process.on('unhandledRejection', (reason) => console.error(`\n[unhandledRejection] Erro completo:\n${reason?.stack || reason}\n`));

function getInteractiveResponseId(message) {
  const directId =
    message?.buttonsResponseMessage?.selectedButtonId ||
    message?.listResponseMessage?.singleSelectReply?.selectedRowId ||
    message?.templateButtonReplyMessage?.selectedId;
  if (typeof directId === 'string' && directId.trim()) return directId.trim();

  const rawParams = message?.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson;
  if (!rawParams) return '';

  let params = rawParams;
  try {
    if (typeof params === 'string') params = JSON.parse(params);
    if (typeof params === 'string') params = JSON.parse(params);
  } catch {
    return '';
  }

  const responseId =
    params?.selected_row_id || params?.selectedRowId || params?.row_id || params?.rowId ||
    params?.button_id || params?.buttonId || params?.selected_id || params?.selectedId ||
    params?.id || params?.response;
  return typeof responseId === 'string' ? responseId.trim() : '';
}

async function processMessage(upsert, conn) {
columbina = conn;

const isBotLigado = global.botLigado !== undefined ? global.botLigado : true;

const messages = upsert.messages;
const info = messages[0];

if (!info.message || info.key?.fromMe) return;

const pushname = info.pushName || 'Usuário';
rememberParticipantPushName(info, pushname);
const from = info.key.remoteJid;
const isGroup = from?.endsWith('@g.us') || false;
const type = Object.keys(info.message)[0];

// Eventos automáticos da pasta /eventos (anti-payment etc.). Se algum tratar a mensagem, para aqui.
if (await runEventos('message', { columbina, info, from, isGroup, isDono, config, getGroupMetadata: (jid) => getCachedGroupMetadata(columbina, jid) })) return;

const botNumber = getBotNumber();

let prefix = config.prefix;
if (isGroup) {
const groupPrefix = gerenciadorComandos.ObterPrefixoGrupo(from);
if (groupPrefix) prefix = groupPrefix;
}

const quotedMsg = info.message?.extendedTextMessage?.contextInfo?.quotedMessage;
const isQuotedSticker = !!quotedMsg?.stickerMessage;
const isQuotedImage = !!quotedMsg?.imageMessage;
const isQuotedVideo = !!quotedMsg?.videoMessage;
const isQuotedAudio = !!quotedMsg?.audioMessage;
const isQuotedDocument = !!quotedMsg?.documentMessage;

let body = "";
const interactiveResponseId = getInteractiveResponseId(info.message);

try {
body =
info.message?.conversation || info.message?.extendedTextMessage?.text || info.message?.imageMessage?.caption || info.message?.videoMessage?.caption || info.message?.documentWithCaptionMessage?.message?.documentMessage?.caption || info.message?.viewOnceMessageV2?.message?.imageMessage?.caption || info.message?.viewOnceMessageV2?.message?.videoMessage?.caption || info.message?.viewOnceMessage?.message?.imageMessage?.caption || info.message?.viewOnceMessage?.message?.videoMessage?.caption || interactiveResponseId || info.message?.editedMessage?.message?.protocolMessage?.editedMessage?.extendedTextMessage?.text || info.message?.editedMessage?.message?.protocolMessage?.editedMessage?.imageMessage?.caption || info?.text ||
"";
} catch {
body = "";
}

const bodyOriginal = body || "";

const budy = bodyOriginal
.normalize('NFD')
.replace(/[\u0300-\u036f]/g,'');

const sender = info?.key?.participantAlt || info?.key?.participant || info?.key?.remoteJidAlt || info?.key?.remoteJid || from;
const isCommand = typeof prefix === 'string' && prefix.length > 0 && bodyOriginal.startsWith(prefix);
const isOwnerEval = isDono(sender) && (
  (budy.startsWith('>') && !budy.startsWith('>>')) || budy.startsWith('(>')
);
scheduleUserRegistration(conn, info);

let groupMetadata = null;
let groupName = isGroup ? from : '';
let groupDesc = '';
let groupMembers = [];
let groupAdmins = [];
let somembros = [];
let isBotGroupAdmins = false;
let isGroupAdmins = false;

try {
if (isGroup && (isCommand || isOwnerEval)) {
  groupMetadata = await getCachedGroupMetadata(columbina, from);
  if (groupMetadata) {
    groupName = groupMetadata.subject;
    groupDesc = groupMetadata.desc || '';
    groupMembers = groupMetadata.participants || [];
    groupAdmins = getGroupAdmins(groupMembers);
    somembros = getMembros(groupMembers);

const botNumberPure = botNumber.split('@')[0].replace(/[^0-9]/g, '');
isBotGroupAdmins = groupAdmins.some(admin => {
const adminPure = admin.toString().split('@')[0].replace(/[^0-9]/g, '');
return adminPure === botNumberPure;
});

const senderPure = sender.split('@')[0].replace(/[^0-9]/g, '');
isGroupAdmins = groupAdmins.some(admin => {
const adminPure = admin.toString().split('@')[0].replace(/[^0-9]/g, '');
return adminPure === senderPure;
});

if (isDono(sender)) {
isGroupAdmins = true;
}
}
}
} catch (e) {
console.log('Erro ao preparar metadados do grupo:', e?.message || e);
}

/*SISTEMA DE EVAL*/

if (
budy.startsWith('>') &&
!budy.startsWith('>>') &&
!budy.startsWith('(>')
) {
if (!isDono(sender)) return;
try {
const evalCode = budy.slice(1).trim();
if (!evalCode) return;
let result = eval(evalCode);
if (result instanceof Promise) {
result = await result;
}
let output =
typeof result === 'object'
? JSON.stringify(result, null, 2)
: String(result);
if (output === undefined) output = 'undefined';
if (output === '') output = '(empty)';
await reply(output, from, info);
await reagir('✅', from, info);
} catch (e) {
await reply(e.stack || e.message, from, info);
await reagir('❌', from, info);
}
return;
}

if (budy.startsWith('(>')) {
if (!isDono(sender)) return;
try {
const evalCode = budy.slice(2).trim();
if (!evalCode) return;
const asyncResult = await eval(`(async () => {
${evalCode}
})()`);
if (asyncResult !== undefined) {
let output =
typeof asyncResult === 'object'
? JSON.stringify(asyncResult, null, 2)
: String(asyncResult);
if (output === undefined) output = 'undefined';
if (output === '') output = '(empty)';
await reply(output, from, info);
} else {
await reply('executado', from, info);
}
await reagir('✅', from, info);
} catch (e) {
await reply(e.stack || e.message, from, info);
await reagir('❌', from, info);
}
return;
}
/*FIM DO SISTEMA DE EVAL*/

if (!isCommand) {
if (isGroup) {
logMessage('msg_grupo', {
nome: pushname,
grupo: groupName,
mensagem: body.length > 50 ? body.substring(0, 50) + '...' : body
});
} else {
logMessage('msg_pv', {
nome: pushname,
mensagem: body.length > 50 ? body.substring(0, 50) + '...' : body
});
}
return;
}

const fullCommand = bodyOriginal.slice(prefix.length);
const args = fullCommand.split(' ');
const command = (args.shift() || '').toLowerCase();
const q = args.join(' ');
let qOriginal = '';
try {
const bodyOriginal = 
info.message?.conversation || info.message?.extendedTextMessage?.text || info.message?.imageMessage?.caption || info.message?.videoMessage?.caption || "";

if (bodyOriginal && bodyOriginal.startsWith(prefix)) {
const fullCommandOriginal = bodyOriginal.slice(prefix.length);
const argsOriginal = fullCommandOriginal.split(' ');
argsOriginal.shift();
qOriginal = argsOriginal.join(' ');
}
} catch(e) {
qOriginal = q;
}

/*LOG DE COMANDO*/
if (isGroup) {
logMessage('comando_grupo', {
nome: pushname,
grupo: groupName,
comando: command
});
} else {
logMessage('comando_pv', {
nome: pushname,
comando: command
});
}

if (!isBotLigado && !isDono(sender)) {
return reply('❄️Hiyuki esta desligada! Apenas o dono pode usar comandos.', from, info);
}

const targetPlugin = gerenciadorComandos.ObterComando(command);

if (!targetPlugin) {

await AudioMisheru(
'./arquivos/audio/cmdinexistente.mp3',
info,
from
).catch(() => {});

await columbina.sendMessage(
from,
{
image: {
url: './arquivos/imagem/menu.jpg'
},
caption:
`╭𓆩˚༺🧊༻˚₊𓆩🌸𓆪₊˚༺🧊༻˚𓆪╮
      𝐂𝐎𝐌𝐀𝐍𝐃𝐎 𝐈𝐍𝐄𝐗𝐈𝐒𝐓𝐄𝐍𝐓𝐄 

  👤 User: @${pushname}
  ⭕ Comando usado: ${command || 'Nenhum'}
  💡 Utilize: ${prefix}menu
  
╰𓆩˚༺🧊༻˚₊𓆩🌸𓆪₊˚༺🧊༻˚𓆪╯`,
mentions: [sender],

contextInfo: {
forwardingScore: 100000,
isForwarded: true,
forwardedNewsletterMessageInfo: {
newsletterJid: '120363403916707447@newsletter',
newsletterName: '🎐 𝗖𝗢𝗟𝗨𝗠𝗕𝗜𝗡𝗔 ᝰ 𝗛𝗬𝗣𝗢𝗦𝗘𝗟𝗘𝗡𝗜𝗔 🎐',
serverMessageId: -1
}
}
}, {quoted: info});
return;
}

const isOwnerCmd = targetPlugin.category === 'dono';
const isAdminCmd = targetPlugin.category === 'admin';
const isResenhaCmd = targetPlugin.category === 'resenha';
const isPremiumCmd = targetPlugin.category === 'premium';

if (targetPlugin.originalOwnerOnly && !isOriginalDono(sender)) {
return reply('🌸 Apenas o dono original configurado em config.json pode usar este comando.', from, info);
}

if (isOwnerCmd && !isDono(sender)) {
return reply('🌸 Este comando é apenas para o dono ou um subdono autorizado!', from, info);
}

if (isAdminCmd && !isGroup) {
return reply('🧊 Este comando só pode ser usado em grupos!', from, info);
}

if (isAdminCmd && !isGroupAdmins && !isDono(sender)) {
return reply('❄️ Este comando é apenas para administradores do grupo!', from, info);
}

if (isResenhaCmd && !gerenciadorComandos.ResenhaAtiva.get(from)) {
return reply('🎐 O modo resenha não está ativo neste grupo!', from, info);
}

if (isPremiumCmd && !isDono(sender) && !gerenciadorComandos.isPremium(sender, donoJid)) {
return reply('🎐🧧 Este comando é apenas para usuarios premium!', from, info);
}

if (targetPlugin.needBotAdmin && !isBotGroupAdmins) {
return reply('🌸🎐 Hiyuki precisa ser administradora do grupo para executar este comando!\n\nAdicione Hiyuki como ADMIN no grupo e tente novamente.', from, info);
}

try {
await targetPlugin.execute({
columbina, from, info, args, q, qOriginal, command, prefix,
reply: (text) => reply(text, from, info),
enviar: (text) => reply(text, from, info),
reagir: (emj) => reagir(emj, from, info),
mencionarIMG: (teks, Url) => mencionarIMG(teks, Url, info, from, columbina),
AudioMisheru: (source) => AudioMisheru(source, info, from),
isGroup, isDono: isDono(sender), isOriginalDono: isOriginalDono(sender),
isAdm: isGroupAdmins, 
isBotAdm: isBotGroupAdmins,
sender, pushname, groupName, groupDesc, groupMembers, groupAdmins,
botNumber, donoJid, getFileBuffer, sleep, fetchJson, getRandom,
getMemberName, getPhoneNumberFromId, convertWhatsAppUser, getname,
isQuotedSticker, isQuotedImage, isQuotedVideo, isQuotedAudio, isQuotedDocument,
commandManager: gerenciadorComandos, config, API_URL: config.API_URL || '', API_KEY: config.API_KEY || '', inputToJid
});
} catch (err) {
console.error(`\nErro completo no comando ${command}:\n${err?.stack || err}\n`);
reply(`🧊 Erro ao executar comando: ${err.message}`, from, info);
}
}

let agendamentoTimer = null;
function bindSocket(conn) {
  columbina = conn;
  let firstUpsertLogged = false;
  let appendSummaryLogged = false;
  let ownMessageNoticeLogged = false;
  const ignoredUpsertTypesLogged = new Set();
  conn.ev.on('messages.upsert', async (upsert) => {
    const eventType = upsert?.type || 'desconhecido';
    const messages = Array.isArray(upsert?.messages) ? upsert.messages : [];
    if (!firstUpsertLogged) {
      firstUpsertLogged = true;
      CyanLog(`Primeiro messages.upsert do Baileys: type=${eventType}, ${messages.length} mensagem(ns).`);
    }
    if (!ownMessageNoticeLogged && messages.some((message) => message?.key?.fromMe)) {
      ownMessageNoticeLogged = true;
      CyanLog('Este lote contém mensagem(ns) enviada(s) pela própria conta conectada; o parser as ignora para evitar loops. Teste de outro número.');
    }

    // Baileys 7 agrega mensagens durante ev.buffer()/flush() e expõe um único
    // type para o lote (o type do primeiro item). O lote pode conter notify atual
    // junto com append offline; não descarte todo o lote por causa de um item antigo.
    if (eventType !== 'notify' && eventType !== 'append') {
      if (!ignoredUpsertTypesLogged.has(eventType)) {
        ignoredUpsertTypesLogged.add(eventType);
        console.warn(`messages.upsert ignorado: type=${eventType}, ${messages.length} mensagem(ns).`);
      }
      return;
    }

    const processableMessages = eventType === 'append'
      ? messages.filter(isRecentAppendMessage)
      : messages;
    if (eventType === 'append' && processableMessages.length < messages.length && !appendSummaryLogged) {
      appendSummaryLogged = true;
      console.warn(`Lote append do Baileys: ${processableMessages.length} mensagem(ns) recentes serão processadas; ${messages.length - processableMessages.length} antiga(s) ou sem timestamp serão ignoradas.`);
    }

    for (const message of processableMessages) {
      try {
        await processMessage({ ...upsert, messages: [message] }, conn);
      } catch (error) {
        console.error(`Erro ao processar mensagem ${message?.key?.id || '(sem id)'} (${eventType}): ${error?.stack || error}`);
      }
    }
  });
  conn.ev.on('connection.update', ({ connection }) => {
  if (connection !== 'open') return;
    CyanLog(`Mensagens: use o prefixo ${config.prefix || '.'} antes dos comandos (ex.: ${config.prefix || '.'}menu). Mensagens enviadas pela própria conta conectada são ignoradas.`);
    verificarAgendamentos(conn).catch((error) => console.error(`Erro completo nos agendamentos:\n${error?.stack || error}`));
    if (!agendamentoTimer) {
      agendamentoTimer = setInterval(() => {
        if (columbina) verificarAgendamentos(columbina).catch((error) => console.error(`Erro completo nos agendamentos:\n${error?.stack || error}`));
      }, 60000);
    }
  });
}

function limparArquivosTemporarios() {
  const now = Date.now();
  const olderThanMs = 24 * 60 * 60 * 1000;
  const tempDir = path.resolve('./temp');
  let removed = 0;
  if (fs.existsSync(tempDir)) {
    for (const entry of fs.readdirSync(tempDir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const filePath = path.join(tempDir, entry.name);
      try {
        const stat = fs.statSync(filePath);
        const generatedTempFile = /^(?:\d+_\d+\.[a-z0-9]+|src_\d+\.mp3|voice_\d+\.ogg)$/i.test(entry.name);
        if (generatedTempFile && now - stat.mtimeMs > olderThanMs) {
          fs.unlinkSync(filePath);
          removed += 1;
        }
      } catch (error) {
        console.error(`Falha ao limpar temporário ${filePath}: ${error.stack || error}`);
      }
    }
  }
  // Nunca remove creds, chaves, pre-keys, sessions ou qualquer arquivo de autenticação.
  const authDir = path.join(__dirname, 'database', 'Hiyuki-QR');
  if (fs.existsSync(authDir)) {
    for (const entry of fs.readdirSync(authDir, { withFileTypes: true })) {
      if (!entry.isFile() || !/\.(tmp|temp|bak)$/i.test(entry.name)) continue;
      const filePath = path.join(authDir, entry.name);
      try {
        if (now - fs.statSync(filePath).mtimeMs > olderThanMs) {
          fs.unlinkSync(filePath);
          removed += 1;
        }
      } catch (error) {
        console.error(`Falha ao limpar arquivo temporário de sessão ${filePath}: ${error.stack || error}`);
      }
    }
  }
  CyanLog(`🧹 Limpeza segura da meia-noite concluída: ${removed} arquivo(s) temporário(s) antigo(s) removido(s); credenciais e chaves de sessão preservadas.`);
}

function agendarLimpezaDaMeiaNoite() {
  const now = new Date();
  const nextMidnight = new Date(now);
  nextMidnight.setHours(24, 0, 0, 0);
  const delay = Math.max(1000, nextMidnight.getTime() - now.getTime());
  setTimeout(() => {
    limparArquivosTemporarios();
    agendarLimpezaDaMeiaNoite();
  }, delay).unref?.();
}

const startupChoice = await showStartupMenu();
if (!startupChoice) {
  await Promise.allSettled([criticalWatcher.close(), watcher.close()]);
  process.exit(0);
}
agendarLimpezaDaMeiaNoite();
startConnection(gerenciadorComandos, config, startupChoice, bindSocket);
