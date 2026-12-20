import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  X,
} from 'lucide-react';
import type { Gender, ImportPreviewBatch, StagingCandidate } from '../types';

interface ImportPreviewModalProps {
  batch: ImportPreviewBatch | null;
  onUpdateCandidate: (id: string, patch: Partial<StagingCandidate>) => void;
  onSelectAllValid: (selected: boolean) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ImportPreviewModal({
  batch,
  onUpdateCandidate,
  onSelectAllValid,
  onConfirm,
  onCancel,
}: ImportPreviewModalProps) {
  const [showFiltered, setShowFiltered] = useState(false);

  useEffect(() => {
    if (!batch) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [batch, onCancel]);

  const stats = useMemo(() => {
    if (!batch) {
      return {
        parsed: 0,
        accepted: 0,
        noise: 0,
        duplicates: 0,
        missingGender: 0,
      };
    }
    let accepted = 0;
    let noise = 0;
    let duplicates = 0;
    let missingGender = 0;
    for (const c of batch.candidates) {
      if (c.selected && c.name.trim().length > 0) accepted += 1;
      if (c.status === 'noise') noise += 1;
      if (c.status === 'duplicate') duplicates += 1;
      if (c.selected && c.gender === '') missingGender += 1;
    }
    return {
      parsed: batch.parsedCount,
      accepted,
      noise,
      duplicates,
      missingGender,
    };
  }, [batch]);

  const visibleRows = useMemo(() => {
    if (!batch) return [];
    if (showFiltered) return batch.candidates;
    return batch.candidates.filter((c) => c.status !== 'noise');
  }, [batch, showFiltered]);

  if (!batch) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-preview-title"
      className="no-print animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-[#0F3D2E]/50 p-3 backdrop-blur-[2px] sm:p-5"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="animate-reveal flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#E2DCCE] bg-[#F7F4EC] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#E2DCCE] bg-[#FCFBF7] px-5 py-4">
          <div>
            <p className="text-xs font-medium text-[#9B7722]">
              ማረጋገጫ ሰሌዳ · Staging Preview ({batch.mode === 'replace' ? 'ያለውን መተካት' : 'መጨመር'})
            </p>
            <h2
              id="import-preview-title"
              className="mt-0.5 text-lg font-bold text-[#0F3D2E] sm:text-xl"
            >
              {batch.label} — የተመረጡትን ያረጋግጡ
            </h2>
            <p className="mt-0.5 text-xs text-[#52615B]">
              ምንም መረጃ «የተመረጡትን መዝግብ» ሳይጫኑ ወደ ዋናው ዝርዝር አይገባም። ጾታ ያልተሞላላቸውን እዚህ ማስተካከል ይችላሉ።
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="ዝጋ"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#52615B] hover:bg-[#EFEADF] hover:text-[#1A2420]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Parsed Candidates vs Accepted Participants Counters */}
        <div className="grid grid-cols-2 gap-2.5 border-b border-[#E2DCCE] bg-[#F7F4EC] px-5 py-3 sm:grid-cols-5">
          <div className="rounded-lg border border-[#E2DCCE] bg-[#FCFBF7] px-3 py-2">
            <span className="text-[11px] text-[#52615B]">የተነበቡ (Parsed)</span>
            <p className="text-lg font-bold tabular-nums text-[#1A2420]">{stats.parsed}</p>
          </div>
          <div className="rounded-lg border border-[#0F3D2E] bg-[#0F3D2E] px-3 py-2 text-[#FCFBF7]">
            <span className="text-[11px] text-[#FCFBF7]/80">የሚመዘገቡ (Accepted)</span>
            <p className="text-lg font-bold tabular-nums text-[#E4C26B]">{stats.accepted}</p>
          </div>
          <div className="rounded-lg border border-[#E2DCCE] bg-[#FCFBF7] px-3 py-2">
            <span className="text-[11px] text-[#52615B]">የተጣሩ ቆሻሻዎች</span>
            <p className="text-lg font-bold tabular-nums text-[#6E7D77]">{stats.noise}</p>
          </div>
          <div className="rounded-lg border border-[#E2BABA] bg-[#F9EBEB]/60 px-3 py-2">
            <span className="text-[11px] text-[#A83232]">ተደጋጋሚ (Collapsed)</span>
            <p className="text-lg font-bold tabular-nums text-[#A83232]">{stats.duplicates}</p>
          </div>
          <div className="col-span-2 rounded-lg border border-[#E5C98E] bg-[#FAF1DF]/70 px-3 py-2 sm:col-span-1">
            <span className="text-[11px] text-[#9E6312]">ጾታ ያልተሞላ</span>
            <p className="text-lg font-bold tabular-nums text-[#9E6312]">{stats.missingGender}</p>
          </div>
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DCCE] bg-[#FCFBF7] px-5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onSelectAllValid(true)}
              className="inline-flex min-h-[34px] items-center rounded-md border border-[#CEC6B3] bg-white px-2.5 font-medium text-[#0F3D2E] hover:bg-[#E9F0EC]"
            >
              ተገቢዎችን ሁሉ ምረጥ
            </button>
            <button
              type="button"
              onClick={() => onSelectAllValid(false)}
              className="inline-flex min-h-[34px] items-center rounded-md border border-[#E2DCCE] bg-white px-2.5 text-[#52615B] hover:text-[#1A2420]"
            >
              ሁሉንም አትምረጥ
            </button>
          </div>

          {stats.noise > 0 && (
            <button
              type="button"
              onClick={() => setShowFiltered((v) => !v)}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[#E2DCCE] bg-white px-2.5 text-[#52615B] hover:text-[#0F3D2E]"
            >
              {showFiltered ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {showFiltered
                ? `የተጣሩትን ደብቅ (${stats.noise})`
                : `የተጣሩትን አሳይ (${stats.noise})`}
            </button>
          )}
        </div>

        {/* Scrollable Editable Staging Table */}
        <div className="flex-1 overflow-auto bg-[#FCFBF7]">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-[#E2DCCE] bg-[#EFEADF] font-semibold text-[#0F3D2E]">
              <tr>
                <th className="w-12 px-3 py-2.5 text-center">ምረጥ</th>
                <th className="px-3 py-2.5">ስም</th>
                <th className="w-28 px-3 py-2.5">ጾታ</th>
                <th className="w-16 px-3 py-2.5">ዕድሜ</th>
                <th className="w-32 px-3 py-2.5">ስልክ</th>
                <th className="w-36 px-3 py-2.5">ሁኔታ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE7DB]">
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-sm text-[#52615B]">
                    ምንም ተገቢ ተሳታፊ አልተገኘም። የተጣሩትን ለማየት «የተጣሩትን አሳይ» ይጫኑ።
                  </td>
                </tr>
              ) : (
                visibleRows.map((row) => (
                  <tr
                    key={row.id}
                    className={`transition-colors ${
                      row.status === 'noise'
                        ? 'bg-[#EFEADF]/45 text-[#6E7D77]'
                        : row.status === 'duplicate'
                          ? 'bg-[#F9EBEB]/40'
                          : row.selected && row.gender === ''
                            ? 'bg-[#FAF1DF]/45'
                            : 'hover:bg-[#F3EFE6]/60'
                    }`}
                  >
                    <td className="px-3 py-2 text-center">
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={(e) =>
                          onUpdateCandidate(row.id, { selected: e.target.checked })
                        }
                        aria-label={`${row.name} ምረጥ`}
                        className="h-4 w-4 rounded border-[#CEC6B3] accent-[#0F3D2E]"
                      />
                    </td>
                    <td className="px-3 py-1.5">
                      <input
                        type="text"
                        value={row.name}
                        onChange={(e) =>
                          onUpdateCandidate(row.id, { name: e.target.value })
                        }
                        className="h-8 w-full rounded border border-transparent bg-transparent px-1.5 text-sm font-medium text-[#1A2420] focus:border-[#C99E3A] focus:bg-white focus:outline-none"
                      />
                    </td>
                    <td className="px-3 py-1.5">
                      <div className="inline-flex rounded-md border border-[#E2DCCE] bg-[#F7F4EC] p-0.5">
                        {(['M', 'F'] as Gender[]).map((g) => {
                          const active = row.gender === g;
                          return (
                            <button
                              key={g}
                              type="button"
                              onClick={() =>
                                onUpdateCandidate(row.id, {
                                  gender: active ? '' : g,
                                })
                              }
                              className={`min-h-[28px] min-w-[34px] rounded text-[11px] font-bold transition-colors ${
                                active
                                  ? g === 'M'
                                    ? 'bg-[#0F3D2E] text-[#FCFBF7]'
                                    : 'bg-[#7B3E54] text-[#FCFBF7]'
                                  : 'text-[#52615B] hover:bg-white'
                              }`}
                            >
                              {g === 'M' ? 'ወ' : 'ሴ'}
                            </button>
                          );
                        })}
                      </div>
                    </td>
                    <td className="px-3 py-1.5">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={row.age}
                        onChange={(e) =>
                          onUpdateCandidate(row.id, {
                            age: e.target.value.replace(/[^\d]/g, '').slice(0, 3),
                          })
                        }
                        placeholder="—"
                        className="h-8 w-full rounded border border-transparent bg-transparent px-1 font-mono text-xs tabular-nums focus:border-[#C99E3A] focus:bg-white focus:outline-none"
                      />
                    </td>
                    <td className="px-3 py-1.5">
                      <input
                        type="tel"
                        value={row.phone}
                        onChange={(e) =>
                          onUpdateCandidate(row.id, { phone: e.target.value })
                        }
                        placeholder="—"
                        className="h-8 w-full rounded border border-transparent bg-transparent px-1 font-mono text-xs tabular-nums focus:border-[#C99E3A] focus:bg-white focus:outline-none"
                      />
                    </td>
                    <td className="px-3 py-2">
                      {row.status === 'noise' ? (
                        <span className="text-[#6E7D77]">ተጣርቷል: {row.reason}</span>
                      ) : row.status === 'duplicate' ? (
                        <span className="inline-flex items-center gap-1 text-[#A83232]">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          {row.reason}
                        </span>
                      ) : row.gender === '' ? (
                        <span className="inline-flex items-center gap-1 font-medium text-[#9E6312]">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          ያልተሞላ (ጾታ)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#16493B]">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          ዝግጁ
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-col-reverse gap-2 border-t border-[#E2DCCE] bg-[#FCFBF7] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-[#52615B]">
            {stats.missingGender > 0
              ? `${stats.missingGender} ተሳታፊዎች ጾታቸው «ያልተሞላ» ተብሎ ይመዘገባል፤ በኋላም ማስተካከል ይችላሉ።`
              : 'የተመረጡት ተሳታፊዎች ወዲያውኑ ተመዝግበው ይቀመጣሉ።'}
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex min-h-[42px] items-center rounded-lg border border-[#CEC6B3] bg-white px-4 text-xs font-medium text-[#1A2420] hover:border-[#0F3D2E]/40"
            >
              ሰርዝ
            </button>
            <button
              type="button"
              disabled={stats.accepted === 0}
              onClick={onConfirm}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#0F3D2E] px-5 text-xs font-bold text-[#FCFBF7] transition-colors hover:bg-[#0B2F23] disabled:cursor-not-allowed disabled:bg-[#E2DCCE] disabled:text-[#6E7D77]"
            >
              <Check className="h-4 w-4" />
              የተመረጡትን መዝግብ ({stats.accepted})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
