import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import QRCode from 'qrcode';
import { detectQrSlotFromRgba } from '../src/lib/qrDetect.js';

function createBuffer(w: number, h: number, r = 255, g = 255, b = 255): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    buf[i * 4] = r;
    buf[i * 4 + 1] = g;
    buf[i * 4 + 2] = b;
    buf[i * 4 + 3] = 255;
  }
  return buf;
}

function fillRect(
  buf: Uint8ClampedArray,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
  g: number,
  b: number,
) {
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(h, Math.ceil(y1)); y++) {
    for (let x = Math.max(0, Math.floor(x0)); x < Math.min(w, Math.ceil(x1)); x++) {
      const idx = (y * w + x) * 4;
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = 255;
    }
  }
}

function strokeRect(
  buf: Uint8ClampedArray,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thickness: number,
  r: number,
  g: number,
  b: number,
) {
  fillRect(buf, w, h, x0, y0, x1, y0 + thickness, r, g, b);
  fillRect(buf, w, h, x0, y1 - thickness, x1, y1, r, g, b);
  fillRect(buf, w, h, x0, y0, x0 + thickness, y1, r, g, b);
  fillRect(buf, w, h, x1 - thickness, y0, x1, y1, r, g, b);
}

describe('QR Slot Auto-Detector (detectQrSlotFromRgba)', () => {
  it('Tier 1: detects actual QR code in bottom-right and snaps to surrounding navy border (ignoring NFC hand on left)', () => {
    const w = 400;
    const h = 400;
    const buf = createBuffer(w, h, 255, 255, 255);

    // Simulate top blue header & bottom banner (like Tepexia card)
    fillRect(buf, w, h, 0, 0, w, 90, 11, 44, 134);
    fillRect(buf, w, h, 0, 365, w, h, 11, 44, 134);

    // Simulate busy "TAP YOUR PHONE" pill & NFC hand graphic on bottom-left
    fillRect(buf, w, h, 20, 165, 195, 205, 11, 44, 134);
    strokeRect(buf, w, h, 30, 220, 180, 345, 5, 11, 44, 134);
    fillRect(buf, w, h, 95, 250, 140, 320, 11, 44, 134);

    // Draw thin navy QR frame on bottom-right: [215..365] x [200..350]
    strokeRect(buf, w, h, 215, 200, 365, 350, 4, 11, 44, 134);

    // Draw real QR code centered inside frame: [231..349] x [216..334]
    const qr = QRCode.create('https://tepexia.com/r/AB12CD', { errorCorrectionLevel: 'M' });
    const size = qr.modules.size;
    const modPx = 118 / size;
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        if (qr.modules.get(row, col)) {
          const px = 231 + col * modPx;
          const py = 216 + row * modPx;
          fillRect(buf, w, h, px, py, px + modPx, py + modPx, 0, 0, 0);
        }
      }
    }

    const result = detectQrSlotFromRgba(buf, w, h);
    assert.ok(result, 'Expected QR slot to be detected');
    assert.equal(result.method, 'qr-code');

    // Frame normalized coords: x=219/400=0.5475, y=204/400=0.51, w=142/400=0.355, h=142/400=0.355
    assert.ok(result.slot.x > 0.5 && result.slot.x < 0.6, `Expected x near 0.55, got ${result.slot.x}`);
    assert.ok(result.slot.y > 0.47 && result.slot.y < 0.56, `Expected y near 0.51, got ${result.slot.y}`);
    assert.ok(result.slot.width > 0.3 && result.slot.width < 0.42, `Expected width near 0.36, got ${result.slot.width}`);
    assert.ok(result.slot.height > 0.3 && result.slot.height < 0.42, `Expected height near 0.36, got ${result.slot.height}`);
  });

  it('Tier 2: detects blank white bordered QR frame on bottom-right when no QR is inside yet', () => {
    const w = 320;
    const h = 320;
    const buf = createBuffer(w, h, 255, 255, 255);

    // Header + footer
    fillRect(buf, w, h, 0, 0, w, 70, 11, 44, 134);
    fillRect(buf, w, h, 0, 290, w, h, 11, 44, 134);

    // Busy NFC graphic on left (should NOT match because interior is not >=88% white)
    fillRect(buf, w, h, 20, 125, 145, 155, 11, 44, 134);
    strokeRect(buf, w, h, 20, 165, 140, 275, 4, 11, 44, 134);
    fillRect(buf, w, h, 50, 185, 115, 255, 11, 44, 134);

    // Clean empty white bordered QR box on bottom-right: [172..292] x [160..280]
    strokeRect(buf, w, h, 172, 160, 292, 280, 4, 11, 44, 134);

    const result = detectQrSlotFromRgba(buf, w, h);
    assert.ok(result, 'Expected blank white QR frame to be detected');
    assert.equal(result.method, 'white-frame');
    assert.ok(result.slot.x > 0.48 && result.slot.x < 0.62, `Expected x near 0.54, got ${result.slot.x}`);
    assert.ok(result.slot.y > 0.45 && result.slot.y < 0.58, `Expected y near 0.50, got ${result.slot.y}`);
  });
});
