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
import { CyanLog, RedLog } from './arquivos/js/logger.js';
import { convertWhatsAppUser } from './arquivos/js/userManager.js';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PREFIXOS_GRUPO_FILE = path.join(__dirname, 'arquivos', 'json', 'prefixos_grupo.json');
const RESENHA_ATIVA_FILE = path.join(__dirname, 'arquivos', 'json', 'resenha_ativa.json');

class NucleoDeCmds {
  constructor() {
    this.commands = new Map();
    this.categories = ['admin', 'dono', 'cmds-aleatorios', 'resenha', 'downloads', 'efeitos', 'midias', 'inteligencia-ia', 'rpg', 'premium', 'menu'];
    this.ResenhaAtiva = new Map();
    this.CarregarResenhaAtiva();
    this.UsuariosPremium = new Set();
    this.CarregarPremium();
    this.CarregarPrefixosGrupo();

    this.modulosCarregados = new Map();
  }

  CarregarPremium() {
    try {
      if (fs.existsSync('./arquivos/json/premium.json')) {
        const data = JSON.parse(fs.readFileSync('./arquivos/json/premium.json'));
        const users = data.users || [];
        this.UsuariosPremium.clear();
        for (const user of users) {
          if (user && user.endsWith('@s.whatsapp.net')) {
            this.UsuariosPremium.add(user);
          }
        }
        CyanLog(`🌸 Premium carregado: ${this.UsuariosPremium.size} usuarios`);
      } else {
        fs.writeFileSync('./arquivos/json/premium.json', JSON.stringify({ users: [] }, null, 2));
      }
    } catch (e) {
      RedLog('Erro ao carregar premium.json');
      this.UsuariosPremium = new Set();
    }
  }

  SalvarPremium() {
    try {
      const usersToSave = Array.from(this.UsuariosPremium);
      fs.writeFileSync('./arquivos/json/premium.json', JSON.stringify({ users: usersToSave }, null, 2));
      CyanLog(`💾 Premium salvo: ${usersToSave.length} usuarios`);
    } catch (e) {
      RedLog('Erro ao salvar premium.json');
    }
  }

  normalizar(userId) {
    if (!userId) return null;
    if (userId.endsWith('@s.whatsapp.net')) {
      return userId;
    }
    try {
      const convertido = convertWhatsAppUser(userId, 'jid');
      if (convertido && typeof convertido === 'string' && convertido.endsWith('@s.whatsapp.net')) {
        return convertido;
      }
    } catch(e) {}
    if (userId.endsWith('@lid')) {
      const numero = userId.replace('@lid', '');
      if (numero && /^[1-9]\d{6,14}$/.test(numero)) {
        return `${numero}@s.whatsapp.net`;
      }
    }
    if (!userId.includes('@')) {
      const digits = String(userId).replace(/\D/g, '');
      if (/^[1-9]\d{6,14}$/.test(digits)) return `${digits}@s.whatsapp.net`;
    }
    return null;
  }

  addPremium(userId) {
    if (!userId) return false;

    let normalizedJid = userId;
    if (!userId.includes('@s.whatsapp.net')) {
      normalizedJid = this.normalizar(userId);
      if (!normalizedJid) {
        RedLog(`Formato invalido para premium: ${userId}`);
        return false;
      }
    }

    if (!this.UsuariosPremium.has(normalizedJid)) {
      this.UsuariosPremium.add(normalizedJid);
      this.SalvarPremium();
      CyanLog(`✨ Usuario premium adicionado: ${normalizedJid}`);
      return true;
    }
    return false;
  }

  removePremium(userId) {
    if (!userId) return false;
    const normalizedJid = this.normalizar(userId);
    if (!normalizedJid) {
      return false;
    }
    if (this.UsuariosPremium.has(normalizedJid)) {
      this.UsuariosPremium.delete(normalizedJid);
      this.SalvarPremium();
      CyanLog(`🗑️ Usuario premium removido: ${normalizedJid}`);
      return true;
    }
    return false;
  }

