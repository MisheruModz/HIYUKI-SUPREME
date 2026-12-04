<div align="center">

# ⛩️ HIYUKI SUPREME ⛩️

### Base de bot para WhatsApp com **menu dinâmico** e **plugins em tempo real**

![Versão](https://img.shields.io/badge/vers%C3%A3o-2.0-red)
![Node](https://img.shields.io/badge/Node.js-18%2B-green)
![Licença](https://img.shields.io/badge/licen%C3%A7a-MIT-blue)

**Nome da base:** HIYUKI SUPREME
**Nome atual da bot:** HIYUKI SUPREME V2
**Versão:** 2

</div>

---

## 📌 Índice

1. [O que é a HIYUKI SUPREME](#-o-que-é-a-hiyuki-supreme)
2. [Aviso importante (leia antes)](#-aviso-importante-leia-antes)
3. [Instalação no Termux (Android)](#-instalação-no-termux-android)
4. [Ligando a bot (menu de inicialização)](#-ligando-a-bot-menu-de-inicialização)
5. [Configuração (config.json)](#-configuração-configjson)
6. [Como o menu dinâmico funciona](#-como-o-menu-dinâmico-funciona)
7. [Ocultar e restaurar comandos do menu (rmcmd / rncmd)](#-ocultar-e-restaurar-comandos-do-menu-rmcmd--rncmd)
8. [Como criar comandos (plugins)](#-como-criar-comandos-plugins)
9. [Como usar a API do config.json nos comandos](#-como-usar-a-api-do-configjson-nos-comandos)
10. [Criando uma pasta (categoria) nova](#-criando-uma-pasta-categoria-nova)
11. [Eventos (pasta `eventos/`)](#-eventos-pasta-eventos)
12. [O que a bot já tem](#-o-que-a-bot-já-tem)
13. [Figurinha com áudio](#-figurinha-com-áudio)
14. [Estrutura de pastas](#-estrutura-de-pastas)
15. [Problemas comuns](#-problemas-comuns)
16. [Créditos e suporte](#-créditos-e-suporte)

---

## 🌸 O que é a HIYUKI SUPREME

A **HIYUKI SUPREME** é uma base de bot para WhatsApp (feita em Node.js com a biblioteca Baileys) criada do zero, focada em **desempenho**, **organização** e **facilidade para criar comandos**.

Cada comando é um arquivo separado (um *plugin*). Você coloca o arquivo numa pasta, e a bot já entende o comando e já coloca ele no menu certo, **sem precisar reiniciar** e **sem mexer em nenhum outro arquivo**.

Principais ideias da base:

- 🗂️ **Menu dinâmico:** o menu de cada pasta se monta sozinho com os comandos que estão dentro dela.
- 🔄 **Plugins em tempo real:** criou, editou ou apagou um plugin? A bot recarrega na hora.
- 🔑 **API centralizada:** a URL e a chave da sua API ficam no `config.json`, não dentro de cada comando.
- 🛡️ **Permissões automáticas por pasta:** comandos da pasta `admin` só admins usam, da pasta `dono` só o dono, etc.
- 📱 **Feita para rodar no Termux** (celular Android), mas funciona em qualquer lugar com Node.js.

---

## ⚠️ Aviso importante (leia antes)

> ### 🚫 Eu **não dou suporte** para esta base.
> Não faço instalação para ninguém, não resolvo erro de terminal e não ensino a mexer em código.
> Tudo o que você precisa saber está neste README. Leia com calma, siga o passo a passo e, se der erro, procure resolver lendo a mensagem que aparece no console.

Use a base para criar a **sua própria bot, com o seu próprio tema**. Mantenha os créditos do criador da base (veja a seção [Créditos](#-créditos-e-suporte)).

---

## 📲 Instalação no Termux (Android)

> ⚠️ **Regra de ouro:** no Termux, a bot **precisa ser baixada e ter os módulos instalados na HOME do Termux**.
> Só **depois** que tudo estiver instalado é que você **move a bot para o sdcard**, para conseguir editar os arquivos com mais facilidade (com um editor de texto ou gerenciador de arquivos).
> **Não deixe nada da bot na home** depois de mover.

### Passo 1: Instalar o Termux
Baixe o Termux pelo **F-Droid** (a versão da Play Store é antiga e dá problema).

### Passo 2: Dar acesso ao armazenamento
```bash
termux-setup-storage
```
Aceite a permissão que aparecer na tela.

### Passo 3: Atualizar o Termux e instalar o necessário
```bash
pkg update -y && pkg upgrade -y
pkg install nodejs-lts git ffmpeg -y
```
> O `ffmpeg` é necessário para as figurinhas (inclusive a figurinha com áudio).

### Passo 4: Baixar a bot **na home** do Termux
Garanta que você está na home:
```bash
cd ~
```
Baixe a bot:
```bash
git clone https://github.com/MisheruModz/HIYUKI-BASE-V1.git HIYUKI-SUPREME
```

### Passo 5: Instalar os módulos **na home**
```bash
cd ~/HIYUKI-SUPREME
npm install
```
Espere terminar (pode demorar alguns minutos).

### Passo 6: Mover a bot para o sdcard
Volte para a home e mova a pasta inteira (assim não sobra nada da bot na home):
```bash
cd ~
mv HIYUKI-SUPREME /sdcard/
```

### Passo 7: Entrar na pasta que está no sdcard
```bash
cd /sdcard/HIYUKI-SUPREME
```
Pronto! Agora a bot está no armazenamento do celular, onde você consegue abrir e editar os arquivos com qualquer editor. 🎉

> 💡 Sempre que for ligar a bot de novo, abra o Termux e use:
> ```bash
> cd /sdcard/HIYUKI-SUPREME
> sh start.sh
> ```

---

## 🚀 Ligando a bot (menu de inicialização)

Dentro da pasta da bot, rode:

```bash
sh start.sh
```

(também funciona com `npm start` ou `node index.js`)

Vai aparecer este menu no Termux:

```
╭─⛩༺BEM VINDO(A)༻⛩─╮

  𝗛𝗜𝗬𝗨𝗞𝗜 𝗦𝗨𝗣𝗥𝗘𝗠𝗘 𝐕2

╰─⛩༺BEM VINDO(A)༻⛩─╯

╭─⛩༺Hiyuki-V2༻⛩─╮

1. Iniciar com Código de emparelhamento
2. Iniciar com Qr-Code
3. Apagar Pasta de Sessão
4. Cancelar (Ctrl+C)
5. GitHub Do Criador
6. Canal Da Columbina & Hiyuki

╰─⛩༺Hiyuki-V2༻⛩─╯
```

### O que cada opção faz

| Opção | O que faz |
|:-----:|-----------|
| **1** | Conecta usando **código de emparelhamento** (recomendado). Se já existir uma sessão salva, vira **"Iniciar usando Sessão Salva"** e liga direto, sem pedir número. |
| **2** | Conecta lendo um **QR Code**. |
| **3** | **Apaga a pasta de sessão** (`database/Hiyuki-QR`) para você conectar de novo do zero. Pede confirmação antes. |
| **4** | Cancela e fecha. |
| **5** | Mostra o GitHub do criador. |
| **6** | Mostra o link do canal. |

### Conectando pelo código (opção 1)

1. Digite **`1`** e aperte Enter.
2. Digite o **número do WhatsApp da bot**, com o código do país, **só números**.
   Exemplo (Brasil): `5511999999999`
3. A bot vai **gerar um código** no Termux.
4. No WhatsApp do número da bot, toque nos **3 pontinhos no canto superior** → **Dispositivos conectados** → **Conectar dispositivo** → **Conectar com número de telefone**.
5. **Digite o código** que apareceu no Termux.
6. Pronto, a bot conectou! ✅

> 🔁 Nas próximas vezes, ao rodar `sh start.sh`, a opção 1 já vai estar como **"Iniciar usando Sessão Salva"**. É só escolher `1` e ela liga sozinha.

---

## ⚙️ Configuração (`config.json`)

O arquivo fica em **`database/config.json`**:

```json
{
  "prefix": "¥",
  "NomeDoBot": "HIYUKI SUPREME V2",
  "NomeDoDono": "SeuNome",
  "NumeroDoDono": "5511999999999",
  "API_URL": "",
  "API_KEY": "",
  "VideoMenuUrl": "https://link-do-seu-video.mp4",
  "VideoMenuAtivo": true
}
```

| Campo | Para que serve |
|-------|----------------|
| `prefix` | Prefixo dos comandos (o símbolo antes do comando, ex.: `¥menu`). |
| `NomeDoBot` | Nome da bot, que aparece nos menus e nos logs. |
| `NomeDoDono` | Nome do dono. |
| `NumeroDoDono` | Número do dono, com código do país, só números. **Troque pelo seu!** |
| `API_URL` | Endereço da sua API (veja [aqui](#-como-usar-a-api-do-configjson-nos-comandos)). |
| `API_KEY` | Chave da sua API. **Nunca publique essa chave.** |
| `VideoMenuUrl` | Link do vídeo que aparece nos menus. |
| `VideoMenuAtivo` | `true` mostra o vídeo nos menus, `false` desliga. |

✅ Você pode editar o `config.json` com a bot ligada: ele **recarrega em tempo real**.

---

## 🗂️ Como o menu dinâmico funciona

Essa é a parte mais legal da base. **Você não escreve o menu na mão.**

Os comandos ficam dentro de `plugins/`, separados por pasta. Cada pasta tem o seu menu:

| Pasta | Menu que mostra a lista | Quem pode usar os comandos |
|-------|-------------------------|----------------------------|
| `plugins/admin/` | `menuadmin` | Admins do grupo (e o dono) |
| `plugins/dono/` | `menudono` | Dono e subdonos |
| `plugins/cmds-aleatorios/` | `menucmd` | Todos |
| `plugins/downloads/` | `menudownloads` | Todos |
| `plugins/efeitos/` | `menuefeitos` | Todos |
| `plugins/midias/` | `menumidias` | Todos |
| `plugins/inteligencia-ia/` | `menuia` | Todos |
| `plugins/resenha/` | `menuresenha` | Todos (só com o modo resenha ligado no grupo) |
| `plugins/rpg/` | `menurpg` | Todos |
| `plugins/premium/` | `menupremium` | Usuários premium (e o dono) |

### Como a mágica acontece

O comando que você criar numa pasta **aparece sozinho no menu daquela pasta**.

> **Exemplo:** você criou um plugin dentro de `plugins/admin/` com `name: 'silenciar'`.
> Pronto: `silenciar` já aparece no **menu admin** automaticamente. 🎉

O que aparece no menu é exatamente o que você colocou no campo **`name`** do plugin. Os `aliases` (apelidos) funcionam como comando, mas **não aparecem** no menu, assim o menu fica limpo.

### Menu principal

O comando `menu` (pasta `cmds-aleatorios`) abre o **menu principal** com um botão de lista, de onde a pessoa escolhe qual menu quer ver (Admin, Dono, Downloads, Efeitos, IA, Mídias, Premium, Resenha, RPG...).

---

## 🙈 Ocultar e restaurar comandos do menu (`rmcmd` / `rncmd`)

Às vezes um comando existe e funciona, mas **não deveria aparecer no menu para todo mundo ver**. Para isso o dono tem dois comandos:

| Comando | O que faz |
|---------|-----------|
| `rmcmd <nome_do_comando>` | **Esconde** o comando do menu. Ele **continua funcionando normalmente**, só deixa de aparecer na lista. |
| `rncmd <nome_do_comando>` | **Traz de volta** o comando para o menu. |

**Exemplos:**

```
rmcmd play        ← some do menu, mas play continua funcionando
rncmd play        ← volta a aparecer no menu
```

- Só o **dono** pode usar.
- A lista de comandos ocultos fica salva em `arquivos/json/commandos_ocultos.json`.
- Apelidos: `rmcmd` = `hidecmd`, `ocultarcmd` | `rncmd` = `showcmd`, `restaurarcmd`, `unhidecmd`.

---

## 🧩 Como criar comandos (plugins)

Criar um comando é **criar um arquivo `.js` dentro da pasta certa**. Só isso.

### Passo a passo

1. Escolha a pasta (ex.: `plugins/cmds-aleatorios/`).
2. Crie um arquivo, por exemplo `oi.js`.
3. Cole o modelo abaixo e mude o que quiser.
4. Salve. A bot **recarrega sozinha**, sem reiniciar.
5. Abra o menu daquela pasta: o comando já está lá. ✅

### Modelo básico

```js
export default {
    name: 'oi',                              // nome do comando (é isso que aparece no menu)
    description: 'Responde com um oi',       // descrição (usada no comando info)
    category: 'cmds-aleatorios',             // nome da pasta onde o arquivo está
    aliases: ['ola', 'hello'],               // apelidos (opcional)

    async execute({ reply, reagir, pushname, prefix }) {
        await reagir('👋');
        reply(`Oi, ${pushname}! Use ${prefix}menu para ver meus comandos.`);
    }
};
```

> ⚠️ `name` e `execute` são **obrigatórios**. Sem eles, o plugin é ignorado e a bot avisa no console.
> ℹ️ A pasta onde o arquivo está é que define a categoria e as permissões, então coloque o arquivo na pasta correta.

### Criando um comando em cada pasta

Muda só **a pasta** (e o campo `category`, que deve ter o nome dela). O resto é igual.

#### 🛡️ `plugins/admin/` — só admins de grupo (funciona só em grupo)
```js
export default {
    name: 'silenciar',
    description: 'Exemplo de comando de admin',
    category: 'admin',
    needBotAdmin: true,   // opcional: exige que a bot seja admin do grupo
    async execute({ reply, groupName }) {
        reply(`Comando de admin executado no grupo ${groupName}!`);
    }
};
```

#### 👑 `plugins/dono/` — só o dono e subdonos
```js
export default {
    name: 'meucomandodono',
    description: 'Exemplo de comando do dono',
    category: 'dono',
    async execute({ reply }) {
        reply('👑 Só o dono vê isso!');
    }
};
```
> Quer que seja só para o **dono original** (nem subdono)? Adicione `originalOwnerOnly: true,` no plugin.

#### 🎐 `plugins/cmds-aleatorios/` — liberado para todos
```js
export default {
    name: 'dado',
    description: 'Joga um dado',
    category: 'cmds-aleatorios',
    async execute({ reply }) {
        reply(`🎲 Caiu: ${Math.floor(Math.random() * 6) + 1}`);
    }
};
```

#### ⬇️ `plugins/downloads/`, 🎨 `plugins/efeitos/`, 🎬 `plugins/midias/`, 🤖 `plugins/inteligencia-ia/`, ⚔️ `plugins/rpg/`
Mesmo modelo básico. Mude apenas `category` para o nome da pasta (`downloads`, `efeitos`, `midias`, `inteligencia-ia`, `rpg`).

#### 🎮 `plugins/resenha/` — só funciona se o admin ligar o modo resenha no grupo (`¥resenha`)
```js
export default {
    name: 'brincadeira',
    description: 'Exemplo de comando de resenha',
    category: 'resenha',
    async execute({ reply, sender }) {
        reply(`🎮 Bora brincar @${sender.split('@')[0]}!`);
    }
};
```

#### 💎 `plugins/premium/` — só usuários premium (e o dono)
```js
export default {
    name: 'vipcmd',
    description: 'Exemplo de comando premium',
    category: 'premium',
    async execute({ reply }) {
        reply('✨ Comando premium executado!');
    }
};
```
> Para dar premium a alguém, o dono usa o comando `¥premium`.

> 📝 As pastas `downloads`, `efeitos`, `midias`, `inteligencia-ia` e `rpg` podem ter um arquivo chamado `#nadapraver`. Ele só serve para a pasta não ficar vazia. Pode apagar quando colocar seus comandos.

### Opções extras do plugin

| Opção | O que faz |
|-------|-----------|
| `aliases: ['a', 'b']` | Apelidos do comando (não aparecem no menu). |
| `needBotAdmin: true` | A bot precisa ser admin do grupo para o comando rodar. |
| `originalOwnerOnly: true` | Só o dono original (do `config.json`) pode usar. |

### O que você recebe dentro do `execute`

Dentro de `async execute({ ... })` você escolhe só o que precisa:

| Variável | O que é |
|----------|---------|
| `reply(texto)` | Responde a mensagem. |
| `reagir('😀')` | Reage com emoji na mensagem. |
| `columbina` | A conexão da bot (para `sendMessage` e funções avançadas). |
| `from` | ID do chat (grupo ou privado). |
| `info` | A mensagem completa recebida. |
| `args` | Lista de palavras depois do comando. |
| `q` | Todo o texto depois do comando (em uma frase só). |
| `qOriginal` | Igual ao `q`, mas sem mexer em maiúsculas/minúsculas. |
| `command` | O comando que foi digitado. |
| `prefix` | O prefixo atual (do grupo, se tiver um próprio). |
| `sender` | ID de quem mandou. |
| `pushname` | Nome de quem mandou. |
| `isGroup` | `true` se for em grupo. |
| `isDono` / `isOriginalDono` | `true` se for dono (ou dono original). |
| `isAdm` / `isBotAdm` | `true` se quem mandou é admin / se a bot é admin. |
| `groupName`, `groupDesc`, `groupMembers`, `groupAdmins` | Dados do grupo. |
| `isQuotedImage`, `isQuotedVideo`, `isQuotedSticker`, `isQuotedAudio`, `isQuotedDocument` | `true` se a mensagem marcada for desse tipo. |
| `getFileBuffer`, `fetchJson`, `getRandom`, `sleep` | Ferramentas prontas (baixar mídia, buscar JSON, sortear, esperar). |
| `AudioMisheru(caminho)` | Envia um áudio. |
| `commandManager` | Gerenciador de comandos da bot. |
| `config` | Todo o conteúdo do `config.json`. |
| `API_URL`, `API_KEY` | A URL e a chave da API do `config.json`. |
| `botNumber`, `donoJid` | Número da bot e do dono. |

---

## 🔑 Como usar a API do `config.json` nos comandos

Você **não precisa** escrever a URL e a chave da sua API dentro de cada plugin. Coloque **uma vez** no `config.json`:

```json
{
  "API_URL": "https://minha-api.com",
  "API_KEY": "minha-chave-secreta"
}
```

E, dentro do plugin, é só **puxar** `API_URL` e `API_KEY` no `execute`:

```js
import axios from 'axios';

export default {
    name: 'exemploapi',
    description: 'Exemplo de comando que usa a API do config.json',
    category: 'downloads',

    async execute({ q, reply, reagir, prefix, API_URL, API_KEY }) {
        if (!API_URL || !API_KEY) {
            return reply('❌ Configure API_URL e API_KEY no database/config.json');
        }
        if (!q) return reply(`❌ Use: ${prefix}exemploapi <texto>`);

        await reagir('⏳');
        try {
            const { data } = await axios.get(`${API_URL}/rota`, {
                params: { texto: q, apikey: API_KEY }
            });
            await reagir('✅');
            reply(JSON.stringify(data, null, 2));
        } catch (e) {
            await reagir('❌');
            reply(`❌ Erro na API: ${e.message}`);
        }
    }
};
```

Também dá para pegar pelo objeto `config`: `config.API_URL` e `config.API_KEY`.

**Vantagens:**
- Trocou de API ou de chave? Muda **só no `config.json`**, e todos os comandos já usam a nova.
- O `config.json` recarrega em tempo real, **sem reiniciar** a bot.
- Se for compartilhar o seu plugin, a sua chave não vai junto. 🔒

---

## 📁 Criando uma pasta (categoria) nova

Quer um menu totalmente novo (ex.: pasta `jogos`)? São 3 passos:

1. **Crie a pasta:** `plugins/jogos/`
2. **Registre o nome da pasta** na lista `this.categories` do arquivo `comandos.js`:
   ```js
   this.categories = ['admin', 'dono', 'cmds-aleatorios', 'resenha', 'downloads', 'efeitos', 'midias', 'inteligencia-ia', 'rpg', 'premium', 'menu', 'jogos'];
   ```
3. **Crie o menu dela:** copie um arquivo de `plugins/menu/` (ex.: `menuefeitos.js`) para `plugins/menu/menujogos.js` e troque o nome da pasta nas linhas `getCommandsByFolder('...')`, o `name` e o título.

Pronto: tudo o que for colocado em `plugins/jogos/` aparece sozinho em `¥menujogos`.

> 💡 Se quiser que o `rmcmd` também enxergue a pasta nova, adicione o nome dela na lista `categorias` do arquivo `plugins/dono/rmcmd.js`.

---

## ⚡ Eventos (pasta `eventos/`)

Alguns recursos não são comandos: eles **observam as mensagens** (ex.: antilink, contador de mensagens do rank). Esses ficam em `eventos/` e também recarregam sozinhos.

Modelo de um evento:

```js
export default {
    name: 'meu-evento',
    event: 'message',
    async execute(ctx) {
        // ctx tem: columbina, info, from, isGroup, isDono, config, getGroupMetadata
        // retorne true para parar o processamento dessa mensagem
        return false;
    }
};
```

Eventos que já vêm prontos: `antilink.js`, `antipayment.js` e `rankmsg-counter.js`.

---

## ✨ O que a bot já tem

### 🛡️ Administração (`plugins/admin/`)
- **Antilink** em 3 modos: `antilinkgp` (bloqueia link de grupo/canal do WhatsApp), `antilinklite` (bloqueia links, mas deixa passar redes sociais como YouTube, TikTok, Instagram, etc.) e `antilinkhard` (bloqueia qualquer link). O dono da bot, a própria bot e os admins não são punidos.
- **Antipayment:** bloqueia solicitações de pagamento no grupo.
- **Boas-vindas e despedida com foto** (`bemvindo`), com legenda personalizável por grupo (`legendabv` e `legendasaiu`).
- **Rank de mensagens** (`rankmsg`): conta mensagens do grupo e dá patentes, com avisos de promoção em cartões.
- `ban`, `promover`, `rebaixar`, `apagar`, `marcar` (marca todos), `grupo` (abre/fecha) e `resenha` (liga o modo resenha).

### 👑 Dono (`plugins/dono/`)
- **Subdonos:** `addsubdono`, `rmdono`, `listarsubdonos`. Só o dono original gerencia.
- **Premium:** `premium` (adicionar/remover usuários premium).
- **Menu:** `rmcmd` / `rncmd` (ocultar/restaurar comando), `fotomenu` (troca a foto do menu), `videomenu` (liga/desliga o vídeo dos menus).
- **Prefixo:** `setprefix` (global) e `setprefixgp` (só para um grupo).
- **Transmissão:** `fazertm` (agenda transmissão), `addtm` (adiciona grupo/número na lista).
- **Controle:** `boton` / `botoff` (liga/desliga a bot para todos), `sair` (sai de um grupo), `listgp` (lista os grupos), `limparqr` (limpa temporários da sessão), `getquoted`.
- **Eval:** o dono pode executar código direto no WhatsApp começando a mensagem com `>` ou `(>`.

### 🎐 Livres (`plugins/cmds-aleatorios/`)
- `menu`, `ping` (cartão com status, latência, RAM e uptime), `info` (detalhes de um comando)
- `sticker`, `toimg`, `togif`, `gerarlink` (sobe mídia e devolve link)
- 🔊 **`stickeraudio`: figurinha com áudio** ([veja abaixo](#-figurinha-com-áudio))

### ⬇️ Downloads (`plugins/downloads/`)
- `play` (áudio do YouTube por nome ou link) e `playvid` (vídeo do YouTube).

### 🎮 Resenha, ⚔️ RPG e 💎 Premium
- Resenha: `brinks` (exemplo), `pau`, `rankpau`
- RPG: `rank` (ranking de mensagens do grupo) e `perfilrank` (seu perfil de patente)
- Premium: `batche` (exemplo de comando premium)

### 🧠 Recursos do sistema
- 🔄 **Plugins e config recarregam em tempo real** (monitorados automaticamente).
- 🔌 **Reconexão automática** com espera progressiva (até 60 segundos), sem derrubar o processo.
- 🧹 **Limpeza automática à meia-noite** dos arquivos temporários (sem apagar a sua sessão).
- 🏷️ **Prefixo próprio por grupo.**
- 🎬 **Menus com vídeo** (ligue/desligue com `videomenu`).
- 📛 **Mensagem de comando inexistente** com áudio e imagem.
- 🛡️ **Dono e subdonos**: permissões separadas.

---

## 🔊 Figurinha com áudio

A bot tem um comando que cria **figurinhas com som**: `¥stickeraudio`

Apelidos: `figsom`, `figaudio`, `figuraudio`, `audiofig`

### Jeito 1: a partir de um vídeo com som 🎬
1. Envie (ou marque) um **vídeo com som de até 10 segundos**.
2. Use `¥figsom`.
3. A bot cria a figurinha com a imagem e o som do vídeo.

### Jeito 2: foto + áudio 🖼️
1. Envie (ou marque) uma **foto** e use `¥figsom`.
2. Depois **mande um áudio** (até 30 segundos).
3. A bot junta a foto com o áudio e cria a figurinha.

Cada pessoa tem o seu pedido separado: ninguém atrapalha o pedido de outra pessoa.
Para cancelar um pedido aberto: `¥figsom cancelar`.

> ⚠️ Precisa do `ffmpeg` instalado (`pkg install ffmpeg` no Termux).

---

## 🗃️ Estrutura de pastas

```
HIYUKI-SUPREME/
├── index.js              ← cérebro da bot (recebe as mensagens e executa os comandos)
├── conexao.js            ← conexão com o WhatsApp e reconexão
├── comandos.js           ← carrega os plugins (e a lista de pastas/categorias)
├── start.sh              ← liga a bot (sh start.sh)
├── package.json
├── database/
│   ├── config.json       ← CONFIGURAÇÕES (prefixo, dono, API...)
│   ├── Hiyuki-QR/        ← sessão do WhatsApp (não compartilhe!)
│   ├── subdonos.json     ← lista de subdonos
│   └── ...
├── plugins/              ← OS COMANDOS (uma pasta por menu)
│   ├── admin/
│   ├── dono/
│   ├── cmds-aleatorios/
│   ├── downloads/
│   ├── efeitos/
│   ├── midias/
│   ├── inteligencia-ia/
│   ├── resenha/
│   ├── rpg/
│   ├── premium/
│   └── menu/             ← os menus de cada pasta
├── eventos/              ← recursos automáticos (antilink, antipayment, rank)
├── arquivos/
│   ├── audio/  imagem/  fonts/
│   ├── js/               ← funções internas (menuSystem, startup-menu...)
│   └── json/             ← listas (antilink, premium, comandos ocultos...)
└── temp/                 ← arquivos temporários
```

---

## 🩺 Problemas comuns

| Problema | O que fazer |
|----------|-------------|
| `node: command not found` | Instale com `pkg install nodejs-lts -y`. |
| Erro no `npm install` | Confirme que está na **home** do Termux (`cd ~/HIYUKI-SUPREME`), com internet estável, e rode de novo. |
| Figurinha não funciona | Instale o ffmpeg: `pkg install ffmpeg -y`. |
| Meu comando não aparece no menu | Veja se o arquivo está na pasta certa, tem `name` e `execute`, e se não foi ocultado com `rmcmd` (use `rncmd` para trazer de volta). |
| A bot não responde ao comando | Confira o prefixo no `config.json` e se o seu número está em `NumeroDoDono` (para comandos do dono). |
| Bot desconectada / sessão inválida | Rode `sh start.sh`, escolha a opção **3** (apagar sessão) e conecte de novo com a opção **1**. |
| Erro em um plugin | O console mostra o erro completo e o nome do arquivo. Corrija o arquivo e salve: ele recarrega sozinho. |

> 🔒 **Nunca compartilhe** a pasta `database/Hiyuki-QR` (é a sessão da sua bot, quem tem ela controla o seu WhatsApp) nem a sua `API_KEY`.

---

## 💖 Créditos e suporte

> Esta base foi criada totalmente do zero, com muito carinho. Peço apenas que **mantenham os créditos** do criador da base na sua bot.

| | |
|---|---|
| 👨‍💻 **Desenvolvedor e criador do projeto** | **MisheruModz</>** |
| 📞 **Telefone** | +55 12 98804-7370 |
| 📢 **Canal** | [WhatsApp: clique aqui](https://whatsapp.com/channel/0029Vb5z4jOG3R3cKpOENd0D) |

### 🚫 Sobre suporte
**Não dou suporte para esta base.** Leia o README com atenção e tente resolver por conta própria.

Faça bom proveito da base 😉🌸

---

<div align="center">

**HIYUKI SUPREME V2** · feita por **MisheruModz</>**

</div>
