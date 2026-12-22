import { PDFDocument, StandardFonts, degrees, rgb, type PDFImage, type PDFPage } from 'pdf-lib';
import QRCode from 'qrcode';
import type {
  CardTemplate,
  LayoutCalculationResult,
  PlacedSlot,
  QrBatch,
  QrItem,
  SheetConfig,
} from '../../shared/types.js';
import { HttpError } from '../middleware/errorHandler.js';
import { mmToPt } from './units.js';

export interface PdfExportOptions {
  showCropMarks: boolean;
  showDieCutOutline: boolean;
  showSheetFooter: boolean;
  showIdLabels: boolean;
}

interface ParsedDataUrl {
  mime: string;
  bytes: Uint8Array;
}

function parseBase64ImageDataUrl(dataUrl: string, contextLabel: string): ParsedDataUrl {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+)(?:;charset=[a-zA-Z0-9-]+)?;base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw new HttpError(
      400,
      'UNSUPPORTED_IMAGE_FORMAT',
      `${contextLabel} must be a base64 PNG or JPEG data URL for PDF export`,
    );
  }
  const mime = match[1].toLowerCase();
  const bytes = Buffer.from(match[2], 'base64');
  return { mime, bytes: new Uint8Array(bytes) };
}

async function embedImage(
  doc: PDFDocument,
  dataUrl: string,
  contextLabel: string,
): Promise<PDFImage> {
  const { mime, bytes } = parseBase64ImageDataUrl(dataUrl, contextLabel);
  if (mime === 'image/png') {
    return doc.embedPng(bytes);
  }
  if (mime === 'image/jpeg' || mime === 'image/jpg') {
    return doc.embedJpg(bytes);
  }
  throw new HttpError(
    400,
    'UNSUPPORTED_IMAGE_FORMAT',
    `${contextLabel} format "${mime}" is not supported in PDF export (use PNG or JPEG)`,
  );
}

/**
 * Draws a QR code as crisp vector rectangles directly onto a PDF page.
 */
function drawVectorQr(
  page: PDFPage,
  text: string,
  pdfX: number,
  pdfY: number,
  sidePt: number,
): void {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const moduleCount = qr.modules.size;
  const moduleSize = sidePt / moduleCount;

  // Solid white backing behind QR code for reliable scanning
  page.drawRectangle({
    x: pdfX,
    y: pdfY,
    width: sidePt,
    height: sidePt,
    color: rgb(1, 1, 1),
  });

  for (let row = 0; row < moduleCount; row++) {
    for (let col = 0; col < moduleCount; col++) {
      if (qr.modules.get(row, col)) {
        page.drawRectangle({
          x: pdfX + col * moduleSize,
          y: pdfY + (moduleCount - 1 - row) * moduleSize,
          width: moduleSize + 0.05, // tiny overlap avoids hairline antialias seams
          height: moduleSize + 0.05,
          color: rgb(0, 0, 0),
        });
      }
    }
  }
}

function drawCropMarks(
  page: PDFPage,
  slot: PlacedSlot,
  sheetHeightMm: number,
  sheetWidthMm: number,
): void {
  const markLen = mmToPt(3);
  const gap = mmToPt(1);
  const stroke = { thickness: 0.35, color: rgb(0.15, 0.15, 0.15) };

  const trimLeft = mmToPt(slot.trimBox.xMm);
  const trimRight = mmToPt(slot.trimBox.xMm + slot.trimBox.widthMm);
  const trimTop = mmToPt(sheetHeightMm - slot.trimBox.yMm);
  const trimBottom = mmToPt(sheetHeightMm - (slot.trimBox.yMm + slot.trimBox.heightMm));

  const bleedLeft = mmToPt(slot.bleedBox.xMm);
  const bleedRight = mmToPt(slot.bleedBox.xMm + slot.bleedBox.widthMm);
  const bleedTop = mmToPt(sheetHeightMm - slot.bleedBox.yMm);
  const bleedBottom = mmToPt(sheetHeightMm - (slot.bleedBox.yMm + slot.bleedBox.heightMm));

  const maxX = mmToPt(sheetWidthMm);
  const maxY = mmToPt(sheetHeightMm);

  const clampX = (v: number) => Math.max(0, Math.min(maxX, v));
  const clampY = (v: number) => Math.max(0, Math.min(maxY, v));

  // Top-left corner
  page.drawLine({ start: { x: clampX(bleedLeft - gap - markLen), y: trimTop }, end: { x: clampX(bleedLeft - gap), y: trimTop }, ...stroke });
  page.drawLine({ start: { x: trimLeft, y: clampY(bleedTop + gap) }, end: { x: trimLeft, y: clampY(bleedTop + gap + markLen) }, ...stroke });

  // Top-right corner
  page.drawLine({ start: { x: clampX(bleedRight + gap), y: trimTop }, end: { x: clampX(bleedRight + gap + markLen), y: trimTop }, ...stroke });
  page.drawLine({ start: { x: trimRight, y: clampY(bleedTop + gap) }, end: { x: trimRight, y: clampY(bleedTop + gap + markLen) }, ...stroke });

  // Bottom-left corner
  page.drawLine({ start: { x: clampX(bleedLeft - gap - markLen), y: trimBottom }, end: { x: clampX(bleedLeft - gap), y: trimBottom }, ...stroke });
  page.drawLine({ start: { x: trimLeft, y: clampY(bleedBottom - gap - markLen) }, end: { x: trimLeft, y: clampY(bleedBottom - gap) }, ...stroke });

  // Bottom-right corner
  page.drawLine({ start: { x: clampX(bleedRight + gap), y: trimBottom }, end: { x: clampX(bleedRight + gap + markLen), y: trimBottom }, ...stroke });
  page.drawLine({ start: { x: trimRight, y: clampY(bleedBottom - gap - markLen) }, end: { x: trimRight, y: clampY(bleedBottom - gap) }, ...stroke });
}

