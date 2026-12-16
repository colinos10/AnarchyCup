import { REST, Routes } from 'discord.js';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const clientId: string | undefined = process.env.DISCORD_CLIENT_ID || process.env.CLIENT_ID;
const guildId: string | undefined = process.env.DISCORD_GUILD_ID || process.env.GUILD_ID;
const token: string | undefined = process.env.DISCORD_TOKEN || process.env.BOT_TOKEN;

if (!token || !clientId) {
  console.error('❌ DISCORD_TOKEN ou DISCORD_CLIENT_ID manquant dans le .env');
  process.exit(1);
}

const validClientId: string = clientId;
const rest = new REST({ version: '10' }).setToken(token);

async function deploy() {
  try {
    const commandsPath = path.join(__dirname, 'commands');
    const commandFiles = fs.readdirSync(commandsPath).filter(file => file.endsWith('.ts') || file.endsWith('.js'));

    const commands = [];

    for (const file of commandFiles) {
      const filePath = path.join(commandsPath, file);
      const command = await import(pathToFileURL(filePath).href);
      if (command.data && typeof command.data.toJSON === 'function') {
        commands.push(command.data.toJSON());
      }
    }

    console.log(`📦 ${commands.length} commandes trouvées.`);
    console.log('🔄 Suppression des anciennes commandes globales...');
    
    // Purge les commandes globales qui causaient le doublon
    await rest.put(Routes.applicationCommands(validClientId), { body: [] });

    if (guildId) {
      console.log(`🚀 Déploiement sur la guilde : ${guildId}...`);
      await rest.put(Routes.applicationGuildCommands(validClientId, guildId), {
        body: commands,
      });
      console.log('✅ Déploiement réussi sur le serveur !');
    } else {
      console.log('🚀 Déploiement global...');
      await rest.put(Routes.applicationCommands(validClientId), {
        body: commands,
      });
      console.log('✅ Déploiement global réussi !');
    }
  } catch (error) {
    console.error('❌ Erreur lors du déploiement :', error);
  }
}

deploy();