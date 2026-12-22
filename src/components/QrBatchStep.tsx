import { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  FileArchive,
  Link2,
  Plus,
  Trash2,
} from 'lucide-react';
import type { QrBatch } from '../../shared/types';
import type { QrItemPayload } from '../lib/apiClient';
import { extractQrItemsFromFiles } from '../lib/qrImport';

interface Props {
  batches: QrBatch[];
  activeBatch: QrBatch | null;
  onSelect: (batch: QrBatch) => void;
  onCreate: (payload: { name: string; items?: QrItemPayload[]; rawText?: string }) => Promise<void>;
  onAddItems: (id: string, payload: { items?: QrItemPayload[]; rawText?: string }) => Promise<void>;
  onSwap: (id: string, indexA: number, indexB: number) => Promise<void>;
  onRemoveItem: (id: string, itemId: string) => Promise<void>;
  onDeleteBatch: (id: string) => Promise<void>;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
  onNext: () => void;
}

export function QrBatchStep({
  batches,
  activeBatch,
  onSelect,
  onCreate,
  onAddItems,
  onSwap,
  onRemoveItem,
  onDeleteBatch,
  onNotify,
  onNext,
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [batchName, setBatchName] = useState(`Print Run ${new Date().toLocaleDateString()}`);
  const [rawText, setRawText] = useState('');
  const [busy, setBusy] = useState(false);

  const duplicateIndices = new Set(activeBatch?.duplicates.flatMap((d) => d.indices) ?? []);

  const handleImportText = async (asNewBatch: boolean) => {
    if (!rawText.trim()) {
      onNotify('Paste at least one Tepexia URL or CSV line.', 'err');
      return;
    }
    setBusy(true);
    try {
      if (asNewBatch || !activeBatch) {
        await onCreate({ name: batchName.trim() || 'QR Batch', rawText });
      } else {
        await onAddItems(activeBatch.id, { rawText });
      }
      setRawText('');
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy(true);
    try {
      const items = await extractQrItemsFromFiles(files);
      if (items.length === 0) {
        onNotify('No PNG/JPG QR images found in selection.', 'err');
        return;
      }
      if (!activeBatch) {
        await onCreate({ name: batchName.trim() || 'Uploaded QR Batch', items });
      } else {
        await onAddItems(activeBatch.id, { items });
      }
      onNotify(`Imported ${items.length} QR image(s)!`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to import files', 'err');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="space-y-4">
      {batches.length > 0 && (
        <section className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/80">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Saved QR Batches ({batches.length})
            </h2>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {batches.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => onSelect(b)}
                className={`shrink-0 rounded-xl border px-3 py-2 text-left text-xs transition ${
                  activeBatch?.id === b.id
                    ? 'border-brand-700 bg-brand-50 font-semibold text-brand-700'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <span>{b.name}</span>
                  {b.duplicateCount > 0 && (
                    <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                      {b.duplicateCount} dup
                    </span>
                  )}
                </div>
                <div className="text-[10px] font-normal text-slate-500">{b.items.length} QRs</div>
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Import controls */}
        <section className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80 lg:col-span-5">
          <div>
            <h2 className="text-base font-bold text-slate-900">3. Add QR Codes</h2>
            <p className="text-xs text-slate-500">
              Paste web-generated `tepexia.com/r/ID` links or upload PNG/JPG/ZIP QR files.
            </p>
          </div>

          <label className="block text-xs font-semibold text-slate-600">
            New Batch Name
            <input
              type="text"
              value={batchName}
              onChange={(e) => setBatchName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </label>

          {/* Upload Images / ZIP */}
          <div>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,.zip"
              multiple
              className="hidden"
              onChange={(e) => void handleFileUpload(e.target.files)}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-brand-600/50 bg-brand-50/50 px-4 py-3 text-sm font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-50"
            >
              <FileArchive className="h-4 w-4" />
              {busy ? 'Reading QRs...' : 'Upload QR Images or .ZIP'}
            </button>
          </div>

          {/* Paste URLs / CSV */}
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              <Link2 className="h-3.5 w-3.5" />
              Paste Tepexia URLs or CSV (`label,url`)
            </label>
            <textarea
              rows={5}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={`https://tepexia.com/r/AB12CD\nhttps://tepexia.com/r/EF34GH\nCafe Bliss,https://tepexia.com/r/JK56MN`}
              className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100"
            />
            <div className="flex gap-2">
              {activeBatch && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleImportText(false)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand-700 px-3 py-2 text-xs font-semibold text-white hover:bg-brand-800 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Append to Current
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleImportText(true)}
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Create New Batch
              </button>
            </div>
          </div>
        </section>

        {/* Active batch items */}
        <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {activeBatch ? activeBatch.name : 'No Batch Selected'}
              </h3>
              <p className="text-xs text-slate-500">
                {activeBatch
                  ? `${activeBatch.items.length} QR code(s) ready • placed sequentially on sheets`
                  : 'Import URLs or QR images on the left to start.'}
              </p>
            </div>
            {activeBatch && (
              <button
                type="button"
                onClick={() => void onDeleteBatch(activeBatch.id)}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700"
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </button>
            )}
          </div>

          {activeBatch && activeBatch.duplicateCount > 0 && (
            <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 ring-1 ring-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <strong>{activeBatch.duplicateCount} duplicate QR code(s) detected.</strong>{' '}
                Highlighted in amber below — check before printing so two cards never share the same ID.
              </div>
            </div>
          )}

          {activeBatch && activeBatch.items.length > 0 && (
            <>
              <div className="max-h-[340px] space-y-1.5 overflow-y-auto pr-1">
                {activeBatch.items.map((item, idx) => {
                  const isDup = duplicateIndices.has(idx);
                  return (
                    <div
                      key={item.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                        isDup
                          ? 'border-amber-300 bg-amber-50/70'
                          : 'border-slate-200 bg-slate-50/70'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-200 text-[11px] font-bold text-slate-700">
                          {idx + 1}
                        </span>
                        <span
                          className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                            item.sourceType === 'url'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-sky-100 text-sky-800'
                          }`}
                        >
                          {item.sourceType.toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-slate-900">
                            {item.label || `QR #${idx + 1}`}
                            {isDup && (
                              <span className="ml-1.5 text-[10px] font-bold text-amber-700">DUPLICATE</span>
                            )}
                          </div>
                          <div className="truncate text-[10px] text-slate-500">
                            {item.sourceType === 'url'
                              ? item.sourceValue
                              : item.decodedText || 'Uploaded QR image'}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          aria-label="Move up"
                          onClick={() => void onSwap(activeBatch.id, idx, idx - 1)}
                          className="rounded-lg bg-white p-1.5 ring-1 ring-slate-200 disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === activeBatch.items.length - 1}
                          aria-label="Move down"
                          onClick={() => void onSwap(activeBatch.id, idx, idx + 1)}
                          className="rounded-lg bg-white p-1.5 ring-1 ring-slate-200 disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Remove item"
                          onClick={() => void onRemoveItem(activeBatch.id, item.id)}
                          className="rounded-lg bg-white p-1.5 text-rose-600 ring-1 ring-rose-200"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={onNext}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-bold text-slate-900 hover:bg-amber-300"
              >
                <Check className="h-4 w-4" />
                Preview &amp; Export Sheet
              </button>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
