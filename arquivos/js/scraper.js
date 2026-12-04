/*
scraper by: MisheruModz</>
Número: +55 12 98804-7370

Deixe a merda dos créditos do scraper como está!
*/

import { createDecipheriv } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const URL_DO_SELETOR = 'https://media.savetube.vip/api/random-cdn';
const FRONTEND_AES_KEY = Buffer.from('C5D58EF67A7584E4A29F6C35BBC4EB12', 'hex');
const TIMEOUT_MS = 30_000;

export function LerArgs(Argv) {
const Options = { format: 'mp3', quality: 'default' };
const Positional = [];
for (let i = 0; i < Argv.length; i += 1) {
const Arg = Argv[i];
if (Arg === '--format') Options.format = Argv[++i];
else if (Arg === '--quality') Options.quality = Argv[++i];
else if (Arg === '--test') Options.test = true;
else if (Arg.startsWith('--')) throw new Error(`Opção desconhecida: ${Arg}`);
else Positional.push(Arg);
}
Options.input = Positional[0];
return Options;
}

export function ArrumarLinkYoutube(Input) {
let Parsed;
try {
Parsed = new URL(Input);
} catch {
throw new Error('Manda o link de um vídeo do YouTube. Buscar pelo nome ainda não rola por aqui.');
}
const Hostname = Parsed.hostname.toLowerCase().replace(/^www\./, '');
let Id = null;
if (Hostname === 'youtu.be') Id = Parsed.pathname.split('/').filter(Boolean)[0];
if (['youtube.com', 'm.youtube.com', 'youtube-nocookie.com'].includes(Hostname)) {
Id = Parsed.searchParams.get('v');
if (!Id) {
const Parts = Parsed.pathname.split('/').filter(Boolean);
const Marker = Parts.findIndex((Part) => ['shorts', 'embed', 'live'].includes(Part));
if (Marker >= 0) Id = Parts[Marker + 1];
}
}
if (!Id || !/^[\w-]{11}$/.test(Id)) throw new Error('Esse link do YouTube não parece válido.');
return `https://www.youtube.com/watch?v=${Id}`;
}

async function PedirJson(Url, Options = {}) {
const Response = await fetch(Url, {
...Options,
signal: AbortSignal.timeout(TIMEOUT_MS),
headers: {
accept: 'application/json',
...(Options.body ? { 'content-type': 'application/json' } : {}),
...(Options.headers || {}),
},
});
const Text = await Response.text();
let Data;
try {
Data = JSON.parse(Text);
} catch {
throw new Error(`Resposta não JSON de ${new URL(Url).hostname} (HTTP ${Response.status}); pode haver bloqueio ou indisponibilidade.`);
}
if (!Response.ok) throw new Error(`HTTP ${Response.status}: ${Data.message || Response.statusText}`);
return Data;
}

async function PegarServidor() {
const Result = await PedirJson(URL_DO_SELETOR);
if (typeof Result.cdn !== 'string' || !/^cdn\d+\.savetube\.vip$/i.test(Result.cdn)) {
throw new Error('O site respondeu com um servidor diferente do esperado.');
}
return Result.cdn;
}

function AbrirInfo(Encrypted) {
const Packed = Buffer.from(Encrypted, 'base64');
if (Packed.length < 32 || Packed.length % 16 !== 0) {
throw new Error('A resposta do site veio incompleta ou num formato que não reconheci.');
}
const Iv = Packed.subarray(0, 16);
const Ciphertext = Packed.subarray(16);
const Decipher = createDecipheriv('aes-128-cbc', FRONTEND_AES_KEY, Iv);
const Plaintext = Buffer.concat([Decipher.update(Ciphertext), Decipher.final()]);
return JSON.parse(Plaintext.toString('utf8'));
}

export async function PegarInfoVideo(VideoUrl) {
const Cdn = await PegarServidor();
const Response = await PedirJson(`https://${Cdn}/v2/info`, {
method: 'POST',
body: JSON.stringify({ url: VideoUrl }),
});
if (!Response.status || !Response.data) {
throw new Error(Response.message || 'Não consegui carregar esse vídeo pelo site.');
}
return AbrirInfo(Response.data);
}

function LimparNome(Title) {
return String(Title || 'youtube-video')
.normalize('NFKD')
.replace(/[\u0300-\u036f]/g, '')
.toLowerCase()
.replace(/[^a-z0-9]+/g, '-')
.replace(/^-+|-+$/g, '') || 'youtube-video';
}

function EscolherFormato(Info, Format, RequestedQuality) {
if (Format === 'mp3') {
const Candidates = Array.isArray(Info.audio_formats) ? Info.audio_formats : [];
if (!Candidates.length) throw new Error('Não achei formato de áudio pra esse vídeo.');
if (RequestedQuality === 'default' || RequestedQuality.toLowerCase() === 'best') return Candidates[0];
const Wanted = RequestedQuality.toLowerCase().replace(/kbps|k/g, '');
const Match = Candidates.find((Item) =>
String(Item.quality).toLowerCase() === Wanted || String(Item.label).toLowerCase().includes(RequestedQuality.toLowerCase())
);
if (!Match) throw new Error(`Qualidade de áudio indisponível. Opções: ${Candidates.map((Item) => Item.label).join(', ')}`);
return Match;
}
const Candidates = Array.isArray(Info.video_formats) ? Info.video_formats : [];
if (!Candidates.length) throw new Error('Não achei formato de vídeo pra esse vídeo.');
if (RequestedQuality === 'default' || RequestedQuality.toLowerCase() === 'best') {
return Candidates.find((Item) => Number(Item.height) === 720) || Candidates.find((Item) => Item.url) || Candidates[0];
}
const Wanted = Number.parseInt(RequestedQuality, 10);
const Match = Candidates.find((Item) => Number(Item.height) === Wanted || Number(Item.quality) === Wanted);
if (!Match) throw new Error(`Qualidade de vídeo indisponível. Opções: ${Candidates.map((Item) => Item.label || `${Item.height}p`).join(', ')}`);
return Match;
}

