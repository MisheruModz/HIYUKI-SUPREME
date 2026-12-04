/*
SAIBA QUE AQUI VC PODE ALTERAR O ESTILO DO MENU! SÓ FAÇA ISSO SE SOUBER OQ VC MESMO ESTÁ FAZENDO.
*/
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

class MenuSystem {
    constructor(commandManager) {
        this.commandManager = commandManager;
        this.configFile = path.resolve(__dirname, '../../database/config.json');
        this.hiddenCommandsFile = './arquivos/json/commandos_ocultos.json';
        this.carregarComandosOcultos();
    }

    getNomeDoBot() {
        try {
            const config = JSON.parse(fs.readFileSync(this.configFile, 'utf8'));
            return config.NomeDoBot || 'BOT';
        } catch (e) {
            return 'BOT';
        }
    }

    carregarComandosOcultos() {
        try {
            if (fs.existsSync(this.hiddenCommandsFile)) {
                this.hiddenCommands = JSON.parse(fs.readFileSync(this.hiddenCommandsFile));
            } else {
                this.hiddenCommands = {};
                fs.writeFileSync(this.hiddenCommandsFile, JSON.stringify({}, null, 2));
            }
        } catch (e) {
            this.hiddenCommands = {};
        }
    }

    salvarComandosOcultos() {
        fs.writeFileSync(this.hiddenCommandsFile, JSON.stringify(this.hiddenCommands, null, 2));
    }

    ocultarComando(categoria, nomeComando) {
        if (!this.hiddenCommands[categoria]) {
            this.hiddenCommands[categoria] = [];
        }
        if (!this.hiddenCommands[categoria].includes(nomeComando)) {
            this.hiddenCommands[categoria].push(nomeComando);
            this.salvarComandosOcultos();
            return true;
        }
        return false;
    }

    restaurarComando(categoria, nomeComando) {
        if (this.hiddenCommands[categoria]) {
            const index = this.hiddenCommands[categoria].indexOf(nomeComando);
            if (index !== -1) {
                this.hiddenCommands[categoria].splice(index, 1);
                this.salvarComandosOcultos();
                return true;
            }
        }
        return false;
    }

    isComandoOculto(categoria, nomeComando) {
        return this.hiddenCommands[categoria] && this.hiddenCommands[categoria].includes(nomeComando);
    }

    getCommandsByFolder(folderName) {
        const todosComandos = this.commandManager.ObterComandosPorCategoria(folderName);
        return todosComandos.filter(cmd => {
            const nomeCmd = cmd.name || cmd.originalName;
            return !this.isComandoOculto(folderName, nomeCmd);
        });
    }

    gerarMenuCustom(commands, prefix, titulo) {
        if (!commands || commands.length === 0) {
            return
`╭꙳•̩̩͙❆*̩̩͙‧͙ ‧͙*̩̩͙⛩️ ͙͛𔓘˚₊⋆❀⋆₊˚𔓘 ͙͛⛩️*̩̩͙‧͙ ‧͙*̩̩͙❆•̩̩͙꙳╮

    『 ${this.getNomeDoBot()} 』

╰꙳•̩̩͙❆*̩̩͙‧͙ ‧͙*̩̩͙⛩️ ͙͛𔓘˚₊⋆❀⋆₊˚𔓘 ͙͛⛩️*̩̩͙‧͙ ‧͙*̩̩͙❆•̩̩͙꙳╯
⊹˚‿₊୨ ${titulo} ୧₊‿˚⊹
╭❅·─·๑·─⁺‧₊˚ ཐི⋆♱⋆ཋྀ ˚₊‧⁺─·๑·─·❅╮
│❄╭✦•┈⾕⋅⋯୨ৎ⋯⋅⾕┈•✦╮
│❄│ ❌ NENHUM COMANDO
│❄╰✦•┈⾕⋅⋯୨ৎ⋯⋅⾕┈•✦╯
╰❅·─·๑·─⁺‧₊˚ ཐི⋆♱⋆ཋྀ ˚₊‧⁺─·๑·─·❅╯`;
}

        let output = 
`╭꙳•̩̩͙❆*̩̩͙‧͙ ‧͙*̩̩͙⛩️ ͙͛𔓘˚₊⋆❀⋆₊˚𔓘 ͙͛⛩️*̩̩͙‧͙ ‧͙*̩̩͙❆•̩̩͙꙳╮

    『 ${this.getNomeDoBot()} 』

╰꙳•̩̩͙❆*̩̩͙‧͙ ‧͙*̩̩͙⛩️ ͙͛𔓘˚₊⋆❀⋆₊˚𔓘 ͙͛⛩️*̩̩͙‧͙ ‧͙*̩̩͙❆•̩̩͙꙳╯
⊹˚‿₊୨ ${titulo} ୧₊‿˚⊹
╭❅·─·๑·─⁺‧₊˚ ཐི⋆♱⋆ཋྀ ˚₊‧⁺─·๑·─·❅╮
│❄╭✦•┈⾕⋅⋯୨ৎ⋯⋅⾕┈•✦╮`;

for (let i = 0; i < commands.length; i++) {
    const cmd = commands[i];
    const nomeComando = cmd.name || cmd.originalName;
   output += `\n│❄│${prefix}${nomeComando}`;
}
   output += `\n│❄╰✦•┈⾕⋅⋯୨ৎ⋯⋅⾕┈•✦╯
╰❅·─·๑·─⁺‧₊˚ ཐི⋆♱⋆ཋྀ ˚₊‧⁺─·๑·─·❅╯`;

        return output;
    }