  isPremium(userId, donoId) {
    if (!userId) return false;
    const normalizedUserId = this.normalizar(userId);
    if (!normalizedUserId) return false;
    let normalizedDonoId = donoId;
    if (donoId && !donoId.includes('@')) {
      normalizedDonoId = `${donoId}@s.whatsapp.net`;
    }
    if (normalizedUserId === normalizedDonoId) return true;
    return this.UsuariosPremium.has(normalizedUserId);
  }

  getPremiumUsers() {
    return Array.from(this.UsuariosPremium);
  }

  CarregarPrefixosGrupo() {
    try {
      if (fs.existsSync(PREFIXOS_GRUPO_FILE)) {
        const data = JSON.parse(fs.readFileSync(PREFIXOS_GRUPO_FILE, 'utf8'));
        // O formato esperado é um objeto { "groupJid": "prefix" }.
        // Arquivos legados [] não preservam propriedades não numéricas ao serializar.
        this.prefixosGrupo = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
        if (Array.isArray(data)) {
          fs.writeFileSync(PREFIXOS_GRUPO_FILE, '{}\n');
          CyanLog('⚠️ prefixos_grupo.json estava em formato de array; convertido para objeto vazio. Defina novamente os prefixos personalizados.');
        }
        CyanLog(`📋 Carregados ${Object.keys(this.prefixosGrupo).length} prefixos de grupos de ${PREFIXOS_GRUPO_FILE}`);
      } else {
        this.prefixosGrupo = {};
        fs.mkdirSync(path.dirname(PREFIXOS_GRUPO_FILE), { recursive: true });
        fs.writeFileSync(PREFIXOS_GRUPO_FILE, '{}\n');
        CyanLog(`📋 Arquivo de prefixos criado em ${PREFIXOS_GRUPO_FILE}`);
      }
    } catch (e) {
      RedLog('Erro ao carregar prefixos_grupo.json');
      this.prefixosGrupo = {};
    }
  }

  SalvarPrefixosGrupo(prefixos = this.prefixosGrupo) {
    try {
      fs.mkdirSync(path.dirname(PREFIXOS_GRUPO_FILE), { recursive: true });
      const tempFile = `${PREFIXOS_GRUPO_FILE}.tmp`;
      fs.writeFileSync(tempFile, `${JSON.stringify(prefixos, null, 2)}\n`);
      fs.renameSync(tempFile, PREFIXOS_GRUPO_FILE);
      const salvo = JSON.parse(fs.readFileSync(PREFIXOS_GRUPO_FILE, 'utf8'));
      if (JSON.stringify(salvo) !== JSON.stringify(prefixos)) {
        throw new Error('A verificação após a gravação não corresponde aos prefixos solicitados.');
      }
      return true;
    } catch (e) {
      RedLog(`Erro ao salvar prefixos_grupo.json: ${e?.stack || e}`);
      return false;
    }
  }

  ObterPrefixoGrupo(groupId) {
    return this.prefixosGrupo[groupId] || null;
  }

  DefinirPrefixoGrupo(groupId, prefixo) {
    if (!groupId || !prefixo || prefixo.length !== 1) {
      return false;
    }
    try {
      const atuais = fs.existsSync(PREFIXOS_GRUPO_FILE)
        ? JSON.parse(fs.readFileSync(PREFIXOS_GRUPO_FILE, 'utf8'))
        : {};
      if (!atuais || typeof atuais !== 'object' || Array.isArray(atuais)) {
        throw new Error('O arquivo não contém um objeto válido; gravação cancelada para preservar os dados.');
      }
      atuais[groupId] = prefixo;
      if (!this.SalvarPrefixosGrupo(atuais)) return false;
      this.prefixosGrupo = atuais;
      CyanLog(`💾 Prefixo ${JSON.stringify(prefixo)} salvo para ${groupId} em ${PREFIXOS_GRUPO_FILE}`);
      return true;
    } catch (e) {
      RedLog(`Não foi possível persistir o prefixo de ${groupId}: ${e?.stack || e}`);
      return false;
    }
  }

