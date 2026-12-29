/** Réduit une capture d'écran dans le navigateur (1600 px max, JPEG) avant l'envoi. */
export async function compressImage(file: File, maxSize = 1600, quality = 0.85): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error(`« ${file.name} » n'est pas une image.`);
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', quality);
}
