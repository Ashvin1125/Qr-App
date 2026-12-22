import { PDFDocument, StandardFonts, degrees, rgb, type PDFImage, type PDFPage } from 'pdf-lib';
import QRCode from 'qrcode';
import type {
  CardTemplate,
  LayoutCalculationResult,
  OrientationFit,
  PlacedSlot,
  QrBatch,
  QrBatchDuplicate,
  QrItem,
  QrSlot,
  RectMm,
  SheetConfig,
} from '../../shared/types';
import { extractTepexiaId } from './qrImport';
import { mmToPt, roundNum } from './units';

export interface LocalCardInput {
  cardWidthMm: number;
  cardHeightMm: number;
  bleedMm: number;
  qrSlot: QrSlot;
}

export interface LocalSheetInput {
  sheetWidthMm: number;
  sheetHeightMm: number;
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  gapXMm: number;
  gapYMm: number;
  allowRotate90: boolean;
}

function fitGrid(
  usableW: number,
  usableH: number,
  slotW: number,
  slotH: number,
  gapX: number,
  gapY: number,
): OrientationFit {
  const eps = 1e-6;
  const cols = slotW <= usableW + eps ? Math.floor((usableW + gapX + eps) / (slotW + gapX)) : 0;
  const rows = slotH <= usableH + eps ? Math.floor((usableH + gapY + eps) / (slotH + gapY)) : 0;
  return {
    rows: Math.max(0, rows),
    cols: Math.max(0, cols),
    perSheet: Math.max(0, rows) * Math.max(0, cols),
  };
}

function mapQrSlotToSheet(
  trimBox: RectMm,
  qrSlot: QrSlot,
  rotated: boolean,
): { qrSlotBox: RectMm; qrCodeBox: RectMm } {
  const normX = rotated ? 1 - (qrSlot.y + qrSlot.height) : qrSlot.x;
  const normY = rotated ? qrSlot.x : qrSlot.y;
  const normW = rotated ? qrSlot.height : qrSlot.width;
  const normH = rotated ? qrSlot.width : qrSlot.height;

  const qrSlotBox: RectMm = {
    xMm: roundNum(trimBox.xMm + normX * trimBox.widthMm, 3),
    yMm: roundNum(trimBox.yMm + normY * trimBox.heightMm, 3),
    widthMm: roundNum(normW * trimBox.widthMm, 3),
    heightMm: roundNum(normH * trimBox.heightMm, 3),
  };

  const padFrac = Math.min(Math.max(qrSlot.paddingPct, 0), 40) / 100;
  const innerW = qrSlotBox.widthMm * (1 - 2 * padFrac);
  const innerH = qrSlotBox.heightMm * (1 - 2 * padFrac);
  const side = roundNum(Math.max(0, Math.min(innerW, innerH)), 3);

  const qrCodeBox: RectMm = {
    xMm: roundNum(qrSlotBox.xMm + (qrSlotBox.widthMm - side) / 2, 3),
    yMm: roundNum(qrSlotBox.yMm + (qrSlotBox.heightMm - side) / 2, 3),
    widthMm: side,
    heightMm: side,
  };

  return { qrSlotBox, qrCodeBox };
}

