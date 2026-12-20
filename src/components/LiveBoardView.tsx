import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  FastForward,
  FolderDown,
  RotateCcw,
  Search,
  SkipForward,
  Undo2,
  X,
} from 'lucide-react';
import type { DrawState, PairRecord, Participant } from '../types';
import type { DrawInvariantReport } from '../lib/matching';
import {
  formatGenderAmharic,
  formatGenderShort,
  maskName,
  maskPhone,
} from '../lib/validation';

type BoardFilter = 'all' | 'available' | 'picked' | 'pending';

interface LiveBoardViewProps {
  draw: DrawState;
  participants: Participant[];
  participantsById: Map<string, Participant>;
  privacyMode: boolean;
  undoCount: number;
  onPickNumber: (num: number) => void;
  onConfirmRecorded: (num: number, advance?: boolean) => void;
  onSkipGiver: () => void;
  onSelectActiveGiver: (giverId: string) => void;
  onFocusReveal: (num: number | null) => void;
  onUndo: () => void;
  onStartDraw: () => void;
  onOpenResults: () => void;
  onGoToSetup: () => void;
  onExportJsonBackup: () => void;
  onFinishAllRolls: () => void;
  invariantReport: DrawInvariantReport | null;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '—';
  if (parts.length === 1) return parts[0].slice(0, 2);
  return `${parts[0][0]}${parts[1][0]}`;
}

