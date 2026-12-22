import { calculateSheetLayout } from '../engine/grid.js';
import { generateManifestCsv, generatePrintPdf } from '../engine/pdfExporter.js';
import type { ExportManifestInput, ExportPdfInput } from '../schemas/export.schema.js';
import type { QrBatchService } from './qrBatch.service.js';
import type { SheetService } from './sheet.service.js';
import type { TemplateService } from './template.service.js';

function sanitizeFilename(raw: string, ext: string): string {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  const base = cleaned || 'tepexia-sheet';
  return base.toLowerCase().endsWith(ext) ? base : `${base}${ext}`;
}

export class ExportService {
  constructor(
    private readonly templateService: TemplateService,
    private readonly sheetService: SheetService,
    private readonly qrBatchService: QrBatchService,
  ) {}

  async exportPdf(input: ExportPdfInput) {
    const [template, sheet, batch] = await Promise.all([
      this.templateService.getById(input.templateId),
      this.sheetService.getById(input.sheetId),
      this.qrBatchService.getById(input.batchId),
    ]);

    const layout = calculateSheetLayout(
      {
        cardWidthMm: template.cardWidthMm,
        cardHeightMm: template.cardHeightMm,
        bleedMm: template.bleedMm,
        qrSlot: template.qrSlot,
      },
      sheet,
      batch.items.length,
    );

    const bytes = await generatePrintPdf(template, sheet, batch, layout, {
      showCropMarks: input.showCropMarks ?? sheet.showCropMarks,
      showDieCutOutline: input.showDieCutOutline ?? sheet.showDieCutOutline,
      showSheetFooter: input.showSheetFooter,
      showIdLabels: input.showIdLabels,
    });

    const filename = sanitizeFilename(
      input.filename ?? `${template.name}-${batch.name}`,
      '.pdf',
    );

    return {
      bytes,
      filename,
      pages: layout.totalSheets,
      cards: batch.items.length,
      duplicates: batch.duplicateCount,
    };
  }

  async exportManifest(input: ExportManifestInput) {
    const [template, sheet, batch] = await Promise.all([
      this.templateService.getById(input.templateId),
      this.sheetService.getById(input.sheetId),
      this.qrBatchService.getById(input.batchId),
    ]);

    const layout = calculateSheetLayout(
      {
        cardWidthMm: template.cardWidthMm,
        cardHeightMm: template.cardHeightMm,
        bleedMm: template.bleedMm,
        qrSlot: template.qrSlot,
      },
      sheet,
      batch.items.length,
    );

    const csv = generateManifestCsv(template, sheet, batch, layout);
    const filename = sanitizeFilename(
      input.filename ?? `${template.name}-${batch.name}-manifest`,
      '.csv',
    );

    return {
      csv,
      filename,
      pages: layout.totalSheets,
      cards: batch.items.length,
      duplicates: batch.duplicateCount,
    };
  }
}
