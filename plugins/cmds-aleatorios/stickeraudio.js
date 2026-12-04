import { proto } from '@whiskeysockets/baileys';
import { randomBytes, createCipheriv, createHmac, createHash, hkdfSync } from 'node:crypto';
import { writeFile, unlink, mkdir, readFile } from 'node:fs/promises';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ff from 'fluent-ffmpeg';
import { getFileBuffer } from '../../arquivos/js/exports.js';
import { videoToWebp2 } from '../../arquivos/js/exif2.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PASTA_TEMP = path.resolve(__dirname, '../../temp');
const DURACAO_MAXIMA = 10;
const DURACAO_MAXIMA_AUDIO = 30;
const DURACAO_MAXIMA_ORIGEM = 10; // agora o vídeo de origem também precisa ter no máximo 10s
const TEMPO_DA_SESSAO = 3 * 60 * 1000;
const DEBUG = process.env.FIGSOM_DEBUG !== '0';

const lerSegundos = (m) => (typeof m?.seconds?.toNumber === 'function' ? m.seconds.toNumber() : Number(m?.seconds || 0));
const duracaoOgg = (buffer) => {
const posicao = buffer.lastIndexOf('OggS');
if (posicao < 0 || posicao + 14 > buffer.length) return 0;
const granulo = buffer.readBigUInt64LE(posicao + 6);
return granulo === 0xFFFFFFFFFFFFFFFFn ? 0 : Number(granulo) / 48000;
};

const lerPaginasOgg = (b) => {
const paginas = [];
let i = 0;
while (i + 27 <= b.length && b.toString('ascii', i, i + 4) === 'OggS') {
const nseg = b[i + 26];
const segs = Array.from(b.subarray(i + 27, i + 27 + nseg));
const inicioCorpo = i + 27 + nseg;
const tamanho = segs.reduce((soma, valor) => soma + valor, 0);
paginas.push({ inicio: i, flags: b[i + 5], granule: b.readBigInt64LE(i + 6), serial: b.readUInt32LE(i + 14), seq: b.readUInt32LE(i + 18), segs, corpo: b.subarray(inicioCorpo, inicioCorpo + tamanho) });
i = inicioCorpo + tamanho;
}
return paginas;
};

const descreverOgg = (b) => {
try {
const paginas = lerPaginasOgg(b);
const cabecalho = paginas[0]?.corpo;
if (!cabecalho || cabecalho.toString('ascii', 0, 8) !== 'OpusHead') return 'não é OGG/Opus';
const tags = paginas[1]?.corpo;
let vendor = '?';
let comentarios = 0;
if (tags && tags.toString('ascii', 0, 8) === 'OpusTags') {
const n = tags.readUInt32LE(8);
vendor = tags.toString('utf8', 12, 12 + n);
comentarios = tags.readUInt32LE(12 + n);
}
const audio = paginas.slice(2);
const pacotes = audio.reduce((soma, pg) => soma + pg.segs.filter((v) => v < 255).length, 0);
const bytes = audio.reduce((soma, pg) => soma + pg.corpo.length, 0);
return `OGG/Opus: ${paginas.length} páginas, ${cabecalho[9]} canal(is), preskip ${cabecalho.readUInt16LE(10)}, taxa de entrada ${cabecalho.readUInt32LE(12)} Hz, vendor "${vendor}", ${comentarios} comentário(s), ${pacotes} pacotes (${(pacotes / Math.max(1, audio.length)).toFixed(1)} por página, ~${Math.round(bytes / Math.max(1, pacotes))} bytes cada)`;
} catch (erro) {
return `OGG ilegível (${erro.message})`;
}
};

const TABELA_CRC_OGG = (() => {
const tabela = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
let r = i << 24;
for (let j = 0; j < 8; j++) r = (r & 0x80000000) ? ((r << 1) ^ 0x04C11DB7) : (r << 1);
tabela[i] = r >>> 0;
}
return tabela;
})();
const crcOgg = (buffer) => {
let crc = 0;
for (const byte of buffer) crc = ((crc << 8) ^ TABELA_CRC_OGG[((crc >>> 24) ^ byte) & 0xff]) >>> 0;
return crc;
};

const montarPaginaOgg = ({ flags, granule, serial, seq, corpo }) => {
const lacing = [];
let restante = corpo.length;
while (restante >= 255) { lacing.push(255); restante -= 255; }
lacing.push(restante);
const cabecalho = Buffer.alloc(27 + lacing.length);
cabecalho.write('OggS', 0, 'ascii');
cabecalho[5] = flags;
cabecalho.writeBigInt64LE(granule, 6);
cabecalho.writeUInt32LE(serial, 14);
cabecalho.writeUInt32LE(seq, 18);
cabecalho[26] = lacing.length;
Buffer.from(lacing).copy(cabecalho, 27);
const pagina = Buffer.concat([cabecalho, corpo]);
pagina.writeUInt32LE(crcOgg(pagina), 22);
return pagina;
};

const limparCabecalhoOgg = (buffer, vendor = 'libopus 1.3.1') => {
try {
const paginas = lerPaginasOgg(buffer);
if (paginas.length < 3 || paginas[0].corpo.toString('ascii', 0, 8) !== 'OpusHead' || paginas[1].corpo.toString('ascii', 0, 8) !== 'OpusTags') return buffer;
const nomeVendor = Buffer.from(vendor, 'utf8');
const tamanhoVendor = Buffer.alloc(4);
tamanhoVendor.writeUInt32LE(nomeVendor.length, 0);
const semComentarios = Buffer.alloc(4);
const tags = Buffer.concat([Buffer.from('OpusTags', 'ascii'), tamanhoVendor, nomeVendor, semComentarios]);
const pagina0 = montarPaginaOgg({ ...paginas[0], corpo: paginas[0].corpo });
const pagina1 = montarPaginaOgg({ ...paginas[1], corpo: tags });
return Buffer.concat([pagina0, pagina1, buffer.subarray(paginas[2].inicio)]);
} catch (erro) {
log(`não consegui limpar o cabeçalho do OGG: ${erro.message}`);
return buffer;
}
};

