import { getRankLeaderboard, getRankStatus } from '../../arquivos/js/rankSystem.js';
import { renderLeaderboard } from '../../arquivos/js/RankCards.js';
export default {
  name: 'rank', description: 'Mostra o ranking de mensagens do grupo', category: 'rpg', aliases: ['rankmsglist'],
  async execute({ columbina, from, info, args, reply, isGroup, groupName, groupMembers, sender, pushname }) {
    if (!isGroup) return reply('Este comando só pode ser usado em um grupo.');
    if (!getRankStatus(from)) return reply('O ranking está desativado. Um administrador pode ativá-lo com rankmsg on.');
    const users = getRankLeaderboard(from);
    if (!users.length) return reply('Ainda não há mensagens contabilizadas.');
    const parsed = Number.parseInt(args?.[0],10);
    const page = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
    const pageSize=8, pages=Math.ceil(users.length/pageSize);
    if(page>pages) return reply(`Essa página não existe. O ranking tem ${pages} página(s). Use rank ${pages}.`);
    const image=await renderLeaderboard({socket:columbina,groupName,groupJid:from,requester:{jid:sender,alts:[info?.key?.participant,info?.key?.participantAlt],name:pushname},rows:users,page,pageSize,totalMembers:groupMembers?.length||0});
    await columbina.sendMessage(from,{image,caption:`🏆 Ranking de mensagens • página ${page}/${pages}\n${page<pages?`Para ver a próxima: rank ${page+1}`:'Fim do ranking.'}`},{quoted:info});
  }
};
