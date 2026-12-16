import { Client, TextChannel, EmbedBuilder } from 'discord.js';
import { TOURNAMENT_CONFIG } from '../config/constants.js';

export class LoggerService {
  private static client: Client;

  public static init(client: Client) {
    this.client = client;
    this.info('LoggerService initialisé avec succès.', 'SYSTEM');
  }

  public static info(message: string, context?: string) {
    const prefix = context ? `[${context}]` : '[INFO]';
    console.log(`\x1b[36m${new Date().toISOString()} ${prefix} ${message}\x1b[0m`);
  }

  public static warn(message: string, context?: string) {
    const prefix = context ? `[${context}]` : '[WARN]';
    console.warn(`\x1b[33m${new Date().toISOString()} ${prefix} ${message}\x1b[0m`);
  }

  public static error(message: string, error?: unknown, context?: string) {
    const prefix = context ? `[${context}]` : '[ERROR]';
    console.error(`\x1b[31m${new Date().toISOString()} ${prefix} ${message}\x1b[0m`, error || '');
  }

  public static async logToDiscord(
    title: string, 
    description: string, 
    color: number = TOURNAMENT_CONFIG.COLORS.PRIMARY,
    fields?: { name: string; value: string; inline?: boolean }[]
  ) {
    if (!this.client) return;

    const channelId = TOURNAMENT_CONFIG.CHANNELS.LOGS_INSCRIPTIONS;
    if (!channelId) return;

    try {
      const channel = await this.client.channels.fetch(channelId);
      if (channel && channel instanceof TextChannel) {
        const embed = new EmbedBuilder()
          .setTitle(title)
          .setDescription(description)
          .setColor(color)
          .setTimestamp();

        if (fields && fields.length > 0) {
          embed.addFields(fields);
        }

        await channel.send({ embeds: [embed] });
      }
    } catch (err) {
      this.error('Impossible d\'envoyer le log Discord', err, 'LoggerService');
    }
  }
}