const log = (...partes) => { if (DEBUG) console.log('[figsom]', ...partes); };
const logErro = (...partes) => console.error('[figsom]', ...partes);

const ESTADO = (globalThis[Symbol.for('hiyuki.figsom')] ||= { sessoes: new Map(), sockets: new WeakSet(), tratador: null, limpo: false });

/* ===================== ARQUIVOS TEMPORÁRIOS ===================== */

const caminhoTemp = (tipo, extensao) => path.join(PASTA_TEMP, `figsom-${tipo}-${randomBytes(6).toString('hex')}.${extensao}`);
const garantirPasta = () => mkdir(PASTA_TEMP, { recursive: true });
const apagarArquivo = async (arquivo, motivo = 'fim do processo') => {
if (!arquivo) return;
try {
await unlink(arquivo);
log(`arquivo apagado (${motivo}): ${path.basename(arquivo)}`);
} catch (erro) {
if (erro?.code !== 'ENOENT') logErro(`não consegui apagar ${arquivo}:`, erro?.message || erro);
}
};

if (!ESTADO.limpo) {
ESTADO.limpo = true;
try {
fs.mkdirSync(PASTA_TEMP, { recursive: true });
for (const nome of fs.readdirSync(PASTA_TEMP)) {
if (!nome.startsWith('figsom-')) continue;
fs.unlinkSync(path.join(PASTA_TEMP, nome));
log(`resíduo de execução anterior apagado: ${nome}`);
}
} catch (erro) {
logErro('falha ao limpar resíduos:', erro?.message || erro);
}
}

/* ===================== PROTOBUF ===================== */

const varint = (n) => {
const bytes = [];
while (n > 127) {
bytes.push((n % 128) | 128);
n = Math.floor(n / 128);
}
bytes.push(n);
return Buffer.from(bytes);
};

const campo = (numero, corpo) => Buffer.concat([varint(numero * 8 + 2), varint(corpo.length), corpo]);
const infoDeDominio = (chave) => campo(74, Buffer.concat([Buffer.from([0x08, 0x01]), campo(2, chave)]));

const CAMPOS_EXTRAS = Symbol.for('hiyuki.camposExtras');
if (!proto.Message.encode[CAMPOS_EXTRAS]) {
const encodeOriginal = proto.Message.encode;
const encodeComExtras = function (msg, writer) {
const saida = encodeOriginal.call(this, msg, writer);
if (msg && msg[CAMPOS_EXTRAS]) {
for (const [numero, corpo] of msg[CAMPOS_EXTRAS]) saida.uint32(numero * 8 + 2).bytes(corpo);
}
return saida;
};
encodeComExtras[CAMPOS_EXTRAS] = true;
proto.Message.encode = encodeComExtras;
log('patch do encode instalado');
} else {
log('patch do encode já estava instalado');
}

/* ===================== FFMPEG ===================== */

const rodarFFmpeg = (rotulo, argumentos) => new Promise((resolve, reject) => {
const inicio = Date.now();
const processo = spawn('ffmpeg', argumentos, { stdio: ['ignore', 'pipe', 'pipe'] });
const saida = [];
let erro = '';
processo.stdout.on('data', (parte) => saida.push(parte));
processo.stderr.on('data', (parte) => { erro += parte; });
processo.on('error', (e) => { logErro(`ffmpeg [${rotulo}] não iniciou:`, e.message); reject(e); });
processo.on('close', (codigo) => {
const resultado = Buffer.concat(saida);
log(`ffmpeg [${rotulo}] código ${codigo} em ${Date.now() - inicio}ms, saída ${resultado.length} bytes`);
if (codigo !== 0) {
const semAudio = /does not contain any stream|matches no streams/i.test(erro);
if (semAudio) log(`ffmpeg [${rotulo}]: o arquivo não tem faixa de áudio`);
else logErro(`ffmpeg [${rotulo}] stderr:`, erro.slice(-400));
return reject(new Error(semAudio ? 'SEM_AUDIO' : (erro.slice(-300) || `ffmpeg encerrou com código ${codigo}`)));
}
resolve(resultado);
});
});

const OPUS = ['-vn', '-map_metadata', '-1', '-c:a', 'libopus', '-b:a', '64k', '-ar', '48000', '-ac', '1', '-f', 'ogg', 'pipe:1'];

const volumeDoAudio = (arquivo) => new Promise((resolve, reject) => {
const processo = spawn('ffmpeg', ['-nostdin', '-hide_banner', '-i', arquivo, '-t', String(DURACAO_MAXIMA), '-vn', '-map', '0:a:0', '-af', 'volumedetect', '-f', 'null', '-'], { stdio: ['ignore', 'ignore', 'pipe'] });
let texto = '';
processo.stderr.on('data', (parte) => { texto += parte; });
processo.on('error', reject);
processo.on('close', () => {
if (/does not contain any stream|matches no streams/i.test(texto)) return reject(new Error('SEM_AUDIO'));
const media = texto.match(/mean_volume:\s*(-?[\d.]+)\s*dB/);
const maxima = texto.match(/max_volume:\s*(-?[\d.]+)\s*dB/);
const resultado = { media: media ? Number(media[1]) : null, maxima: maxima ? Number(maxima[1]) : null };
log(`volume do áudio do vídeo: média ${resultado.media} dB, pico ${resultado.maxima} dB`);
resolve(resultado);
});
});