export function calculateLayoutLocal(
  card: LocalCardInput,
  sheet: LocalSheetInput,
  itemCount?: number,
): LayoutCalculationResult {
  const usableWidthMm = roundNum(sheet.sheetWidthMm - sheet.marginLeftMm - sheet.marginRightMm, 3);
  const usableHeightMm = roundNum(sheet.sheetHeightMm - sheet.marginTopMm - sheet.marginBottomMm, 3);
  if (usableWidthMm <= 0 || usableHeightMm <= 0) {
    throw new Error('Margins leave no usable area on the sheet');
  }

  const baseSlotW = roundNum(card.cardWidthMm + card.bleedMm * 2, 3);
  const baseSlotH = roundNum(card.cardHeightMm + card.bleedMm * 2, 3);
  const normal = fitGrid(usableWidthMm, usableHeightMm, baseSlotW, baseSlotH, sheet.gapXMm, sheet.gapYMm);
  const rotatedFit = fitGrid(usableWidthMm, usableHeightMm, baseSlotH, baseSlotW, sheet.gapXMm, sheet.gapYMm);
  const useRotated = sheet.allowRotate90 && rotatedFit.perSheet > normal.perSheet;
  const chosen = useRotated ? rotatedFit : normal;

  if (chosen.perSheet === 0) {
    throw new Error('Card (including bleed) does not fit inside the usable sheet area');
  }

  const slotWidthMm = useRotated ? baseSlotH : baseSlotW;
  const slotHeightMm = useRotated ? baseSlotW : baseSlotH;
  const trimWidthMm = useRotated ? card.cardHeightMm : card.cardWidthMm;
  const trimHeightMm = useRotated ? card.cardWidthMm : card.cardHeightMm;
  const gridBlockW = chosen.cols * slotWidthMm + (chosen.cols - 1) * sheet.gapXMm;
  const gridBlockH = chosen.rows * slotHeightMm + (chosen.rows - 1) * sheet.gapYMm;
  const gridOriginXMm = roundNum(sheet.marginLeftMm + (usableWidthMm - gridBlockW) / 2, 3);
  const gridOriginYMm = roundNum(sheet.marginTopMm + (usableHeightMm - gridBlockH) / 2, 3);

  const effectiveItemCount = itemCount && itemCount > 0 ? itemCount : chosen.perSheet;
  const totalSheets = Math.ceil(effectiveItemCount / chosen.perSheet);

  const slots: PlacedSlot[] = [];
  for (let i = 0; i < effectiveItemCount; i++) {
    const sheetIndex = Math.floor(i / chosen.perSheet);
    const localIndex = i % chosen.perSheet;
    const row = Math.floor(localIndex / chosen.cols);
    const col = localIndex % chosen.cols;

    const bleedX = roundNum(gridOriginXMm + col * (slotWidthMm + sheet.gapXMm), 3);
    const bleedY = roundNum(gridOriginYMm + row * (slotHeightMm + sheet.gapYMm), 3);
    const bleedBox: RectMm = { xMm: bleedX, yMm: bleedY, widthMm: slotWidthMm, heightMm: slotHeightMm };
    const trimBox: RectMm = {
      xMm: roundNum(bleedX + card.bleedMm, 3),
      yMm: roundNum(bleedY + card.bleedMm, 3),
      widthMm: trimWidthMm,
      heightMm: trimHeightMm,
    };
    const { qrSlotBox, qrCodeBox } = mapQrSlotToSheet(trimBox, card.qrSlot, useRotated);

    slots.push({ slotIndex: i, sheetIndex, row, col, rotated: useRotated, bleedBox, trimBox, qrSlotBox, qrCodeBox });
  }

  const sheetArea = sheet.sheetWidthMm * sheet.sheetHeightMm;
  const utilizationPct = Math.round(((chosen.perSheet * card.cardWidthMm * card.cardHeightMm) / sheetArea) * 10000) / 100;

  return {
    sheetWidthMm: roundNum(sheet.sheetWidthMm, 3),
    sheetHeightMm: roundNum(sheet.sheetHeightMm, 3),
    usableWidthMm,
    usableHeightMm,
    cardWidthMm: roundNum(card.cardWidthMm, 3),
    cardHeightMm: roundNum(card.cardHeightMm, 3),
    bleedMm: roundNum(card.bleedMm, 3),
    slotWidthMm,
    slotHeightMm,
    rotated: useRotated,
    orientationComparison: { normal, rotated: rotatedFit },
    rows: chosen.rows,
    cols: chosen.cols,
    cardsPerSheet: chosen.perSheet,
    itemCount: effectiveItemCount,
    totalSheets,
    utilizationPct,
    gridOriginXMm,
    gridOriginYMm,
    slots,
  };
}

function normalizeUrlForKey(raw: string): string {
  const trimmed = raw.trim();
  const id = extractTepexiaId(trimmed);
  if (id) return `tepexia:${id}`;
  try {
    const parsed = new URL(trimmed);
    return `${parsed.protocol.toLowerCase()}//${parsed.hostname.toLowerCase()}${parsed.pathname.replace(/\/+$/, '')}${parsed.search}`;
  } catch {
    return trimmed.toLowerCase();
  }
}

export function detectDuplicatesLocal(items: QrItem[]): {
  duplicates: QrBatchDuplicate[];
  duplicateCount: number;
} {
  const map = new Map<string, { indices: number[]; itemIds: string[] }>();
  items.forEach((item, index) => {
    const key =
      item.decodedText?.trim()
        ? normalizeUrlForKey(item.decodedText)
        : item.sourceType === 'url'
          ? normalizeUrlForKey(item.sourceValue)
          : item.sourceValue.trim();
    const entry = map.get(key) ?? { indices: [], itemIds: [] };
    entry.indices.push(index);
    entry.itemIds.push(item.id);
    map.set(key, entry);
  });

  const duplicates: QrBatchDuplicate[] = [];
  let duplicateCount = 0;
  for (const [key, entry] of map.entries()) {
    if (entry.indices.length > 1) {
      duplicates.push({ key, indices: entry.indices, itemIds: entry.itemIds });
      duplicateCount += entry.indices.length - 1;
    }
  }
  return { duplicates, duplicateCount };
}

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function parseRawQrTextLocal(rawText: string): QrItem[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const items: QrItem[] = [];

  for (let i = 0; i < lines.length; i++) {
    const cols = lines[i]
      .split(',')
      .map((c) => c.trim().replace(/^"|"$/g, ''))
      .filter(Boolean);
    if (cols.length === 0) continue;
    if (i === 0 && cols.every((c) => !isHttpUrl(c)) && cols.some((c) => /^(url|link|qr|id|label|code)$/i.test(c))) {
      continue;
    }
    const urlIdx = cols.findIndex((c) => isHttpUrl(c));
    if (urlIdx === -1) {
      throw new Error(`Invalid URL on line ${i + 1}: "${cols[0]}"`);
    }
    const url = cols[urlIdx];
    const label = cols.length > 1 ? cols[urlIdx === 0 ? 1 : 0] : extractTepexiaId(url);
    items.push({
      id: makeUuid(),
      ...(label ? { label } : {}),
      sourceType: 'url',
      sourceValue: url,
      decodedText: url,
    });
  }
  return items;
}

