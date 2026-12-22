import jsQR from 'jsqr';
import type { QrSlot } from '../../shared/types';

export interface DetectionResult {
  slot: QrSlot;
  method: 'qr-code' | 'white-frame';
}

function isNearWhite(r: number, g: number, b: number, a: number): boolean {
  if (a < 200) return false;
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const lum = (r + g + b) / 3;
  return lum > 228 && maxC - minC < 28;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

/**
 * Given a tight QR bounding box, tries to expand outward to the inner edge of a
 * thin dark/colored rounded frame border (like on the Tepexia 3-in-1 card).
 */
function snapToFrameBorder(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): { x0: number; y0: number; x1: number; y1: number; snappedToBorder: boolean } {
  const qrW = maxX - minX;
  const qrH = maxY - minY;
  const maxExpand = Math.max(6, Math.round(Math.max(qrW, qrH) * 0.24));

  const nonWhite = (x: number, y: number): boolean => {
    const idx = (y * w + x) * 4;
    return !isNearWhite(data[idx], data[idx + 1], data[idx + 2], data[idx + 3]);
  };

  // Sample middle 60% of each edge to avoid rounded corners
  const sx0 = clamp(Math.round(minX + qrW * 0.2), 0, w - 1);
  const sx1 = clamp(Math.round(maxX - qrW * 0.2), 0, w - 1);
  const sy0 = clamp(Math.round(minY + qrH * 0.2), 0, h - 1);
  const sy1 = clamp(Math.round(maxY - qrH * 0.2), 0, h - 1);

  const rowRatio = (y: number): number => {
    let dark = 0;
    let total = 0;
    for (let x = sx0; x <= sx1; x += 2) {
      total++;
      if (nonWhite(x, y)) dark++;
    }
    return total > 0 ? dark / total : 0;
  };

  const colRatio = (x: number): number => {
    let dark = 0;
    let total = 0;
    for (let y = sy0; y <= sy1; y += 2) {
      total++;
      if (nonWhite(x, y)) dark++;
    }
    return total > 0 ? dark / total : 0;
  };

  let top = -1;
  for (let d = 2; d <= maxExpand; d++) {
    const y = Math.floor(minY) - d;
    if (y < 0) break;
    if (rowRatio(y) >= 0.55) {
      top = y + 1;
      break;
    }
  }

  let bottom = -1;
  for (let d = 2; d <= maxExpand; d++) {
    const y = Math.ceil(maxY) + d;
    if (y >= h) break;
    if (rowRatio(y) >= 0.55) {
      bottom = y - 1;
      break;
    }
  }

  let left = -1;
  for (let d = 2; d <= maxExpand; d++) {
    const x = Math.floor(minX) - d;
    if (x < 0) break;
    if (colRatio(x) >= 0.55) {
      left = x + 1;
      break;
    }
  }

  let right = -1;
  for (let d = 2; d <= maxExpand; d++) {
    const x = Math.ceil(maxX) + d;
    if (x >= w) break;
    if (colRatio(x) >= 0.55) {
      right = x - 1;
      break;
    }
  }

  if (top >= 0 && bottom >= 0 && left >= 0 && right >= 0) {
    const fw = right - left;
    const fh = bottom - top;
    const ratio = fh > 0 ? fw / fh : 0;
    if (fw > qrW && fh > qrH && ratio >= 0.72 && ratio <= 1.38) {
      return { x0: left, y0: top, x1: right, y1: bottom, snappedToBorder: true };
    }
  }

  // Fallback quiet zone around the decoded QR corners (keeps old QR covered)
  const padX = qrW * 0.08;
  const padY = qrH * 0.08;
  return {
    x0: clamp(minX - padX, 0, w - 1),
    y0: clamp(minY - padY, 0, h - 1),
    x1: clamp(maxX + padX, 0, w - 1),
    y1: clamp(maxY + padY, 0, h - 1),
    snappedToBorder: false,
  };
}

/**
 * Pure RGBA pixel detector (used by both browser canvas and Node tests).
 * Tier 1: Exact QR-code detection via jsQR + snap to surrounding white border frame.
 * Tier 2: Strict empty white bordered square detection for blank card templates.
 */
export function detectQrSlotFromRgba(
  data: Uint8ClampedArray,
  w: number,
  h: number,
): DetectionResult | null {
  // Tier 1: Decode existing reference QR code directly using jsQR
  const qr = jsQR(data, w, h, { inversionAttempts: 'attemptBoth' });
  if (qr && qr.location) {
    const pts = [
      qr.location.topLeftCorner,
      qr.location.topRightCorner,
      qr.location.bottomRightCorner,
      qr.location.bottomLeftCorner,
    ];
    const minX = Math.min(...pts.map((p) => p.x));
    const maxX = Math.max(...pts.map((p) => p.x));
    const minY = Math.min(...pts.map((p) => p.y));
    const maxY = Math.max(...pts.map((p) => p.y));

    if (maxX - minX > w * 0.08 && maxY - minY > h * 0.08) {
      const snapped = snapToFrameBorder(data, w, h, minX, minY, maxX, maxY);
      return {
        method: 'qr-code',
        slot: {
          x: round4(snapped.x0 / w),
          y: round4(snapped.y0 / h),
          width: round4((snapped.x1 - snapped.x0) / w),
          height: round4((snapped.y1 - snapped.y0) / h),
          // If snapped to the outer frame border, 6% keeps a clean white quiet zone
          paddingPct: snapped.snappedToBorder ? 6 : 4,
          cornerRadiusMm: 1.5,
        },
      };
    }
  }

  // Tier 2: Fallback for BLANK templates (no reference QR inside yet).
  // Require high interior whiteness (>= 88%) AND dark/colored borders on ALL 4 edges.
  const whiteMask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (isNearWhite(data[i * 4], data[i * 4 + 1], data[i * 4 + 2], data[i * 4 + 3])) {
      whiteMask[i] = 1;
    }
  }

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

  const edgeNonWhite = (x0: number, y0: number, x1: number, y1: number) => {
    const band = Math.max(4, Math.round(Math.min(w, h) * 0.025));
    const bestRatio = (
      isHorizontal: boolean,
      fixedStart: number,
      dir: 1 | -1,
      spanStart: number,
      spanEnd: number,
    ) => {
      let best = 0;
      for (let d = 0; d <= band; d++) {
        const fixed = fixedStart + dir * d;
        if (fixed < 0 || fixed >= (isHorizontal ? h : w)) continue;
        let dark = 0;
        let total = 0;
        for (let s = spanStart; s <= spanEnd; s += 2) {
          const px = isHorizontal ? s : fixed;
          const py = isHorizontal ? fixed : s;
          if (px < 0 || py < 0 || px >= w || py >= h) continue;
          total++;
          if (!whiteMask[py * w + px]) dark++;
        }
        if (total > 0) {
          best = Math.max(best, dark / total);
        }
      }
      return best;
    };

    const marginX = Math.round((x1 - x0) * 0.15);
    const marginY = Math.round((y1 - y0) * 0.15);

    return {
      top: bestRatio(true, y0, -1, x0 + marginX, x1 - marginX),
      bottom: bestRatio(true, y1, 1, x0 + marginX, x1 - marginX),
      left: bestRatio(false, x0, -1, y0 + marginY, y1 - marginY),
      right: bestRatio(false, x1, 1, y0 + marginY, y1 - marginY),
    };
  };

  let bestScore = 0;
  let bestRect: { x: number; y: number; size: number } | null = null;

  const minBox = Math.round(Math.min(w, h) * 0.2);
  const maxBox = Math.round(Math.min(w, h) * 0.48);
  const stepBox = Math.max(3, Math.round(Math.min(w, h) * 0.025));
  const stepPos = Math.max(3, Math.round(Math.min(w, h) * 0.02));

  for (let size = minBox; size <= maxBox; size += stepBox) {
    for (let y = Math.round(h * 0.2); y + size <= h - 3; y += stepPos) {
      for (let x = 3; x + size <= w - 3; x += stepPos) {
        const density = rectSum(x, y, x + size, y + size) / (size * size);
        // Must be a clean, pure empty white box (prevents swallowing border lines or NFC graphics)
        if (density < 0.96) continue;

        const edges = edgeNonWhite(x, y, x + size, y + size);
        if (edges.top < 0.5 || edges.bottom < 0.5 || edges.left < 0.5 || edges.right < 0.5) {
          continue;
        }

        const edgeScore = (edges.top + edges.bottom + edges.left + edges.right) / 4;
        const posBias = 0.92 + 0.1 * (x / w) + 0.06 * (y / h);
        const score = size * density * edgeScore * posBias;
        if (score > bestScore) {
          bestScore = score;
          bestRect = { x, y, size };
        }
      }
    }
  }

  if (!bestRect) return null;

  return {
    method: 'white-frame',
    slot: {
      x: round4(bestRect.x / w),
      y: round4(bestRect.y / h),
      width: round4(bestRect.size / w),
      height: round4(bestRect.size / h),
      paddingPct: 6,
      cornerRadiusMm: 1.5,
    },
  };
}