const OGG_VALIDO = (buf) => {
if (!buf || buf.length < 64) return false;
if (buf.toString('ascii', 0, 4) !== 'OggS') return false;
try {
const paginas = lerPaginasOgg(buf);
if (paginas.length < 3) return false;
if (paginas[0].corpo.toString('ascii', 0, 8) !== 'OpusHead') return false;
if (paginas[1].corpo.toString('ascii', 0, 8) !== 'OpusTags') return false;
const audio = paginas.slice(2);
const pacotes = audio.reduce((s, pg) => s + pg.segs.filter((v) => v < 255).length, 0);
const bytes = audio.reduce((s, pg) => s + pg.corpo.length, 0);
return pacotes > 0 && bytes > 0;
} catch {
return false;
}
};

const extrairAudioComFluent = (arquivo, saida) => new Promise((resolve, reject) => {
ff(arquivo)
.noVideo()
.audioCodec('libopus')
.outputOptions([
'-t', String(DURACAO_MAXIMA),
'-map', '0:a:0?',
'-map_metadata', '-1',
'-b:a', '32k',
'-ac', '1',
'-ar', '48000',
'-application', 'voip',
'-frame_duration', '20',
'-avoid_negative_ts', 'make_zero',
'-f', 'ogg',
])
.on('error', (erro, stdout, stderr) => {
const texto = `${erro?.message || ''}\n${stderr || ''}`;
log(`fluent-ffmpeg [áudio do vídeo] falhou: ${texto.slice(-300)}`);
reject(new Error(/does not contain any stream|matches no streams|Output file .* does not contain/i.test(texto) ? 'SEM_AUDIO' : (erro?.message || 'falha ao extrair o áudio do vídeo')));
})
.on('end', () => resolve())
.save(saida);
});

const extrairAudio = async (arquivo) => {
const saida = caminhoTemp('audio-do-video', 'ogg');
const inicio = Date.now();
try {
let opus = null;

try {
await extrairAudioComFluent(arquivo, saida);
opus = await readFile(saida);
log(`fluent-ffmpeg extraiu: ${opus.length} bytes, cabeçalho "${opus.subarray(0, 4).toString('ascii')}", ${Date.now() - inicio}ms`);
if (!OGG_VALIDO(opus)) {
log('OGG do fluent-ffmpeg inválido (sem pacotes de áudio), tentando direto');
opus = null;
}
} catch (erro) {
if (erro.message === 'SEM_AUDIO') throw erro;
log(`fluent-ffmpeg falhou (${erro.message}); caindo para ffmpeg direto`);
}

if (!opus) {
const argsAudio = [
'-nostdin', '-v', 'error', '-i', arquivo, '-t', String(DURACAO_MAXIMA), '-vn',
'-map', '0:a:0?',
'-map_metadata', '-1',
'-c:a', 'libopus', '-b:a', '32k', '-ar', '48000', '-ac', '1',
'-application', 'voip', '-frame_duration', '20',
'-avoid_negative_ts', 'make_zero',
'-f', 'ogg', 'pipe:1',
];
try {
opus = await rodarFFmpeg('áudio do vídeo (ffmpeg direto)', argsAudio);
log(`ffmpeg direto: ${opus.length} bytes, ${Date.now() - inicio}ms`);
if (!OGG_VALIDO(opus)) {
log('OGG do ffmpeg direto inválido, tentando reencode tolerante');
opus = null;
}
} catch (erro) {
if (erro.message === 'SEM_AUDIO') throw erro;
log(`ffmpeg direto falhou: ${erro.message}`);
opus = null;
}
}

if (!opus) {
log('tentando reencode tolerante (aresample=48000)');
const argsTolerante = [
'-nostdin', '-v', 'error', '-i', arquivo, '-t', String(DURACAO_MAXIMA), '-vn',
'-map', '0:a:0?',
'-af', 'aresample=48000',
'-c:a', 'libopus', '-b:a', '32k', '-ac', '1',
'-f', 'ogg', 'pipe:1',
];
opus = await rodarFFmpeg('áudio do vídeo (tolerante)', argsTolerante);
log(`reencode tolerante: ${opus.length} bytes, ${Date.now() - inicio}ms`);
}

if (!opus || !opus.length) throw new Error('SEM_AUDIO');
if (!OGG_VALIDO(opus)) throw new Error('SEM_AUDIO');
return opus;
} finally {
await apagarArquivo(saida, 'áudio extraído');
}
};

const criarWebpComum = async (buffer) => {
const inicio = Date.now();
const webp = await videoToWebp2(buffer);
log(`webp do vídeo criado pelo sistema de figurinhas comum: ${webp.length} bytes em ${Date.now() - inicio}ms`);
return webp;
};

