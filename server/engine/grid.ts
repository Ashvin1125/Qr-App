import type {
  LayoutCalculationResult,
  OrientationFit,
  PlacedSlot,
  QrSlot,
  RectMm,
} from '../../shared/types.js';
import { HttpError } from '../middleware/errorHandler.js';
import { roundMm } from './units.js';

export interface GridCardInput {
  cardWidthMm: number;
  cardHeightMm: number;
  bleedMm: number;
  qrSlot: QrSlot;
}

export interface GridSheetInput {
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
  // 90° clockwise rotation maps normalized (x, y, w, h) -> (1-(y+h), x, h, w)
  const normX = rotated ? 1 - (qrSlot.y + qrSlot.height) : qrSlot.x;
  const normY = rotated ? qrSlot.x : qrSlot.y;
  const normW = rotated ? qrSlot.height : qrSlot.width;
  const normH = rotated ? qrSlot.width : qrSlot.height;

  const qrSlotBox: RectMm = {
    xMm: roundMm(trimBox.xMm + normX * trimBox.widthMm),
    yMm: roundMm(trimBox.yMm + normY * trimBox.heightMm),
    widthMm: roundMm(normW * trimBox.widthMm),
    heightMm: roundMm(normH * trimBox.heightMm),
  };

  const padFrac = Math.min(Math.max(qrSlot.paddingPct, 0), 40) / 100;
  const innerW = qrSlotBox.widthMm * (1 - 2 * padFrac);
  const innerH = qrSlotBox.heightMm * (1 - 2 * padFrac);
  const side = roundMm(Math.max(0, Math.min(innerW, innerH)));

  const qrCodeBox: RectMm = {
    xMm: roundMm(qrSlotBox.xMm + (qrSlotBox.widthMm - side) / 2),
    yMm: roundMm(qrSlotBox.yMm + (qrSlotBox.heightMm - side) / 2),
    widthMm: side,
    heightMm: side,
  };

  return { qrSlotBox, qrCodeBox };
}

export function calculateSheetLayout(
  card: GridCardInput,
  sheet: GridSheetInput,
  itemCount?: number,
): LayoutCalculationResult {
  const usableWidthMm = roundMm(sheet.sheetWidthMm - sheet.marginLeftMm - sheet.marginRightMm);
  const usableHeightMm = roundMm(sheet.sheetHeightMm - sheet.marginTopMm - sheet.marginBottomMm);

  if (usableWidthMm <= 0 || usableHeightMm <= 0) {
    throw new HttpError(
      400,
      'INVALID_SHEET_MARGINS',
      'Margins leave no usable area on the sheet',
      { usableWidthMm, usableHeightMm },
    );
  }

  const baseSlotW = roundMm(card.cardWidthMm + card.bleedMm * 2);
  const baseSlotH = roundMm(card.cardHeightMm + card.bleedMm * 2);

  const normal = fitGrid(
    usableWidthMm,
    usableHeightMm,
    baseSlotW,
    baseSlotH,
    sheet.gapXMm,
    sheet.gapYMm,
  );
  const rotatedFit = fitGrid(
    usableWidthMm,
    usableHeightMm,
    baseSlotH,
    baseSlotW,
    sheet.gapXMm,
    sheet.gapYMm,
  );

  const useRotated = sheet.allowRotate90 && rotatedFit.perSheet > normal.perSheet;
  const chosen = useRotated ? rotatedFit : normal;

  if (chosen.perSheet === 0) {
    throw new HttpError(
      422,
      'CARD_DOES_NOT_FIT',
      'Card (including bleed) does not fit inside the usable sheet area',
      {
        usableWidthMm,
        usableHeightMm,
        slotWidthMm: baseSlotW,
        slotHeightMm: baseSlotH,
      },
    );
  }

  const slotWidthMm = useRotated ? baseSlotH : baseSlotW;
  const slotHeightMm = useRotated ? baseSlotW : baseSlotH;
  const trimWidthMm = useRotated ? card.cardHeightMm : card.cardWidthMm;
  const trimHeightMm = useRotated ? card.cardWidthMm : card.cardHeightMm;

  const gridBlockW = chosen.cols * slotWidthMm + (chosen.cols - 1) * sheet.gapXMm;
  const gridBlockH = chosen.rows * slotHeightMm + (chosen.rows - 1) * sheet.gapYMm;

  const gridOriginXMm = roundMm(sheet.marginLeftMm + (usableWidthMm - gridBlockW) / 2);
  const gridOriginYMm = roundMm(sheet.marginTopMm + (usableHeightMm - gridBlockH) / 2);

  const effectiveItemCount = itemCount && itemCount > 0 ? itemCount : chosen.perSheet;
  const totalSheets = Math.ceil(effectiveItemCount / chosen.perSheet);

  const slots: PlacedSlot[] = [];
  for (let i = 0; i < effectiveItemCount; i++) {
    const sheetIndex = Math.floor(i / chosen.perSheet);
    const localIndex = i % chosen.perSheet;
    const row = Math.floor(localIndex / chosen.cols);
    const col = localIndex % chosen.cols;

    const bleedX = roundMm(gridOriginXMm + col * (slotWidthMm + sheet.gapXMm));
    const bleedY = roundMm(gridOriginYMm + row * (slotHeightMm + sheet.gapYMm));

    const bleedBox: RectMm = {
      xMm: bleedX,
      yMm: bleedY,
      widthMm: roundMm(slotWidthMm),
      heightMm: roundMm(slotHeightMm),
    };

    const trimBox: RectMm = {
      xMm: roundMm(bleedX + card.bleedMm),
      yMm: roundMm(bleedY + card.bleedMm),
      widthMm: roundMm(trimWidthMm),
      heightMm: roundMm(trimHeightMm),
    };

    const { qrSlotBox, qrCodeBox } = mapQrSlotToSheet(trimBox, card.qrSlot, useRotated);

    slots.push({
      slotIndex: i,
      sheetIndex,
      row,
      col,
      rotated: useRotated,
      bleedBox,
      trimBox,
      qrSlotBox,
      qrCodeBox,
    });
  }

  const sheetArea = sheet.sheetWidthMm * sheet.sheetHeightMm;
  const fullSheetTrimArea = chosen.perSheet * card.cardWidthMm * card.cardHeightMm;
  const utilizationPct = Math.round((fullSheetTrimArea / sheetArea) * 10000) / 100;

  return {
    sheetWidthMm: roundMm(sheet.sheetWidthMm),
    sheetHeightMm: roundMm(sheet.sheetHeightMm),
    usableWidthMm,
    usableHeightMm,
    cardWidthMm: roundMm(card.cardWidthMm),
    cardHeightMm: roundMm(card.cardHeightMm),
    bleedMm: roundMm(card.bleedMm),
    slotWidthMm: roundMm(slotWidthMm),
    slotHeightMm: roundMm(slotHeightMm),
    rotated: useRotated,
    orientationComparison: {
      normal,
      rotated: rotatedFit,
    },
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
