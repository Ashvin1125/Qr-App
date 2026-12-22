import { useState } from 'react';
import { Check, Grid2X2, Plus, RotateCw, Save, Trash2 } from 'lucide-react';
import type { LayoutCalculationResult, SheetConfig, SheetUnit, Unit } from '../../shared/types';
import { formatFromMm, fromDisplayUnit, toDisplayUnit } from '../lib/units';

interface Props {
  cardUnit: Unit;
  sheetUnit: SheetUnit;
  onSheetUnitChange: (unit: SheetUnit) => void;
  sheets: SheetConfig[];
  activeSheet: SheetConfig | null;
  layout: LayoutCalculationResult | null;
  layoutError: string | null;
  qrCount: number;
  onSelect: (sheet: SheetConfig) => void;
  onUpdate: (id: string, patch: Partial<Omit<SheetConfig, 'id' | 'createdAt' | 'updatedAt'>>) => Promise<void>;
  onCreate: (payload: Omit<SheetConfig, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onNext: () => void;
}

export function SheetStep({
  cardUnit,
  sheetUnit,
  onSheetUnitChange,
  sheets,
  activeSheet,
  layout,
  layoutError,
  qrCount,
  onSelect,
  onUpdate,
  onCreate,
  onDelete,
  onNext,
}: Props) {
  const [newName, setNewName] = useState('');
  const [showNew, setShowNew] = useState(false);

  if (!activeSheet) return null;

  // Sheet dimensions use sheetUnit (default: ft); margins & gaps use cardUnit (default: in)
  const setSheetDim = (key: 'sheetWidthMm' | 'sheetHeightMm', displayVal: string) => {
    const parsed = Number(displayVal);
    if (Number.isNaN(parsed) || parsed <= 0) return;
    void onUpdate(activeSheet.id, { [key]: fromDisplayUnit(parsed, sheetUnit) });
  };

  const setSpacingDim = (
    key: 'gapXMm' | 'gapYMm' | 'marginTopMm' | 'marginRightMm' | 'marginBottomMm' | 'marginLeftMm',
    displayVal: string,
  ) => {
    const parsed = Number(displayVal);
    if (Number.isNaN(parsed)) return;
    void onUpdate(activeSheet.id, { [key]: Math.max(0, fromDisplayUnit(parsed, cardUnit)) });
  };

  const handleCreateCustom = async () => {
    const labelW = toDisplayUnit(activeSheet.sheetWidthMm, sheetUnit);
    const labelH = toDisplayUnit(activeSheet.sheetHeightMm, sheetUnit);
    const name = newName.trim() || `Custom ${labelW}×${labelH} ${sheetUnit}`;
    await onCreate({
      name,
      sheetWidthMm: activeSheet.sheetWidthMm,
      sheetHeightMm: activeSheet.sheetHeightMm,
      marginTopMm: activeSheet.marginTopMm,
      marginRightMm: activeSheet.marginRightMm,
      marginBottomMm: activeSheet.marginBottomMm,
      marginLeftMm: activeSheet.marginLeftMm,
      gapXMm: activeSheet.gapXMm,
      gapYMm: activeSheet.gapYMm,
      allowRotate90: activeSheet.allowRotate90,
      showCropMarks: activeSheet.showCropMarks,
      showDieCutOutline: activeSheet.showDieCutOutline,
      dpi: activeSheet.dpi,
    });
    setNewName('');
    setShowNew(false);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <section className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80 lg:col-span-7">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">2. Sheet Measurements</h2>
            <p className="text-xs text-slate-500">
              Sheet size in <strong>{sheetUnit}</strong> • margins &amp; gaps in <strong>{cardUnit}</strong>.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] font-bold">
              {(['ft', 'in', 'mm'] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => onSheetUnitChange(u)}
                  className={`rounded-lg px-2.5 py-1 transition ${
                    sheetUnit === u ? 'bg-brand-700 text-white' : 'text-slate-600'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowNew((v) => !v)}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
            >
              <Plus className="h-3.5 w-3.5" />
              Save New
            </button>
          </div>
        </div>

        {/* Presets */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {sheets.map((s) => {
            const active = s.id === activeSheet.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => onSelect(s)}
                className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-left transition ${
                  active
                    ? 'border-brand-700 bg-brand-50 text-brand-700'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                }`}
              >
                <div>
                  <div className="text-xs font-bold">{s.name}</div>
                  <div className="text-[11px] opacity-75">
                    {formatFromMm(s.sheetWidthMm, sheetUnit)} × {formatFromMm(s.sheetHeightMm, sheetUnit)}
                  </div>
                </div>
                {active && <Check className="h-4 w-4 shrink-0" />}
              </button>
            );
          })}
        </div>

        {showNew && (
          <div className="flex gap-2 rounded-xl bg-brand-50 p-3 ring-1 ring-brand-100">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Custom preset name (e.g. 4×6 ft Acrylic)"
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
            />
            <button
              type="button"
              onClick={() => void handleCreateCustom()}
              className="inline-flex items-center gap-1 rounded-lg bg-brand-700 px-3 py-1.5 text-xs font-semibold text-white"
            >
              <Save className="h-3.5 w-3.5" /> Save
            </button>
          </div>
        )}

        {/* Sheet Dimensions (in sheetUnit, default ft) & Gaps (in cardUnit, default in) */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label className="text-xs font-medium text-slate-600">
            Sheet Width ({sheetUnit})
            <input
              type="number"
              step={sheetUnit === 'ft' ? '0.5' : sheetUnit === 'in' ? '0.5' : '1'}
              value={toDisplayUnit(activeSheet.sheetWidthMm, sheetUnit)}
              onChange={(e) => setSheetDim('sheetWidthMm', e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-slate-600">
            Sheet Height ({sheetUnit})
            <input
              type="number"
              step={sheetUnit === 'ft' ? '0.5' : sheetUnit === 'in' ? '0.5' : '1'}
              value={toDisplayUnit(activeSheet.sheetHeightMm, sheetUnit)}
              onChange={(e) => setSheetDim('sheetHeightMm', e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-slate-600">
            Gap X ({cardUnit})
            <input
              type="number"
              step={cardUnit === 'in' ? '0.05' : '0.5'}
              value={toDisplayUnit(activeSheet.gapXMm, cardUnit)}
              onChange={(e) => setSpacingDim('gapXMm', e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-slate-600">
            Gap Y ({cardUnit})
            <input
              type="number"
              step={cardUnit === 'in' ? '0.05' : '0.5'}
              value={toDisplayUnit(activeSheet.gapYMm, cardUnit)}
              onChange={(e) => setSpacingDim('gapYMm', e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
        </div>

        {/* Margins (in cardUnit, default in) */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {([
            ['marginTopMm', 'Top Margin'],
            ['marginRightMm', 'Right Margin'],
            ['marginBottomMm', 'Bottom Margin'],
            ['marginLeftMm', 'Left Margin'],
          ] as const).map(([key, label]) => (
            <label key={key} className="text-xs font-medium text-slate-600">
              {label} ({cardUnit})
              <input
                type="number"
                step={cardUnit === 'in' ? '0.05' : '0.5'}
                value={toDisplayUnit(activeSheet[key], cardUnit)}
                onChange={(e) => setSpacingDim(key, e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
          ))}
        </div>

        {/* Toggles */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void onUpdate(activeSheet.id, { allowRotate90: !activeSheet.allowRotate90 })}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
              activeSheet.allowRotate90
                ? 'border-brand-700 bg-brand-50 text-brand-700'
                : 'border-slate-200 bg-slate-50 text-slate-600'
            }`}
          >
            <RotateCw className="h-3.5 w-3.5" />
            Auto-Rotate 90° ({activeSheet.allowRotate90 ? 'ON' : 'OFF'})
          </button>

          <button
            type="button"
            onClick={() => void onUpdate(activeSheet.id, { showCropMarks: !activeSheet.showCropMarks })}
            className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
              activeSheet.showCropMarks
                ? 'border-brand-700 bg-brand-50 text-brand-700'
                : 'border-slate-200 bg-slate-50 text-slate-600'
            }`}
          >
            Crop Marks ({activeSheet.showCropMarks ? 'ON' : 'OFF'})
          </button>

          <button
            type="button"
            onClick={() => void onUpdate(activeSheet.id, { showDieCutOutline: !activeSheet.showDieCutOutline })}
            className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
              activeSheet.showDieCutOutline
                ? 'border-pink-600 bg-pink-50 text-pink-700'
                : 'border-slate-200 bg-slate-50 text-slate-600'
            }`}
          >
            Die-Cut Line ({activeSheet.showDieCutOutline ? 'ON' : 'OFF'})
          </button>

          {!activeSheet.id.startsWith('preset-') && (
            <button
              type="button"
              onClick={() => void onDelete(activeSheet.id)}
              className="ml-auto inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700"
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </button>
          )}
        </div>
      </section>

      {/* Auto-Fit Live Summary */}
      <section className="flex flex-col justify-between gap-4 rounded-2xl bg-brand-700 p-5 text-white shadow-md lg:col-span-5">
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-amber-300">
            <Grid2X2 className="h-5 w-5" />
            <h3 className="text-sm font-bold uppercase tracking-wide">Auto-Grid Summary</h3>
          </div>

          {layoutError ? (
            <div className="rounded-xl bg-rose-500/20 p-3 text-sm font-medium text-rose-100 ring-1 ring-rose-300/40">
              {layoutError}
            </div>
          ) : layout ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-white/10 p-3">
                  <div className="text-[11px] text-white/70">Cards / Sheet</div>
                  <div className="text-3xl font-extrabold text-amber-300">{layout.cardsPerSheet}</div>
                  <div className="text-[11px] text-white/80">
                    {layout.rows} rows × {layout.cols} cols
                  </div>
                </div>
                <div className="rounded-xl bg-white/10 p-3">
                  <div className="text-[11px] text-white/70">Utilization</div>
                  <div className="text-3xl font-extrabold">{layout.utilizationPct}%</div>
                  <div className="text-[11px] text-white/80">
                    {layout.rotated ? 'Rotated 90°' : 'Upright 0°'}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 rounded-xl bg-white/10 p-3 text-xs text-white/90">
                <div className="flex justify-between">
                  <span>Normal (0°) fit:</span>
                  <span className="font-semibold">
                    {layout.orientationComparison.normal.rows}×{layout.orientationComparison.normal.cols} ={' '}
                    {layout.orientationComparison.normal.perSheet}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Rotated (90°) fit:</span>
                  <span className="font-semibold">
                    {layout.orientationComparison.rotated.rows}×{layout.orientationComparison.rotated.cols} ={' '}
                    {layout.orientationComparison.rotated.perSheet}
                  </span>
                </div>
                <div className="flex justify-between border-t border-white/15 pt-1.5">
                  <span>QR Batch size:</span>
                  <span className="font-semibold">{qrCount > 0 ? `${qrCount} QRs → ${Math.ceil(qrCount / layout.cardsPerSheet)} sheet(s)` : 'Add QRs next'}</span>
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-white/80">Select or save a card template first to calculate grid capacity.</p>
          )}
        </div>

        <button
          type="button"
          onClick={onNext}
          className="w-full rounded-xl bg-amber-400 px-4 py-3 text-sm font-bold text-slate-900 hover:bg-amber-300"
        >
          Continue to QR Codes
        </button>
      </section>
    </div>
  );
}
