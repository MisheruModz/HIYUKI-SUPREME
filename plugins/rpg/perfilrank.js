import { getRank, getRankPosition, getRankStatus, linkRankIds } from '../../arquivos/js/rankSystem.js';
import { renderRankProfile } from '../../arquivos/js/RankCards.js';
function digits(jid) { return String(jid||'').split('@')[0].split(':')[0].replace(/\D/g,''); }
export default {
  name: 'perfilrank', description: 'Mostra seu perfil de patente no grupo', category: 'rpg', aliases: ['meurank','rankperfil'],
  async execute({ columbina, from, info, args, reply, sender, pushname, isGroup, groupName, groupMembers }) {
    if (!isGroup) return reply('Este comando só pode ser usado em um grupo.');
    if (!getRankStatus(from)) return reply('O ranking está desativado. Um administrador pode ativá-lo com rankmsg on.');
    const mentioned=info?.message?.extendedTextMessage?.contextInfo?.mentionedJid||[];
    const selected=mentioned[0]||sender;
    const own=selected===sender;
    const member=groupMembers?.find(p=>[p.id,p.jid,p.lid,p.phoneNumber,p.participantAlt].includes(selected)||digits(p.id||p.jid)===digits(selected));
    linkRankIds(from,[selected,member?.id,member?.lid,member?.phoneNumber,member?.jid].filter(Boolean));
    const user=getRank(from,selected);
    const { position }=getRankPosition(from,selected);
    const name=own?pushname:(member?.notify||member?.name||user.name||'Usuário');
    const num=digits(user.id.endsWith('@s.whatsapp.net')?user.id:(member?.phoneNumber||selected));
    const now=new Date(), zone='America/Sao_Paulo';
    const dateParts={dia:now.toLocaleDateString('pt-BR',{day:'2-digit',timeZone:zone}),mes:now.toLocaleDateString('pt-BR',{month:'long',timeZone:zone}),ano:now.toLocaleDateString('pt-BR',{year:'numeric',timeZone:zone}),hora:now.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit',second:'2-digit',timeZone:zone})};
    const image=await renderRankProfile({socket:columbina,jid:user.id,position,name,number:num?`+${num}`:'Oculto',rank:user,groupName,groupJid:from,totalMembers:groupMembers?.length||0,dateParts});
    await columbina.sendMessage(from,{image,caption:`Perfil de patente de ${name}`},{quoted:info});
  }
};
