import type { PartnerLogo } from '../types';

/** Convertit un fichier image en PartnerLogo (compressé si volumineux tout en préservant la transparence). */
export async function fileToPartnerLogo(
  file: File,
  existingId?: string,
  existingName?: string
): Promise<PartnerLogo> {
  const cleanName = existingName || file.name.replace(/\.[^.]+$/, '') || 'Partenaire';
  const id = existingId || 'logo-' + Math.random().toString(36).substring(2, 11);

  if (file.size <= 500 * 1024) {
    const data = await readFileAsDataUrl(file);
    return {
      id,
      name: cleanName,
      type: file.type || 'image/png',
      data
    };
  }

  const targetMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
  const data = await resizeImage(file, 480, 240, targetMime, 0.85);
  return {
    id,
    name: cleanName,
    type: targetMime,
    data
  };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (evt) => resolve(evt.target?.result as string);
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
}

function resizeImage(
  file: File,
  maxWidth: number,
  maxHeight: number,
  mime: string,
  quality: number
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target?.result as string;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        if (width > maxWidth) {
          height *= maxWidth / width;
          width = maxWidth;
        }
        if (height > maxHeight) {
          width *= maxHeight / height;
          height = maxHeight;
        }

        canvas.width = Math.max(1, Math.round(width));
        canvas.height = Math.max(1, Math.round(height));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error("Impossible d'obtenir le contexte Canvas 2D"));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL(mime, quality));
      };
      img.onerror = (err) => reject(err);
    };
    reader.onerror = (err) => reject(err);
  });
}
