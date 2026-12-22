import { z } from 'zod';

export const exportPdfSchema = z.object({
  templateId: z.string().trim().min(1, 'templateId is required'),
  sheetId: z.string().trim().min(1, 'sheetId is required'),
  batchId: z.string().trim().min(1, 'batchId is required'),
  showCropMarks: z.boolean().optional(),
  showDieCutOutline: z.boolean().optional(),
  showSheetFooter: z.boolean().default(true),
  showIdLabels: z.boolean().default(true),
  filename: z.string().trim().min(1).max(120).optional(),
});

export const exportManifestSchema = z.object({
  templateId: z.string().trim().min(1, 'templateId is required'),
  sheetId: z.string().trim().min(1, 'sheetId is required'),
  batchId: z.string().trim().min(1, 'batchId is required'),
  filename: z.string().trim().min(1).max(120).optional(),
});

export type ExportPdfInput = z.infer<typeof exportPdfSchema>;
export type ExportManifestInput = z.infer<typeof exportManifestSchema>;