  RemoverPrefixoGrupo(groupId) {
    if (!groupId) return false;
    try {
      const atuais = fs.existsSync(PREFIXOS_GRUPO_FILE)
        ? JSON.parse(fs.readFileSync(PREFIXOS_GRUPO_FILE, 'utf8'))
        : {};
      if (!atuais || typeof atuais !== 'object' || Array.isArray(atuais)) {
        throw new Error('O arquivo não contém um objeto válido; remoção cancelada para preservar os dados.');
      }
      if (!Object.prototype.hasOwnProperty.call(atuais, groupId)) return false;
      delete atuais[groupId];
      if (!this.SalvarPrefixosGrupo(atuais)) return false;
      this.prefixosGrupo = atuais;
      CyanLog(`💾 Prefixo removido para ${groupId} em ${PREFIXOS_GRUPO_FILE}`);
      return true;
    } catch (e) {
      RedLog(`Não foi possível remover o prefixo de ${groupId}: ${e?.stack || e}`);
      return false;
    }
  }

  limparCacheModulo(filePath) {
    try {
      if (this.modulosCarregados.has(filePath)) {
        this.modulosCarregados.delete(filePath);
      }
      const cache = globalThis[Symbol.for('nodejs.util.require.cache')];
      if (cache) {
        const key = `file://${filePath}`;
        if (cache[key]) {
          delete cache[key];
          CyanLog(`🧹 Cache Node removido: ${path.basename(filePath)}`);
        }
      }
    } catch (e) {
    }
  }

  async carregarPlugins(forceReload = false) {
    CyanLog(`📂 Carregando plugins... ${forceReload ? '(FORÇADO)' : ''}`);
    
    if (forceReload) {
      CyanLog('🔄 Forçando recarregamento de todos os plugins...');
      this.commands.clear();
      this.modulosCarregados.clear();
    }
    
    let totalCarregado = 0;
    const pluginsCarregados = [];
    
    const carregarDaPasta = async (dir, category) => {
      if (!fs.existsSync(dir)) return;
      const files = fs.readdirSync(dir);
      for (const file of files) {
        const fullPath = path.join(dir, file);
        const stat = fs.statSync(fullPath);
        if (stat.isDirectory()) {
          await carregarDaPasta(fullPath, category);
        } else if (file.endsWith('.js')) {
          try {
            if (forceReload) {
              this.limparCacheModulo(fullPath);
            }

            const timestamp = Date.now();
            const fullPathUrl = `file://${fullPath}?t=${timestamp}`;
            
            const plugin = await import(fullPathUrl);
            const pluginData = plugin.default || plugin;
            
            if (pluginData.name && pluginData.execute) {
              if (this.commands.has(pluginData.name)) {
                this.commands.delete(pluginData.name);
              }
              
              if (pluginData.aliases && Array.isArray(pluginData.aliases)) {
                for (const alias of pluginData.aliases) {
                  if (this.commands.has(alias)) {
                    this.commands.delete(alias);
                  }
                }
              }
              
              this.commands.set(pluginData.name, {
                ...pluginData,
                category,
                file: fullPath
              });
              
              if (pluginData.aliases && Array.isArray(pluginData.aliases)) {
                for (const alias of pluginData.aliases) {
                  if (!this.commands.has(alias)) {
                    this.commands.set(alias, {
                      ...pluginData,
                      name: alias,
                      category,
                      file: fullPath,
                      isAlias: true,
                      originalName: pluginData.name
                    });
                  }
                }
              }
              
              this.modulosCarregados.set(fullPath, {
                timestamp,
                name: pluginData.name,
                category
              });
              
              CyanLog(`🌸 Comando ${forceReload ? 'recarregado' : 'carregado'}: ${pluginData.name} (${category})`);
              totalCarregado++;
              pluginsCarregados.push(pluginData.name);
            } else {
              RedLog(`❌ Plugin invalido: ${file} - faltando name ou execute`);
            }
          } catch (e) {
            console.error(`\n❌ Erro completo ao carregar plugin ${file}:\n${e?.stack || e}\n`);
          }
        }
      }
    };
    
    for (const category of this.categories) {
      const pluginDir = path.join(__dirname, 'plugins', category);
      await carregarDaPasta(pluginDir, category);
    }
    
    CyanLog(`🌸🎐 Total de comandos ${forceReload ? 'recarregados' : 'carregados'}: ${totalCarregado} ❄️🧊`);
    if (forceReload) {
      CyanLog(`📋 Comandos recarregados: ${pluginsCarregados.join(', ') || 'nenhum'}`);
    }
  }