function dataUrlToBytes(dataUrl: string): { mime: string; bytes: Uint8Array } {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+)(?:;charset=[a-zA-Z0-9-]+)?;base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw new Error('Image must be a base64 PNG or JPEG data URL for PDF export');
  }
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return { mime: match[1].toLowerCase(), bytes };
}

async function embedImage(doc: PDFDocument, dataUrl: string): Promise<PDFImage> {
  const { mime, bytes } = dataUrlToBytes(dataUrl);
  if (mime === 'image/png') return doc.embedPng(bytes);
  if (mime === 'image/jpeg' || mime === 'image/jpg') return doc.embedJpg(bytes);
  throw new Error(`Unsupported image format for PDF export: ${mime}`);
}

function drawVectorQr(page: PDFPage, text: string, pdfX: number, pdfY: number, sidePt: number): void {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  const mod = sidePt / size;
  page.drawRectangle({ x: pdfX, y: pdfY, width: sidePt, height: sidePt, color: rgb(1, 1, 1) });
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (qr.modules.get(r, c)) {
        page.drawRectangle({
          x: pdfX + c * mod,
          y: pdfY + (size - 1 - r) * mod,
          width: mod + 0.05,
          height: mod + 0.05,
          color: rgb(0, 0, 0),
        });
      }
    }
  }
}