const audioParaOpus = async (buffer, duracao = 0) => {
const cabecalho = buffer.subarray(0, 4).toString('ascii');
const longo = duracao > DURACAO_MAXIMA_AUDIO;
log(`áudio recebido: ${buffer.length} bytes, cabeçalho "${cabecalho}", duração ${duracao.toFixed ? duracao.toFixed(1) : duracao}s`);
if (cabecalho === 'OggS' && !longo) {
log('áudio já é OGG e cabe no limite, usado sem converter');
return buffer;
}
if (longo) log(`áudio com mais de ${DURACAO_MAXIMA_AUDIO}s: usando só os primeiros ${DURACAO_MAXIMA_AUDIO}s`);
const arquivo = caminhoTemp('audio', 'bin');
try {
await writeFile(arquivo, buffer);
return await rodarFFmpeg('áudio para opus', ['-nostdin', '-v', 'error', '-i', arquivo, '-t', String(DURACAO_MAXIMA_AUDIO), ...OPUS]);
} finally {
await apagarArquivo(arquivo);
}
};

const primeiroQuadroParaWebp = (arquivo, representativo = false) => rodarFFmpeg(representativo ? 'quadro representativo para webp' : 'primeiro quadro para webp', ['-nostdin', '-v', 'error', '-i', arquivo, '-frames:v', '1', '-vf', `${representativo ? 'thumbnail=90,' : ''}scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2`, '-c:v', 'libwebp', '-f', 'webp', 'pipe:1']);

const lerWebp = (b) => {
if (b.length < 30 || b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WEBP') throw new Error('WebP inválido');
const tipo = b.toString('ascii', 12, 16);
if (tipo === 'VP8 ') return { tipo, width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff, isAnimated: false };
if (tipo === 'VP8L') return { tipo, width: 1 + (b[21] | ((b[22] & 0x3f) << 8)), height: 1 + ((b[22] >> 6) | (b[23] << 2) | ((b[24] & 0x0f) << 10)), isAnimated: false };
if (tipo === 'VP8X') return { tipo, width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3), isAnimated: (b[20] & 2) !== 0 };
throw new Error('Formato WebP não suportado');
};

/* ===================== CRIPTOGRAFIA E UPLOAD ===================== */

const CONTEXTO_HKDF = { audio: 'WhatsApp Audio Keys', sticker: 'WhatsApp Image Keys' };

async function enviarMidia(columbina, conteudo, tipo) {
const inicio = Date.now();
const mediaKey = randomBytes(32);
const chaves = Buffer.from(hkdfSync('sha256', mediaKey, Buffer.alloc(32), CONTEXTO_HKDF[tipo], 112));
const iv = chaves.subarray(0, 16);
const cifra = createCipheriv('aes-256-cbc', chaves.subarray(16, 48), iv);
const cifrado = Buffer.concat([cifra.update(conteudo), cifra.final()]);
const mac = createHmac('sha256', chaves.subarray(48, 80)).update(iv).update(cifrado).digest().subarray(0, 10);
const arquivo = Buffer.concat([cifrado, mac]);
const fileEncSha256 = createHash('sha256').update(arquivo).digest();
const temporario = caminhoTemp(`enc-${tipo}`, 'enc');
await writeFile(temporario, arquivo);
try {
const resposta = await columbina.waUploadToServer(temporario, { fileEncSha256B64: fileEncSha256.toString('base64'), mediaType: tipo });
log(`upload ${tipo}: ${conteudo.length} bytes → ${arquivo.length} cifrados, directPath=${resposta?.directPath}, mediaUrl=${resposta?.mediaUrl ? 'sim' : 'não'}, ${Date.now() - inicio}ms`);
if (!resposta?.directPath) throw new Error(`o envio do ${tipo === 'audio' ? 'áudio' : 'sticker'} não retornou o caminho do arquivo`);
return {
url: resposta.mediaUrl || `https://mmg.whatsapp.net${resposta.directPath}`,
directPath: resposta.directPath,
mediaKey,
fileEncSha256,
fileSha256: createHash('sha256').update(conteudo).digest(),
fileLength: conteudo.length,
mediaKeyTimestamp: Math.floor(Date.now() / 1000)
};
} finally {
await apagarArquivo(temporario, 'upload concluído');
}
}

/* ===================== ENVIO DA FIGURINHA COM ÁUDIO ===================== */

