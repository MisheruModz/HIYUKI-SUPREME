export default {
    name: 'resenha',
    description: 'Ativa ou desativa o modo resenha neste grupo',
    category: 'admin',
    aliases: ['modoresenha'],
    async execute({ from, args = [], reply, isGroup, isAdm, isDono, commandManager, prefix }) {
        if (!isGroup) {
            return reply('❌ Este comando só pode ser usado em grupos!');
        }
        if (!isAdm && !isDono) {
            return reply('❌ Apenas administradores do grupo podem usar este comando!');
        }
        if (!commandManager?.ResenhaAtiva || typeof commandManager.ResenhaAtiva.set !== 'function') {
            return reply('❌ Não consegui acessar a configuração do modo resenha.');
        }

        const acao = String(args[0] || '').toLowerCase();
        if (['on', '1', 'ativar'].includes(acao)) {
            if (!commandManager.DefinirResenhaAtiva?.(from, true)) {
                return reply('❌ Não consegui salvar o modo resenha. Confira se o bot pode gravar em arquivos/json.');
            }
            return reply('✅ Modo resenha ativado neste grupo! Os comandos da pasta resenha estão liberados.');
        }
        if (['off', '0', 'desativar'].includes(acao)) {
            if (!commandManager.DefinirResenhaAtiva?.(from, false)) {
                return reply('❌ Não consegui salvar a alteração do modo resenha. Confira se o bot pode gravar em arquivos/json.');
            }
            return reply('❌ Modo resenha desativado neste grupo.');
        }

        const status = commandManager.ResenhaAtiva.get(from) ? 'ATIVADO' : 'DESATIVADO';
        return reply(`📊 Modo resenha: ${status}\n\nUse:\n${prefix}resenha on - ativar\n${prefix}resenha off - desativar`);
    },
};