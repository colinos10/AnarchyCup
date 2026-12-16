import { Client, REST, Routes } from 'discord.js';

export async function onReady(client: Client, commandsData: any[]) {
  console.log(`🤖 Bot prêt sous ${client.user?.tag} !`);

  const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN!);
  try {
    await rest.put(
      Routes.applicationGuildCommands(client.user!.id, process.env.GUILD_ID!),
      { body: commandsData }
    );
    console.log('✅ Slash Commands enregistrées.');
  } catch (error) {
    console.error('Erreur déploiement:', error);
  }
}