async function enviarFigurinhaComAudio({ columbina, chat, opus, webp, origem, diagnostico, mimetypeAudio = 'audio/ogg; codecs=opus', segundosAudio }) {
const inicio = Date.now();
const imagem = lerWebp(webp);
log(`[${origem}] montando para ${chat}: webp ${imagem.tipo} ${imagem.width}x${imagem.height} animado=${imagem.isAnimated} ${webp.length} bytes | áudio ${opus.length} bytes, cabeçalho "${opus.subarray(0, 4).toString('ascii')}"`);

const [audio, figurinha] = await Promise.all([
enviarMidia(columbina, opus, 'audio'),
enviarMidia(columbina, webp, 'sticker')
]);

if (mimetypeAudio.includes('ogg')) log(`estrutura do áudio: ${descreverOgg(opus)}`);
const segundosDoAudio = segundosAudio ?? Math.round(duracaoOgg(opus));
const dadosDoAudio = {
url: audio.url,
mimetype: mimetypeAudio,
fileSha256: audio.fileSha256,
fileEncSha256: audio.fileEncSha256,
fileLength: audio.fileLength,
mediaKey: audio.mediaKey,
directPath: audio.directPath,
mediaKeyTimestamp: audio.mediaKeyTimestamp,
...(segundosDoAudio > 0 ? { seconds: segundosDoAudio } : {})
};
log(`duração do áudio informada na mensagem: ${segundosDoAudio}s`);
const bytesDoAudio = Buffer.concat([
Buffer.from(proto.Message.AudioMessage.encode(proto.Message.AudioMessage.create(dadosDoAudio)).finish()),
campo(17, infoDeDominio(audio.mediaKey))
]);

const dadosDaFigurinha = {
url: figurinha.url,
fileSha256: figurinha.fileSha256,
fileEncSha256: figurinha.fileEncSha256,
mediaKey: figurinha.mediaKey,
mimetype: 'image/webp',
height: imagem.height,
width: imagem.width,
directPath: figurinha.directPath,
fileLength: figurinha.fileLength,
mediaKeyTimestamp: figurinha.mediaKeyTimestamp,
isAnimated: imagem.isAnimated,
stickerSentTs: Date.now()
};
const bytesDaFigurinha = Buffer.concat([
Buffer.from(proto.Message.StickerMessage.encode(proto.Message.StickerMessage.create(dadosDaFigurinha)).finish()),
campo(17, Buffer.concat([infoDeDominio(figurinha.mediaKey), campo(82, varint(13001))]))
]);

const corpo = campo(1, campo(26, Buffer.concat([bytesDaFigurinha, campo(26, bytesDoAudio)])));
const mensagem = proto.Message.create({ messageContextInfo: { messageSecret: randomBytes(32) } });
mensagem[CAMPOS_EXTRAS] = [[134, corpo]];

const codificada = Buffer.from(proto.Message.encode(mensagem).finish());
const incluido = codificada.includes(corpo);
log(`payload: figurinha ${bytesDaFigurinha.length} bytes, áudio ${bytesDoAudio.length} bytes, campo 134 ${corpo.length} bytes (início ${corpo.subarray(0, 24).toString('hex')})`);
log(`verificação do encode: mensagem final ${codificada.length} bytes, campo 134 incluído = ${incluido}, patch ativo = ${proto.Message.encode[CAMPOS_EXTRAS] === true}`);
if (!incluido) throw new Error('o campo 134 não entrou na mensagem codificada (patch do encode inativo)');

const resultado = await columbina.relayMessage(chat, mensagem, {});
log(`[${origem}] relayMessage ok, id=${typeof resultado === 'string' ? resultado : resultado?.key?.id || resultado?.messageId || 'desconhecido'}, total ${Date.now() - inicio}ms`);
if (diagnostico) {
log('modo teste: enviando o mesmo áudio como áudio comum para comparar');
await columbina.sendMessage(chat, { audio: opus, mimetype: 'audio/ogg; codecs=opus', ptt: false });
await columbina.sendMessage(chat, { text: '🧪 *Modo teste*\nO áudio acima é exatamente o mesmo que foi colocado na figurinha.\n\n• Se ele toca e o da figurinha não: o WhatsApp não está aceitando o áudio dentro da figurinha (não é o arquivo).\n• Se nenhum dos dois toca: o problema é no arquivo de áudio.' });
}
}

/* ===================== IDENTIFICAÇÃO DE QUEM PEDIU ===================== */

const normId = (valor) => (typeof valor === 'string' ? valor.trim().toLowerCase().replace(/:\d+@/, '@') : '');

function identificarSolicitante({ info, isGroup, members, sender }) {
const ids = new Set();
const adicionar = (valor) => {
const id = normId(valor);
if (id && id.includes('@') && !id.endsWith('@g.us')) ids.add(id);
};
adicionar(info?.key?.participant);
adicionar(info?.key?.participantAlt);
if (isGroup) {
const meus = [...ids];
const lista = Array.isArray(members) ? members : [];
const membro = lista.find((m) => [m?.id, m?.lid, m?.jid, m?.phoneNumber].map(normId).some((id) => id && meus.includes(id)));
log(`identificação no grupo: ${lista.length} membros na lista, correspondência ${membro ? 'encontrada' : 'não encontrada'}`);
if (membro) [membro.id, membro.lid, membro.jid, membro.phoneNumber].forEach(adicionar);
} else {
adicionar(info?.key?.remoteJid);
adicionar(info?.key?.remoteJidAlt);
adicionar(sender);
}
const lista = [...ids];
const chave = lista.find((id) => id.endsWith('@s.whatsapp.net')) || lista[0] || '';
log(`solicitante: chave=${chave || 'vazia'} ids=[${lista.join(', ')}]`);
return { chave, ids: lista };
}

/* ===================== SESSÕES (UMA POR PESSOA E CONVERSA) ===================== */

const sessoes = ESTADO.sessoes;

const temSessoesAbertas = (chat) => { for (const s of sessoes.values()) if (s.chat === chat) return true; return false; };

function sessaoDoSolicitante(chat, solicitante) {
for (const sessao of sessoes.values()) {
if (sessao.chat === chat && sessao.solicitante.ids.some((id) => solicitante.ids.includes(id))) return sessao;
}
return null;
}

const soltarSessao = (sessao) => {
clearTimeout(sessao.timer);
sessoes.delete(sessao.id);
};

function abrirSessao({ columbina, chat, solicitante, arquivo, diagnostico }) {
const anterior = sessaoDoSolicitante(chat, solicitante);
if (anterior) {
soltarSessao(anterior);
apagarArquivo(anterior.arquivo, 'substituída por nova foto');
}
const sessao = { id: randomBytes(6).toString('hex'), chat, solicitante, arquivo, diagnostico: !!diagnostico, criadaEm: Date.now() };
sessao.timer = setTimeout(() => {
if (!sessoes.has(sessao.id)) return;
soltarSessao(sessao);
apagarArquivo(sessao.arquivo, 'sessão expirada');
log(`sessão ${sessao.id} expirou (${solicitante.chave})`);
columbina.sendMessage(chat, { text: `⏰ @${solicitante.chave.split('@')[0]}, o tempo para enviar o áudio acabou. Use o comando de novo com a foto se ainda quiser.`, mentions: [solicitante.chave] }).catch(() => {});
}, TEMPO_DA_SESSAO);
sessao.timer.unref?.();
sessoes.set(sessao.id, sessao);
log(`sessão ${sessao.id} aberta: chat=${chat} solicitante=${solicitante.chave} arquivo=${path.basename(arquivo)} | sessões abertas: ${sessoes.size}`);
return sessao;
}

