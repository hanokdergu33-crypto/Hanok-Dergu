import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  FolderDown,
  FolderUp,
  ImageUp,
  Loader2,
  Plus,
  ScanText,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type { Gender, MatchRules, Participant, ValidationReport } from '../types';
import {
  exportParticipantsTemplateCsv,
  parsePastedTextToRawRows,
  parseSpreadsheetToRawRows,
  type RawImportedRow,
} from '../lib/io';
import { generateId, normalizeName, normalizePhone } from '../lib/validation';

type TableFilter = 'all' | 'missing-gender' | 'duplicates' | 'male' | 'female';

interface SetupViewProps {
  eventTitle: string;
  onEventTitleChange: (title: string) => void;
  participants: Participant[];
  validation: ValidationReport;
  rules: MatchRules;
  onRulesChange: (rules: MatchRules) => void;
  onStageRawImport: (
    rawRows: RawImportedRow[],
    source: 'excel' | 'paste',
    label: string,
    mode: 'append' | 'replace'
  ) => void;
  onUpdateParticipant: (id: string, patch: Partial<Participant>) => void;
  onDeleteParticipant: (id: string) => void;
  onAddBlankParticipant: () => void;
  onDeduplicate: () => void;
  onClearAll: () => void;
  onClearLegacyDemo: () => void;
  onStartDraw: () => void;
  isDrawStarted: boolean;
  activeDrawParticipantIds: Set<string>;
  lastSavedAt: string | null;
  schemaVersion: number;
  onExportJsonBackup: () => void;
  onTriggerJsonRestore: () => void;
  onResumeLive: () => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
  ocrBusy: boolean;
  onRunOcrImage: (file: File | Blob, mode: 'append' | 'replace') => Promise<void>;
}

