import type { QrSlot } from '../../shared/types';

/**
 * Scans card artwork on an offscreen canvas to locate the largest bright white
 * rectangular QR placeholder box (especially in the lower/right half of a review card).
 */
export async function autoDetectQrSlot(imageDataUrl: string): Promise<QrSlot | null> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to load card image'));
    el.src = imageDataUrl;
  });

  const maxSide = 320;
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const w = Math.max(32, Math.round(img.width * scale));
  const h = Math.max(32, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  // Build binary mask of near-white pixels (bright, low saturation)
  const whiteMask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const a = data[i * 4 + 3];
    if (a < 200) continue;
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const lum = (r + g + b) / 3;
    if (lum > 230 && maxC - minC < 25) {
      whiteMask[i] = 1;
    }
  }

  // Search lower half first (most review cards place the QR box in the bottom half)
  // Find dense square/rectangular white regions using row/col projection after border mask
  // Simple flood-free heuristic: find dark-bordered square windows using integral image
  const stride = w + 1;
  const integral = new Uint32Array(stride * (h + 1));
  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    for (let x = 0; x < w; x++) {
      rowSum += whiteMask[y * w + x];
      integral[(y + 1) * stride + (x + 1)] = integral[y * stride + (x + 1)] + rowSum;
    }
  }

  const rectSum = (x0: number, y0: number, x1: number, y1: number) =>
    integral[y1 * stride + x1] -
    integral[y0 * stride + x1] -
    integral[y1 * stride + x0] +
    integral[y0 * stride + x0];

  const isBorderDark = (x0: number, y0: number, x1: number, y1: number) => {
    // Check that outside ring around the candidate box has noticeable non-white border pixels
    let nonWhite = 0;
    let total = 0;
    const pad = 3;
    const checkPx = (px: number, py: number) => {
      if (px < 0 || py < 0 || px >= w || py >= h) return;
      total++;
      if (!whiteMask[py * w + px]) nonWhite++;
    };
    for (let x = x0; x <= x1; x += 3) {
      checkPx(x, y0 - pad);
      checkPx(x, y1 + pad);
    }
    for (let y = y0; y <= y1; y += 3) {
      checkPx(x0 - pad, y);
      checkPx(x1 + pad, y);
    }
    return total > 0 ? nonWhite / total : 0;
  };

  let bestScore = 0;
  let bestRect: { x: number; y: number; size: number } | null = null;

  const minBox = Math.round(Math.min(w, h) * 0.22);
  const maxBox = Math.round(Math.min(w, h) * 0.56);
  const stepBox = Math.max(4, Math.round(Math.min(w, h) * 0.03));
  const stepPos = Math.max(4, Math.round(Math.min(w, h) * 0.025));

  for (let size = minBox; size <= maxBox; size += stepBox) {
    for (let y = Math.round(h * 0.25); y + size <= h - 2; y += stepPos) {
      for (let x = 2; x + size <= w - 2; x += stepPos) {
        const area = size * size;
        const density = rectSum(x, y, x + size, y + size) / area;
        // Real QR boxes with a QR inside typically have 55–99% white pixels (empty box ~95%, filled QR ~55-75%)
        if (density < 0.52) continue;

        const borderRatio = isBorderDark(x, y, x + size, y + size);
        if (borderRatio < 0.45) continue;

        // Favor bottom-right quadrant subtly (matches Tepexia card layout) + solid border + good size
        const posBias = 0.85 + 0.2 * (x / w) + 0.15 * (y / h);
        const score = size * (0.4 + borderRatio) * posBias;
        if (score > bestScore) {
          bestScore = score;
          bestRect = { x, y, size };
        }
      }
    }
  }

  if (!bestRect) return null;

  const round4 = (n: number) => Math.round(n * 10000) / 10000;
  return {
    x: round4(bestRect.x / w),
    y: round4(bestRect.y / h),
    width: round4(bestRect.size / w),
    height: round4(bestRect.size / h),
    paddingPct: 6,
    cornerRadiusMm: 1.5,
  };
}