function cancelarSessao(chat, solicitante) {
const sessao = sessaoDoSolicitante(chat, solicitante);
if (!sessao) return false;
soltarSessao(sessao);
apagarArquivo(sessao.arquivo, 'cancelada pelo usuário');
log(`sessão ${sessao.id} cancelada`);
return true;
}

async function salvarImagem(imagem) {
await garantirPasta();
const arquivo = caminhoTemp('foto', 'jpg');
const buffer = await getFileBuffer(imagem, 'image');
await writeFile(arquivo, buffer);
log(`foto salva: ${path.basename(arquivo)} (${buffer.length} bytes)`);
return arquivo;
}

/* ===================== FLUXOS ===================== */

async function laboratorioDeAudio({ columbina, chat, arquivo, bufferVideo, opusAtual, segundos }) {
const duracao = String(Math.min(DURACAO_MAXIMA, segundos || DURACAO_MAXIMA));
const webp = await primeiroQuadroParaWebp(arquivo, true);
const base = ['-nostdin', '-v', 'error', '-i', arquivo, '-t', duracao, '-vn', '-map', '0:a:0', '-map_metadata', '-1'];
const variantes = [{ letra: 'A', nome: 'Opus 32k, 48 kHz (o que a bot usa agora)', mimetype: 'audio/ogg; codecs=opus', gerar: async () => opusAtual }];
variantes.push({ letra: 'B', nome: 'Opus de voz (16 kHz, 24k, modo voip)', mimetype: 'audio/ogg; codecs=opus', gerar: () => rodarFFmpeg('lab B', [...base, '-c:a', 'libopus', '-application', 'voip', '-ar', '16000', '-ac', '1', '-b:a', '24k', '-f', 'ogg', 'pipe:1']) });
variantes.push({ letra: 'C', nome: 'Opus 32k com cabeçalho limpo (sem comentários, como o do WhatsApp)', mimetype: 'audio/ogg; codecs=opus', gerar: async () => limparCabecalhoOgg(opusAtual) });
variantes.push({ letra: 'D', nome: 'AAC em M4A (o formato original dos vídeos)', mimetype: 'audio/mp4', gerar: async () => {
const saida = caminhoTemp('lab-aac', 'm4a');
try {
await rodarFFmpeg('lab D', [...base, '-c:a', 'aac', '-b:a', '48k', '-ac', '1', '-ar', '44100', '-movflags', '+faststart', saida]);
return await readFile(saida);
} finally {
await apagarArquivo(saida, 'laboratório');
}
} });
variantes.push({ letra: 'E', nome: 'MP3', mimetype: 'audio/mpeg', gerar: () => rodarFFmpeg('lab E', [...base, '-c:a', 'libmp3lame', '-b:a', '48k', '-ac', '1', '-ar', '44100', '-f', 'mp3', 'pipe:1']) });
variantes.push({ letra: 'F', nome: 'Opus 32k enviado pela própria bot para ela mesma e baixado de volta (o caminho da foto)', mimetype: 'audio/ogg; codecs=opus', gerar: async () => {
const eu = `${String(columbina.user?.id || '').split(':')[0].split('@')[0]}@s.whatsapp.net`;
const enviada = await columbina.sendMessage(eu, { audio: opusAtual, mimetype: 'audio/ogg; codecs=opus', ptt: true });
const mensagemDeAudio = enviada?.message?.audioMessage;
if (!mensagemDeAudio) throw new Error('a bot não recebeu de volta a mensagem de áudio');
const baixado = await getFileBuffer(mensagemDeAudio, 'audio');
log(`laboratório F: áudio enviado para ${eu} e baixado de volta, ${baixado.length} bytes (original ${opusAtual.length}), idêntico = ${Buffer.compare(baixado, opusAtual) === 0}`);
columbina.sendMessage(eu, { delete: enviada.key }).catch(() => {});
return baixado;
} });
variantes.push({ letra: 'G', nome: 'Opus 32k só com os primeiros 5 segundos', mimetype: 'audio/ogg; codecs=opus', segundos: 5, gerar: () => rodarFFmpeg('lab G', ['-nostdin', '-v', 'error', '-i', arquivo, '-t', '5', '-vn', '-map', '0:a:0', '-map_metadata', '-1', '-c:a', 'libopus', '-b:a', '32k', '-ac', '1', '-ar', '48000', '-f', 'ogg', 'pipe:1']) });
variantes.push({ letra: 'H', nome: 'ANIMADA (sistema comum) com o mesmo áudio da variante A', mimetype: 'audio/ogg; codecs=opus', gerar: async () => opusAtual, webp: () => criarWebpComum(bufferVideo) });
await columbina.sendMessage(chat, { text: `🧪 *Laboratório de áudio*\nVou mandar ${variantes.length} figurinhas, cada uma com o som do seu vídeo de um jeito diferente (todas paradas, menos a última, que é animada). Toque no ícone de som de cada uma e me diga as letras que *tocaram*.` });
for (const variante of variantes) {
try {
const buffer = await variante.gerar();
log(`laboratório ${variante.letra}: ${buffer.length} bytes (${variante.mimetype})`);
await columbina.sendMessage(chat, { text: `Variante *${variante.letra}* — ${variante.nome}` });
const webpDaVariante = variante.webp ? await variante.webp() : webp;
await enviarFigurinhaComAudio({ columbina, chat, opus: buffer, webp: webpDaVariante, origem: `laboratório ${variante.letra}`, mimetypeAudio: variante.mimetype, segundosAudio: variante.segundos ?? Math.round(Number(duracao)) });
} catch (erro) {
logErro(`variante ${variante.letra} falhou:`, erro?.message || erro);
await columbina.sendMessage(chat, { text: `Variante *${variante.letra}* — não consegui gerar (${erro.message.slice(0, 80)})` }).catch(() => {});
}
await new Promise((resolver) => setTimeout(resolver, 700));
}
await columbina.sendMessage(chat, { text: '✅ Fim do laboratório. Me diga quais letras tocaram (e se nenhuma tocou).' });
}

