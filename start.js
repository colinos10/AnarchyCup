// =====================================================================
// 🚀 Lanceur pour l'hébergement (ecloudserv / Pterodactyl)
// Réglage du conteneur : « Main file » = start.js
//
// Le conteneur installe les dépendances (npm install), puis lance ce fichier.
// Ici on : 1) compile le bot et construit le site, 2) met la base à jour, 3) démarre le bot.
// Sur ton PC, continue d'utiliser « npm run dev ».
// =====================================================================
// Sur ecloudserv, les variables du panel sont écrites dans le fichier .env : on le lit d'abord
import 'dotenv/config';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const node = process.execPath;

function step(label, args) {
  console.log(`\n▶ ${label}`);
  execFileSync(node, args, { cwd: root, stdio: 'inherit', env: process.env });
}

try {
  // 1. Compilation src/ → dist/
  const tsc = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc');
  if (!existsSync(tsc)) {
    throw new Error('TypeScript introuvable : les dépendances ne sont pas installées (npm install).');
  }
  step('Compilation du bot (tsc)…', [tsc, '-p', 'tsconfig.json']);

  // 1 bis. Construction du site de la ligue (web/ → web/dist)
  const vite = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  if (existsSync(vite)) {
    step('Construction du site (vite)…', [vite, 'build', '--config', 'web/vite.config.ts', '--outDir', path.join(root, 'web', 'dist'), '--emptyOutDir', '--logLevel', 'warn']);
    const builtIndex = path.join(root, 'web', 'dist', 'index.html');
    console.log(existsSync(builtIndex) ? `✅ Site construit : ${builtIndex}` : `❌ Le site n'a pas été construit (${builtIndex} absent).`);
  } else {
    console.log('⚠️ Vite introuvable dans node_modules : le site ne sera pas construit (npm install incomplet ?).');
  }

  // 2. Mise à jour de la base (crée les nouvelles tables si besoin)
  if (process.env.DATABASE_URL) {
    step('Mise à jour de la base de données…', ['dist/db/migrate.js']);
  } else {
    console.log('\n⚠️ DATABASE_URL absent : base de la ligue désactivée, le bot utilise les fichiers JSON.');
  }
} catch (err) {
  console.error(`\n❌ Démarrage interrompu : ${err.message}`);
  process.exit(1);
}

// 3. Lancement du bot dans un processus Node propre
console.log('\n▶ Démarrage du bot…\n');
const bot = spawn(node, ['dist/index.js'], { cwd: root, stdio: 'inherit', env: process.env });

// Ctrl+C / arrêt du conteneur : on prévient le bot pour qu'il sauvegarde avant de quitter
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => bot.kill(signal));
}
bot.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