export async function generatePrintPdf(
  template: CardTemplate,
  sheet: SheetConfig,
  batch: QrBatch,
  layout: LayoutCalculationResult,
  options: PdfExportOptions,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${template.name} - ${batch.name}`);
  doc.setCreator('Tepexia SheetFlow');

  const font = await doc.embedFont(StandardFonts.Helvetica);
  const templateImage = await embedImage(doc, template.imageDataUrl, 'Card template artwork');
  const qrImageCache = new Map<string, PDFImage>();

  const pageWidthPt = mmToPt(layout.sheetWidthMm);
  const pageHeightPt = mmToPt(layout.sheetHeightMm);

  // Create all pages upfront
  const pages: PDFPage[] = [];
  for (let p = 0; p < layout.totalSheets; p++) {
    const page = doc.addPage([pageWidthPt, pageHeightPt]);
    pages.push(page);

    if (options.showSheetFooter) {
      const footer = `Sheet ${p + 1}/${layout.totalSheets}  |  ${template.name}  |  ${batch.name}  |  ${layout.rows}x${layout.cols} (${layout.cardsPerSheet}/sheet)`;
      page.drawText(footer, {
        x: mmToPt(sheet.marginLeftMm),
        y: mmToPt(2),
        size: 6,
        font,
        color: rgb(0.35, 0.35, 0.35),
      });
    }
  }

  // Draw each placed card + QR code
  for (const slot of layout.slots) {
    const item: QrItem | undefined = batch.items[slot.slotIndex];
    if (!item) continue;

    const page = pages[slot.sheetIndex];
    const trimX = mmToPt(slot.trimBox.xMm);
    const trimY = mmToPt(layout.sheetHeightMm - slot.trimBox.yMm - slot.trimBox.heightMm);
    const trimW = mmToPt(slot.trimBox.widthMm);
    const trimH = mmToPt(slot.trimBox.heightMm);

    // Draw card template image (handle 90° clockwise rotation anchor correctly)
    if (slot.rotated) {
      const origW = mmToPt(template.cardWidthMm);
      const origH = mmToPt(template.cardHeightMm);
      page.drawImage(templateImage, {
        x: trimX,
        y: trimY + origW,
        width: origW,
        height: origH,
        rotate: degrees(-90),
      });
    } else {
      page.drawImage(templateImage, {
        x: trimX,
        y: trimY,
        width: trimW,
        height: trimH,
      });
    }

    // Fill calibrated QR slot background cleanly in white
    page.drawRectangle({
      x: mmToPt(slot.qrSlotBox.xMm),
      y: mmToPt(layout.sheetHeightMm - slot.qrSlotBox.yMm - slot.qrSlotBox.heightMm),
      width: mmToPt(slot.qrSlotBox.widthMm),
      height: mmToPt(slot.qrSlotBox.heightMm),
      color: rgb(1, 1, 1),
    });

    // Place QR code (vector for URLs, embedded image for uploaded PNG/JPEG)
    const qrX = mmToPt(slot.qrCodeBox.xMm);
    const qrY = mmToPt(layout.sheetHeightMm - slot.qrCodeBox.yMm - slot.qrCodeBox.heightMm);
    const qrSide = mmToPt(slot.qrCodeBox.widthMm);

    if (item.sourceType === 'url') {
      drawVectorQr(page, item.sourceValue, qrX, qrY, qrSide);
    } else {
      let qrImg = qrImageCache.get(item.id);
      if (!qrImg) {
        qrImg = await embedImage(doc, item.sourceValue, `QR item ${item.label ?? item.id}`);
        qrImageCache.set(item.id, qrImg);
      }
      page.drawImage(qrImg, {
        x: qrX,
        y: qrY,
        width: qrSide,
        height: qrSide,
      });
    }

    // Optional die-cut hairline border (magenta spot-style cue)
    if (options.showDieCutOutline) {
      page.drawRectangle({
        x: trimX,
        y: trimY,
        width: trimW,
        height: trimH,
        borderColor: rgb(0.92, 0, 0.55),
        borderWidth: 0.4,
      });
    }

    if (options.showCropMarks) {
      drawCropMarks(page, slot, layout.sheetHeightMm, layout.sheetWidthMm);
    }

    // Optional short ID label just beneath the card trim box for NFC pairing
    if (options.showIdLabels && item.label) {
      const labelY = Math.max(mmToPt(0.5), trimY - mmToPt(1.6));
      page.drawText(item.label, {
        x: trimX + mmToPt(1),
        y: labelY,
        size: 5,
        font,
        color: rgb(0.3, 0.3, 0.3),
      });
    }
  }

  return doc.save();
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function generateManifestCsv(
  template: CardTemplate,
  sheet: SheetConfig,
  batch: QrBatch,
  layout: LayoutCalculationResult,
): string {
  const header = [
    'Sheet',
    'Row',
    'Col',
    'SlotIndex',
    'Rotated90',
    'LabelOrID',
    'SourceType',
    'Value',
    'TemplateName',
    'SheetName',
  ].join(',');

  const rows = layout.slots.map((slot) => {
    const item = batch.items[slot.slotIndex];
    const value = item.sourceType === 'url' ? item.sourceValue : (item.decodedText ?? '[image]');
    return [
      String(slot.sheetIndex + 1),
      String(slot.row + 1),
      String(slot.col + 1),
      String(slot.slotIndex + 1),
      slot.rotated ? 'true' : 'false',
      item.label ?? '',
      item.sourceType,
      value,
      template.name,
      sheet.name,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [header, ...rows].join('\n');
}
