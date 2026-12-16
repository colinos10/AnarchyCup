import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';

export class PaladinsCatService {
  /**
   * Extrait l'ID du match depuis une chaîne brute ou une URL
   * Exemples supportés :
   * - "1282355951"
   * - "https://paladinscat.com/matches/1282355951"
   * - "https://paladins.guru/match/1282355951"
   */
  static extractMatchId(input: string | number): string | null {
    const raw = String(input).trim();
    const match = raw.match(/\b(\d{8,12})\b/);
    return match ? match[1] : null;
  }

  /**
   * Construit la vue interactive avec Embed et Boutons
   */
  static buildMatchEmbed(matchId: string) {
    const catUrl = `https://paladinscat.com/matches/${matchId}`;
    const guruUrl = `https://paladins.guru/match/${matchId}`;

    const embed = new EmbedBuilder()
      .setTitle(`📊 Rapport de Match Paladins : #${matchId}`)
      .setColor(0x5865F2)
      .setDescription(
        `Retrouvez l'intégralité des statistiques de la partie (Dégâts, KDA, Soins, Talents et Builds) en direct sur les trackers :`
      )
      .addFields(
        {
          name: '🐱 PaladinsCat',
          value: `[Consulter la feuille de match](${catUrl})`,
          inline: true,
        },
        {
          name: '🔮 Paladins Guru',
          value: `[Consulter sur Paladins Guru](${guruUrl})`,
          inline: true,
        }
      )
      .setFooter({ text: 'Paladins Match Tracker • Cliquez sur les boutons pour ouvrir' })
      .setTimestamp();

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setLabel('Ouvrir sur PaladinsCat')
        .setStyle(ButtonStyle.Link)
        .setURL(catUrl)
        .setEmoji('🐱'),
      new ButtonBuilder()
        .setLabel('Ouvrir sur Paladins Guru')
        .setStyle(ButtonStyle.Link)
        .setURL(guruUrl)
        .setEmoji('🔮')
    );

    return { embed, row };
  }
}