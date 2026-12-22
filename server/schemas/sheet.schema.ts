import { z } from 'zod';
import { qrSlotSchema } from './template.schema.js';

export const dpiSchema = z.union([z.literal(150), z.literal(300), z.literal(600)]);

const sheetFields = {
  name: z.string().trim().min(1, 'Sheet preset name is required').max(120),
  sheetWidthMm: z.number().finite().min(20).max(5000),
  sheetHeightMm: z.number().finite().min(20).max(5000),
  marginTopMm: z.number().finite().min(0).max(200).default(5),
  marginRightMm: z.number().finite().min(0).max(200).default(5),
  marginBottomMm: z.number().finite().min(0).max(200).default(5),
  marginLeftMm: z.number().finite().min(0).max(200).default(5),
  gapXMm: z.number().finite().min(0).max(100).default(3),
  gapYMm: z.number().finite().min(0).max(100).default(3),
  allowRotate90: z.boolean().default(true),
  showCropMarks: z.boolean().default(true),
  showDieCutOutline: z.boolean().default(false),
  dpi: dpiSchema.default(300),
};

export const createSheetSchema = z
  .object(sheetFields)
  .refine((s) => s.marginLeftMm + s.marginRightMm < s.sheetWidthMm, {
    message: 'Horizontal margins must be smaller than sheet width',
    path: ['marginLeftMm'],
  })
  .refine((s) => s.marginTopMm + s.marginBottomMm < s.sheetHeightMm, {
    message: 'Vertical margins must be smaller than sheet height',
    path: ['marginTopMm'],
  });

export const updateSheetSchema = z
  .object({
    name: sheetFields.name.optional(),
    sheetWidthMm: sheetFields.sheetWidthMm.optional(),
    sheetHeightMm: sheetFields.sheetHeightMm.optional(),
    marginTopMm: z.number().finite().min(0).max(200).optional(),
    marginRightMm: z.number().finite().min(0).max(200).optional(),
    marginBottomMm: z.number().finite().min(0).max(200).optional(),
    marginLeftMm: z.number().finite().min(0).max(200).optional(),
    gapXMm: z.number().finite().min(0).max(100).optional(),
    gapYMm: z.number().finite().min(0).max(100).optional(),
    allowRotate90: z.boolean().optional(),
    showCropMarks: z.boolean().optional(),
    showDieCutOutline: z.boolean().optional(),
    dpi: dpiSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update a sheet preset',
  });

const inlineCardSchema = z.object({
  cardWidthMm: z.number().finite().min(10).max(1000),
  cardHeightMm: z.number().finite().min(10).max(1000),
  bleedMm: z.number().finite().min(0).max(25).default(0),
  qrSlot: qrSlotSchema,
});

const inlineSheetSchema = z.object({
  sheetWidthMm: z.number().finite().min(20).max(5000),
  sheetHeightMm: z.number().finite().min(20).max(5000),
  marginTopMm: z.number().finite().min(0).max(200).default(5),
  marginRightMm: z.number().finite().min(0).max(200).default(5),
  marginBottomMm: z.number().finite().min(0).max(200).default(5),
  marginLeftMm: z.number().finite().min(0).max(200).default(5),
  gapXMm: z.number().finite().min(0).max(100).default(3),
  gapYMm: z.number().finite().min(0).max(100).default(3),
  allowRotate90: z.boolean().default(true),
});

export const calculateLayoutSchema = z
  .object({
    templateId: z.string().trim().min(1).optional(),
    sheetId: z.string().trim().min(1).optional(),
    card: inlineCardSchema.optional(),
    sheet: inlineSheetSchema.optional(),
    itemCount: z.number().int().min(1).max(2000).optional(),
  })
  .refine((d) => Boolean(d.templateId) || Boolean(d.card), {
    message: 'Provide either templateId or inline card dimensions',
    path: ['templateId'],
  })
  .refine((d) => Boolean(d.sheetId) || Boolean(d.sheet), {
    message: 'Provide either sheetId or inline sheet dimensions',
    path: ['sheetId'],
  });

export type CreateSheetInput = z.infer<typeof createSheetSchema>;
export type UpdateSheetInput = z.infer<typeof updateSheetSchema>;
export type CalculateLayoutInput = z.infer<typeof calculateLayoutSchema>;
