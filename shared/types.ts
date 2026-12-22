export type Unit = 'mm' | 'in';
export type SheetUnit = 'mm' | 'in' | 'ft';

/** Standard REST API success envelope */
export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta?: Record<string, unknown>;
}

/** Standard REST API error envelope */
export interface ApiError {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export type ApiResponse<T> = ApiSuccess<T> | ApiError;

/** GET /api/v1/health payload */
export interface HealthStatus {
  status: 'ok';
  service: string;
  version: string;
  apiVersion: string;
  timestamp: string;
  uptimeSeconds: number;
}

/** Shared domain types (used by upcoming REST resources) */
export interface QrSlot {
  x: number;
  y: number;
  width: number;
  height: number;
  paddingPct: number;
  cornerRadiusMm: number;
}

export interface CardTemplate {
  id: string;
  name: string;
  imageDataUrl: string;
  cardWidthMm: number;
  cardHeightMm: number;
  cornerRadiusMm: number;
  bleedMm: number;
  qrSlot: QrSlot;
  createdAt: string;
  updatedAt: string;
}

export interface SheetConfig {
  id: string;
  name: string;
  sheetWidthMm: number;
  sheetHeightMm: number;
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  gapXMm: number;
  gapYMm: number;
  allowRotate90: boolean;
  showCropMarks: boolean;
  showDieCutOutline: boolean;
  dpi: 150 | 300 | 600;
  createdAt: string;
  updatedAt: string;
}

export interface QrItem {
  id: string;
  label?: string;
  sourceType: 'image' | 'url';
  sourceValue: string;
  decodedText?: string;
}

export interface QrBatchDuplicate {
  key: string;
  indices: number[];
  itemIds: string[];
}

export interface QrBatch {
  id: string;
  name: string;
  items: QrItem[];
  duplicateCount: number;
  duplicates: QrBatchDuplicate[];
  createdAt: string;
  updatedAt: string;
}

export interface RectMm {
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
}

export interface OrientationFit {
  rows: number;
  cols: number;
  perSheet: number;
}

export interface PlacedSlot {
  slotIndex: number;
  sheetIndex: number;
  row: number;
  col: number;
  rotated: boolean;
  /** Outer box including bleed */
  bleedBox: RectMm;
  /** Final cut/trim card rectangle */
  trimBox: RectMm;
  /** Calibrated white QR frame mapped into sheet coordinates */
  qrSlotBox: RectMm;
  /** Square 1:1 padded QR code box inside qrSlotBox */
  qrCodeBox: RectMm;
}

export interface LayoutCalculationResult {
  sheetWidthMm: number;
  sheetHeightMm: number;
  usableWidthMm: number;
  usableHeightMm: number;
  cardWidthMm: number;
  cardHeightMm: number;
  bleedMm: number;
  slotWidthMm: number;
  slotHeightMm: number;
  rotated: boolean;
  orientationComparison: {
    normal: OrientationFit;
    rotated: OrientationFit;
  };
  rows: number;
  cols: number;
  cardsPerSheet: number;
  itemCount: number;
  totalSheets: number;
  utilizationPct: number;
  gridOriginXMm: number;
  gridOriginYMm: number;
  slots: PlacedSlot[];
}
