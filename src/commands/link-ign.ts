import { 
  SlashCommandBuilder, 
  ChatInputCommandInteraction, 
  EmbedBuilder 
} from 'discord.js';
import { playerService } from '../services/player.service.js';

export const data = new SlashCommandBuilder()
  .setName('link-ign')
  .setDescription('🎮 Associer votre pseudo Paladins en jeu (IGN) à votre compte Discord')
  .addStringOption(opt =>
    opt.setName('pseudo')
      .setDescription('Votre pseudo exact sur Paladins')
      .setRequired(true)
  )
  .addStringOption(opt =>
    opt.setName('plateforme')
      .setDescription('Votre plateforme de jeu principale')
      .setRequired(true)
      .addChoices(
        { name: '🖥️ PC (Steam / Epic Games)', value: 'PC' },
        { name: '🎮 PlayStation', value: 'PlayStation' },
        { name: '🟢 Xbox', value: 'Xbox' },
        { name: '🔴 Nintendo Switch', value: 'Nintendo Switch' }
      )
  )
  .addStringOption(opt =>
    opt.setName('role')
      .setDescription('Votre rôle de prédilection')
      .setRequired(false)
      .addChoices(
        { name: '🛡️ Tank / Frontline', value: 'Frontline' },
        { name: '💥 Dégâts / Damage', value: 'Damage' },
        { name: '🗡️ Flanc / Flank', value: 'Flank' },
        { name: '💚 Soutien / Support', value: 'Support' }
      )
  );

const PLATFORM_ICONS: Record<string, string> = {
  'PC': '🖥️',
  'PlayStation': '🎮',
  'Xbox': '🟢',
  'Nintendo Switch': '🔴'
};

const ROLE_ICONS: Record<string, string> = {
  'Frontline': '🛡️ Tank',
  'Damage': '💥 Dégâts',
  'Flank': '🗡️ Flanc',
  'Support': '💚 Soutien'
};

export async function execute(interaction: ChatInputCommandInteraction) {
  const ign = interaction.options.getString('pseudo', true).trim();
  const platform = interaction.options.getString('plateforme', true) as any;
  const mainRole = interaction.options.getString('role') as any;

  let profile;
  try {
    profile = await playerService.setPlayer({
    discordId: interaction.user.id,
    ign,
    platform,
    mainRole
  });
  } catch (err: any) {
    await interaction.reply({ content: `❌ Impossible d'enregistrer ton profil : ${err.message}`, ephemeral: true });
    return;
  }

  const embed = new EmbedBuilder()
    .setColor(0x00AAFF)
    .setTitle('✅ Profil Paladins Enregistré !')
    .setThumbnail(interaction.user.displayAvatarURL())
    .addFields(
      { name: '👤 Joueur Discord', value: `<@${interaction.user.id}>`, inline: true },
      { name: '🎯 Pseudo Paladins (IGN)', value: `\`${profile.ign}\``, inline: true },
      { name: '🕹️ Plateforme', value: `${PLATFORM_ICONS[profile.platform] || ''} ${profile.platform}`, inline: true }
    );

  if (profile.mainRole) {
    embed.addFields({
      name: '👑 Rôle Préféré',
      value: ROLE_ICONS[profile.mainRole] || profile.mainRole,
      inline: true
    });
  }

  embed.setFooter({ text: 'Ce pseudo sera utilisé pour la création des parties et les vérifications de roster.' });

  await interaction.reply({ embeds: [embed], ephemeral: true });
}