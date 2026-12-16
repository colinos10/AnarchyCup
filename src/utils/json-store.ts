import fs from 'fs';
import path from 'path';

// ==========================================
// 💾 Écriture / lecture JSON sans risque de corruption
// ==========================================
// Écriture : on écrit d'abord dans un fichier temporaire, puis on le renomme.
// Le renommage est instantané : si le bot plante, l'ancien fichier reste intact.
// Une copie .bak de la version précédente est gardée en secours.

function sleepSync(ms: number) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

export function writeJsonAtomic(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const json = JSON.stringify(data, null, 2);
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, json, 'utf-8');

  // Sauvegarde de la version précédente (seulement si elle est valide)
  if (fs.existsSync(filePath)) {
    try {
      JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      fs.copyFileSync(filePath, `${filePath}.bak`);
    } catch {
      /* ancienne version illisible : on ne l'utilise pas comme sauvegarde */
    }
  }

  // Sous Windows, un antivirus ou OneDrive peut verrouiller le fichier quelques ms : on réessaie
  for (let attempt = 1; ; attempt++) {
    try {
      fs.renameSync(tmpPath, filePath);
      return;
    } catch (err: any) {
      if (attempt >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(err?.code)) {
        try { fs.unlinkSync(tmpPath); } catch { /* rien */ }
        throw err;
      }
      sleepSync(50 * attempt);
    }
  }
}

/**
 * Lit un fichier JSON. S'il est corrompu, essaie la copie .bak.
 * Si les deux sont illisibles, le fichier corrompu est mis de côté (jamais écrasé)
 * et `fallback` est renvoyé.
 */
export function readJsonSafe<T>(filePath: string, fallback: T, label = path.basename(filePath)): T {
  if (!fs.existsSync(filePath)) return fallback;

  try {
    const raw = fs.readFileSync(filePath, 'utf-8').trim();
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch (err) {
    console.error(`[JSON] ${label} est illisible :`, (err as Error).message);
  }

  const bakPath = `${filePath}.bak`;
  let restored: T | undefined;
  if (fs.existsSync(bakPath)) {
    try {
      restored = JSON.parse(fs.readFileSync(bakPath, 'utf-8')) as T;
      console.warn(`[JSON] ${label} restauré depuis la sauvegarde ${path.basename(bakPath)}`);
    } catch {
      console.error(`[JSON] La sauvegarde ${path.basename(bakPath)} est aussi illisible.`);
    }
  }

  // On garde une copie du fichier abîmé pour pouvoir le récupérer à la main
  const asidePath = `${filePath}.corrompu-${Date.now()}`;
  try {
    fs.renameSync(filePath, asidePath);
    console.warn(`[JSON] Fichier abîmé conservé sous ${path.basename(asidePath)}`);
  } catch { /* rien */ }

  if (restored !== undefined) {
    try { writeJsonAtomic(filePath, restored); } catch { /* rien */ }
    return restored;
  }
  return fallback;
}

// ==========================================
// ⏱️ Sauvegardes regroupées + écriture finale à l'arrêt
// ==========================================
const pendingFlushers = new Set<() => void>();
let exitHandlersInstalled = false;

function installExitHandlers() {
  if (exitHandlersInstalled) return;
  exitHandlersInstalled = true;
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      // À l'arrêt (Ctrl+C, redémarrage de tsx), on écrit tout ce qui attend encore
      for (const flush of pendingFlushers) {
        try { flush(); } catch { /* rien */ }
      }
      process.exit(0);
    });
  }
}

/**
 * Crée une sauvegarde « au plus une fois toutes les `delayMs` » pour un état qui change souvent.
 * - `getData()` renvoie l'état à écrire, ou null pour supprimer le fichier.
 * - `saveSoon()` programme une écriture, `saveNow()` écrit tout de suite.
 */
export function createDebouncedSaver(filePath: string, getData: () => unknown | null, delayMs = 1000) {
  let timer: NodeJS.Timeout | null = null;

  const saveNow = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    try {
      const data = getData();
      if (data === null || data === undefined) {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      } else {
        writeJsonAtomic(filePath, data);
      }
    } catch (err) {
      console.warn(`[JSON] Sauvegarde de ${path.basename(filePath)} impossible :`, err);
    }
  };

  const saveSoon = () => {
    if (timer) return;
    timer = setTimeout(saveNow, delayMs);
  };

  const flushIfPending = () => {
    if (timer) saveNow();
  };

  pendingFlushers.add(flushIfPending);
  installExitHandlers();

  return { saveNow, saveSoon };
}
