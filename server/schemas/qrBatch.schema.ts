import { z } from 'zod';

const IMAGE_DATA_URL_REGEX =
  /^data:image\/(png|jpeg|jpg|webp|svg\+xml)(;charset=[a-zA-Z0-9-]+)?;base64,[A-Za-z0-9+/=]+$|^data:image\/svg\+xml(;charset=[a-zA-Z0-9-]+)?,.+$/;

const httpUrlSchema = z
  .string()
  .trim()
  .url('Must be a valid URL')
  .refine((val) => {
    try {
      const u = new URL(val);
      return u.protocol === 'http:' || u.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'URL must start with http:// or https://');

export const qrItemInputSchema = z.discriminatedUnion('sourceType', [
  z.object({
    sourceType: z.literal('url'),
    sourceValue: httpUrlSchema,
    label: z.string().trim().min(1).max(80).optional(),
    decodedText: z.string().trim().min(1).max(2048).optional(),
  }),
  z.object({
    sourceType: z.literal('image'),
    sourceValue: z
      .string()
      .trim()
      .regex(IMAGE_DATA_URL_REGEX, 'Image QR must be a valid image data URL'),
    label: z.string().trim().min(1).max(80).optional(),
    decodedText: z.string().trim().min(1).max(2048).optional(),
  }),
]);

export const createQrBatchSchema = z
  .object({
    name: z.string().trim().min(1, 'Batch name is required').max(120),
    items: z.array(qrItemInputSchema).max(1000).optional(),
    rawText: z.string().max(200_000).optional(),
  })
  .refine(
    (d) =>
      (d.items !== undefined && d.items.length > 0) ||
      (d.rawText !== undefined && d.rawText.trim().length > 0),
    {
      message: 'Provide at least one QR item in items or rawText',
      path: ['items'],
    },
  );

export const updateQrBatchSchema = z.object({
  name: z.string().trim().min(1, 'Batch name is required').max(120),
});

export const addQrItemsSchema = z
  .object({
    items: z.array(qrItemInputSchema).max(1000).optional(),
    rawText: z.string().max(200_000).optional(),
  })
  .refine(
    (d) =>
      (d.items !== undefined && d.items.length > 0) ||
      (d.rawText !== undefined && d.rawText.trim().length > 0),
    {
      message: 'Provide at least one QR item in items or rawText',
      path: ['items'],
    },
  );

export const swapQrItemsSchema = z.object({
  indexA: z.number().int().min(0),
  indexB: z.number().int().min(0),
});

export const reorderQrItemsSchema = z.object({
  orderedItemIds: z.array(z.string().trim().min(1)).min(1),
});

export type CreateQrBatchInput = z.infer<typeof createQrBatchSchema>;
export type UpdateQrBatchInput = z.infer<typeof updateQrBatchSchema>;
export type AddQrItemsInput = z.infer<typeof addQrItemsSchema>;
export type SwapQrItemsInput = z.infer<typeof swapQrItemsSchema>;
export type ReorderQrItemsInput = z.infer<typeof reorderQrItemsSchema>;
export type QrItemInput = z.infer<typeof qrItemInputSchema>;