  ResenhaAtiva(grupoId) {
    return this.ResenhaAtiva.get(grupoId) === true;
  }

  DefinirResenhaAtiva(grupoId, ativa) {
    if (typeof grupoId !== 'string' || !grupoId.endsWith('@g.us')) return false;

    const estavaAtiva = this.ResenhaAtiva.get(grupoId) === true;
    if (ativa === true) this.ResenhaAtiva.set(grupoId, true);
    else this.ResenhaAtiva.delete(grupoId);

    if (this.SalvarResenhaAtiva()) return true;

    if (estavaAtiva) this.ResenhaAtiva.set(grupoId, true);
    else this.ResenhaAtiva.delete(grupoId);
    return false;
  }

  CarregarResenhaAtiva() {
    try {
      fs.mkdirSync(path.dirname(RESENHA_ATIVA_FILE), { recursive: true });
      if (!fs.existsSync(RESENHA_ATIVA_FILE)) {
        fs.writeFileSync(RESENHA_ATIVA_FILE, '{}\n');
      }

      const dados = JSON.parse(fs.readFileSync(RESENHA_ATIVA_FILE, 'utf8'));
      if (!dados || typeof dados !== 'object' || Array.isArray(dados)) {
        throw new Error('O arquivo de modo resenha não contém um objeto JSON válido.');
      }

      this.ResenhaAtiva.clear();
      for (const [grupoId, ativa] of Object.entries(dados)) {
        if (grupoId.endsWith('@g.us') && ativa === true) {
          this.ResenhaAtiva.set(grupoId, true);
        }
      }
      CyanLog(`📋 Modo resenha restaurado em ${this.ResenhaAtiva.size} grupo(s)`);
    } catch (e) {
      this.ResenhaAtiva.clear();
      RedLog(`Erro ao carregar resenha_ativa.json: ${e?.message || e}`);
    }
  }

  SalvarResenhaAtiva() {
    const temporario = `${RESENHA_ATIVA_FILE}.tmp`;
    try {
      const dados = Object.fromEntries(
        [...this.ResenhaAtiva.entries()].filter(([grupoId, ativa]) =>
          typeof grupoId === 'string' && grupoId.endsWith('@g.us') && ativa === true
        )
      );
      fs.mkdirSync(path.dirname(RESENHA_ATIVA_FILE), { recursive: true });
      fs.writeFileSync(temporario, `${JSON.stringify(dados, null, 2)}\n`);
      fs.renameSync(temporario, RESENHA_ATIVA_FILE);

      const salvo = JSON.parse(fs.readFileSync(RESENHA_ATIVA_FILE, 'utf8'));
      if (JSON.stringify(salvo) !== JSON.stringify(dados)) {
        throw new Error('A verificação do arquivo salvo não corresponde aos dados atuais.');
      }
      return true;
    } catch (e) {
      RedLog(`Erro ao salvar resenha_ativa.json: ${e?.message || e}`);
      try {
        if (fs.existsSync(temporario)) fs.unlinkSync(temporario);
      } catch {}
      return false;
    }
  }

  ObterComando(cmd) {
    return this.commands.get(cmd);
  }

  ObterTodosComandos() {
    return Array.from(this.commands.values());
  }

  ObterComandosPorCategoria(category) {
    return this.ObterTodosComandos().filter(cmd => cmd.category === category && !cmd.isAlias);
  }
}

export default NucleoDeCmds;