function renderImageToRgba(img: HTMLImageElement, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const w = Math.max(32, Math.round(img.width * scale));
  const h = Math.max(32, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return { data: ctx.getImageData(0, 0, w, h).data, w, h };
}

/**
 * Automatically locates the QR placement slot on a reference card image.
 * Prefers exact jsQR decoding when a sample QR is present, then falls back to
 * strict blank white-frame detection.
 */
export async function autoDetectQrSlotWithInfo(
  imageDataUrl: string,
): Promise<DetectionResult | null> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to load card image'));
    el.src = imageDataUrl;
  });

  // Try high-res first for crisp jsQR decoding, then a medium scale retry
  for (const maxSide of [1024, 640]) {
    const buf = renderImageToRgba(img, maxSide);
    if (!buf) continue;
    const hit = detectQrSlotFromRgba(buf.data, buf.w, buf.h);
    if (hit && hit.method === 'qr-code') return hit;
  }

  // Fallback: blank white-frame search at fast 320px resolution
  const fast = renderImageToRgba(img, 320);
  if (!fast) return null;
  return detectQrSlotFromRgba(fast.data, fast.w, fast.h);
}

export async function autoDetectQrSlot(imageDataUrl: string): Promise<QrSlot | null> {
  const res = await autoDetectQrSlotWithInfo(imageDataUrl);
  return res ? res.slot : null;
}
