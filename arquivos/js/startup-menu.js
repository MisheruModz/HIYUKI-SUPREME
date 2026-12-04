import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { stdin as input, stdout as output } from 'node:process';
import { fileURLToPath } from 'node:url';

const PROJECT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DATABASE_DIR = path.join(PROJECT_DIR, 'database');
const SESSION_DIR = path.join(DATABASE_DIR, 'Hiyuki-QR');
const RED = '\u001b[91m';
const WHITE = '\u001b[97m';
const CYAN = '\u001b[96m';
const RESET = '\u001b[0m';

function paint(text, color) {
  return output.isTTY && !process.env.NO_COLOR ? `${color}${text}${RESET}` : text;
}

function hasRegisteredSession() {
  try {
    const credsPath = path.join(SESSION_DIR, 'creds.json');
    const creds = JSON.parse(fs.readFileSync(credsPath, 'utf8'));
    return creds.registered === true;
  } catch {
    return false;
  }
}

function printMenu(sessionExists) {
  const options = [
    ['1.', sessionExists ? 'Iniciar usando Sessão Salva' : 'Iniciar com Código de emparelhamento'],
    ['2.', 'Iniciar com Qr-Code'],
    ['3.', 'Apagar Pasta de Sessão'],
    ['4.', 'Cancelar (Ctrl+C)'],
    ['5.', 'GitHub Do Criador'],
    ['6.', 'Canal Da Columbina & Hiyuki']
  ].map(([number, label]) => `${paint(number, CYAN)} ${paint(label, WHITE)}`);

  console.log([
    '',
    paint('╭─⛩༺BEM VINDO(A)༻⛩─╮', RED),
    '',
    paint('  𝗛𝗜𝗬𝗨𝗞𝗜 𝗦𝗨𝗣𝗥𝗘𝗠𝗘 𝐕2', WHITE),
    '',
    paint('╰─⛩༺BEM VINDO(A)༻⛩─╯', RED),
    '',
    paint('╭─⛩༺Hiyuki-V2༻⛩─╮', CYAN),
    '',
    ...options,
    '',
    paint('╰─⛩༺Hiyuki-V2༻⛩─╯', CYAN)
  ].join('\n'));
}

function createPromptReader() {
  const rl = readline.createInterface({ input, output });
  const bufferedLines = [];
  const waitingReaders = [];
  let closed = false;
  rl.on('line', (line) => {
    const resolve = waitingReaders.shift();
    if (resolve) resolve(line);
    else bufferedLines.push(line);
  });
  rl.on('close', () => {
    closed = true;
    while (waitingReaders.length) waitingReaders.shift()(null);
  });
  return {
    ask(prompt) {
      output.write(prompt);
      if (bufferedLines.length) return Promise.resolve(bufferedLines.shift());
      if (closed) return Promise.resolve(null);
      return new Promise((resolve) => waitingReaders.push(resolve));
    },
    close() {
      if (!closed) rl.close();
    }
  };
}

async function removeOnlySessionDirectory() {
  const resolved = path.resolve(SESSION_DIR);
  const expected = path.join(DATABASE_DIR, 'Hiyuki-QR');
  if (resolved !== expected || !resolved.startsWith(`${DATABASE_DIR}${path.sep}`)) {
    throw new Error(`Caminho de sessão inesperado; nada foi apagado: ${resolved}`);
  }

  await fs.promises.mkdir(DATABASE_DIR, { recursive: true });
  const oldSessionPath = path.join(
    DATABASE_DIR,
    `.Hiyuki-QR-delete-${Date.now()}-${process.pid}-${Math.random().toString(36).slice(2, 8)}`
  );
  try {
    await fs.promises.rename(resolved, oldSessionPath);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }

  try {
    await fs.promises.mkdir(resolved, { recursive: true });
  } catch (error) {
    try { await fs.promises.rename(oldSessionPath, resolved); } catch {}
    throw error;
  }

  if (fs.existsSync(oldSessionPath)) {
    setImmediate(() => {
      fs.promises.rm(oldSessionPath, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
        .then(() => console.log('Limpeza definitiva da sessão antiga concluída.'))
        .catch((error) => console.error(`A pasta vazia está pronta, mas a limpeza em segundo plano falhou: ${error?.message || error}`));
    });
  }
}

export async function showStartupMenu() {
  const prompt = createPromptReader();
  try {
    while (true) {
      const sessionExists = hasRegisteredSession();
      printMenu(sessionExists);
      const answer = await prompt.ask(paint('Escolha uma opção (1-6): ', CYAN));
      if (answer === null) {
        console.log(paint('\nEntrada encerrada; inicialização cancelada.', RED));
        return null;
      }
      const choice = answer.trim();
      if (choice === '1') {
        if (sessionExists) {
          console.log(paint('Sessão registrada encontrada. Iniciando sem pedir número de pareamento...', CYAN));
          return { mode: 'saved' };
        }
        let phoneNumber;
        while (true) {
          const entered = await prompt.ask(paint('Digite o número internacional do WhatsApp, com código do país (ex.: 5511999999999): ', CYAN));
          if (entered === null) return null;
          const digits = entered.replace(/\D/g, '');
          if (/^[1-9]\d{6,14}$/.test(digits)) {
            phoneNumber = digits;
            break;
          }
          console.log(paint('Número inválido. Informe de 7 a 15 dígitos, incluindo o código do país, sem zeros iniciais ou código de discagem internacional.', RED));
        }
        return { mode: 'pairing', phoneNumber };
      }
      if (choice === '2') return { mode: 'qr' };
      if (choice === '3') {
        const confirm = await prompt.ask(paint('Isso apagará apenas database/Hiyuki-QR. Confirma? (s/N): ', CYAN));
        if (confirm === null) return null;
        if (['s', 'sim'].includes(confirm.trim().toLowerCase())) {
          try {
            await removeOnlySessionDirectory();
            console.log(paint('Pasta de sessão recriada vazia; removendo arquivos antigos em segundo plano.', CYAN));
          } catch (error) {
            console.error(paint(`Não foi possível recriar a pasta de sessão: ${error?.message || error}`, RED));
          }
        } else {
          console.log(paint('Operação cancelada; a sessão foi preservada.', WHITE));
        }
      } else if (choice === '4') {
        console.log(paint('Inicialização cancelada.', RED));
        return null;
      } else if (choice === '5') {
        console.log(paint('GitHub do criador: https://github.com/MisheruModz', CYAN));
      } else if (choice === '6') {
        console.log(paint('Canal da Columbina & Hiyuki: https://whatsapp.com/channel/0029Vb5z4jOG3R3cKpOENd0D', CYAN));
      } else {
        console.log(paint('Opção inválida. Digite um número de 1 a 6.', RED));
      }
    }
  } finally {
    prompt.close();
  }
}