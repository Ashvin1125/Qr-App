import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Grid2X2,
  Image,
  Printer,
  QrCode,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type {
  CardTemplate,
  LayoutCalculationResult,
  QrBatch,
  SheetConfig,
  SheetUnit,
  Unit,
} from '../shared/types';
import { PreviewExportStep } from './components/PreviewExportStep';
import { QrBatchStep } from './components/QrBatchStep';
import { SheetStep } from './components/SheetStep';
import { TemplateStep } from './components/TemplateStep';
import {
  createApiClient,
  probeApiHealth,
  type ConnectionMode,
  type CreateSheetPayload,
  type CreateTemplatePayload,
  type QrItemPayload,
} from './lib/apiClient';
import { configureNativeChrome, saveOrShareFile } from './platform/fileOutput';

type StepKey = 'template' | 'sheet' | 'qr' | 'export';

const STEPS: { key: StepKey; label: string; icon: typeof Image }[] = [
  { key: 'template', label: 'Card', icon: Image },
  { key: 'sheet', label: 'Sheet', icon: Grid2X2 },
  { key: 'qr', label: 'QRs', icon: QrCode },
  { key: 'export', label: 'Export', icon: Printer },
];

export function App() {
  const [step, setStep] = useState<StepKey>('template');
  const [unit, setUnit] = useState<Unit>('in');
  const [sheetUnit, setSheetUnit] = useState<SheetUnit>('ft');
  const [mode, setMode] = useState<ConnectionMode>('offline');
  const [booted, setBooted] = useState(false);

  const [templates, setTemplates] = useState<CardTemplate[]>([]);
  const [sheets, setSheets] = useState<SheetConfig[]>([]);
  const [batches, setBatches] = useState<QrBatch[]>([]);

  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);
  const [activeSheetId, setActiveSheetId] = useState<string | null>(null);
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);

  const [layout, setLayout] = useState<LayoutCalculationResult | null>(null);
  const [layoutError, setLayoutError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; tone: 'ok' | 'err' } | null>(null);

  const client = useMemo(() => createApiClient(mode), [mode]);

  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === activeTemplateId) ?? templates[0] ?? null,
    [templates, activeTemplateId],
  );
  const activeSheet = useMemo(
    () => sheets.find((s) => s.id === activeSheetId) ?? sheets[0] ?? null,
    [sheets, activeSheetId],
  );
  const activeBatch = useMemo(
    () => batches.find((b) => b.id === activeBatchId) ?? batches[0] ?? null,
    [batches, activeBatchId],
  );

  const notify = useCallback((msg: string, tone: 'ok' | 'err' = 'ok') => {
    setToast({ msg, tone });
    window.setTimeout(() => setToast((t) => (t?.msg === msg ? null : t)), 3400);
  }, []);

  // Auto-detect REST API on startup; seamlessly falls back to Offline IndexedDB mode
  useEffect(() => {
    void configureNativeChrome();
    void (async () => {
      const apiUp = await probeApiHealth();
      setMode(apiUp ? 'api' : 'offline');
      setBooted(true);
    })();
  }, []);

  // Load resources whenever mode changes
  useEffect(() => {
    if (!booted) return;
    void (async () => {
      try {
        const [tList, sList, bList] = await Promise.all([
          client.templates.list(),
          client.sheets.list(),
          client.batches.list(),
        ]);
        setTemplates(tList);
        setSheets(sList);
        setBatches(bList);
        if (tList[0]) setActiveTemplateId((id) => (tList.some((t) => t.id === id) ? id : tList[0].id));
        if (sList[0]) setActiveSheetId((id) => (sList.some((s) => s.id === id) ? id : sList[0].id));
        if (bList[0]) setActiveBatchId((id) => (bList.some((b) => b.id === id) ? id : bList[0].id));
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to load data', 'err');
      }
    })();
  }, [booted, client, notify]);

  // Recalculate grid layout live whenever template, sheet, or QR batch changes
  useEffect(() => {
    if (!booted || !activeTemplate || !activeSheet) {
      setLayout(null);
      setLayoutError(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await client.layouts.calculate(
          {
            cardWidthMm: activeTemplate.cardWidthMm,
            cardHeightMm: activeTemplate.cardHeightMm,
            bleedMm: activeTemplate.bleedMm,
            qrSlot: activeTemplate.qrSlot,
          },
          activeSheet,
          activeBatch?.items.length || undefined,
        );
        if (!cancelled) {
          setLayout(res);
          setLayoutError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setLayout(null);
          setLayoutError(err instanceof Error ? err.message : 'Card does not fit on sheet');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [booted, client, activeTemplate, activeSheet, activeBatch?.items.length]);

  const toggleMode = async () => {
    if (mode === 'offline') {
      const apiUp = await probeApiHealth();
      if (!apiUp) {
        notify('REST API server is offline — staying in Offline Local mode.', 'err');
        return;
      }
      setMode('api');
      notify('Connected to REST API (/api/v1).');
    } else {
      setMode('offline');
      notify('Switched to Offline Local mode (IndexedDB).');
    }
  };

  // Template actions
  const handleSaveNewTemplate = async (payload: CreateTemplatePayload) => {
    try {
      const created = await client.templates.create(payload);
      setTemplates((prev) => [...prev, created]);
      setActiveTemplateId(created.id);
      notify(`Saved template "${created.name}"`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save failed', 'err');
    }
  };

  const handleUpdateTemplate = async (id: string, payload: Partial<CreateTemplatePayload>) => {
    try {
      const updated = await client.templates.update(id, payload);
      setTemplates((prev) => prev.map((t) => (t.id === id ? updated : t)));
      notify('Template updated');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed', 'err');
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    try {
      await client.templates.remove(id);
      setTemplates((prev) => prev.filter((t) => t.id !== id));
      if (activeTemplateId === id) setActiveTemplateId(null);
      notify('Template deleted');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed', 'err');
    }
  };

  // Sheet actions
  const handleCreateSheet = async (payload: CreateSheetPayload) => {
    try {
      const created = await client.sheets.create(payload);
      setSheets((prev) => [...prev, created]);
      setActiveSheetId(created.id);
      notify(`Created sheet preset "${created.name}"`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Create failed', 'err');
    }
  };

  const handleUpdateSheet = async (id: string, patch: Partial<CreateSheetPayload>) => {
    try {
      const updated = await client.sheets.update(id, patch);
      setSheets((prev) => prev.map((s) => (s.id === id ? updated : s)));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Invalid sheet measurement', 'err');
    }
  };

  const handleDeleteSheet = async (id: string) => {
    try {
      await client.sheets.remove(id);
      setSheets((prev) => prev.filter((s) => s.id !== id));
      if (activeSheetId === id) setActiveSheetId(null);
      notify('Sheet preset deleted');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed', 'err');
    }
  };

  // QR batch actions
  const handleCreateBatch = async (payload: { name: string; items?: QrItemPayload[]; rawText?: string }) => {
    try {
      const created = await client.batches.create(payload);
      setBatches((prev) => [...prev, created]);
      setActiveBatchId(created.id);
      notify(`Created batch with ${created.items.length} QR(s)`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Batch creation failed', 'err');
    }
  };

  const handleAddBatchItems = async (id: string, payload: { items?: QrItemPayload[]; rawText?: string }) => {
    try {
      const updated = await client.batches.addItems(id, payload);
      setBatches((prev) => prev.map((b) => (b.id === id ? updated : b)));
      notify('QR items added');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to add QR items', 'err');
    }
  };

  const handleSwapBatchItems = async (id: string, indexA: number, indexB: number) => {
    try {
      const updated = await client.batches.swap(id, indexA, indexB);
      setBatches((prev) => prev.map((b) => (b.id === id ? updated : b)));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Swap failed', 'err');
    }
  };

  const handleRemoveBatchItem = async (id: string, itemId: string) => {
    try {
      const updated = await client.batches.removeItem(id, itemId);
      setBatches((prev) => prev.map((b) => (b.id === id ? updated : b)));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Remove failed', 'err');
    }
  };

  const handleDeleteBatch = async (id: string) => {
    try {
      await client.batches.remove(id);
      setBatches((prev) => prev.filter((b) => b.id !== id));
      if (activeBatchId === id) setActiveBatchId(null);
      notify('QR batch deleted');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed', 'err');
    }
  };

  // Export actions
  const handleExportPdf = async (opts: {
    showCropMarks: boolean;
    showDieCutOutline: boolean;
    showSheetFooter: boolean;
    showIdLabels: boolean;
    filename: string;
    share: boolean;
  }) => {
    if (!activeTemplate || !activeSheet || !activeBatch) return;
    try {
      const res = await client.exports.pdf(activeTemplate, activeSheet, activeBatch, opts);
      const outcome = await saveOrShareFile(res.blob, res.filename, 'application/pdf', opts.share);
      const verb = outcome === 'shared' ? 'Shared' : outcome === 'saved' ? 'Saved to Documents:' : 'Exported';
      notify(`${verb} ${res.filename} (${res.pages} sheet(s), ${res.cards} cards)`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'PDF export failed', 'err');
    }
  };

  const handleExportManifest = async (filename: string) => {
    if (!activeTemplate || !activeSheet || !activeBatch) return;
    try {
      const res = await client.exports.manifest(activeTemplate, activeSheet, activeBatch, filename);
      const outcome = await saveOrShareFile(res.blob, res.filename, 'text/csv', false);
      const verb = outcome === 'saved' ? 'Saved to Documents:' : 'Downloaded';
      notify(`${verb} ${res.filename}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'CSV export failed', 'err');
    }
  };

  return (
    <div className="min-h-screen pb-24 lg:pb-10">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-brand-700 text-white shadow-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <img src="/icons/icon.svg" alt="SheetFlow" className="h-9 w-9 rounded-xl shadow-sm" />
            <div>
              <h1 className="text-sm font-extrabold leading-tight tracking-tight sm:text-base">
                Tepexia <span className="text-amber-300">SheetFlow</span>
              </h1>
              <p className="text-[10px] text-white/75 sm:text-[11px]">
                Auto-QR Sheet Imposition Studio
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Card unit switch (in / mm) */}
            <div className="inline-flex rounded-xl bg-white/10 p-0.5 text-[11px] font-bold" title="Card size & spacing unit">
              {(['in', 'mm'] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setUnit(u)}
                  className={`rounded-lg px-2.5 py-1 transition ${
                    unit === u ? 'bg-amber-400 text-slate-900' : 'text-white/80'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>

            {/* API / Offline mode badge */}
            <button
              type="button"
              onClick={() => void toggleMode()}
              title="Switch between REST API server and Offline Local mode"
              className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-bold transition ${
                mode === 'api'
                  ? 'bg-emerald-500/20 text-emerald-100 ring-1 ring-emerald-300/40'
                  : 'bg-white/10 text-amber-200 ring-1 ring-white/20'
              }`}
            >
              {mode === 'api' ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{mode === 'api' ? 'REST API' : 'Offline'}</span>
            </button>
          </div>
        </div>

        {/* Desktop Stepper */}
        <nav className="hidden border-t border-white/10 lg:block">
          <div className="mx-auto flex max-w-6xl gap-1 px-4 py-2">
            {STEPS.map((s, idx) => {
              const Icon = s.icon;
              const active = step === s.key;
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setStep(s.key)}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                    active ? 'bg-white text-brand-700 shadow-sm' : 'text-white/80 hover:bg-white/10'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>
                    {idx + 1}. {s.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-3 py-4 sm:px-4">
        {step === 'template' && (
          <TemplateStep
            key={activeTemplate?.id ?? 'new'}
            unit={unit}
            templates={templates}
            activeTemplate={activeTemplate}
            onSelect={(t) => setActiveTemplateId(t.id)}
            onSaveNew={handleSaveNewTemplate}
            onUpdate={handleUpdateTemplate}
            onDelete={handleDeleteTemplate}
            onNotify={notify}
            onNext={() => setStep('sheet')}
          />
        )}
        {step === 'sheet' && (
          <SheetStep
            cardUnit={unit}
            sheetUnit={sheetUnit}
            onSheetUnitChange={setSheetUnit}
            sheets={sheets}
            activeSheet={activeSheet}
            layout={layout}
            layoutError={layoutError}
            qrCount={activeBatch?.items.length ?? 0}
            onSelect={(s) => setActiveSheetId(s.id)}
            onCreate={handleCreateSheet}
            onUpdate={handleUpdateSheet}
            onDelete={handleDeleteSheet}
            onNext={() => setStep('qr')}
          />
        )}
        {step === 'qr' && (
          <QrBatchStep
            batches={batches}
            activeBatch={activeBatch}
            onSelect={(b) => setActiveBatchId(b.id)}
            onCreate={handleCreateBatch}
            onAddItems={handleAddBatchItems}
            onSwap={handleSwapBatchItems}
            onRemoveItem={handleRemoveBatchItem}
            onDeleteBatch={handleDeleteBatch}
            onNotify={notify}
            onNext={() => setStep('export')}
          />
        )}
        {step === 'export' && (
          <PreviewExportStep
            cardUnit={unit}
            sheetUnit={sheetUnit}
            template={activeTemplate}
            sheet={activeSheet}
            batch={activeBatch}
            layout={layout}
            onExportPdf={handleExportPdf}
            onExportManifest={handleExportManifest}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav className="safe-pb fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden">
        <div className="grid grid-cols-4">
          {STEPS.map((s) => {
            const Icon = s.icon;
            const active = step === s.key;
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => setStep(s.key)}
                className={`flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-bold transition ${
                  active ? 'text-brand-700' : 'text-slate-400'
                }`}
              >
                <Icon className={`h-5 w-5 ${active ? 'text-brand-700' : 'text-slate-400'}`} />
                <span>{s.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 lg:bottom-6">
          <div
            className={`rounded-xl px-4 py-2.5 text-xs font-semibold text-white shadow-lg ${
              toast.tone === 'err' ? 'bg-rose-600' : 'bg-slate-900'
            }`}
          >
            {toast.msg}
          </div>
        </div>
      )}
    </div>
  );
}
export default App;
