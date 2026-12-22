import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Share2,
} from 'lucide-react';
import QRCode from 'qrcode';
import type {
  CardTemplate,
  LayoutCalculationResult,
  QrBatch,
  SheetConfig,
  SheetUnit,
  Unit,
} from '../../shared/types';
import { formatFromMm } from '../lib/units';

interface Props {
  cardUnit: Unit;
  sheetUnit: SheetUnit;
  template: CardTemplate | null;
  sheet: SheetConfig | null;
  batch: QrBatch | null;
  layout: LayoutCalculationResult | null;
  onExportPdf: (opts: {
    showCropMarks: boolean;
    showDieCutOutline: boolean;
    showSheetFooter: boolean;
    showIdLabels: boolean;
    filename: string;
    share: boolean;
  }) => Promise<void>;
  onExportManifest: (filename: string) => Promise<void>;
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load error'));
    img.src = src;
  });
}

export function PreviewExportStep({
  cardUnit,
  sheetUnit,
  template,
  sheet,
  batch,
  layout,
  onExportPdf,
  onExportManifest,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [showCropMarks, setShowCropMarks] = useState(sheet?.showCropMarks ?? true);
  const [showDieCutOutline, setShowDieCutOutline] = useState(sheet?.showDieCutOutline ?? false);
  const [showSheetFooter, setShowSheetFooter] = useState(true);
  const [showIdLabels, setShowIdLabels] = useState(true);
  const [filename, setFilename] = useState('tepexia-print-sheet');
  const [exporting, setExporting] = useState(false);

  const totalSheets = layout?.totalSheets ?? 1;
  const safeSheetIdx = Math.min(sheetIdx, Math.max(0, totalSheets - 1));

  useEffect(() => {
    if (!template || !sheet || !layout || !canvasRef.current) return;
    let cancelled = false;

    const render = async () => {
      const canvas = canvasRef.current!;
      const maxPx = 960;
      const scale = Math.min(maxPx / layout.sheetWidthMm, maxPx / layout.sheetHeightMm);
      canvas.width = Math.round(layout.sheetWidthMm * scale);
      canvas.height = Math.round(layout.sheetHeightMm * scale);

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // White sheet background
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Subtle margin guide
      ctx.save();
      ctx.strokeStyle = '#cbd5e1';
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(
        sheet.marginLeftMm * scale,
        sheet.marginTopMm * scale,
        layout.usableWidthMm * scale,
        layout.usableHeightMm * scale,
      );
      ctx.restore();

      const tplImg = await loadImg(template.imageDataUrl);
      if (cancelled) return;

      const sheetSlots = layout.slots.filter((s) => s.sheetIndex === safeSheetIdx);

      for (const slot of sheetSlots) {
        const tx = slot.trimBox.xMm * scale;
        const ty = slot.trimBox.yMm * scale;
        const tw = slot.trimBox.widthMm * scale;
        const th = slot.trimBox.heightMm * scale;

        // Draw card artwork (90° CW when rotated)
        ctx.save();
        if (slot.rotated) {
          ctx.translate(tx + tw, ty);
          ctx.rotate(Math.PI / 2);
          ctx.drawImage(tplImg, 0, 0, th, tw);
        } else {
          ctx.drawImage(tplImg, tx, ty, tw, th);
        }
        ctx.restore();

        // White QR frame backing
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(
          slot.qrSlotBox.xMm * scale,
          slot.qrSlotBox.yMm * scale,
          slot.qrSlotBox.widthMm * scale,
          slot.qrSlotBox.heightMm * scale,
        );

        const item = batch?.items[slot.slotIndex];
        const qx = slot.qrCodeBox.xMm * scale;
        const qy = slot.qrCodeBox.yMm * scale;
        const qs = slot.qrCodeBox.widthMm * scale;

        if (item) {
          if (item.sourceType === 'url') {
            const qr = QRCode.create(item.sourceValue, { errorCorrectionLevel: 'M' });
            const n = qr.modules.size;
            const mod = qs / n;
            ctx.fillStyle = '#000000';
            for (let r = 0; r < n; r++) {
              for (let c = 0; c < n; c++) {
                if (qr.modules.get(r, c)) {
                  ctx.fillRect(qx + c * mod, qy + r * mod, mod + 0.4, mod + 0.4);
                }
              }
            }
          } else {
            const qrImg = await loadImg(item.sourceValue);
            if (!cancelled) ctx.drawImage(qrImg, qx, qy, qs, qs);
          }
        } else {
          // Placeholder outline when previewing before QR upload
          ctx.strokeStyle = '#94a3b8';
          ctx.strokeRect(qx, qy, qs, qs);
        }

        if (showDieCutOutline) {
          ctx.strokeStyle = '#ec008c';
          ctx.lineWidth = 1;
          ctx.strokeRect(tx, ty, tw, th);
        }

        if (showCropMarks) {
          const mark = 3 * scale;
          const gap = 1 * scale;
          const bL = slot.bleedBox.xMm * scale;
          const bR = (slot.bleedBox.xMm + slot.bleedBox.widthMm) * scale;
          const bT = slot.bleedBox.yMm * scale;
          const bB = (slot.bleedBox.yMm + slot.bleedBox.heightMm) * scale;
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          // TL
          ctx.moveTo(bL - gap - mark, ty); ctx.lineTo(bL - gap, ty);
          ctx.moveTo(tx, bT - gap - mark); ctx.lineTo(tx, bT - gap);
          // TR
          ctx.moveTo(bR + gap, ty); ctx.lineTo(bR + gap + mark, ty);
          ctx.moveTo(tx + tw, bT - gap - mark); ctx.lineTo(tx + tw, bT - gap);
          // BL
          ctx.moveTo(bL - gap - mark, ty + th); ctx.lineTo(bL - gap, ty + th);
          ctx.moveTo(tx, bB + gap); ctx.lineTo(tx, bB + gap + mark);
          // BR
          ctx.moveTo(bR + gap, ty + th); ctx.lineTo(bR + gap + mark, ty + th);
          ctx.moveTo(tx + tw, bB + gap); ctx.lineTo(tx + tw, bB + gap + mark);
          ctx.stroke();
        }

        if (showIdLabels && item?.label) {
          ctx.fillStyle = '#334155';
          ctx.font = `bold ${Math.max(8, Math.round(1.9 * scale))}px sans-serif`;
          ctx.fillText(item.label, tx + 2, ty + th + Math.max(8, 2.2 * scale));
        }
      }

      if (showSheetFooter) {
        ctx.fillStyle = '#64748b';
        ctx.font = `${Math.max(9, Math.round(2.2 * scale))}px sans-serif`;
        ctx.fillText(
          `Sheet ${safeSheetIdx + 1}/${totalSheets}  •  ${template.name}  •  ${layout.rows}×${layout.cols} (${layout.cardsPerSheet}/sheet)`,
          sheet.marginLeftMm * scale,
          canvas.height - Math.max(6, 1.5 * scale),
        );
      }
    };

    void render();
    return () => {
      cancelled = true;
    };
  }, [template, sheet, batch, layout, safeSheetIdx, showCropMarks, showDieCutOutline, showIdLabels, showSheetFooter, totalSheets]);

  const ready = Boolean(template && sheet && batch && batch.items.length > 0 && layout);

  const runExport = async (share: boolean) => {
    setExporting(true);
    try {
      await onExportPdf({ showCropMarks, showDieCutOutline, showSheetFooter, showIdLabels, filename, share });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* Live Sheet Preview */}
      <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80 lg:col-span-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">4. Live Sheet Preview</h2>
            <p className="text-xs text-slate-500">
              {layout
                ? `Sheet ${formatFromMm(layout.sheetWidthMm, sheetUnit)} × ${formatFromMm(layout.sheetHeightMm, sheetUnit)} • Card ${formatFromMm(layout.cardWidthMm, cardUnit)} × ${formatFromMm(layout.cardHeightMm, cardUnit)} • ${layout.cardsPerSheet}/sheet`
                : 'Select a template and sheet to preview.'}
            </p>
          </div>
          {totalSheets > 1 && (
            <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                disabled={safeSheetIdx === 0}
                onClick={() => setSheetIdx((i) => Math.max(0, i - 1))}
                className="rounded-lg bg-white p-1.5 shadow-sm disabled:opacity-30"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-2 text-xs font-bold text-slate-700">
                Sheet {safeSheetIdx + 1} / {totalSheets}
              </span>
              <button
                type="button"
                disabled={safeSheetIdx >= totalSheets - 1}
                onClick={() => setSheetIdx((i) => Math.min(totalSheets - 1, i + 1))}
                className="rounded-lg bg-white p-1.5 shadow-sm disabled:opacity-30"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        <div className="flex justify-center overflow-auto rounded-2xl bg-slate-200/70 p-4">
          {template && layout ? (
            <canvas
              ref={canvasRef}
              className="max-h-[600px] w-auto max-w-full rounded bg-white shadow-lg ring-1 ring-slate-300"
            />
          ) : (
            <div className="flex h-64 w-full items-center justify-center text-sm text-slate-500">
              Complete Step 1 (Template) and Step 2 (Sheet) to render preview.
            </div>
          )}
        </div>
      </section>

      {/* Export Controls */}
      <section className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80 lg:col-span-4">
        <h3 className="text-sm font-bold text-slate-900">Export Print Files</h3>

        <label className="block text-xs font-semibold text-slate-600">
          Output Filename
          <input
            type="text"
            value={filename}
            onChange={(e) => setFilename(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </label>

        <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-xs ring-1 ring-slate-200/80">
          {[
            ['Crop marks', showCropMarks, setShowCropMarks],
            ['Magenta die-cut outline', showDieCutOutline, setShowDieCutOutline],
            ['Sheet footer info', showSheetFooter, setShowSheetFooter],
            ['Short ID labels (NFC pairing)', showIdLabels, setShowIdLabels],
          ].map(([label, val, setter]) => (
            <label key={label as string} className="flex cursor-pointer items-center justify-between">
              <span className="font-medium text-slate-700">{label as string}</span>
              <input
                type="checkbox"
                checked={val as boolean}
                onChange={(e) => (setter as (v: boolean) => void)(e.target.checked)}
                className="h-4 w-4 rounded accent-brand-700"
              />
            </label>
          ))}
        </div>

        <div className="space-y-2">
          <button
            type="button"
            disabled={!ready || exporting}
            onClick={() => void runExport(false)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 py-3 text-sm font-bold text-white hover:bg-brand-800 disabled:opacity-40"
          >
            <Download className="h-4 w-4" />
            {exporting ? 'Generating PDF...' : 'Download Print PDF'}
          </button>

          <button
            type="button"
            disabled={!ready || exporting}
            onClick={() => void runExport(true)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-bold text-slate-900 hover:bg-amber-300 disabled:opacity-40"
          >
            <Share2 className="h-4 w-4" />
            Share PDF (Phone / Print App)
          </button>

          <button
            type="button"
            disabled={!ready || exporting}
            onClick={() => void onExportManifest(`${filename}-manifest`)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Download CSV Pairing Manifest
          </button>
        </div>

        {!ready && (
          <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800 ring-1 ring-amber-200">
            Save a <strong>Card Template</strong> (Step 1) and add at least one <strong>QR Code</strong> (Step 3) to enable export.
          </p>
        )}
      </section>
    </div>
  );
}
