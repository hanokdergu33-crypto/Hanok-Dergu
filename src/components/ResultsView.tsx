import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FolderDown,
  FolderUp,
  Printer,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type { DrawState, Participant } from '../types';
import type { DrawInvariantReport } from '../lib/matching';
import { exportResultsToCsv, exportResultsToXlsx } from '../lib/io';
import { formatGenderAmharic, maskPhone } from '../lib/validation';

type ResultFilter = 'all' | 'cross' | 'same' | 'pending' | 'recorded';

interface ResultsViewProps {
  eventTitle: string;
  eventDate: string;
  draw: DrawState;
  participantsById: Map<string, Participant>;
  privacyMode: boolean;
  invariantReport: DrawInvariantReport | null;
  onToggleRecorded: (num: number) => void;
  onMarkAllRecorded: () => void;
  onGoToLive: () => void;
  onExportJsonBackup: () => void;
  onTriggerJsonRestore: () => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export function ResultsView({
  eventTitle,
  eventDate,
  draw,
  participantsById,
  privacyMode,
  invariantReport,
  onToggleRecorded,
  onMarkAllRecorded,
  onGoToLive,
  onExportJsonBackup,
  onTriggerJsonRestore,
  onNotify,
}: ResultsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<ResultFilter>('all');

  const stats = useMemo(() => {
    let cross = 0;
    let same = 0;
    let fToF = 0;
    let mToM = 0;
    let unknown = 0;
    let recorded = 0;
    const pickedMap = new Map<string, string>();
    for (const p of draw.picks) {
      pickedMap.set(p.giverId, p.receiverId);
      if (p.isCrossGender) cross += 1;
      else if (p.sameGenderFallback) {
        same += 1;
        const g = participantsById.get(p.giverId);
        const r = participantsById.get(p.receiverId);
        if (g?.gender === 'F' && r?.gender === 'F') fToF += 1;
        else if (g?.gender === 'M' && r?.gender === 'M') mToM += 1;
      } else {
        unknown += 1;
      }
      if (p.recorded) recorded += 1;
    }
    let lockedMutual = 0;
    for (const p of draw.picks) {
      if (p.giverId !== p.receiverId && pickedMap.get(p.receiverId) === p.giverId) {
        lockedMutual += 1;
      }
    }
    lockedMutual = Math.floor(lockedMutual / 2);

    return {
      total: draw.picks.length,
      cross,
      same,
      fToF,
      mToM,
      unknown,
      lockedMutual,
      recorded,
      pending: draw.picks.length - recorded,
    };
  }, [draw.picks, participantsById]);

  const filteredPicks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...draw.picks]
      .sort((a, b) => a.number - b.number)
      .filter((pick) => {
        if (filter === 'cross' && !pick.isCrossGender) return false;
        if (filter === 'same' && !pick.sameGenderFallback) return false;
        if (filter === 'pending' && pick.recorded) return false;
        if (filter === 'recorded' && !pick.recorded) return false;

        if (!q) return true;
        const giver = participantsById.get(pick.giverId);
        const receiver = participantsById.get(pick.receiverId);
        return (
          String(pick.number).includes(q) ||
          (giver?.name.toLowerCase().includes(q) ?? false) ||
          (giver?.phone.toLowerCase().includes(q) ?? false) ||
          (receiver?.name.toLowerCase().includes(q) ?? false) ||
          (receiver?.phone.toLowerCase().includes(q) ?? false)
        );
      });
  }, [draw.picks, filter, searchQuery, participantsById]);

  function handleExportCsv() {
    if (draw.picks.length === 0) {
      onNotify('ለማውረድ እስካሁን ምንም እጣ አልወጣም።', 'error');
      return;
    }
    exportResultsToCsv(eventTitle, draw.picks, participantsById);
    onNotify(`CSV (${draw.picks.length} ውጤቶች) በአማርኛ UTF-8 ተዘጋጅቶ ወርዷል።`, 'success');
  }

  function handleExportXlsx() {
    if (draw.picks.length === 0) {
      onNotify('ለማውረድ እስካሁን ምንም እጣ አልወጣም።', 'error');
      return;
    }
    exportResultsToXlsx(eventTitle, draw.picks, participantsById);
    onNotify(`Excel (.xlsx) ፋይል በተሳካ ሁኔታ ወርዷል።`, 'success');
  }

  function handlePrint() {
    window.print();
  }

  return (
    <div className="space-y-6 pb-16">
      {/* Screen Header & Export Actions */}
      <section className="no-print flex flex-col gap-4 border-b border-[#E2DCCE] pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-[#9B7722]">የእጣ ውጤቶች እና ማውረጃ</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#0F3D2E] sm:text-3xl">
            {eventTitle}
          </h2>
          <p className="mt-1 text-sm text-[#52615B]">
            ውጤቶችን በCSV (Excel UTF-8)፣ በExcel (.xlsx) ያውርዱ ወይም ለስጦታ አከፋፈል በወረቀት ያትሙ።
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={draw.picks.length === 0}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#0F3D2E] px-4 text-xs font-semibold text-[#FCFBF7] transition-colors hover:bg-[#0B2F23] disabled:cursor-not-allowed disabled:bg-[#E2DCCE] disabled:text-[#6E7D77]"
          >
            <Download className="h-4 w-4" />
            CSV አውርድ
          </button>
          <button
            type="button"
            onClick={handleExportXlsx}
            disabled={draw.picks.length === 0}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#0F3D2E] bg-[#FCFBF7] px-4 text-xs font-semibold text-[#0F3D2E] transition-colors hover:bg-[#E9F0EC] disabled:cursor-not-allowed disabled:border-[#E2DCCE] disabled:text-[#6E7D77]"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={handlePrint}
            disabled={draw.picks.length === 0}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#CEC6B3] bg-white px-4 text-xs font-medium text-[#1A2420] transition-colors hover:border-[#0F3D2E]/40 disabled:cursor-not-allowed disabled:text-[#6E7D77]"
          >
            <Printer className="h-4 w-4" />
            አትም
          </button>
          <button
            type="button"
            onClick={onExportJsonBackup}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#CEC6B3] bg-[#FCFBF7] px-3.5 text-xs font-medium text-[#0F3D2E] transition-colors hover:bg-[#E9F0EC]"
          >
            <FolderDown className="h-4 w-4" />
            JSON ምትኬ
          </button>
          <button
            type="button"
            onClick={onTriggerJsonRestore}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#CEC6B3] bg-white px-3.5 text-xs font-medium text-[#1A2420] transition-colors hover:border-[#0F3D2E]/40"
          >
            <FolderUp className="h-4 w-4" />
            JSON መልስ
          </button>
        </div>
      </section>

      {/* Print-Only Formal Header */}
      <div className="print-only hidden border-b-2 border-[#0F3D2E] pb-3 mb-4">
        <h1 className="text-2xl font-bold text-[#0F3D2E]">{eventTitle}</h1>
        <p className="mt-1 text-xs text-gray-600">
          ቀን: {eventDate} · ጠቅላላ እጣ: {stats.total} · ተሻጋሪ (ወ↔ሴ): {stats.cross} · ተመሳሳይ ጾታ: {stats.same} · ተመዝግቧል: {stats.recorded}
        </p>
      </div>

      {/* Chain / Relay Integrity Summary Banner */}
      {invariantReport && (
        <section
          aria-label="የሰንሰለት ማዛመጃ ማረጋገጫ"
          className={`no-print flex flex-col gap-2 rounded-xl border px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between ${
            invariantReport.isValid
              ? 'border-[#C9D9D0] bg-[#E9F0EC] text-[#0F3D2E]'
              : 'border-[#E2BABA] bg-[#F9EBEB] text-[#A83232]'
          }`}
        >
          <div className="flex items-start gap-2 sm:items-center">
            {invariantReport.isValid ? (
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#0F3D2E] sm:mt-0" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#A83232] sm:mt-0" />
            )}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
              <span className="font-semibold">
                {invariantReport.isValid
                  ? invariantReport.total < 3
                    ? 'ትክክለኛ ማዛመጃ (2 ተሳታፊዎች)'
                    : 'ነጠላ ሙሉ ሰንሰለት ተረጋግጧል'
                  : 'የሰንሰለት ማረጋገጫ ማስጠንቀቂያ'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                ጠቅላላ መስመሮች: <strong>{invariantReport.total}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                ተሻጋሪ (ወ↔ሴ): <strong>{invariantReport.crossGenderCount}</strong>
              </span>
              {(invariantReport.femaleToFemaleCount > 0 ||
                invariantReport.maleToMaleCount > 0) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    ትርፍ ተመሳሳይ ጾታ:{' '}
                    <strong>
                      {invariantReport.femaleToFemaleCount > 0
                        ? `ሴ→ሴ: ${invariantReport.femaleToFemaleCount}`
                        : ''}
                      {invariantReport.femaleToFemaleCount > 0 &&
                      invariantReport.maleToMaleCount > 0
                        ? ' / '
                        : ''}
                      {invariantReport.maleToMaleCount > 0
                        ? `ወ→ወ: ${invariantReport.maleToMaleCount}`
                        : ''}
                    </strong>
                  </span>
                </>
              )}
              {invariantReport.unknownCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    ያልተገለጸ: <strong>{invariantReport.unknownCount}</strong>
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>
                ተመላላሽ ጥንዶች (A↔B): <strong>{invariantReport.mutualPairs}</strong>
              </span>
            </div>
          </div>

          {invariantReport.total >= 3 && invariantReport.isSingleCycle && (
            <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-[#0F3D2E]">
              {invariantReport.maxCycleLength}/{invariantReport.total} ሰንሰለት
            </span>
          )}
        </section>
      )}

      {/* Summary Counters */}
      <section className="no-print grid grid-cols-2 gap-3 sm:grid-cols-5">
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
            የወጡ እጣዎች
          </span>
          <span className="mt-1 text-2xl font-bold tabular-nums">{stats.total}</span>
        </button>

        <button
          type="button"
          onClick={() => setFilter('cross')}
          className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors ${
            filter === 'cross'
              ? 'border-[#0F3D2E] bg-[#E9F0EC] text-[#0F3D2E]'
              : 'border-[#E2DCCE] bg-[#FCFBF7] text-[#1A2420] hover:border-[#CEC6B3]'
          }`}
        >
          <span className="text-xs text-[#52615B]">ተሻጋሪ (ወ↔ሴ)</span>
          <span className="mt-1 text-2xl font-bold tabular-nums text-[#0F3D2E]">{stats.cross}</span>
        </button>

        <button
          type="button"
          onClick={() => setFilter('same')}
          className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors ${
            filter === 'same'
              ? 'border-[#9E6312] bg-[#FAF1DF] text-[#9E6312]'
              : 'border-[#E2DCCE] bg-[#FCFBF7] text-[#1A2420] hover:border-[#CEC6B3]'
          }`}
        >
          <span className="text-xs text-[#52615B]">ተመሳሳይ ጾታ</span>
          <span className="mt-1 text-2xl font-bold tabular-nums text-[#9E6312]">{stats.same}</span>
        </button>

        <button
          type="button"
          onClick={() => setFilter('recorded')}
          className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors ${
            filter === 'recorded'
              ? 'border-[#0F3D2E] bg-[#E9F0EC] text-[#0F3D2E]'
              : 'border-[#E2DCCE] bg-[#FCFBF7] text-[#1A2420] hover:border-[#CEC6B3]'
          }`}
        >
          <span className="text-xs text-[#52615B]">ተመዝግቧል</span>
          <span className="mt-1 text-2xl font-bold tabular-nums text-[#16493B]">
            {stats.recorded}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setFilter('pending')}
          className={`col-span-2 flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors sm:col-span-1 ${
            filter === 'pending'
              ? 'border-[#C99E3A] bg-[#F7F0DE] text-[#9B7722]'
              : 'border-[#E2DCCE] bg-[#FCFBF7] text-[#1A2420] hover:border-[#CEC6B3]'
          }`}
        >
          <span className="text-xs text-[#52615B]">ያልተመዘገበ</span>
          <span className="mt-1 text-2xl font-bold tabular-nums text-[#9B7722]">
            {stats.pending}
          </span>
        </button>
      </section>

      {/* Search Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#6E7D77]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ቁጥር፣ ሰጪ ወይም ተቀባይ ፈልግ…"
            className="h-10 w-full rounded-lg border border-[#E2DCCE] bg-[#FCFBF7] pr-3 pl-9 text-xs text-[#1A2420] placeholder:text-[#6E7D77] focus:border-[#C99E3A] focus:bg-white focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-3">
          {stats.pending > 0 && (
            <button
              type="button"
              onClick={onMarkAllRecorded}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#0F3D2E] bg-[#E9F0EC] px-3 text-xs font-semibold text-[#0F3D2E] whitespace-nowrap transition-colors hover:bg-[#dce8e1]"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              ሁሉንም መዝግብ ({stats.pending})
            </button>
          )}
          <span className="text-xs tabular-nums text-[#52615B]">
            የሚታዩት: {filteredPicks.length} / {draw.picks.length}
          </span>
        </div>
      </div>

      {/* Results Table (Screen + Print) */}
      <div className="overflow-hidden rounded-xl border border-[#E2DCCE] bg-[#FCFBF7]">
        <div className="overflow-x-auto">
          <table className="print-table w-full min-w-[720px] border-collapse text-left text-sm">
            <thead className="border-b border-[#E2DCCE] bg-[#EFEADF] text-xs font-semibold text-[#0F3D2E]">
              <tr>
                <th className="w-16 px-3 py-3 text-center">ቁጥር</th>
                <th className="px-3 py-3">ሰጪ (Giver)</th>
                <th className="w-20 px-3 py-3">ጾታ</th>
                <th className="px-3 py-3">ተቀባይ (Receiver)</th>
                <th className="w-20 px-3 py-3">ጾታ</th>
                <th className="w-36 px-3 py-3">የተቀባይ ስልክ</th>
                <th className="w-28 px-3 py-3">ማዛመጃ</th>
                <th className="no-print w-32 px-3 py-3 text-center">ሁኔታ</th>
                <th className="print-cell hidden w-24 px-3 py-3">ፊርማ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE7DB]">
              {filteredPicks.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-14 text-center text-sm text-[#52615B]">
                    {draw.picks.length === 0 ? (
                      <div className="space-y-3">
                        <p>እስካሁን ምንም እጣ አልወጣም። ከቀጥታ እጣ ሰሌዳ ቁጥሮችን ይምረጡ።</p>
                        <button
                          type="button"
                          onClick={onGoToLive}
                          className="inline-flex min-h-[40px] items-center rounded-lg bg-[#0F3D2E] px-5 text-xs font-semibold text-[#FCFBF7]"
                        >
                          ወደ ቀጥታ እጣ ሂድ
                        </button>
                      </div>
                    ) : (
                      'ከፍለጋው ጋር የሚዛመድ ውጤት አልተገኘም።'
                    )}
                  </td>
                </tr>
              ) : (
                filteredPicks.map((pick) => {
                  const giver = participantsById.get(pick.giverId);
                  const receiver = participantsById.get(pick.receiverId);

                  return (
                    <tr
                      key={pick.number}
                      className="transition-colors hover:bg-[#F3EFE6]/70"
                    >
                      <td className="px-3 py-2.5 text-center font-mono text-sm font-bold tabular-nums text-[#0F3D2E]">
                        #{pick.number}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-[#1A2420]">
                        {giver?.name ?? '—'}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-[#52615B]">
                        {giver ? formatGenderAmharic(giver.gender) : '—'}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-[#0F3D2E]">
                        {receiver?.name ?? '—'}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-[#52615B]">
                        {receiver ? formatGenderAmharic(receiver.gender) : '—'}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-xs tabular-nums text-[#1A2420]">
                        {receiver ? maskPhone(receiver.phone, privacyMode) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-xs">
                        {pick.isCrossGender ? (
                          <span className="font-medium text-[#0F3D2E]">ተሻጋሪ</span>
                        ) : pick.sameGenderFallback ? (
                          <span className="text-[#9E6312]">ተመሳሳይ ጾታ</span>
                        ) : (
                          <span className="text-[#6E7D77]">ያልተገለጸ</span>
                        )}
                      </td>
                      <td className="no-print px-3 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => onToggleRecorded(pick.number)}
                          className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                            pick.recorded
                              ? 'border-[#0F3D2E]/25 bg-[#E9F0EC] text-[#0F3D2E] hover:bg-[#dce8e1]'
                              : 'border-[#C99E3A] bg-[#F7F0DE] text-[#9B7722] hover:bg-[#efe3c2]'
                          }`}
                        >
                          {pick.recorded ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              ተመዝግቧል
                            </>
                          ) : (
                            <>
                              <Check className="h-3.5 w-3.5" />
                              መዝግብ
                            </>
                          )}
                        </button>
                      </td>
                      <td className="print-cell hidden px-3 py-2.5">&nbsp;</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {privacyMode && (
        <p className="no-print text-xs text-[#6E7D77]">
          ማሳሰቢያ: የግላዊነት ሁነታ በማያ ገጽ ላይ ስልክ ቁጥሮችን ይደብቃል፤ CSV/Excel ማውረጃ ሁልጊዜ ሙሉ መረጃን ያካትታል።
        </p>
      )}
    </div>
  );
}