export async function generatePrintPdfLocal(
  template: CardTemplate,
  sheet: SheetConfig,
  batch: QrBatch,
  options: {
    showCropMarks: boolean;
    showDieCutOutline: boolean;
    showSheetFooter: boolean;
    showIdLabels: boolean;
  },
): Promise<{ blob: Blob; pages: number; cards: number }> {
  const layout = calculateLayoutLocal(
    { cardWidthMm: template.cardWidthMm, cardHeightMm: template.cardHeightMm, bleedMm: template.bleedMm, qrSlot: template.qrSlot },
    sheet,
    batch.items.length,
  );
  const doc = await PDFDocument.create();
  doc.setTitle(`${template.name} - ${batch.name}`);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const tplImg = await embedImage(doc, template.imageDataUrl);
  const qrCache = new Map<string, PDFImage>();

  const pageW = mmToPt(layout.sheetWidthMm);
  const pageH = mmToPt(layout.sheetHeightMm);
  const pages: PDFPage[] = [];

  for (let p = 0; p < layout.totalSheets; p++) {
    const page = doc.addPage([pageW, pageH]);
    pages.push(page);
    if (options.showSheetFooter) {
      page.drawText(
        `Sheet ${p + 1}/${layout.totalSheets} | ${template.name} | ${batch.name} | ${layout.rows}x${layout.cols}`,
        { x: mmToPt(sheet.marginLeftMm), y: mmToPt(2), size: 6, font, color: rgb(0.35, 0.35, 0.35) },
      );
    }
  }

  for (const slot of layout.slots) {
    const item = batch.items[slot.slotIndex];
    if (!item) continue;
    const page = pages[slot.sheetIndex];
    const trimX = mmToPt(slot.trimBox.xMm);
    const trimY = mmToPt(layout.sheetHeightMm - slot.trimBox.yMm - slot.trimBox.heightMm);
    const trimW = mmToPt(slot.trimBox.widthMm);
    const trimH = mmToPt(slot.trimBox.heightMm);

    if (slot.rotated) {
      const origW = mmToPt(template.cardWidthMm);
      const origH = mmToPt(template.cardHeightMm);
      page.drawImage(tplImg, { x: trimX, y: trimY + origW, width: origW, height: origH, rotate: degrees(-90) });
    } else {
      page.drawImage(tplImg, { x: trimX, y: trimY, width: trimW, height: trimH });
    }

    page.drawRectangle({
      x: mmToPt(slot.qrSlotBox.xMm),
      y: mmToPt(layout.sheetHeightMm - slot.qrSlotBox.yMm - slot.qrSlotBox.heightMm),
      width: mmToPt(slot.qrSlotBox.widthMm),
      height: mmToPt(slot.qrSlotBox.heightMm),
      color: rgb(1, 1, 1),
    });

    const qrX = mmToPt(slot.qrCodeBox.xMm);
    const qrY = mmToPt(layout.sheetHeightMm - slot.qrCodeBox.yMm - slot.qrCodeBox.heightMm);
    const qrSide = mmToPt(slot.qrCodeBox.widthMm);

    if (item.sourceType === 'url') {
      drawVectorQr(page, item.sourceValue, qrX, qrY, qrSide);
    } else {
      let qrImg = qrCache.get(item.id);
      if (!qrImg) {
        qrImg = await embedImage(doc, item.sourceValue);
        qrCache.set(item.id, qrImg);
      }
      page.drawImage(qrImg, { x: qrX, y: qrY, width: qrSide, height: qrSide });
    }

    if (options.showDieCutOutline) {
      page.drawRectangle({ x: trimX, y: trimY, width: trimW, height: trimH, borderColor: rgb(0.92, 0, 0.55), borderWidth: 0.4 });
    }

    if (options.showCropMarks) {
      const mark = mmToPt(3);
      const gap = mmToPt(1);
      const stroke = { thickness: 0.35, color: rgb(0.15, 0.15, 0.15) };
      const tTop = mmToPt(layout.sheetHeightMm - slot.trimBox.yMm);
      const tBot = trimY;
      const bLeft = mmToPt(slot.bleedBox.xMm);
      const bRight = mmToPt(slot.bleedBox.xMm + slot.bleedBox.widthMm);
      const bTop = mmToPt(layout.sheetHeightMm - slot.bleedBox.yMm);
      const bBot = mmToPt(layout.sheetHeightMm - (slot.bleedBox.yMm + slot.bleedBox.heightMm));
      const cX = (v: number) => Math.max(0, Math.min(pageW, v));
      const cY = (v: number) => Math.max(0, Math.min(pageH, v));
      page.drawLine({ start: { x: cX(bLeft - gap - mark), y: tTop }, end: { x: cX(bLeft - gap), y: tTop }, ...stroke });
      page.drawLine({ start: { x: trimX, y: cY(bTop + gap) }, end: { x: trimX, y: cY(bTop + gap + mark) }, ...stroke });
      page.drawLine({ start: { x: cX(bRight + gap), y: tTop }, end: { x: cX(bRight + gap + mark), y: tTop }, ...stroke });
      page.drawLine({ start: { x: trimX + trimW, y: cY(bTop + gap) }, end: { x: trimX + trimW, y: cY(bTop + gap + mark) }, ...stroke });
      page.drawLine({ start: { x: cX(bLeft - gap - mark), y: tBot }, end: { x: cX(bLeft - gap), y: tBot }, ...stroke });
      page.drawLine({ start: { x: trimX, y: cY(bBot - gap - mark) }, end: { x: trimX, y: cY(bBot - gap) }, ...stroke });
      page.drawLine({ start: { x: cX(bRight + gap), y: tBot }, end: { x: cX(bRight + gap + mark), y: tBot }, ...stroke });
      page.drawLine({ start: { x: trimX + trimW, y: cY(bBot - gap - mark) }, end: { x: trimX + trimW, y: cY(bBot - gap) }, ...stroke });
    }

    if (options.showIdLabels && item.label) {
      page.drawText(item.label, {
        x: trimX + mmToPt(1),
        y: Math.max(mmToPt(0.5), trimY - mmToPt(1.6)),
        size: 5,
        font,
        color: rgb(0.3, 0.3, 0.3),
      });
    }
  }

  const saved = await doc.save();
  const pdfCopy = new Uint8Array(saved.byteLength);
  pdfCopy.set(saved);
  return { blob: new Blob([pdfCopy], { type: 'application/pdf' }), pages: layout.totalSheets, cards: batch.items.length };
}

export function generateManifestCsvLocal(template: CardTemplate, sheet: SheetConfig, batch: QrBatch): string {
  const layout = calculateLayoutLocal(
    { cardWidthMm: template.cardWidthMm, cardHeightMm: template.cardHeightMm, bleedMm: template.bleedMm, qrSlot: template.qrSlot },
    sheet,
    batch.items.length,
  );
  const esc = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const header = 'Sheet,Row,Col,SlotIndex,Rotated90,LabelOrID,SourceType,Value,TemplateName,SheetName';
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
      .map(esc)
      .join(',');
  });
  return [header, ...rows].join('\n');
}