export function LiveBoardView({
  draw,
  participants,
  participantsById,
  privacyMode,
  undoCount,
  onPickNumber,
  onConfirmRecorded,
  onSkipGiver,
  onSelectActiveGiver,
  onFocusReveal,
  onUndo,
  onStartDraw,
  onOpenResults,
  onGoToSetup,
  onExportJsonBackup,
  onFinishAllRolls,
  invariantReport,
}: LiveBoardViewProps) {
  const [boardFilter, setBoardFilter] = useState<BoardFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const pickByNumber = useMemo(() => {
    const map = new Map<number, PairRecord>();
    for (const p of draw.picks) {
      map.set(p.number, p);
    }
    return map;
  }, [draw.picks]);

  const pickedGiverIds = useMemo(
    () => new Set(draw.picks.map((p) => p.giverId)),
    [draw.picks]
  );

  const unpickedGivers = useMemo(
    () =>
      draw.giverQueue
        .filter((id) => !pickedGiverIds.has(id))
        .map((id) => participantsById.get(id))
        .filter((p): p is Participant => Boolean(p)),
    [draw.giverQueue, pickedGiverIds, participantsById]
  );

  const activeGiver = draw.activeGiverId
    ? participantsById.get(draw.activeGiverId) ?? null
    : null;

  const activeRevealPick =
    draw.lastRevealNumber !== null ? pickByNumber.get(draw.lastRevealNumber) ?? null : null;
  const activeRevealGiver = activeRevealPick
    ? participantsById.get(activeRevealPick.giverId) ?? null
    : null;
  const activeRevealReceiver = activeRevealPick
    ? participantsById.get(activeRevealPick.receiverId) ?? null
    : null;

  const recordedCount = useMemo(
    () => draw.picks.filter((p) => p.recorded).length,
    [draw.picks]
  );
  const pendingCount = draw.picks.length - recordedCount;
  const availableCount = Math.max(0, draw.totalNumbers - draw.picks.length);
  const progressPct =
    draw.totalNumbers > 0 ? Math.round((draw.picks.length / draw.totalNumbers) * 100) : 0;

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const isComplete = draw.isStarted && draw.totalNumbers > 0 && draw.picks.length >= draw.totalNumbers;

  if (!draw.isStarted || draw.totalNumbers === 0) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center justify-center rounded-2xl border border-[#E2DCCE] bg-[#FCFBF7] px-6 py-16 text-center">
        <p className="text-xs font-medium text-[#9B7722]">ቀጥታ እጣ ሰሌዳ</p>
        <h2 className="mt-2 text-2xl font-bold text-[#0F3D2E]">
          እጣው እስካሁን አልተጀመረም
        </h2>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-[#52615B]">
          በመጀመሪያ የተሳታፊዎችን ዝርዝር ({participants.length} ተሳታፊዎች) ያረጋግጡ፣ ከዚያ ያለ ምንም ግጭት እና ራስን መምረጥ
          የጸዳ የቀጥታ ቁጥር ሰሌዳ ያስጀምሩ።
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onStartDraw}
            disabled={participants.length < 2}
            className="inline-flex min-h-[46px] items-center gap-2 rounded-lg bg-[#0F3D2E] px-6 text-sm font-semibold text-[#FCFBF7] transition-colors hover:bg-[#0B2F23] disabled:cursor-not-allowed disabled:bg-[#E2DCCE] disabled:text-[#6E7D77]"
          >
            እጣውን አሁን ጀምር
            <ArrowRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onGoToSetup}
            className="inline-flex min-h-[46px] items-center rounded-lg border border-[#CEC6B3] bg-white px-5 text-sm font-medium text-[#1A2420] transition-colors hover:border-[#0F3D2E]/40"
          >
            ዝርዝሩን አስተካክል
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-20">
      {/* Active Giver Bar — Focal Anchor for One-Handed Phone Hosting */}
      <section
        aria-label="አሁን ተራው የሆነ ሰጪ"
        className="overflow-hidden rounded-2xl border border-[#E2DCCE] bg-[#0F3D2E] text-[#FCFBF7]"
      >
        <div className="flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#FCFBF7]/75">
              <span>{isComplete ? 'እጣው ተጠናቋል' : 'አሁን እጣ የሚያወጣው'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-[#E4C26B]">
                {draw.picks.length} / {draw.totalNumbers} ({progressPct}%)
              </span>
              {pendingCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#F5D68A]">
                    {pendingCount} ያልተመዘገበ
                  </span>
                </>
              )}
              {invariantReport && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className={invariantReport.isValid ? 'text-[#FCFBF7]/85' : 'text-[#F5D68A]'}>
                    {invariantReport.total < 3
                      ? '2 ሰዎች'
                      : invariantReport.isSingleCycle && invariantReport.mutualPairs === 0
                        ? `1 ሙሉ ሰንሰለት · 0 ተመላላሽ`
                        : `${invariantReport.mutualPairs} ተመላላሽ ጥንድ`}
                  </span>
                </>
              )}
            </div>

            {isComplete ? (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <h2 className="text-xl font-bold sm:text-2xl">
                  ሁሉም {draw.totalNumbers} ተሳታፊዎች እጣቸውን አውጥተዋል
                </h2>
              </div>
            ) : activeGiver ? (
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 className="truncate text-2xl font-bold tracking-tight sm:text-3xl">
                  {activeGiver.name}
                </h2>
                <span className="text-sm font-medium text-[#E4C26B]">
                  {formatGenderAmharic(activeGiver.gender)}
                  {activeGiver.phone ? ` · ${maskPhone(activeGiver.phone, privacyMode)}` : ''}
                </span>
              </div>
            ) : (
              <h2 className="text-xl font-semibold">የሚቀጥለውን ሰው ይምረጡ</h2>
            )}
          </div>

          {/* Host Controls */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!isComplete && unpickedGivers.length > 0 && (
              <select
                aria-label="ሌላ ሰጪ ይምረጡ"
                value={draw.activeGiverId ?? ''}
                onChange={(e) => onSelectActiveGiver(e.target.value)}
                className="h-11 max-w-[180px] rounded-lg border border-[#FCFBF7]/25 bg-[#1B5240] px-3 text-xs font-medium text-[#FCFBF7] focus:border-[#C99E3A] focus:outline-none sm:max-w-[210px]"
              >
                {unpickedGivers.map((g) => (
                  <option key={g.id} value={g.id} className="bg-[#0F3D2E] text-[#FCFBF7]">
                    {g.name} ({formatGenderShort(g.gender)})
                  </option>
                ))}
              </select>
            )}

            {!isComplete && activeGiver && (
              <>
                <button
                  type="button"
                  onClick={onSkipGiver}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#FCFBF7]/30 bg-transparent px-4 text-xs font-semibold text-[#FCFBF7] whitespace-nowrap transition-colors hover:bg-[#FCFBF7]/10 active:scale-[0.98]"
                >
                  <SkipForward className="h-4 w-4" />
                  እለፍ
                </button>
                <button
                  type="button"
                  onClick={onFinishAllRolls}
                  title="ሁሉንም ቀሪ እጣዎች በአንድ ጊዜ አውጥተህ ጨርስ"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#C99E3A] px-4 text-xs font-bold text-[#1A2420] whitespace-nowrap transition-colors hover:bg-[#d6ad49] active:scale-[0.98]"
                >
                  <FastForward className="h-4 w-4" />
                  ሁሉንም ጨርስ ({unpickedGivers.length})
                </button>
              </>
            )}

            {isComplete && (
              <button
                type="button"
                onClick={onOpenResults}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#C99E3A] px-5 text-xs font-bold text-[#1A2420] whitespace-nowrap transition-colors hover:bg-[#d6ad49]"
              >
                ውጤቶችን እይ እና አውርድ
                <ChevronRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Hairline Champagne Progress Bar */}
        <div className="h-1.5 w-full bg-[#09291E]">
          <div
            className="h-full bg-[#C99E3A] transition-transform duration-300 ease-out origin-left"
            style={{ transform: `scaleX(${progressPct / 100})` }}
          />
        </div>
      </section>

      {/* Subtle Reveal Transition Card (Non-blocking, crisp, one-tap confirm) */}
      {activeRevealPick && activeRevealGiver && activeRevealReceiver && (
        <section
          key={activeRevealPick.number}
          aria-live="polite"
          className="animate-reveal rounded-2xl border-2 border-[#C99E3A] bg-[#FCFBF7] p-4 sm:p-6"
        >
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-4">
              <div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-xl bg-[#0F3D2E] text-[#FCFBF7] sm:h-20 sm:w-20">
                <span className="text-[10px] font-medium text-[#E4C26B]">ቁጥር</span>
                <span className="font-mono text-2xl font-bold tabular-nums leading-none sm:text-3xl">
                  {activeRevealPick.number}
                </span>
              </div>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#52615B]">
                  <span className="font-medium text-[#1A2420]">
                    {activeRevealGiver.name}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#C99E3A]" />
                  <span>ስጦታ የሚሰጠው/ት ለ</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-[#0F3D2E]">
                    {activeRevealPick.isCrossGender
                      ? 'ተሻጋሪ (ወ↔ሴ)'
                      : activeRevealPick.sameGenderFallback
                        ? 'ተመሳሳይ ጾታ'
                        : 'ያልተገለጸ ጾታ'}
                  </span>
                </div>

                <p className="text-2xl font-extrabold tracking-tight text-[#0F3D2E] sm:text-3xl">
                  {maskName(activeRevealReceiver.name, privacyMode, true)}
                </p>

                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#52615B]">
                  <span>{formatGenderAmharic(activeRevealReceiver.gender)}</span>
                  {activeRevealReceiver.age && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">ዕድሜ {activeRevealReceiver.age}</span>
                    </>
                  )}
                  {activeRevealReceiver.phone && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {maskPhone(activeRevealReceiver.phone, privacyMode)}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onConfirmRecorded(activeRevealPick.number, true)}
                className={`inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold whitespace-nowrap transition-all active:scale-[0.98] sm:flex-none ${
                  activeRevealPick.recorded
                    ? 'bg-[#E9F0EC] text-[#0F3D2E] hover:bg-[#dce8e1]'
                    : 'bg-[#0F3D2E] text-[#FCFBF7] hover:bg-[#0B2F23]'
                }`}
              >
                {activeRevealPick.recorded ? (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    ተመዝግቧል
                  </>
                ) : (
                  <>
                    <Check className="h-4 w-4" />
                    ተመዝግቧል / እለፍ
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onUndo}
                disabled={undoCount === 0}
                title="ይህን ምርጫ መልስ"
                className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-lg border border-[#CEC6B3] bg-white px-3.5 text-xs font-medium text-[#1A2420] hover:border-[#0F3D2E]/40 disabled:opacity-40"
              >
                <Undo2 className="h-4 w-4" />
                መልስ
              </button>

              <button
                type="button"
                onClick={() => onFocusReveal(null)}
                aria-label="መግለጫውን ዝጋ"
                className="inline-flex min-h-[46px] min-w-[44px] items-center justify-center rounded-lg border border-[#E2DCCE] bg-transparent text-[#52615B] hover:bg-[#EFEADF] hover:text-[#1A2420]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Search & Filter Toolbar */}
      <section className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="ቁጥሮችን አጣራ"
          className="flex flex-wrap items-center gap-1 rounded-xl border border-[#E2DCCE] bg-[#FCFBF7] p-1"
        >
          {(
            [
              { id: 'all', label: `ሁሉም (${draw.totalNumbers})` },
              { id: 'available', label: `ያልተመረጡ (${availableCount})` },
              { id: 'picked', label: `የተመረጡ (${draw.picks.length})` },
              { id: 'pending', label: `ያልተመዘገቡ (${pendingCount})` },
            ] as Array<{ id: BoardFilter; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={boardFilter === tab.id}
              onClick={() => setBoardFilter(tab.id)}
              className={`min-h-[36px] rounded-lg px-3 text-xs font-medium whitespace-nowrap tabular-nums transition-colors ${
                boardFilter === tab.id
                  ? 'bg-[#0F3D2E] text-[#FCFBF7]'
                  : 'text-[#52615B] hover:bg-[#EFEADF] hover:text-[#1A2420]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-56 sm:flex-none">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#6E7D77]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ቁጥር ወይም ስም ፈልግ…"
              className="h-10 w-full rounded-lg border border-[#E2DCCE] bg-[#FCFBF7] pr-3 pl-9 text-xs text-[#1A2420] placeholder:text-[#6E7D77] focus:border-[#C99E3A] focus:bg-white focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={onOpenResults}
            className="inline-flex min-h-[40px] items-center rounded-lg border border-[#CEC6B3] bg-[#FCFBF7] px-3.5 text-xs font-medium text-[#0F3D2E] whitespace-nowrap transition-colors hover:border-[#0F3D2E]/50"
          >
            ውጤት ሰንጠረዥ
          </button>
        </div>
      </section>

      {/* Tactile Number-Picking Board (1–70+) */}
      <section aria-label="የቁጥር መምረጫ ሰሌዳ">
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 sm:gap-2.5 md:grid-cols-8 lg:grid-cols-10">
          {draw.boardOrder.map((num) => {
            const pick = pickByNumber.get(num);
            const isPicked = Boolean(pick);
            const isRecorded = Boolean(pick?.recorded);
            const isFocused = draw.lastRevealNumber === num;

            const giver = pick ? participantsById.get(pick.giverId) : undefined;
            const receiver = pick ? participantsById.get(pick.receiverId) : undefined;

            // Filter match check
            let matchesFilter = true;
            if (boardFilter === 'available' && isPicked) matchesFilter = false;
            if (boardFilter === 'picked' && !isPicked) matchesFilter = false;
            if (boardFilter === 'pending' && (!isPicked || isRecorded)) matchesFilter = false;

            let matchesSearch = true;
            if (normalizedQuery) {
              const numMatch = String(num).includes(normalizedQuery);
              const giverMatch = giver?.name.toLowerCase().includes(normalizedQuery) ?? false;
              const receiverMatch = receiver?.name.toLowerCase().includes(normalizedQuery) ?? false;
              matchesSearch = numMatch || giverMatch || receiverMatch;
            }

            const dimmed = !matchesFilter || !matchesSearch;

            return (
              <button
                key={num}
                type="button"
                onClick={() => {
                  if (isPicked) {
                    onFocusReveal(num);
                  } else {
                    onPickNumber(num);
                  }
                }}
                disabled={!isPicked && isComplete}
                aria-label={
                  isPicked
                    ? `ቁጥር ${num}: ${receiver ? maskName(receiver.name, privacyMode, true) : 'ተመርጧል'}${isRecorded ? '፣ ተመዝግቧል' : '፣ ያልተመዘገበ'}`
                    : `ቁጥር ${num}: ክፍት`
                }
                className={`group relative flex min-h-[60px] flex-col items-center justify-center rounded-xl border px-1 py-2 text-center transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C99E3A] sm:min-h-[66px] ${
                  isFocused ? 'animate-tile-flip ring-2 ring-[#C99E3A] ring-offset-2 ring-offset-[#F7F4EC]' : ''
                } ${
                  dimmed ? 'opacity-25' : 'opacity-100'
                } ${
                  !isPicked
                    ? 'border-[#DCD5C5] bg-[#FCFBF7] text-[#0F3D2E] hover:border-[#C99E3A] hover:bg-[#F7F0DE]/70 active:scale-[0.95]'
                    : isRecorded
                      ? 'border-[#0F3D2E] bg-[#0F3D2E] text-[#FCFBF7] hover:bg-[#1B5240]'
                      : 'border-[#C99E3A] bg-[#F7F0DE] text-[#1A2420] hover:bg-[#f0e5c8]'
                }`}
              >
                <span
                  className={`font-mono text-lg font-bold tabular-nums leading-none sm:text-xl ${
                    isPicked && isRecorded ? 'text-[#E4C26B]' : ''
                  }`}
                >
                  {num}
                </span>

                {isPicked ? (
                  <span
                    className={`mt-1.5 flex max-w-full items-center gap-0.5 truncate px-1 text-[10px] font-medium leading-none ${
                      isRecorded ? 'text-[#FCFBF7]/85' : 'text-[#9B7722]'
                    }`}
                  >
                    {isRecorded && <Check className="h-2.5 w-2.5 shrink-0" />}
                    <span className="truncate">
                      {privacyMode
                        ? getInitials(receiver?.name ?? '')
                        : (receiver?.name.split(/\s+/)[0] ?? '—')}
                    </span>
                  </span>
                ) : (
                  <span className="mt-1.5 text-[10px] text-[#6E7D77]/75 transition-colors group-hover:text-[#9B7722]">
                    ክፍት
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Quiet Legend */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2DCCE] pt-3 text-xs text-[#52615B]">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <span className="inline-flex items-center gap-2">
              <span className="inline-block h-3.5 w-3.5 rounded border border-[#DCD5C5] bg-[#FCFBF7]" />
              ክፍት ({availableCount})
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="inline-block h-3.5 w-3.5 rounded border border-[#C99E3A] bg-[#F7F0DE]" />
              ተመርጦ ያልተመዘገበ ({pendingCount})
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="inline-block h-3.5 w-3.5 rounded border border-[#0F3D2E] bg-[#0F3D2E]" />
              ተመዝግቧል ({recordedCount})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onExportJsonBackup}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CEC6B3] bg-[#FCFBF7] px-3 py-1.5 text-xs font-medium text-[#0F3D2E] transition-colors hover:border-[#0F3D2E]/40 hover:bg-[#E9F0EC]"
            >
              <FolderDown className="h-3.5 w-3.5" />
              JSON ምትኬ አውርድ
            </button>
            <button
              type="button"
              onClick={onGoToSetup}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#52615B] hover:text-[#0F3D2E]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              ዝርዝር / ሕጎችን ቀይር
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