async function figurinhaDeVideo({ columbina, chat, video, fixa, diagnostico, lab }) {
await garantirPasta();
const arquivo = caminhoTemp('video', 'mp4');
try {
const buffer = await getFileBuffer(video, 'video');
const segundos = lerSegundos(video);
log(`vídeo baixado: ${buffer.length} bytes, ${video?.seconds ?? '?'}s, figurinha ${fixa ? 'parada (primeiro quadro)' : 'animada (sistema comum)'}`);
await writeFile(arquivo, buffer);

// NÃO CORTA MAIS. Se passar de DURACAO_MAXIMA, recusa.
if (segundos > DURACAO_MAXIMA) {
throw new Error('VIDEO_LONGO');
}

const volume = await volumeDoAudio(arquivo);
if (volume.maxima !== null && volume.maxima <= -60) throw new Error('AUDIO_MUDO');
if (lab) {
await laboratorioDeAudio({ columbina, chat, arquivo, bufferVideo: buffer, opusAtual: await extrairAudio(arquivo), segundos });
return;
}
const [opus, webp] = await Promise.all([extrairAudio(arquivo), fixa ? primeiroQuadroParaWebp(arquivo, true) : criarWebpComum(buffer)]);
await enviarFigurinhaComAudio({ columbina, chat, opus, webp, origem: 'vídeo', diagnostico });
} finally {
await apagarArquivo(arquivo);
}
}

const reagirNa = (columbina, chat, info, emoji) => columbina.sendMessage(chat, { react: { text: emoji, key: info.key } }).catch(() => {});

async function processarAudioDaSessao({ columbina, chat, info, sessao }) {
const audioMsg = info.message.audioMessage;
try {
await reagirNa(columbina, chat, info, '⏰');
const buffer = await getFileBuffer(audioMsg, 'audio');
const duracao = lerSegundos(audioMsg) || duracaoOgg(buffer);
if (duracao > DURACAO_MAXIMA_AUDIO) await columbina.sendMessage(chat, { text: `✂️ Seu áudio tem ${Math.round(duracao)}s. Vou usar só os primeiros ${DURACAO_MAXIMA_AUDIO}s na figurinha.` }, { quoted: info }).catch(() => {});
const [opus, webp] = await Promise.all([audioParaOpus(buffer, duracao), primeiroQuadroParaWebp(sessao.arquivo)]);
await enviarFigurinhaComAudio({ columbina, chat, opus, webp, origem: 'foto + áudio', diagnostico: sessao.diagnostico });
await reagirNa(columbina, chat, info, '✅');
} catch (erro) {
logErro('falha ao criar a figurinha com a foto e o áudio:', erro?.stack || erro);
await columbina.sendMessage(chat, { text: `❌ Erro ao criar a figurinha com áudio: ${erro.message}` }, { quoted: info }).catch(() => {});
} finally {
await apagarArquivo(sessao.arquivo, 'figurinha concluída');
}
}

function tratarAudioRecebido({ columbina, info, from, isGroup, members }) {
const audioMsg = info?.message?.audioMessage;
if (!audioMsg || !temSessoesAbertas(from)) return false;
const solicitante = identificarSolicitante({ info, isGroup, members });
const sessao = sessaoDoSolicitante(from, solicitante);
if (!sessao) {
log(`áudio de ${solicitante.chave} ignorado: essa pessoa não tem pedido aberto neste chat`);
return false;
}
const segundos = lerSegundos(audioMsg);
soltarSessao(sessao);
log(`áudio de ${solicitante.chave} recebido (${segundos}s, ptt=${!!audioMsg.ptt}), sessão ${sessao.id} em processamento`);
processarAudioDaSessao({ columbina, chat: from, info, sessao });
return false;
}

/* ===================== VIGIA DE ÁUDIOS (SEM PRECISAR DE EVENTO) ===================== */

async function tratarUpsert(columbina, upsert) {
if (upsert?.type !== 'notify' || !sessoes.size) return;
for (const info of upsert.messages || []) {
if (!info?.message?.audioMessage || info.key?.fromMe) continue;
const from = info.key.remoteJid;
if (!from || !temSessoesAbertas(from)) continue;
const isGroup = from.endsWith('@g.us');
let members = [];
if (isGroup) {
try {
members = (await columbina.groupMetadata(from))?.participants || [];
} catch (erro) {
logErro('não consegui ler os membros do grupo:', erro?.message || erro);
}
}
tratarAudioRecebido({ columbina, info, from, isGroup, members });
}
}