    gerarMenuDesigner(commands, prefix, titulo) {
        if (!commands || commands.length === 0) {
            return 
`╭꙳•̩̩͙❆*̩̩͙‧͙ ‧͙*̩̩͙⛩️ ͙͛𔓘˚₊⋆❀⋆₊˚𔓘 ͙͛⛩️*̩̩͙‧͙ ‧͙*̩̩͙❆•̩̩͙꙳╮

    『 ${this.getNomeDoBot()} 』

╰꙳•̩̩͙❆*̩̩͙‧͙ ‧͙*̩̩͙⛩️ ͙͛𔓘˚₊⋆❀⋆₊˚𔓘 ͙͛⛩️*̩̩͙‧͙ ‧͙*̩̩͙❆•̩̩͙꙳╯
⊹˚‿₊୨ ${titulo} ୧₊‿˚⊹
╭❅·─·๑·─⁺‧₊˚ ཐི⋆♱⋆ཋྀ ˚₊‧⁺─·๑·─·❅╮
│❄╭✦•┈⾕⋅⋯୨ৎ⋯⋅⾕┈•✦╮
│❄│ ❌ NENHUM COMANDO
│❄╰✦•┈⾕⋅⋯୨ৎ⋯⋅⾕┈•✦╯
╰❅·─·๑·─⁺‧₊˚ ཐི⋆♱⋆ཋྀ ˚₊‧⁺─·๑·─·❅╯`;
        }

        let output = 
`╭꙳•̩̩͙❆*̩̩͙‧͙ ‧͙*̩̩͙⛩️ ͙͛𔓘˚₊⋆❀⋆₊˚𔓘 ͙͛⛩️*̩̩͙‧͙ ‧͙*̩̩͙❆•̩̩͙꙳╮

    『 ${this.getNomeDoBot()} 』

╰꙳•̩̩͙❆*̩̩͙‧͙ ‧͙*̩̩͙⛩️ ͙͛𔓘˚₊⋆❀⋆₊˚𔓘 ͙͛⛩️*̩̩͙‧͙ ‧͙*̩̩͙❆•̩̩͙꙳╯
⊹˚‿₊୨ ${titulo} ୧₊‿˚⊹
╭❅·─·๑·─⁺‧₊˚ ཐི⋆♱⋆ཋྀ ˚₊‧⁺─·๑·─·❅╮
│❄╭✦•┈⾕⋅⋯୨ৎ⋯⋅⾕┈•✦╮`;

        for (let i = 0; i < commands.length; i++) {
            const cmd = commands[i];
            const nomeComando = cmd.name || cmd.originalName;
            output += `\n│❄│${prefix}${nomeComando}`;
        }

        output += `\n│❄╰✦•┈⾕⋅⋯୨ৎ⋯⋅⾕┈•✦╯
╰❅·─·๑·─⁺‧₊˚ ཐི⋆♱⋆ཋྀ ˚₊‧⁺─·๑·─·❅╯`;

        return output;
    }
}

export default MenuSystem;