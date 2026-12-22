import jsQR from 'jsqr';
import JSZip from 'jszip';

export interface ImportedQrFile {
  sourceType: 'image';
  sourceValue: string;
  label?: string;
  decodedText?: string;
}

const TEPEXIA_SHORT_URL_REGEX = /(?:^|\/\/)(?:www\.)?tepexia\.com\/r\/([a-zA-Z0-9_-]{3,20})(?:[/?#]|$)/i;

export function extractTepexiaId(value: string): string | undefined {
  const match = value.trim().match(TEPEXIA_SHORT_URL_REGEX);
  return match ? match[1].toUpperCase() : undefined;
}

function labelFromFilename(filename: string): string | undefined {
  const base = filename.split(/[/\\]/).pop() ?? filename;
  const stem = base.replace(/\.[a-z0-9]+$/i, '').trim();
  if (!stem) return undefined;
  return stem.slice(0, 32);
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(blob);
  });
}

export async function decodeQrFromDataUrl(dataUrl: string): Promise<string | undefined> {
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Cannot load QR image'));
      el.src = dataUrl;
    });

    const maxSide = 600;
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const w = Math.max(16, Math.round(img.width * scale));
    const h = Math.max(16, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    const result = jsQR(imgData.data, w, h, { inversionAttempts: 'attemptBoth' });
    return result?.data?.trim() || undefined;
  } catch {
    return undefined;
  }
}

export async function readImageFileAsQrItem(file: File): Promise<ImportedQrFile> {
  const dataUrl = await blobToDataUrl(file);
  const decodedText = await decodeQrFromDataUrl(dataUrl);
  const label = (decodedText ? extractTepexiaId(decodedText) : undefined) ?? labelFromFilename(file.name);
  return {
    sourceType: 'image',
    sourceValue: dataUrl,
    ...(label ? { label } : {}),
    ...(decodedText ? { decodedText } : {}),
  };
}

export async function extractQrItemsFromFiles(fileList: FileList | File[]): Promise<ImportedQrFile[]> {
  const files = Array.from(fileList);
  const results: ImportedQrFile[] = [];

  for (const file of files) {
    if (file.name.toLowerCase().endsWith('.zip') || file.type === 'application/zip') {
      const zip = await JSZip.loadAsync(file);
      const imageEntries = Object.values(zip.files)
        .filter((entry) => !entry.dir && /\.(png|jpe?g)$/i.test(entry.name))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

      for (const entry of imageEntries) {
        const mime = /\.png$/i.test(entry.name) ? 'image/png' : 'image/jpeg';
        const blob = await entry.async('blob');
        const typedBlob = new Blob([blob], { type: mime });
        const dataUrl = await blobToDataUrl(typedBlob);
        const decodedText = await decodeQrFromDataUrl(dataUrl);
        const label =
          (decodedText ? extractTepexiaId(decodedText) : undefined) ??
          labelFromFilename(entry.name);
        results.push({
          sourceType: 'image',
          sourceValue: dataUrl,
          ...(label ? { label } : {}),
          ...(decodedText ? { decodedText } : {}),
        });
      }
    } else if (/^image\/(png|jpeg|jpg)$/i.test(file.type) || /\.(png|jpe?g)$/i.test(file.name)) {
      results.push(await readImageFileAsQrItem(file));
    }
  }

  return results;
}

export async function readFileAsDataUrl(file: File): Promise<string> {
  return blobToDataUrl(file);
}
