import fs from 'fs';
import path from 'path';
import axios from 'axios';
import { LoggerService } from './logger.js';

const MAX_LOGO_BYTES = 5 * 1024 * 1024; // 5 Mo
const ALLOWED_TYPES: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif'
};

/**
 * Télécharge le logo d'une équipe dans public/logos.
 * - HTTPS uniquement, 5 Mo max, timeout 10 s
 * - l'extension vient du Content-Type réellement renvoyé (jamais de .html/.svg servi depuis ton domaine)
 * - le nom de fichier est dérivé du tag, nettoyé (pas de ../)
 */
export async function downloadTeamLogo(url: string, teamTag: string): Promise<string> {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') {
      throw new Error('Seules les URLs https sont acceptées');
    }

    const safeTag = teamTag.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!safeTag) throw new Error('Tag invalide pour le nom de fichier');

    const uploadDir = path.join(process.cwd(), 'public', 'logos');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    const response = await axios.get(parsed.toString(), {
      responseType: 'arraybuffer',
      timeout: 10_000,
      maxContentLength: MAX_LOGO_BYTES,
      maxBodyLength: MAX_LOGO_BYTES,
      maxRedirects: 3
    });

    const contentType = String(response.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const ext = ALLOWED_TYPES[contentType];
    if (!ext) {
      throw new Error(`Type de fichier refusé (${contentType || 'inconnu'})`);
    }

    const fileName = `${safeTag}${ext}`;
    const filePath = path.join(uploadDir, fileName);
    if (path.dirname(filePath) !== uploadDir) throw new Error('Chemin de fichier invalide');

    fs.writeFileSync(filePath, Buffer.from(response.data));

    LoggerService.info(`Logo sauvegardé localement : ${fileName}`, 'IMAGE_SERVICE');
    return `/logos/${fileName}`;
  } catch (error: any) {
    LoggerService.error(`Erreur téléchargement logo pour [${teamTag}]`, error.message, 'IMAGE_SERVICE');
    return url; // En cas de problème, fallback sur l'URL d'origine
  }
}