ESTADO.tratador = tratarUpsert;

function vigiarAudios(columbina) {
if (!columbina?.ev?.on || ESTADO.sockets.has(columbina)) return;
ESTADO.sockets.add(columbina);
columbina.ev.on('messages.upsert', (upsert) => {
Promise.resolve(ESTADO.tratador?.(columbina, upsert)).catch((erro) => logErro('erro no vigia de áudios:', erro?.stack || erro));
});
log('vigia de áudios ligado neste socket');
}

/* ===================== COMANDO ===================== */

const numeroDe = (jid) => String(jid || '').split('@')[0];

export default {
name: 'stickeraudio',
description: 'Cria uma figurinha com áudio: a partir de um vídeo com som, ou de uma foto + um áudio que você manda depois',
category: 'cmds-aleatorios',
aliases: ['figsom', 'figaudio', 'figuraudio', 'audiofig'],
async execute({ columbina, from, info, args, reply, reagir, isGroup, groupMembers, sender }) {
vigiarAudios(columbina);
const solicitante = identificarSolicitante({ info, isGroup, members: groupMembers, sender });
log(`comando recebido em ${from} (${isGroup ? 'grupo' : 'privado'}) de ${solicitante.chave || 'desconhecido'} args=${JSON.stringify(args || [])}`);
if (!solicitante.chave) return reply('❌ Não consegui identificar quem pediu. Tente de novo.');

const opcao = String(args?.[0] || '').toLowerCase();
if (['cancelar', 'cancela', 'parar'].includes(opcao)) {
return reply(cancelarSessao(from, solicitante) ? '🗑️ Pedido cancelado e a foto foi apagada.' : 'ℹ️ Você não tem nenhum pedido aberto.');
}

const marcada = info?.message?.extendedTextMessage?.contextInfo?.quotedMessage;
const video = marcada?.videoMessage || marcada?.viewOnceMessageV2?.message?.videoMessage || marcada?.viewOnceMessage?.message?.videoMessage || info?.message?.videoMessage;
const imagem = marcada?.imageMessage || marcada?.viewOnceMessageV2?.message?.imageMessage || marcada?.viewOnceMessage?.message?.imageMessage || info?.message?.imageMessage;
const mencao = { mentions: [solicitante.chave] };

if (video) {
const segundos = lerSegundos(video);
// REGRA NOVA: o vídeo de origem tem que ter no máximo 10s. O bot não corta.
if (segundos > DURACAO_MAXIMA) {
return reply(`❌ O vídeo tem ${Math.round(segundos)}s. Eu *não corto* mais o vídeo: mande um vídeo de até ${DURACAO_MAXIMA}s (10 segundos certinho) e eu faço a figurinha com som.`);
}
if (!segundos) {
return reply(`❌ Não consegui confirmar a duração do vídeo. Mande um vídeo de até ${DURACAO_MAXIMA}s (10 segundos certinho) para eu fazer a figurinha com som.`);
}
const fixa = (args || []).some((a) => /^(fixa|parada|estatica|estática)$/i.test(a));
const diagnostico = (args || []).some((a) => /^(teste|debug)$/i.test(a));
await reagir('⏰');
try {
await figurinhaDeVideo({ columbina, chat: from, video, fixa, diagnostico, lab: (args || []).some((a) => /^(lab|laboratorio|laboratório)$/i.test(a)) });
await reagir('✅');
} catch (erro) {
if (erro.message === 'VIDEO_LONGO') return reply(`❌ O vídeo passou de ${DURACAO_MAXIMA}s. Mande um de até 10 segundos.`);
if (erro.message === 'SEM_AUDIO') return reply('❌ Esse vídeo não tem som! Marque um vídeo que tenha áudio.');
if (erro.message === 'AUDIO_MUDO') return reply('❌ O áudio desse vídeo está mudo (sem nenhum som). Marque um vídeo que realmente tenha som.');
logErro('falha ao criar a figurinha a partir do vídeo:', erro?.stack || erro);
reply(`❌ Erro ao criar a figurinha com áudio: ${erro.message}`);
}
return;
}

if (imagem) {
await reagir('⏰');
try {
const arquivo = await salvarImagem(imagem);
abrirSessao({ columbina, chat: from, solicitante, arquivo, diagnostico: (args || []).some((a) => /^(teste|debug)$/i.test(a)) });
await columbina.sendMessage(from, { text: `✅ Foto salva, @${numeroDe(solicitante.chave)}! Agora me mande um *áudio* para colocar na figurinha.\n\n⏳ Você tem ${Math.round(TEMPO_DA_SESSAO / 60000)} minutos e só o seu áudio vale. Para desistir: *figsom cancelar*`, ...mencao }, { quoted: info });
} catch (erro) {
logErro('falha ao salvar a foto:', erro?.stack || erro);
reply(`❌ Não consegui salvar a foto: ${erro.message}`);
}
return;
}

if (sessaoDoSolicitante(from, solicitante)) {
return columbina.sendMessage(from, { text: `⏳ @${numeroDe(solicitante.chave)}, já estou esperando o seu áudio! Mande o áudio ou use *figsom cancelar*.`, ...mencao }, { quoted: info });
}

return reply('❌ Como usar:\n\n🎬 Marque (ou envie) um *vídeo com som de até 10 segundos* com o comando e eu crio a figurinha direto. Vídeos maiores são recusados (eu não corto).\n\n🖼️ Ou marque (ou envie) uma *foto* com o comando, e depois mande um *áudio* para colocar nela.');
}
};