export function SetupView({
  eventTitle,
  onEventTitleChange,
  participants,
  validation,
  rules,
  onRulesChange,
  onStageRawImport,
  onUpdateParticipant,
  onDeleteParticipant,
  onAddBlankParticipant,
  onDeduplicate,
  onClearAll,
  onClearLegacyDemo,
  onStartDraw,
  isDrawStarted,
  activeDrawParticipantIds,
  lastSavedAt,
  schemaVersion,
  onExportJsonBackup,
  onTriggerJsonRestore,
  onResumeLive,
  onNotify,
  ocrBusy,
  onRunOcrImage,
}: SetupViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const ocrInputRef = useRef<HTMLInputElement>(null);
  const [importMode, setImportMode] = useState<'append' | 'replace'>('append');
  const [pasteText, setPasteText] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<TableFilter>('all');

  const legacyDemoCount = useMemo(
    () => participants.filter((p) => p.source === 'sample').length,
    [participants]
  );

  const pastePreviewCount = useMemo(() => {
    if (!pasteText.trim()) return 0;
    return parsePastedTextToRawRows(pasteText).length;
  }, [pasteText]);

  const filteredParticipants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return participants.filter((p) => {
      if (filter === 'missing-gender' && p.gender !== '') return false;
      if (filter === 'male' && p.gender !== 'M') return false;
      if (filter === 'female' && p.gender !== 'F') return false;
      if (
        filter === 'duplicates' &&
        !validation.duplicateNameIds.has(p.id) &&
        !validation.duplicatePhoneIds.has(p.id)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q) ||
        p.age.toLowerCase().includes(q)
      );
    });
  }, [participants, filter, searchQuery, validation]);

  const duplicateRowCount = useMemo(() => {
    const ids = new Set<string>([
      ...validation.duplicateNameIds,
      ...validation.duplicatePhoneIds,
    ]);
    return ids.size;
  }, [validation]);

  async function handleSpreadsheetFile(file: File | undefined) {
    if (!file) return;
    try {
      const rawRows = await parseSpreadsheetToRawRows(file);
      if (rawRows.length === 0) {
        onNotify('ከፋይሉ ውስጥ ተሳታፊዎች አልተገኙም። ረድፎቹ ስም፣ ጾታ፣ ዕድሜ፣ ስልክ መሆናቸውን ያረጋግጡ።', 'error');
        return;
      }
      onStageRawImport(rawRows, 'excel', file.name, importMode);
    } catch {
      onNotify('Excel/CSV ፋይሉን ማንበብ አልተቻለም። እባክዎ ትክክለኛ .xlsx ወይም .csv ይምረጡ።', 'error');
    }
  }

  function handlePasteImport() {
    if (!pasteText.trim()) return;
    const rawRows = parsePastedTextToRawRows(pasteText);
    if (rawRows.length === 0) {
      onNotify('ከተለጠፈው ጽሑፍ ስሞች አልተገኙም። እያንዳንዱ ተሳታፊ በአዲስ መስመር ይሁን።', 'error');
      return;
    }
    onStageRawImport(rawRows, 'paste', 'የተለጠፈ ጽሑፍ', importMode);
    setPasteText('');
  }

  function handleOcrFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      void onRunOcrImage(file, importMode);
    }
    e.target.value = '';
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (file.type.startsWith('image/')) {
      void onRunOcrImage(file, importMode);
    } else {
      void handleSpreadsheetFile(file);
    }
  }

  return (
    <div className="space-y-6 pb-16">
      {/* One-time notice if legacy demo rows somehow survived in storage */}
      {legacyDemoCount > 0 && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-[#E5C98E] bg-[#FAF1DF] px-4 py-3 text-xs text-[#7D4F0E] sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              <strong>{legacyDemoCount}</strong> የድሮ ናሙና/ዲሞ ተሳታፊዎች በዝርዝሩ ውስጥ ተገኝተዋል።
            </span>
          </div>
          <button
            type="button"
            onClick={onClearLegacyDemo}
            className="inline-flex min-h-[34px] items-center justify-center rounded-lg border border-[#9E6312] bg-white px-3 font-semibold text-[#9E6312] hover:bg-[#fcf6e8]"
          >
            ዲሞ መረጃ አጽዳ
          </button>
        </div>
      )}

      {/* Editorial Header + Event Title */}
      <section className="flex flex-col gap-4 border-b border-[#E2DCCE] pb-5 md:flex-row md:items-end md:justify-between">
        <div className="space-y-1">
          <p className="text-xs font-medium text-[#9B7722]">ዝግጅት እና የተሳታፊዎች ማረጋገጫ</p>
          <input
            type="text"
            value={eventTitle}
            onChange={(e) => onEventTitleChange(e.target.value)}
            aria-label="የዝግጅቱ ስም"
            placeholder="የገና ስጦታ እጣ"
            className="w-full max-w-xl rounded-lg border border-transparent bg-transparent px-1 py-0.5 text-2xl font-bold tracking-tight text-[#0F3D2E] transition-colors hover:border-[#E2DCCE] focus:border-[#C99E3A] focus:bg-[#FCFBF7] focus:outline-none sm:text-3xl"
          />
          <p className="text-sm text-[#52615B]">
            Excel/CSV ያስገቡ፣ ምስል ይለጥፉ (OCR)፣ ወይም በቀጥታ ከዝርዝሩ ያክሉ። ሁሉም ግቤቶች መጀመሪያ በማረጋገጫ ሰሌዳ ይጣራሉ።
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isDrawStarted && (
            <button
              type="button"
              onClick={onResumeLive}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#0F3D2E] bg-transparent px-4 text-sm font-medium text-[#0F3D2E] transition-colors hover:bg-[#E9F0EC]"
            >
              ወደ ቀጥታ እጣ ተመለስ
            </button>
          )}
          <button
            type="button"
            onClick={onStartDraw}
            disabled={validation.hasCriticalErrors}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg px-5 text-sm font-semibold whitespace-nowrap transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F3D2E] ${
              validation.hasCriticalErrors
                ? 'cursor-not-allowed bg-[#E2DCCE] text-[#6E7D77]'
                : 'bg-[#0F3D2E] text-[#FCFBF7] hover:bg-[#0B2F23] active:scale-[0.98]'
            }`}
          >
            {isDrawStarted ? 'እጣውን እንደገና አመንጭ' : 'እጣውን ጀምር'}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </section>

      {/* Validation Summary Counters (Interactive Quick-Filter Strip) */}
      <section aria-label="የዝርዝር ማረጋገጫ ቆጣሪዎች" className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors ${
            filter === 'all'
              ? 'border-[#0F3D2E] bg-[#0F3D2E] text-[#FCFBF7]'
              : 'border-[#E2DCCE] bg-[#FCFBF7] text-[#1A2420] hover:border-[#CEC6B3]'
          }`}
        >
          <span className={`text-xs ${filter === 'all' ? 'text-[#FCFBF7]/80' : 'text-[#52615B]'}`}>
            ጠቅላላ ተሳታፊ
          </span>
          <span className="mt-1 text-2xl font-bold tabular-nums">{validation.total}</span>
        </button>

        <button
          type="button"
          onClick={() => setFilter('male')}
          className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors ${
            filter === 'male'
              ? 'border-[#0F3D2E] bg-[#E9F0EC] text-[#0F3D2E]'
              : 'border-[#E2DCCE] bg-[#FCFBF7] text-[#1A2420] hover:border-[#CEC6B3]'
          }`}
        >
          <span className="text-xs text-[#52615B]">ወንዶች (ወ)</span>
          <span className="mt-1 text-2xl font-bold tabular-nums text-[#16493B]">
            {validation.maleCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setFilter('female')}
          className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors ${
            filter === 'female'
              ? 'border-[#7B3E54] bg-[#F6EDF0] text-[#7B3E54]'
              : 'border-[#E2DCCE] bg-[#FCFBF7] text-[#1A2420] hover:border-[#CEC6B3]'
          }`}
        >
          <span className="text-xs text-[#52615B]">ሴቶች (ሴ)</span>
          <span className="mt-1 text-2xl font-bold tabular-nums text-[#7B3E54]">
            {validation.femaleCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setFilter('missing-gender')}
          className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors ${
            filter === 'missing-gender'
              ? 'border-[#9E6312] bg-[#FAF1DF] text-[#9E6312]'
              : validation.missingGenderIds.size > 0
                ? 'border-[#E5C98E] bg-[#FAF1DF]/60 text-[#9E6312] hover:border-[#9E6312]'
                : 'border-[#E2DCCE] bg-[#FCFBF7] text-[#1A2420] hover:border-[#CEC6B3]'
          }`}
        >
          <span className="text-xs">ጾታ ያልተሞላ</span>
          <span className="mt-1 text-2xl font-bold tabular-nums">
            {validation.missingGenderIds.size}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setFilter('duplicates')}
          className={`col-span-2 flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors sm:col-span-1 ${
            filter === 'duplicates'
              ? 'border-[#A83232] bg-[#F9EBEB] text-[#A83232]'
              : duplicateRowCount > 0
                ? 'border-[#E2BABA] bg-[#F9EBEB]/60 text-[#A83232] hover:border-[#A83232]'
                : 'border-[#E2DCCE] bg-[#FCFBF7] text-[#1A2420] hover:border-[#CEC6B3]'
          }`}
        >
          <span className="text-xs">ተደጋጋሚ ስም/ስልክ</span>
          <span className="mt-1 text-2xl font-bold tabular-nums">{duplicateRowCount}</span>
        </button>
      </section>

      {/* Import Mode & 3 Clean Import Cards */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#0F3D2E]">
            01. ተሳታፊዎችን ማስገቢያ (ከማረጋገጫ ሰሌዳ ጋር)
          </h2>
          <div className="flex items-center gap-1 rounded-lg border border-[#E2DCCE] bg-[#FCFBF7] p-1">
            <button
              type="button"
              onClick={() => setImportMode('append')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                importMode === 'append'
                  ? 'bg-[#0F3D2E] text-[#FCFBF7]'
                  : 'text-[#52615B] hover:text-[#1A2420]'
              }`}
            >
              በዝርዝሩ ላይ ጨምር
            </button>
            <button
              type="button"
              onClick={() => setImportMode('replace')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                importMode === 'replace'
                  ? 'bg-[#0F3D2E] text-[#FCFBF7]'
                  : 'text-[#52615B] hover:text-[#1A2420]'
              }`}
            >
              ያለውን ተካ
            </button>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          {/* Card 1: Excel / CSV Import */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={`flex flex-col justify-between rounded-xl border p-5 transition-colors ${
              dragActive
                ? 'border-[#C99E3A] bg-[#F7F0DE]/60'
                : 'border-[#E2DCCE] bg-[#FCFBF7]'
            }`}
          >
            <div>
              <div className="flex items-center gap-2 text-[#0F3D2E]">
                <FileSpreadsheet className="h-5 w-5 text-[#C99E3A]" />
                <h3 className="text-sm font-semibold">Excel / CSV ፋይል</h3>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#52615B]">
                <span className="font-mono">.xlsx</span>፣ <span className="font-mono">.xls</span> ወይም{' '}
                <span className="font-mono">.csv</span> ይምረጡ ወይም እዚህ ይጎትቱ። አምዶች: ስም፣ ጾታ፣ ዕድሜ፣ ስልክ።
              </p>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv,text/csv"
                onChange={(e) => {
                  void handleSpreadsheetFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-lg bg-[#0F3D2E] px-4 text-xs font-semibold text-[#FCFBF7] transition-colors hover:bg-[#0B2F23]"
              >
                <Upload className="h-4 w-4" />
                ፋይል ምረጥ
              </button>
              <button
                type="button"
                onClick={exportParticipantsTemplateCsv}
                title="የCSV ቅርጽ ናሙና አውርድ"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#CEC6B3] bg-white px-3 text-xs font-medium text-[#1A2420] transition-colors hover:border-[#0F3D2E]/40"
              >
                <Download className="h-3.5 w-3.5" />
                ቅርጽ
              </button>
            </div>
          </div>

          {/* Card 2: OCR / Image Paste */}
          <div className="flex flex-col justify-between rounded-xl border border-[#E2DCCE] bg-[#FCFBF7] p-5">
            <div>
              <div className="flex items-center gap-2 text-[#0F3D2E]">
                <ImageUp className="h-5 w-5 text-[#C99E3A]" />
                <h3 className="text-sm font-semibold">ምስል OCR / ስክሪንሾት</h3>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#52615B]">
                ፎቶ ይጫኑ ወይም{' '}
                <kbd className="rounded border border-[#CEC6B3] bg-[#F7F4EC] px-1.5 py-0.5 font-mono text-[10px]">
                  Ctrl+V
                </kbd>{' '}
                ይለጥፉ። ቆሻሻ መስመሮችና ተደጋጋሚዎች ተጣርተው በማረጋገጫ ሰሌዳ ይቀርባሉ።
              </p>
            </div>

            <div className="mt-4">
              <input
                ref={ocrInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleOcrFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={ocrBusy}
                onClick={() => ocrInputRef.current?.click()}
                className={`inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border px-4 text-xs font-semibold transition-colors ${
                  ocrBusy
                    ? 'cursor-wait border-[#C99E3A] bg-[#F7F0DE] text-[#9B7722]'
                    : 'border-[#0F3D2E] bg-white text-[#0F3D2E] hover:bg-[#E9F0EC]'
                }`}
              >
                {ocrBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    ምስሉ እየተነበበ ነው…
                  </>
                ) : (
                  <>
                    <ScanText className="h-4 w-4 text-[#C99E3A]" />
                    ምስል ምረጥና አጣራ (OCR)
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Card 3: Text / Clipboard Paste */}
          <div className="flex flex-col justify-between rounded-xl border border-[#E2DCCE] bg-[#FCFBF7] p-5">
            <div>
              <div className="flex items-center gap-2 text-[#0F3D2E]">
                <ClipboardPaste className="h-5 w-5 text-[#C99E3A]" />
                <h3 className="text-sm font-semibold">ጽሑፍ መለጠፍ</h3>
              </div>
              <textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                rows={3}
                placeholder={'ዳዊት ተስፋዬ, ወ, 29, 0911223344\nሰላማዊት ከበደ, ሴ, 26, 0922334455'}
                className="mt-2 w-full resize-none rounded-lg border border-[#E2DCCE] bg-white px-3 py-2 text-xs leading-relaxed text-[#1A2420] placeholder:text-[#6E7D77]/60 focus:border-[#C99E3A] focus:outline-none"
              />
            </div>

            <div className="mt-2.5 flex items-center justify-between gap-2">
              <span className="text-xs tabular-nums text-[#52615B]">
                {pastePreviewCount > 0 ? `${pastePreviewCount} መስመሮች ተገኝተዋል` : 'ከExcel/WhatsApp ይለጥፉ'}
              </span>
              <button
                type="button"
                disabled={pastePreviewCount === 0}
                onClick={handlePasteImport}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                  pastePreviewCount > 0
                    ? 'bg-[#C99E3A] text-[#1A2420] hover:bg-[#b58c2e]'
                    : 'cursor-not-allowed bg-[#E2DCCE] text-[#6E7D77]'
                }`}
              >
                አጣራ እና አሳይ
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Matching Rules Strip */}
      <section className="rounded-xl border border-[#E2DCCE] bg-[#FCFBF7] p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#0F3D2E]">
              02. የጾታ ተሻጋሪ ማዛመጃ ሕጎች
            </h2>
            <p className="mt-0.5 text-xs text-[#52615B]">
              ነጠላ ሙሉ ሰንሰለት (Hamiltonian Cycle) — ራስን መምረጥ እና ተመላላሽ ጥንዶች (A↔B) በፍጹም አይፈቀዱም።
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#1A2420]">
              <input
                type="checkbox"
                checked={rules.preferCrossGender}
                onChange={(e) =>
                  onRulesChange({
                    ...rules,
                    preferCrossGender: e.target.checked,
                    strictCrossGender: e.target.checked ? rules.strictCrossGender : false,
                  })
                }
                className="h-4 w-4 rounded border-[#CEC6B3] accent-[#0F3D2E]"
              />
              ተሻጋሪ (ወ↔ሴ) ቅድሚያ
            </label>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#1A2420]">
              <input
                type="checkbox"
                disabled={!rules.preferCrossGender}
                checked={rules.strictCrossGender}
                onChange={(e) =>
                  onRulesChange({
                    ...rules,
                    strictCrossGender: e.target.checked,
                  })
                }
                className="h-4 w-4 rounded border-[#CEC6B3] accent-[#0F3D2E] disabled:opacity-50"
              />
              ጥብቅ ተሻጋሪ (ወ=ሴ ግዴታ)
            </label>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#1A2420]">
              <input
                type="checkbox"
                checked={rules.avoidMutualPairs}
                onChange={(e) =>
                  onRulesChange({
                    ...rules,
                    avoidMutualPairs: e.target.checked,
                  })
                }
                className="h-4 w-4 rounded border-[#CEC6B3] accent-[#0F3D2E]"
              />
              የጋራ (A↔B) መለዋወጥን አስቀር
            </label>
          </div>
        </div>

        {(validation.genderDiff > 0 || validation.missingGenderIds.size > 0 || duplicateRowCount > 0) && (
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#E2DCCE] pt-3 text-xs">
            {validation.missingGenderIds.size > 0 && (
              <span className="inline-flex items-center gap-1.5 text-[#9E6312]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                {validation.missingGenderIds.size} ተሳታፊዎች ጾታቸው ያልተሞላ ነው።
              </span>
            )}
            {duplicateRowCount > 0 && (
              <span className="inline-flex items-center gap-1.5 text-[#A83232]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                {duplicateRowCount} ተደጋጋሚ ስም ወይም ስልክ ተገኝቷል።
              </span>
            )}
            {rules.preferCrossGender && validation.genderDiff > 0 && (
              <span className="inline-flex items-center gap-1.5 text-[#52615B]">
                የወንድ ({validation.maleCount}) እና የሴት ({validation.femaleCount}) ልዩነት:{' '}
                <strong className="tabular-nums text-[#0F3D2E]">{validation.genderDiff}</strong> —{' '}
                {rules.strictCrossGender
                  ? 'ጥብቅ ሕጉን ለማለፍ እኩል ያድርጉ።'
                  : 'ትርፉ ቡድን በተመሳሳይ ሰንሰለት ውስጥ ይዛመዳል።'}
              </span>
            )}
          </div>
        )}
      </section>

      {/* Review & Edit Table */}
      <section className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-sm font-semibold text-[#0F3D2E]">
            03. የተመዘገቡ ተሳታፊዎች ({filteredParticipants.length}/{participants.length})
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-none">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#6E7D77]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ስም ወይም ስልክ ፈልግ…"
                className="h-10 w-full rounded-lg border border-[#E2DCCE] bg-[#FCFBF7] pr-3 pl-9 text-xs text-[#1A2420] placeholder:text-[#6E7D77] focus:border-[#C99E3A] focus:bg-white focus:outline-none sm:w-56"
              />
            </div>

            {duplicateRowCount > 0 && (
              <button
                type="button"
                onClick={onDeduplicate}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E2BABA] bg-[#F9EBEB] px-3 text-xs font-medium text-[#A83232] transition-colors hover:bg-[#f3dede]"
              >
                ተደጋጋሚ አጥራ
              </button>
            )}

            <button
              type="button"
              onClick={onAddBlankParticipant}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0F3D2E] px-3.5 text-xs font-semibold text-[#FCFBF7] transition-colors hover:bg-[#0B2F23]"
            >
              <Plus className="h-4 w-4" />
              ተሳታፊ ጨምር
            </button>

            <button
              type="button"
              onClick={onClearAll}
              disabled={participants.length === 0 && !isDrawStarted}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium whitespace-nowrap transition-colors ${
                participants.length === 0 && !isDrawStarted
                  ? 'cursor-not-allowed border-[#E2DCCE] text-[#6E7D77]/60'
                  : 'border-[#E2BABA] bg-[#F9EBEB]/60 text-[#A83232] hover:bg-[#F9EBEB]'
              }`}
            >
              <Trash2 className="h-3.5 w-3.5" />
              ሁሉንም ዲሞ/ዝርዝር አጽዳ
            </button>
          </div>
        </div>

        {/* Sticky-Header Data Table */}
        <div className="overflow-hidden rounded-xl border border-[#E2DCCE] bg-[#FCFBF7]">
          <div className="max-h-[540px] overflow-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead className="sticky top-0 z-10 border-b border-[#E2DCCE] bg-[#EFEADF] text-xs font-semibold text-[#0F3D2E]">
                <tr>
                  <th className="w-12 px-3 py-3 text-center">#</th>
                  <th className="px-3 py-3">ስም</th>
                  <th className="w-28 px-3 py-3">ጾታ</th>
                  <th className="w-20 px-3 py-3">ዕድሜ</th>
                  <th className="w-40 px-3 py-3">ስልክ</th>
                  <th className="w-44 px-3 py-3">ማረጋገጫ</th>
                  <th className="w-14 px-3 py-3 text-center">ሰርዝ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE7DB]">
                {filteredParticipants.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-14 text-center text-sm text-[#52615B]">
                      {participants.length === 0 ? (
                        <div className="mx-auto max-w-md space-y-3">
                          <p className="font-semibold text-[#0F3D2E]">
                            ዝርዝሩ ባዶ ነው (0 ተሳታፊዎች)
                          </p>
                          <p className="text-xs leading-relaxed text-[#52615B]">
                            ምንም ዲሞ መረጃ አልተጫነም። ከላይ <strong>Excel/CSV</strong> ይምረጡ፣{' '}
                            <strong>የዝርዝር ፎቶ (OCR)</strong> ይለጥፉ፣ <strong>ጽሑፍ</strong> ያስገቡ ወይም በእጅ
                            ይጨምሩ።
                          </p>
                          <div className="flex justify-center pt-1">
                            <button
                              type="button"
                              onClick={onAddBlankParticipant}
                              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0F3D2E] px-4 text-xs font-semibold text-[#FCFBF7]"
                            >
                              <Plus className="h-4 w-4" />
                              የመጀመሪያ ተሳታፊ ጨምር
                            </button>
                          </div>
                        </div>
                      ) : (
                        'ከፍለጋው ወይም ከማጣሪያው ጋር የሚዛመድ ተሳታፊ አልተገኘም።'
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredParticipants.map((p, idx) => {
                    const isDupName = validation.duplicateNameIds.has(p.id);
                    const isDupPhone = validation.duplicatePhoneIds.has(p.id);
                    const isMissingGender = validation.missingGenderIds.has(p.id);
                    const isEmptyName = validation.emptyNameIds.has(p.id);
                    const hasIssue = isDupName || isDupPhone || isMissingGender || isEmptyName;

                    return (
                      <tr
                        key={p.id}
                        className={`transition-colors ${
                          isEmptyName || isDupName || isDupPhone
                            ? 'bg-[#F9EBEB]/45 hover:bg-[#F9EBEB]/70'
                            : isMissingGender
                              ? 'bg-[#FAF1DF]/40 hover:bg-[#FAF1DF]/70'
                              : 'hover:bg-[#F3EFE6]/70'
                        }`}
                      >
                        <td className="px-3 py-2 text-center font-mono text-xs tabular-nums text-[#6E7D77]">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-1.5">
                          <input
                            type="text"
                            value={p.name}
                            onChange={(e) => onUpdateParticipant(p.id, { name: e.target.value })}
                            placeholder="ሙሉ ስም…"
                            className="h-9 w-full rounded-md border border-transparent bg-transparent px-2 text-sm font-medium text-[#1A2420] focus:border-[#C99E3A] focus:bg-white focus:outline-none"
                          />
                        </td>
                        <td className="px-3 py-1.5">
                          <div
                            role="group"
                            aria-label={`${p.name || 'ተሳታፊ'} ጾታ`}
                            className="inline-flex rounded-lg border border-[#E2DCCE] bg-[#F7F4EC] p-0.5"
                          >
                            {(['M', 'F'] as Gender[]).map((g) => {
                              const active = p.gender === g;
                              return (
                                <button
                                  key={g}
                                  type="button"
                                  onClick={() =>
                                    onUpdateParticipant(p.id, {
                                      gender: active ? '' : g,
                                    })
                                  }
                                  aria-pressed={active}
                                  className={`min-h-[34px] min-w-[40px] rounded-md text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0F3D2E] ${
                                    active
                                      ? g === 'M'
                                        ? 'bg-[#0F3D2E] text-[#FCFBF7]'
                                        : 'bg-[#7B3E54] text-[#FCFBF7]'
                                      : 'text-[#52615B] hover:bg-white hover:text-[#1A2420]'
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
                            value={p.age}
                            onChange={(e) =>
                              onUpdateParticipant(p.id, {
                                age: e.target.value.replace(/[^\d]/g, '').slice(0, 3),
                              })
                            }
                            placeholder="—"
                            className="h-9 w-full rounded-md border border-transparent bg-transparent px-2 font-mono text-xs tabular-nums text-[#1A2420] focus:border-[#C99E3A] focus:bg-white focus:outline-none"
                          />
                        </td>
                        <td className="px-3 py-1.5">
                          <input
                            type="tel"
                            value={p.phone}
                            onChange={(e) => onUpdateParticipant(p.id, { phone: e.target.value })}
                            placeholder="09…"
                            className="h-9 w-full rounded-md border border-transparent bg-transparent px-2 font-mono text-xs tabular-nums text-[#1A2420] focus:border-[#C99E3A] focus:bg-white focus:outline-none"
                          />
                        </td>
                        <td className="px-3 py-2 text-xs">
                          <div className="flex flex-col gap-0.5">
                            {isDrawStarted && activeDrawParticipantIds.has(p.id) && (
                              <span className="font-medium text-[#9B7722]">በእጣ ላይ · ጥበቃ</span>
                            )}
                            {!hasIssue ? (
                              <span className="text-[#16493B]">ዝግጁ</span>
                            ) : (
                              <>
                                {isEmptyName && (
                                  <span className="font-medium text-[#A83232]">ስም ይጎድላል</span>
                                )}
                                {isDupName && (
                                  <span className="text-[#A83232]">
                                    ተደጋጋሚ ስም ({validation.duplicateNameGroups[normalizeName(p.name)]?.length ?? 2})
                                  </span>
                                )}
                                {isDupPhone && (
                                  <span className="text-[#A83232]">
                                    ተደጋጋሚ ስልክ ({validation.duplicatePhoneGroups[normalizePhone(p.phone)]?.length ?? 2})
                                  </span>
                                )}
                                {isMissingGender && (
                                  <span className="text-[#9E6312]">ያልተሞላ (ወ/ሴ)</span>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-1.5 text-center">
                          <button
                            type="button"
                            onClick={() => onDeleteParticipant(p.id)}
                            aria-label={`${p.name || 'ረድፍ'} ሰርዝ`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-[#6E7D77] transition-colors hover:bg-[#F9EBEB] hover:text-[#A83232]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Data Safety & JSON Backup/Restore Footer Bar */}
        <div className="flex flex-col gap-3 rounded-xl border border-[#E2DCCE] bg-[#FCFBF7] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2 text-xs text-[#52615B]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#0F3D2E]" />
            <span>
              ለውጦች በራስ-ሰር ይቀመጣሉ (<span className="font-mono">v{schemaVersion}</span>
              {lastSavedAt
                ? ` · ${new Date(lastSavedAt).toLocaleTimeString('am-ET', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}`
                : ''}
              )። ወደ ሌላ ስልክ ለመውሰድ JSON ምትኬ ያውርዱ።
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onExportJsonBackup}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#0F3D2E] bg-white px-3 text-xs font-semibold text-[#0F3D2E] whitespace-nowrap transition-colors hover:bg-[#E9F0EC]"
            >
              <FolderDown className="h-3.5 w-3.5" />
              JSON ምትኬ (Backup)
            </button>
            <button
              type="button"
              onClick={onTriggerJsonRestore}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#CEC6B3] bg-white px-3 text-xs font-medium text-[#1A2420] whitespace-nowrap transition-colors hover:border-[#0F3D2E]/40"
            >
              <FolderUp className="h-3.5 w-3.5" />
              JSON መልስ (Restore)
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

export function createBlankParticipant(): Participant {
  return {
    id: generateId(),
    name: '',
    gender: '',
    age: '',
    phone: '',
    source: 'manual',
  };
}
