import { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ImagePlus,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { CardTemplate, QrSlot, Unit } from '../../shared/types';
import { autoDetectQrSlotWithInfo } from '../lib/qrDetect';
import { readFileAsDataUrl } from '../lib/qrImport';
import { fromDisplayUnit, toDisplayUnit } from '../lib/units';

interface Props {
  unit: Unit;
  templates: CardTemplate[];
  activeTemplate: CardTemplate | null;
  onSelect: (tpl: CardTemplate) => void;
  onSaveNew: (payload: Omit<CardTemplate, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onUpdate: (id: string, payload: Partial<Omit<CardTemplate, 'id' | 'createdAt' | 'updatedAt'>>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
  onNext: () => void;
}

const CARD_PRESETS = [
  { label: '4 × 4 in Card', w: 101.6, h: 101.6, r: 6.35, bleed: 3.175 },
  { label: '3 × 3 in Card', w: 76.2, h: 76.2, r: 4.76, bleed: 3.175 },
  { label: '4 × 6 in Standee', w: 101.6, h: 152.4, r: 6.35, bleed: 3.175 },
  { label: 'CR80 (3.37 × 2.13 in)', w: 85.6, h: 54, r: 3.18, bleed: 2 },
];

const DEFAULT_SLOT: QrSlot = {
  x: 0.52,
  y: 0.48,
  width: 0.4,
  height: 0.42,
  paddingPct: 6,
  cornerRadiusMm: 1.5,
};

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';

interface DragState {
  mode: DragMode;
  startX: number;
  startY: number;
  orig: QrSlot;
}

const MIN_SLOT_SIZE = 0.08;

export function TemplateStep({
  unit,
  templates,
  activeTemplate,
  onSelect,
  onSaveNew,
  onUpdate,
  onDelete,
  onNotify,
  onNext,
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const [dragging, setDragging] = useState(false);

  const [name, setName] = useState(activeTemplate?.name ?? 'Tepexia 3-in-1 Card');
  const [imageDataUrl, setImageDataUrl] = useState(activeTemplate?.imageDataUrl ?? '');
  const [cardWidthMm, setCardWidthMm] = useState(activeTemplate?.cardWidthMm ?? 101.6);
  const [cardHeightMm, setCardHeightMm] = useState(activeTemplate?.cardHeightMm ?? 101.6);
  const [cornerRadiusMm, setCornerRadiusMm] = useState(activeTemplate?.cornerRadiusMm ?? 6.35);
  const [bleedMm, setBleedMm] = useState(activeTemplate?.bleedMm ?? 3.175);
  const [qrSlot, setQrSlot] = useState<QrSlot>(activeTemplate?.qrSlot ?? DEFAULT_SLOT);
  const [nudgeStep, setNudgeStep] = useState(0.01);
  const [detecting, setDetecting] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadTemplateIntoForm = (tpl: CardTemplate) => {
    onSelect(tpl);
    setName(tpl.name);
    setImageDataUrl(tpl.imageDataUrl);
    setCardWidthMm(tpl.cardWidthMm);
    setCardHeightMm(tpl.cardHeightMm);
    setCornerRadiusMm(tpl.cornerRadiusMm);
    setBleedMm(tpl.bleedMm);
    setQrSlot(tpl.qrSlot);
  };

  const handleFilePick = async (file?: File) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg)$/i.test(file.type)) {
      onNotify('Please upload a PNG or JPG card image (for crisp PDF export).', 'err');
      return;
    }
    try {
      const url = await readFileAsDataUrl(file);
      setImageDataUrl(url);
      if (!name.trim()) setName(file.name.replace(/\.[^.]+$/, ''));
      const detected = await autoDetectQrSlotWithInfo(url);
      if (detected) {
        setQrSlot(detected.slot);
        onNotify(
          detected.method === 'qr-code'
            ? 'Card loaded — snapped exactly to the QR code!'
            : 'Card loaded — snapped to the white QR frame!',
        );
      } else {
        onNotify('Card loaded. Drag the blue box onto your QR area.');
      }
    } catch {
      onNotify('Could not read that image file.', 'err');
    }
  };

  const handleAutoDetect = async () => {
    if (!imageDataUrl) return;
    setDetecting(true);
    try {
      const detected = await autoDetectQrSlotWithInfo(imageDataUrl);
      if (detected) {
        setQrSlot(detected.slot);
        onNotify(
          detected.method === 'qr-code'
            ? 'Snapped exactly to the QR code!'
            : 'Snapped to the white QR frame!',
        );
      } else {
        onNotify('Could not auto-detect clearly — drag or nudge the box manually.', 'err');
      }
    } finally {
      setDetecting(false);
    }
  };

  const updateSlot = (patch: Partial<QrSlot>) => {
    setQrSlot((prev) => {
      const width = clamp(patch.width ?? prev.width, 0.08, 0.95);
      const height = clamp(patch.height ?? prev.height, 0.08, 0.95);
      const x = clamp(patch.x ?? prev.x, 0, 1 - width);
      const y = clamp(patch.y ?? prev.y, 0, 1 - height);
      return {
        x: Math.round(x * 10000) / 10000,
        y: Math.round(y * 10000) / 10000,
        width: Math.round(width * 10000) / 10000,
        height: Math.round(height * 10000) / 10000,
        paddingPct: patch.paddingPct ?? prev.paddingPct,
        cornerRadiusMm: patch.cornerRadiusMm ?? prev.cornerRadiusMm,
      };
    });
  };

  const startDrag = (mode: DragMode) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...qrSlot },
    };
    setDragging(true);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dx = (e.clientX - drag.startX) / rect.width;
    const dy = (e.clientY - drag.startY) / rect.height;
    const { orig, mode } = drag;

    if (mode === 'move') {
      updateSlot({ x: orig.x + dx, y: orig.y + dy });
      return;
    }

    let left = orig.x;
    let right = orig.x + orig.width;
    let top = orig.y;
    let bottom = orig.y + orig.height;

    if (mode.includes('w')) left = clamp(orig.x + dx, 0, right - MIN_SLOT_SIZE);
    if (mode.includes('e')) right = clamp(orig.x + orig.width + dx, left + MIN_SLOT_SIZE, 1);
    if (mode.includes('n')) top = clamp(orig.y + dy, 0, bottom - MIN_SLOT_SIZE);
    if (mode.includes('s')) bottom = clamp(orig.y + orig.height + dy, top + MIN_SLOT_SIZE, 1);

    setQrSlot((prev) => ({
      ...prev,
      x: Math.round(left * 10000) / 10000,
      y: Math.round(top * 10000) / 10000,
      width: Math.round((right - left) * 10000) / 10000,
      height: Math.round((bottom - top) * 10000) / 10000,
    }));
  };

  const onPointerUp = () => {
    dragRef.current = null;
    setDragging(false);
  };

  const handleSave = async (asNew: boolean) => {
    if (!imageDataUrl) {
      onNotify('Upload a card image first.', 'err');
      return;
    }
    if (!name.trim()) {
      onNotify('Enter a template name.', 'err');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        imageDataUrl,
        cardWidthMm,
        cardHeightMm,
        cornerRadiusMm,
        bleedMm,
        qrSlot,
      };
      if (asNew || !activeTemplate) {
        await onSaveNew(payload);
      } else {
        await onUpdate(activeTemplate.id, payload);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Saved templates strip */}
      {templates.length > 0 && (
        <section className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/80">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Saved Templates ({templates.length})
            </h2>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {templates.map((tpl) => {
              const selected = activeTemplate?.id === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => loadTemplateIntoForm(tpl)}
                  className={`flex shrink-0 items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left text-xs transition ${
                    selected
                      ? 'border-brand-700 bg-brand-50 font-semibold text-brand-700'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <img
                    src={tpl.imageDataUrl}
                    alt={tpl.name}
                    className="h-8 w-8 rounded-md object-cover ring-1 ring-slate-200"
                  />
                  <div>
                    <div className="max-w-[120px] truncate">{tpl.name}</div>
                    <div className="text-[10px] font-normal text-slate-500">
                      {toDisplayUnit(tpl.cardWidthMm, unit)}×{toDisplayUnit(tpl.cardHeightMm, unit)} {unit}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Interactive QR Slot Canvas */}
        <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80 lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">1. Card Artwork &amp; QR Box</h2>
              <p className="text-xs text-slate-500">
                Upload your review card and place the blue box over the QR frame.
              </p>
            </div>
            <div className="flex gap-2">
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg"
                className="hidden"
                onChange={(e) => void handleFilePick(e.target.files?.[0])}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand-700 px-3 py-2 text-xs font-semibold text-white hover:bg-brand-800"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                {imageDataUrl ? 'Change Image' : 'Upload Card'}
              </button>
              {imageDataUrl && (
                <button
                  type="button"
                  disabled={detecting}
                  onClick={() => void handleAutoDetect()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-100 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-200 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {detecting ? 'Scanning...' : 'Auto-Detect'}
                </button>
              )}
            </div>
          </div>

          {!imageDataUrl ? (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex h-64 w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 text-center transition hover:border-brand-600 hover:bg-brand-50/40"
            >
              <ImagePlus className="mb-2 h-8 w-8 text-slate-400" />
              <span className="text-sm font-semibold text-slate-700">Tap to pick card reference image</span>
              <span className="mt-0.5 text-xs text-slate-500">PNG or JPG (e.g., Tepexia 3-in-1 Connect Card)</span>
            </button>
          ) : (
            <div className="space-y-3">
              <div className="flex justify-center rounded-2xl bg-slate-100 p-4">
                <div
                  ref={stageRef}
                  className="relative max-h-[420px] w-full max-w-[380px] select-none rounded-xl shadow-md ring-1 ring-slate-300"
                  style={{ aspectRatio: `${cardWidthMm} / ${cardHeightMm}` }}
                >
                  <img
                    src={imageDataUrl}
                    alt="Card template"
                    className="pointer-events-none h-full w-full rounded-xl object-fill"
                    draggable={false}
                  />
                  {/* Draggable & touch-resizable QR Slot Box */}
                  <div
                    onPointerDown={startDrag('move')}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}
                    onPointerCancel={onPointerUp}
                    className="absolute flex cursor-grab touch-none items-center justify-center rounded-lg border-2 border-brand-700 bg-brand-700/20 shadow-sm active:cursor-grabbing"
                    style={{
                      left: `${qrSlot.x * 100}%`,
                      top: `${qrSlot.y * 100}%`,
                      width: `${qrSlot.width * 100}%`,
                      height: `${qrSlot.height * 100}%`,
                    }}
                  >
                    <div
                      className="pointer-events-none flex h-full w-full items-center justify-center border border-dashed border-white/90 text-[10px] font-bold text-white drop-shadow"
                      style={{ margin: `${qrSlot.paddingPct}%` }}
                    >
                      QR
                    </div>

                    {/* Live size badge while dragging or resizing */}
                    {dragging && (
                      <div className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-900/90 px-2 py-0.5 text-[10px] font-bold text-white shadow">
                        {Math.round(qrSlot.width * 100)}% × {Math.round(qrSlot.height * 100)}%
                      </div>
                    )}

                    {/* 4 Corner touch-friendly resize handles (large 36px hit target) */}
                    {([
                      { mode: 'nw', pos: '-left-4 -top-4 cursor-nwse-resize', label: 'Resize top-left' },
                      { mode: 'ne', pos: '-right-4 -top-4 cursor-nesw-resize', label: 'Resize top-right' },
                      { mode: 'sw', pos: '-bottom-4 -left-4 cursor-nesw-resize', label: 'Resize bottom-left' },
                      { mode: 'se', pos: '-bottom-4 -right-4 cursor-nwse-resize', label: 'Resize bottom-right' },
                    ] as const).map((h) => (
                      <button
                        key={h.mode}
                        type="button"
                        aria-label={h.label}
                        onPointerDown={startDrag(h.mode)}
                        onPointerMove={onPointerMove}
                        onPointerUp={onPointerUp}
                        onPointerCancel={onPointerUp}
                        className={`absolute flex h-9 w-9 touch-none items-center justify-center ${h.pos}`}
                      >
                        <span className="h-4 w-4 rounded-full border-2 border-brand-700 bg-white shadow-md" />
                      </button>
                    ))}

                    {/* 4 Edge touch-friendly resize handles */}
                    {([
                      { mode: 'n', pos: '-top-3 left-1/2 -translate-x-1/2 h-6 w-10 cursor-ns-resize', bar: 'h-1.5 w-6' },
                      { mode: 's', pos: '-bottom-3 left-1/2 -translate-x-1/2 h-6 w-10 cursor-ns-resize', bar: 'h-1.5 w-6' },
                      { mode: 'w', pos: '-left-3 top-1/2 -translate-y-1/2 h-10 w-6 cursor-ew-resize', bar: 'h-6 w-1.5' },
                      { mode: 'e', pos: '-right-3 top-1/2 -translate-y-1/2 h-10 w-6 cursor-ew-resize', bar: 'h-6 w-1.5' },
                    ] as const).map((h) => (
                      <button
                        key={h.mode}
                        type="button"
                        aria-label={`Resize ${h.mode}`}
                        onPointerDown={startDrag(h.mode)}
                        onPointerMove={onPointerMove}
                        onPointerUp={onPointerUp}
                        onPointerCancel={onPointerUp}
                        className={`absolute flex touch-none items-center justify-center ${h.pos}`}
                      >
                        <span className={`rounded-full border border-brand-700 bg-amber-300 shadow ${h.bar}`} />
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <p className="text-center text-[11px] font-medium text-slate-500">
                Drag inside the box to move • Drag white corners or yellow edges to resize by touch
              </p>

              {/* Mobile-friendly fine nudge pad */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200/80">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Nudge left"
                    onClick={() => updateSlot({ x: qrSlot.x - nudgeStep })}
                    className="rounded-lg bg-white p-2 shadow-sm ring-1 ring-slate-200 active:bg-slate-100"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div className="flex flex-col gap-1.5">
                    <button
                      type="button"
                      aria-label="Nudge up"
                      onClick={() => updateSlot({ y: qrSlot.y - nudgeStep })}
                      className="rounded-lg bg-white p-2 shadow-sm ring-1 ring-slate-200 active:bg-slate-100"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Nudge down"
                      onClick={() => updateSlot({ y: qrSlot.y + nudgeStep })}
                      className="rounded-lg bg-white p-2 shadow-sm ring-1 ring-slate-200 active:bg-slate-100"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                  </div>
                  <button
                    type="button"
                    aria-label="Nudge right"
                    onClick={() => updateSlot({ x: qrSlot.x + nudgeStep })}
                    className="rounded-lg bg-white p-2 shadow-sm ring-1 ring-slate-200 active:bg-slate-100"
                  >
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-1 text-right">
                  <div className="text-[11px] font-medium text-slate-500">Nudge Step</div>
                  <div className="inline-flex rounded-lg bg-white p-0.5 ring-1 ring-slate-200">
                    {[
                      { label: 'Fine', v: 0.004 },
                      { label: 'Med', v: 0.015 },
                      { label: 'Big', v: 0.04 },
                    ].map((s) => (
                      <button
                        key={s.label}
                        type="button"
                        onClick={() => setNudgeStep(s.v)}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                          nudgeStep === s.v ? 'bg-brand-700 text-white' : 'text-slate-600'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Card Dimensions & QR Sliders */}
        <section className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80 lg:col-span-5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Template Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Tepexia 3-in-1 Card"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100"
            />
          </div>

          <div>
            <div className="mb-1.5 text-xs font-semibold text-slate-600">Quick Card Sizes</div>
            <div className="grid grid-cols-2 gap-1.5">
              {CARD_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setCardWidthMm(p.w);
                    setCardHeightMm(p.h);
                    setCornerRadiusMm(p.r);
                    setBleedMm(p.bleed);
                  }}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-left text-xs font-medium text-slate-700 hover:border-brand-600 hover:bg-brand-50/40"
                >
                  <div className="font-semibold text-slate-900">{p.label}</div>
                  <div className="text-[10px] text-slate-500">
                    {toDisplayUnit(p.w, unit)} × {toDisplayUnit(p.h, unit)} {unit}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="text-xs font-medium text-slate-600">
              Card Width ({unit})
              <input
                type="number"
                step="0.1"
                value={toDisplayUnit(cardWidthMm, unit)}
                onChange={(e) => setCardWidthMm(Math.max(10, fromDisplayUnit(Number(e.target.value) || 10, unit)))}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-medium text-slate-600">
              Card Height ({unit})
              <input
                type="number"
                step="0.1"
                value={toDisplayUnit(cardHeightMm, unit)}
                onChange={(e) => setCardHeightMm(Math.max(10, fromDisplayUnit(Number(e.target.value) || 10, unit)))}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-medium text-slate-600">
              Bleed ({unit})
              <input
                type="number"
                step="0.1"
                min="0"
                value={toDisplayUnit(bleedMm, unit)}
                onChange={(e) => setBleedMm(Math.max(0, fromDisplayUnit(Number(e.target.value) || 0, unit)))}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-medium text-slate-600">
              Corner Radius ({unit})
              <input
                type="number"
                step="0.1"
                min="0"
                value={toDisplayUnit(cornerRadiusMm, unit)}
                onChange={(e) => setCornerRadiusMm(Math.max(0, fromDisplayUnit(Number(e.target.value) || 0, unit)))}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
          </div>

          {/* QR Slot Size & Padding sliders */}
          <div className="space-y-2.5 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200/80">
            <div className="text-xs font-semibold text-slate-700">QR Box Size &amp; Quiet Zone</div>
            <label className="block text-[11px] text-slate-600">
              <div className="flex justify-between">
                <span>Width</span>
                <span>{Math.round(qrSlot.width * 100)}%</span>
              </div>
              <input
                type="range"
                min="10"
                max="90"
                value={Math.round(qrSlot.width * 100)}
                onChange={(e) => updateSlot({ width: Number(e.target.value) / 100 })}
                className="w-full accent-brand-700"
              />
            </label>
            <label className="block text-[11px] text-slate-600">
              <div className="flex justify-between">
                <span>Height</span>
                <span>{Math.round(qrSlot.height * 100)}%</span>
              </div>
              <input
                type="range"
                min="10"
                max="90"
                value={Math.round(qrSlot.height * 100)}
                onChange={(e) => updateSlot({ height: Number(e.target.value) / 100 })}
                className="w-full accent-brand-700"
              />
            </label>
            <label className="block text-[11px] text-slate-600">
              <div className="flex justify-between">
                <span>White Padding</span>
                <span>{qrSlot.paddingPct}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="20"
                value={qrSlot.paddingPct}
                onChange={(e) => updateSlot({ paddingPct: Number(e.target.value) })}
                className="w-full accent-brand-700"
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave(!activeTemplate)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand-700 px-3 py-2.5 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {activeTemplate ? 'Update Template' : 'Save Template'}
            </button>
            {activeTemplate && (
              <>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave(true)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Save Copy
                </button>
                <button
                  type="button"
                  aria-label="Delete template"
                  onClick={() => void onDelete(activeTemplate.id)}
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </>
            )}
          </div>

          {activeTemplate && (
            <button
              type="button"
              onClick={onNext}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-bold text-slate-900 hover:bg-amber-300"
            >
              <Check className="h-4 w-4" />
              Continue to Sheet Setup
            </button>
          )}
        </section>
      </div>
    </div>
  );
}
