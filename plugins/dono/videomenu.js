import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CONFIG_FILE = path.resolve(__dirname, '../../database/config.json');

function salvarConfig(configAtualizado) {
    const tempFile = `${CONFIG_FILE}.tmp`;
    fs.writeFileSync(tempFile, `${JSON.stringify(configAtualizado, null, 2)}\n`);
    fs.renameSync(tempFile, CONFIG_FILE);
}

export default {
    name: 'videomenu',
    description: 'Ativa ou desativa o vídeo dos menus',
    category: 'dono',
    async execute({ args, reply, config }) {
        const acao = String(args?.[0] || '').toLowerCase();
        if (acao !== 'on' && acao !== 'off') {
            return reply('Use: videomenu on ou videomenu off');
        }

        try {
            const configAtualizado = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
            configAtualizado.VideoMenuAtivo = acao === 'on';
            salvarConfig(configAtualizado);
            if (config && typeof config === 'object') {
                Object.assign(config, configAtualizado);
            }

            return reply(acao === 'on'
                ? '✅ Vídeo dos menus ativado. Os menus serão enviados com foto em movimento.'
                : '✅ Vídeo dos menus desativado. Os menus serão enviados somente com a foto.');
        } catch (error) {
            console.error(`Erro ao salvar config.json no comando videomenu: ${error?.stack || error}`);
            return reply('❌ Não foi possível salvar a configuração do vídeo dos menus.');
        }
    }
};
