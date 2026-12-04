import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default {
  name: 'fotomenu',
  description: 'Altera a foto do menu',
  category: 'dono',
  
  async execute({ info, reply, getFileBuffer, isDono }) {
    if (!isDono) return reply('❌ Apenas o dono pode usar este comando!');

    var RSM = info.message?.extendedTextMessage?.contextInfo?.quotedMessage;

    var imagem = RSM?.imageMessage ||
      RSM?.viewOnceMessageV2?.message?.imageMessage ||
      RSM?.viewOnceMessage?.message?.imageMessage;

    if (!imagem) {
      return reply('❌ Marque uma imagem!');
    }

    try {
      const buffer = await getFileBuffer(imagem, 'image');

      const pasta = path.join(__dirname, '../../arquivos/imagem');
      const arquivo = path.join(pasta, 'menu.jpg');

      if (!fs.existsSync(pasta)) {
        fs.mkdirSync(pasta, { recursive: true });
      }

      if (fs.existsSync(arquivo)) {
        fs.unlinkSync(arquivo);
      }

      fs.writeFileSync(arquivo, buffer);

      reply('✅ Foto do menu alterada com sucesso! 🌸');
    } catch (e) {
      console.error(e);
      reply(`❌ Erro: ${e.message}`);
    }
  }
};