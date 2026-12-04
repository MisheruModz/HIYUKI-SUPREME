import { getRankStatus, setRankEnabled } from '../../arquivos/js/rankSystem.js';
export default {
  name: 'rankmsg', description: 'Ativa ou desativa contagem de mensagens e patentes neste grupo', category: 'admin', aliases: ['rankmensagens'],
  async execute({ from, args, reply, isGroup, isAdm, isDono, prefix }) {
    if (!isGroup) return reply('Este comando só funciona em grupos.');
    if (!isAdm && !isDono) return reply('Apenas administradores podem alterar o rank de mensagens.');
    const action = String(args[0] || '').toLowerCase();
    if (['on','ativar','ligar','1'].includes(action)) {
      if (getRankStatus(from)) return reply('O rank de mensagens já está ativado neste grupo.');
      setRankEnabled(from, true);
      return reply('Rank de mensagens ativado neste grupo. A contagem começa a partir de agora. Use rank para ver o placar e perfilrank para seu perfil.');
    }
    if (['off','desativar','desligar','0'].includes(action)) {
      if (!getRankStatus(from)) return reply('O rank de mensagens já está desativado neste grupo.');
      setRankEnabled(from, false);
      return reply('Rank de mensagens desativado neste grupo. Os dados já registrados foram mantidos.');
    }
    return reply(`Uso: ${prefix}rankmsg on ou ${prefix}rankmsg off\nStatus: ${getRankStatus(from) ? 'ativado' : 'desativado'}`);
  }
};
