import { z } from 'zod';

const IMAGE_DATA_URL_REGEX =
  /^data:image\/(png|jpeg|jpg|webp|svg\+xml)(;charset=[a-zA-Z0-9-]+)?;base64,[A-Za-z0-9+/=]+$|^data:image\/svg\+xml(;charset=[a-zA-Z0-9-]+)?,.+$/;

export const qrSlotSchema = z
  .object({
    x: z.number().finite().min(0).max(1),
    y: z.number().finite().min(0).max(1),
    width: z.number().finite().gt(0).max(1),
    height: z.number().finite().gt(0).max(1),
    paddingPct: z.number().finite().min(0).max(30).default(6),
    cornerRadiusMm: z.number().finite().min(0).max(20).default(0),
  })
  .refine((s) => s.x + s.width <= 1.0001, {
    message: 'QR slot exceeds right edge of card (x + width must be <= 1)',
    path: ['width'],
  })
  .refine((s) => s.y + s.height <= 1.0001, {
    message: 'QR slot exceeds bottom edge of card (y + height must be <= 1)',
    path: ['height'],
  });

export const qrSlotPatchSchema = z.object({
  x: z.number().finite().min(0).max(1).optional(),
  y: z.number().finite().min(0).max(1).optional(),
  width: z.number().finite().gt(0).max(1).optional(),
  height: z.number().finite().gt(0).max(1).optional(),
  paddingPct: z.number().finite().min(0).max(30).optional(),
  cornerRadiusMm: z.number().finite().min(0).max(20).optional(),
});

export const createTemplateSchema = z.object({
  name: z.string().trim().min(1, 'Template name is required').max(120),
  imageDataUrl: z
    .string()
    .trim()
    .min(1, 'Card artwork imageDataUrl is required')
    .regex(
      IMAGE_DATA_URL_REGEX,
      'imageDataUrl must be a valid image data URL (png, jpeg, webp, or svg+xml)',
    ),
  cardWidthMm: z.number().finite().min(10).max(1000),
  cardHeightMm: z.number().finite().min(10).max(1000),
  cornerRadiusMm: z.number().finite().min(0).max(100).default(0),
  bleedMm: z.number().finite().min(0).max(25).default(0),
  qrSlot: qrSlotSchema,
});

export const updateTemplateSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    imageDataUrl: z
      .string()
      .trim()
      .min(1)
      .regex(
        IMAGE_DATA_URL_REGEX,
        'imageDataUrl must be a valid image data URL (png, jpeg, webp, or svg+xml)',
      )
      .optional(),
    cardWidthMm: z.number().finite().min(10).max(1000).optional(),
    cardHeightMm: z.number().finite().min(10).max(1000).optional(),
    cornerRadiusMm: z.number().finite().min(0).max(100).optional(),
    bleedMm: z.number().finite().min(0).max(25).optional(),
    qrSlot: qrSlotPatchSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update a template',
  });

export type CreateTemplateInput = z.infer<typeof createTemplateSchema>;
export type UpdateTemplateInput = z.infer<typeof updateTemplateSchema>;
