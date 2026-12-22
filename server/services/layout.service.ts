import type { LayoutCalculationResult } from '../../shared/types.js';
import { calculateSheetLayout } from '../engine/grid.js';
import type { CalculateLayoutInput } from '../schemas/sheet.schema.js';
import type { SheetService } from './sheet.service.js';
import type { TemplateService } from './template.service.js';

export class LayoutService {
  constructor(
    private readonly templateService: TemplateService,
    private readonly sheetService: SheetService,
  ) {}

  async calculate(input: CalculateLayoutInput): Promise<LayoutCalculationResult> {
    const card = input.card
      ? input.card
      : await this.templateService.getById(input.templateId!).then((t) => ({
          cardWidthMm: t.cardWidthMm,
          cardHeightMm: t.cardHeightMm,
          bleedMm: t.bleedMm,
          qrSlot: t.qrSlot,
        }));

    const sheet = input.sheet
      ? input.sheet
      : await this.sheetService.getById(input.sheetId!);

    return calculateSheetLayout(card, sheet, input.itemCount);
  }
}