async function PegarLink(Info, Selected, Format) {
const Quality = String(Selected.quality ?? Selected.height);
if (Format === 'mp4' && Selected.url) {
const Direct = new URL(Selected.url);
const Slug = Info.titleSlug || LimparNome(Info.title);
Direct.searchParams.set('title', `${Slug}-ytshorts.savetube.vip`);
return Direct.href;
}
const Cdn = await PegarServidor();
const Response = await PedirJson(`https://${Cdn}/download`, {
method: 'POST',
body: JSON.stringify({
downloadType: Format === 'mp3' ? 'audio' : 'video',
quality: Quality,
key: Info.key,
}),
});
if (!Response.status || !Response.data?.downloadUrl) {
throw new Error(Response.message || 'O site não mandou o link de download.');
}
return Response.data.downloadUrl;
}

export async function MontarResult(Info, SourceUrl, Format = 'mp3', RequestedQuality = 'default') {
const Selected = EscolherFormato(Info, Format, RequestedQuality);
const DownloadUrl = await PegarLink(Info, Selected, Format);
if (!/^https?:\/\//i.test(DownloadUrl)) throw new Error('O site mandou um link estranho, não HTTP(S).');
return {
ok: true,
title: Info.title || null,
format: Format,
quality: Selected.label || `${Selected.height || Selected.quality}p`,
sourceUrl: SourceUrl,
downloadUrl: DownloadUrl,
downloaded: false,
};
}

async function TestarPedacinho(Url, ExpectedType) {
const Response = await fetch(Url, {
headers: { range: 'bytes=0-1023' },
signal: AbortSignal.timeout(TIMEOUT_MS),
});
const ContentRange = Response.headers.get('content-range');
if (Response.status !== 206 || !/^bytes 0-\d+\//i.test(ContentRange || '')) {
await Response.body?.cancel();
throw new Error(`O link não aceitou o teste parcial (HTTP ${Response.status}); corpo cancelado sem baixar o arquivo inteiro.`);
}
const ContentType = Response.headers.get('content-type') || '';
if (!ContentType.toLowerCase().includes(ExpectedType)) {
await Response.body?.cancel();
throw new Error(`Tipo de conteúdo inesperado no link: ${ContentType || 'desconhecido'}.`);
}
const Reader = Response.body?.getReader();
const FirstChunk = Reader ? await Reader.read() : { value: null };
await Reader?.cancel();
return {
httpStatus: Response.status,
contentType: ContentType,
bytesReceived: FirstChunk.value?.byteLength || 0,
contentRange: ContentRange,
};
}

export async function FazerTeste() {
const TestInput = 'https://youtu.be/Mtm9FVQboD4?is=xD2nMFe_U08xgwtH';
const SourceUrl = ArrumarLinkYoutube(TestInput);
const Results = [];
const Info = await PegarInfoVideo(SourceUrl);
for (const [Format, Quality, ExpectedType] of [
['mp3', 'default', 'audio/mpeg'],
['mp4', '720p', 'video/mp4'],
]) {
try {
const Result = await MontarResult(Info, SourceUrl, Format, Quality);
const Check = await TestarPedacinho(Result.downloadUrl, ExpectedType);
Results.push({ ...Result, check: Check });
} catch (Error) {
Results.push({ ok: false, format: Format, quality: Quality, error: Error.message });
}
}
const Ok = Results.length === 2 && Results.every((Result) => Result.ok);
return { selfTest: true, ok: Ok, sourceUrl: SourceUrl, results: Results };
}

export async function Executar(Input, Options = {}) {
const Format = String(Options.format || 'mp3').toLowerCase();
const Quality = String(Options.quality || 'default');
if (!['mp3', 'mp4'].includes(Format)) throw new Error('Use format mp3 ou mp4.');
if (Options.test || !Input) return FazerTeste();
const SourceUrl = ArrumarLinkYoutube(Input);
const Info = await PegarInfoVideo(SourceUrl);
if (!Info.key) throw new Error('A resposta do site veio sem os dados necessários pra montar o link.');
return MontarResult(Info, SourceUrl, Format, Quality);
}

const ArquivoExecutado = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (ArquivoExecutado) {
const Options = LerArgs(process.argv.slice(2));
Executar(Options.input, Options)
.then((Resultado) => {
console.log(JSON.stringify(Resultado, null, 2));
})
.catch((Error) => {
console.error(JSON.stringify({
ok: false,
error: Error.message
}, null, 2));
process.exitCode = 1;
});
}