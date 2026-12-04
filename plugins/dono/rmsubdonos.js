
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PROJECT_DIR = path.resolve(__dirname, '../..');
const SUBOWNERS_FILE = path.join(PROJECT_DIR, 'database', 'subdonos.json');

export function normalizeNumber(value) {
  const raw = String(value || '').trim();

  if (/@lid\b/i.test(raw)) return null;

  const digits = raw.replace(/\D/g, '');

  return /^[1-9]\d{6,14}$/.test(digits) ? digits : null;
}

export function readSubowners() {
  if (!fs.existsSync(SUBOWNERS_FILE)) return [];

  const parsed = JSON.parse(
    fs.readFileSync(SUBOWNERS_FILE, 'utf8')
  );

  return Array.isArray(parsed)
    ? [...new Set(parsed.map(normalizeNumber).filter(Boolean))]
    : [];
}

export function saveSubowners(numbers) {
  fs.mkdirSync(path.dirname(SUBOWNERS_FILE), {
    recursive: true
  });

  const temporary = `${SUBOWNERS_FILE}.tmp`;

  fs.writeFileSync(
    temporary,
    `${JSON.stringify(numbers, null, 2)}\n`,
    { mode: 0o600 }
  );

  fs.renameSync(temporary, SUBOWNERS_FILE);
}

function getMessageContexts(info) {
  const message = info?.message || {};

  return [
    message.extendedTextMessage?.contextInfo,
    message.imageMessage?.contextInfo,
    message.videoMessage?.contextInfo,
    message.documentMessage?.contextInfo,
    message.documentWithCaptionMessage?.message?.documentMessage?.contextInfo,
    message.viewOnceMessage?.message?.extendedTextMessage?.contextInfo,
    message.viewOnceMessage?.message?.imageMessage?.contextInfo,
    message.viewOnceMessageV2?.message?.extendedTextMessage?.contextInfo,
    message.viewOnceMessageV2?.message?.imageMessage?.contextInfo
  ].filter(Boolean);
}

export function getMentionedIds(info) {
  const mentions = getMessageContexts(info).flatMap(context => {
    const ids = context.mentionedJid || context.mentionedJids || [];

    return Array.isArray(ids) ? ids : [ids];
  });

  return [...new Set(
    mentions.filter(id => typeof id === 'string' && id.trim())
  )];
}

export function resolveMentionedPhone(info, groupMembers) {
  const mentions = getMentionedIds(info);
  const members = Array.isArray(groupMembers) ? groupMembers : [];

  for (const mention of mentions) {
    const member = members.find(candidate => [
      candidate?.id,
      candidate?.phoneNumber,
      candidate?.jid,
      candidate?.participantAlt
    ].some(id => typeof id === 'string' && id === mention));

    if (member) {
      const phone = [
        member.phoneNumber,
        member.jid,
        member.participantAlt,
        member.id
      ].map(normalizeNumber).find(Boolean);

      if (phone) {
        return {
          phone,
          hadMention: true,
          unresolvedLid: false
        };
      }
    }

    const directPhone = normalizeNumber(mention);

    if (directPhone && mention.endsWith('@s.whatsapp.net')) {
      return {
        phone: directPhone,
        hadMention: true,
        unresolvedLid: false
      };
    }

    if (mention.endsWith('@lid')) {
      return {
        phone: null,
        hadMention: true,
        unresolvedLid: true
      };
    }
  }

  return {
    phone: null,
    hadMention: mentions.length > 0,
    unresolvedLid: false
  };
}

export default {
  name: 'rmdono',
  aliases: ['removersubdono', 'removeowner'],
  description: 'Remove um subdono autorizado.',
  category: 'dono',
  originalOwnerOnly: true,

  async execute({ args, q, reply, config, info, groupMembers }) {
    const values = Array.isArray(args) ? args : [];

    const mentionResult = resolveMentionedPhone(info, groupMembers);

    const manualInput = values.join(' ').trim()
      || String(q || '').trim();

    const manualNumber = normalizeNumber(manualInput);

    const target = mentionResult.phone || manualNumber;

    if (!target) {
      if (mentionResult.unresolvedLid) {
        return reply(
          '❌ Não consegui resolver o telefone dessa menção.\n' +
          'Use o comando no grupo onde a pessoa está listada ou informe o número internacional.'
        );
      }

      return reply(
        '❌ Informe uma menção ou número válido.\n\n' +
        'Exemplos:\n' +
        'rmdono @pessoa\n' +
        'rmdono 5511999999999'
      );
    }

    const originalOwner = normalizeNumber(config?.NumeroDoDono);

    if (target === originalOwner) {
      return reply(
        '❌ Não é permitido remover o dono original.'
      );
    }

    const current = readSubowners();

    if (!current.includes(target)) {
      return reply(
        `⚠️ +${target} não está cadastrado como subdono.`
      );
    }

    saveSubowners(
      current.filter(number => number !== target)
    );

    return reply(
      `✅ Subdono removido com sucesso!\n\n` +
      `📱 Número: +${target}\n` +
      `🔒 A autorização de dono foi removida.`
    );
  }
};
