import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FolderUp,
  Info,
  X,
} from 'lucide-react';
import type {
  AppTab,
  BackupSummary,
  ImportPreviewBatch,
  MatchRules,
  Participant,
  PersistedAppState,
  StagingCandidate,
  StorageLoadResult,
  UndoSnapshot,
} from './types';
import { TopBar } from './components/TopBar';
import { SetupView, createBlankParticipant } from './components/SetupView';
import { LiveBoardView } from './components/LiveBoardView';
import { ResultsView } from './components/ResultsView';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ImportPreviewModal } from './components/ImportPreviewModal';
import {
  buildStagingCandidates,
  computeValidation,
  formatGenderAmharic,
  generateId,
  normalizeName,
  normalizePhone,
} from './lib/validation';
import {
  createInitialDrawState,
  emptyDrawState,
  findNextUnpickedGiver,
  resolveSafeAssignmentForPick,
  verifyDrawInvariants,
} from './lib/matching';
import {
  clearAllDemoAndStorageKeys,
  clearCorruptBackup,
  createDefaultState,
  loadPersistedStateWithStatus,
  savePersistedState,
} from './lib/storage';
import {
  downloadRawCorruptBackup,
  exportJsonBackup,
  parseJsonBackupFile,
  type RawImportedRow,
} from './lib/io';

interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'error' | 'info';
}

interface PendingRestore {
  state: PersistedAppState;
  summary: BackupSummary;
}

type PendingAction =
  | { kind: 'delete-participant'; participant: Participant }
  | { kind: 'deduplicate'; count: number }
  | { kind: 'clear-all' }
  | { kind: 'replace-import'; rows: Participant[] }
  | { kind: 'restart-draw' }
  | { kind: 'finish-all'; remainingCount: number };

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.readAsDataURL(blob);
  });
}

export default function App() {
  const initialLoadRef = useRef<StorageLoadResult | null>(null);
  if (initialLoadRef.current === null) {
    initialLoadRef.current = loadPersistedStateWithStatus();
  }
  const initialLoad = initialLoadRef.current;

  const [state, setState] = useState<PersistedAppState>(initialLoad.state);
  const [activeTab, setActiveTab] = useState<AppTab>(
    initialLoad.state.draw.isStarted ? 'live' : 'setup'
  );
  const [corruptInfo, setCorruptInfo] = useState<{
    error: string;
    rawData?: string;
  } | null>(
    initialLoad.status === 'corrupt'
      ? {
          error:
            initialLoad.error ||
            'በአሳሽዎ ውስጥ የተቀመጠው መረጃ ተበላሽቷል።',
          rawData: initialLoad.rawCorruptData,
        }
      : null
  );
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(
    initialLoad.lastSavedAt ?? null
  );

  const [ocrBusy, setOcrBusy] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [pendingRestore, setPendingRestore] = useState<PendingRestore | null>(null);
  const [importPreview, setImportPreview] = useState<ImportPreviewBatch | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  const notify = useCallback(
    (message: string, tone: ToastState['tone'] = 'info') => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      const next: ToastState = { id: Date.now(), message, tone };
      setToast(next);
      toastTimerRef.current = window.setTimeout(() => {
        setToast((cur) => (cur?.id === next.id ? null : cur));
      }, 4000);
    },
    []
  );

  // One-time migration notice if v2/v1 data was upgraded seamlessly
  useEffect(() => {
    if (initialLoad.status === 'migrated') {
      notify('የቀድሞው መረጃዎ ወደ አዲሱ የv3 ማከማቻ በሰላም ተዘዋውሯል።', 'success');
    }
  }, [initialLoad.status, notify]);

  // Persist every state update safely; NEVER overwrite corrupt storage until user chooses!
  useEffect(() => {
    if (corruptInfo !== null) return;
    const res = savePersistedState(state);
    if (res.ok && res.updatedAt) {
      setLastSavedAt(res.updatedAt);
    } else if (!res.ok && res.error) {
      notify(res.error, 'error');
    }
  }, [state, corruptInfo, notify]);

  const participantsById = useMemo(() => {
    const map = new Map<string, Participant>();
    for (const p of state.participants) {
      map.set(p.id, p);
    }
    return map;
  }, [state.participants]);

  const activeDrawParticipantIds = useMemo(() => {
    const ids = new Set<string>();
    if (!state.draw.isStarted) return ids;
    for (const id of state.draw.giverQueue) ids.add(id);
    for (const pk of state.draw.picks) {
      ids.add(pk.giverId);
      ids.add(pk.receiverId);
    }
    return ids;
  }, [state.draw]);

  const validation = useMemo(
    () => computeValidation(state.participants),
    [state.participants]
  );

  const invariantReport = useMemo(() => {
    if (!state.draw.isStarted || Object.keys(state.draw.preAssignments).length === 0) {
      return null;
    }
    return verifyDrawInvariants(state.participants, state.draw.preAssignments);
  }, [state.draw.isStarted, state.draw.preAssignments, state.participants]);

  const pushUndoSnapshot = useCallback(
    (current: PersistedAppState, actionLabel: string): UndoSnapshot[] => {
      const snapshot: UndoSnapshot = {
        picks: current.draw.picks.map((p) => ({ ...p })),
        activeGiverId: current.draw.activeGiverId,
        skippedGiverIds: [...current.draw.skippedGiverIds],
        lastRevealNumber: current.draw.lastRevealNumber,
        actionLabel,
      };
      return [...current.undoStack.slice(-39), snapshot];
    },
    []
  );

  const handleExportJsonBackup = useCallback(() => {
    exportJsonBackup(state);
    notify('JSON ምትኬ (Backup) ፋይል በተሳካ ሁኔታ ወርዷል።', 'success');
  }, [state, notify]);

  const handleTriggerJsonRestore = useCallback(() => {
    restoreInputRef.current?.click();
  }, []);

  async function handleRestoreFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await parseJsonBackupFile(file);
    if (!res.ok) {
      notify(res.error, 'error');
      return;
    }
    setPendingRestore({ state: res.state, summary: res.summary });
  }

  function confirmJsonRestore() {
    if (!pendingRestore) return;
    const restored = pendingRestore.state;
    setCorruptInfo(null);
    clearCorruptBackup();
    setState(restored);
    setActiveTab(restored.draw.isStarted ? 'live' : 'setup');
    setPendingRestore(null);
    notify(
      `ምትኬው ተመልሷል: ${pendingRestore.summary.participantCount} ተሳታፊዎች፣ ${pendingRestore.summary.pickedCount} የወጡ እጣዎች።`,
      'success'
    );
  }

  function handleDismissCorruptReset() {
    clearCorruptBackup();
    const fresh = createDefaultState();
    setCorruptInfo(null);
    setState(fresh);
    setActiveTab('setup');
    notify('አዲስ ንጹህ ዝግጅት ተከፍቷል።', 'info');
  }

  const handleUndo = useCallback(() => {
    setState((prev) => {
      if (prev.undoStack.length === 0) return prev;
      const last = prev.undoStack[prev.undoStack.length - 1];
      notify(`ተመልሷል: ${last.actionLabel}`, 'info');
      const nextDraw = {
        ...prev.draw,
        picks: last.picks,
        activeGiverId: last.activeGiverId,
        skippedGiverIds: last.skippedGiverIds,
        lastRevealNumber: last.lastRevealNumber,
      };
      return {
        ...prev,
        undoStack: prev.undoStack.slice(0, -1),
        draw: nextDraw,
        pickedNumbers: nextDraw.picks,
      };
    });
  }, [notify]);

  const handleStageRawImport = useCallback(
    (
      rawRows: RawImportedRow[],
      source: 'excel' | 'paste',
      label: string,
      mode: 'append' | 'replace'
    ) => {
      const candidates = buildStagingCandidates(
        rawRows,
        source,
        state.participants,
        mode
      );
      setImportPreview({
        source,
        label,
        parsedCount: rawRows.length,
        candidates,
        mode,
      });
    },
    [state.participants]
  );

  const handleRunOcrImage = useCallback(
    async (file: File | Blob, mode: 'append' | 'replace' = 'append') => {
      setOcrBusy(true);
      try {
        const dataUrl = await readBlobAsDataUrl(file);
        const mimeType = file.type || 'image/png';
        const res = await fetch('/api/ocr', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageBase64: dataUrl, mimeType }),
        });

        const payload = (await res.json()) as {
          participants?: Array<{ name: string; gender: string; age: string; phone: string }>;
          rawCount?: number;
          error?: string;
        };

        if (!res.ok) {
          notify(payload.error || 'OCR ምስሉን ማንበብ አልተቻለም።', 'error');
          return;
        }

        const rawRows = payload.participants ?? [];
        if (rawRows.length === 0) {
          notify('ከምስሉ ውስጥ የተሳታፊ ስሞች አልተገኙም። እባክዎ የበለጠ ግልጽ ምስል ይሞክሩ።', 'error');
          return;
        }

        const candidates = buildStagingCandidates(
          rawRows.map((r) => ({ ...r, rawLine: r.name })),
          'ocr',
          state.participants,
          mode
        );

        setImportPreview({
          source: 'ocr',
          label: 'ምስል OCR',
          parsedCount: payload.rawCount ?? rawRows.length,
          candidates,
          mode,
        });
      } catch {
        notify('OCR አገልግሎት ጋር መገናኘት አልተቻለም።', 'error');
      } finally {
        setOcrBusy(false);
      }
    },
    [notify, state.participants]
  );

  function handleUpdatePreviewCandidate(id: string, patch: Partial<StagingCandidate>) {
    setImportPreview((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        candidates: prev.candidates.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      };
    });
  }

  function handleSelectAllValidPreview(selected: boolean) {
    setImportPreview((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        candidates: prev.candidates.map((c) =>
          c.status === 'clean' || c.status === 'missing-gender'
            ? { ...c, selected }
            : c
        ),
      };
    });
  }

  function handleConfirmStagingImport() {
    if (!importPreview) return;
    const acceptedRows: Participant[] = importPreview.candidates
      .filter((c) => c.selected && c.name.trim().length > 0)
      .map((c) => ({
        id: generateId(),
        name: c.name.trim(),
        gender: c.gender,
        age: c.age.trim(),
        phone: c.phone.trim(),
        source: c.source,
      }));

    const mode = importPreview.mode;
    setImportPreview(null);

    if (acceptedRows.length === 0) {
      notify('ምንም ተሳታፊ አልተመረጠም።', 'info');
      return;
    }

    if (mode === 'replace' && state.draw.isStarted) {
      setPendingAction({ kind: 'replace-import', rows: acceptedRows });
      return;
    }

    // Apply AND immediately persist synchronously to localStorage
    setState((prev) => {
      const nextDraw = mode === 'replace' ? emptyDrawState(prev.rules) : prev.draw;
      const nextState: PersistedAppState = {
        ...prev,
        participants: mode === 'replace' ? acceptedRows : [...prev.participants, ...acceptedRows],
        draw: nextDraw,
        assignments: nextDraw.preAssignments,
        pickedNumbers: nextDraw.picks,
        undoStack: mode === 'replace' ? [] : prev.undoStack,
      };
      const saved = savePersistedState(nextState);
      if (saved.ok && saved.updatedAt) {
        setLastSavedAt(saved.updatedAt);
      }
      return nextState;
    });

    notify(
      `${acceptedRows.length} ተሳታፊዎች በተሳካ ሁኔታ ${mode === 'replace' ? 'ተተክተዋል' : 'ተመዝግበዋል'}።`,
      'success'
    );
  }

  // Global keyboard shortcuts: Ctrl+Z Undo & Ctrl+V Image Paste (on Setup tab)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey && !isEditable) {
        e.preventDefault();
        handleUndo();
      }
    }

    function onPaste(e: ClipboardEvent) {
      if (activeTab !== 'setup') return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void handleRunOcrImage(blob);
            return;
          }
        }
      }
    }

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onPaste);
    };
  }, [activeTab, handleUndo, handleRunOcrImage]);

  function applyAddParticipants(rows: Participant[], mode: 'append' | 'replace') {
    setState((prev) => {
      const nextDraw = mode === 'replace' ? emptyDrawState(prev.rules) : prev.draw;
      const nextState: PersistedAppState = {
        ...prev,
        participants: mode === 'replace' ? rows : [...prev.participants, ...rows],
        draw: nextDraw,
        assignments: nextDraw.preAssignments,
        pickedNumbers: nextDraw.picks,
        undoStack: mode === 'replace' ? [] : prev.undoStack,
      };
      const saved = savePersistedState(nextState);
      if (saved.ok && saved.updatedAt) {
        setLastSavedAt(saved.updatedAt);
      }
      return nextState;
    });
  }

  function handleUpdateParticipant(id: string, patch: Partial<Participant>) {
    setState((prev) => ({
      ...prev,
      participants: prev.participants.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  }

  function executeDeleteParticipant(id: string) {
    setState((prev) => {
      const nextParticipants = prev.participants.filter((p) => p.id !== id);
      const removedFromDraw =
        prev.draw.isStarted &&
        (prev.draw.giverQueue.includes(id) ||
          prev.draw.picks.some((pk) => pk.giverId === id || pk.receiverId === id));
      const nextDraw = removedFromDraw ? emptyDrawState(prev.rules) : prev.draw;
      if (removedFromDraw) {
        notify('ተሳታፊው ተሰርዟል፤ የቀድሞው እጣ ስለተቀየረ እንደገና መጀመር አለብዎት።', 'info');
      }
      return {
        ...prev,
        participants: nextParticipants,
        draw: nextDraw,
        assignments: nextDraw.preAssignments,
        pickedNumbers: nextDraw.picks,
        undoStack: removedFromDraw ? [] : prev.undoStack,
      };
    });
  }

  function handleDeleteParticipant(id: string) {
    const participant = participantsById.get(id);
    if (!participant) return;
    if (state.draw.isStarted && activeDrawParticipantIds.has(id)) {
      setPendingAction({ kind: 'delete-participant', participant });
      return;
    }
    executeDeleteParticipant(id);
  }

  function handleAddBlankParticipant() {
    setState((prev) => ({
      ...prev,
      participants: [...prev.participants, createBlankParticipant()],
    }));
  }

  function countDuplicates(list: Participant[]): number {
    const seenNames = new Set<string>();
    const seenPhones = new Set<string>();
    let removed = 0;
    for (const p of list) {
      const n = normalizeName(p.name);
      const ph = normalizePhone(p.phone);
      const dupName = n.length > 0 && seenNames.has(n);
      const dupPhone = ph.length >= 6 && seenPhones.has(ph);
      if (dupName || dupPhone) {
        removed += 1;
        continue;
      }
      if (n.length > 0) seenNames.add(n);
      if (ph.length >= 6) seenPhones.add(ph);
    }
    return removed;
  }

  function executeDeduplicate() {
    setState((prev) => {
      const seenNames = new Set<string>();
      const seenPhones = new Set<string>();
      let removed = 0;

      const kept: Participant[] = [];
      for (const p of prev.participants) {
        const n = normalizeName(p.name);
        const ph = normalizePhone(p.phone);
        const dupName = n.length > 0 && seenNames.has(n);
        const dupPhone = ph.length >= 6 && seenPhones.has(ph);
        if (dupName || dupPhone) {
          removed += 1;
          continue;
        }
        if (n.length > 0) seenNames.add(n);
        if (ph.length >= 6) seenPhones.add(ph);
        kept.push(p);
      }

      if (removed > 0) {
        notify(`${removed} ተደጋጋሚ ረድፎች ተወግደዋል።`, 'success');
      }

      const nextDraw =
        removed > 0 && prev.draw.isStarted ? emptyDrawState(prev.rules) : prev.draw;
      return {
        ...prev,
        participants: kept,
        draw: nextDraw,
        assignments: nextDraw.preAssignments,
        pickedNumbers: nextDraw.picks,
        undoStack: removed > 0 && prev.draw.isStarted ? [] : prev.undoStack,
      };
    });
  }

  function handleDeduplicate() {
    const count = countDuplicates(state.participants);
    if (count === 0) return;
    if (state.draw.isStarted) {
      setPendingAction({ kind: 'deduplicate', count });
      return;
    }
    executeDeduplicate();
  }

  function executeClearAll() {
    clearAllDemoAndStorageKeys();
    const fresh = createDefaultState();
    setCorruptInfo(null);
    setState(fresh);
    savePersistedState(fresh);
    setActiveTab('setup');
    notify('ሁሉም ዲሞ እና የተመዘገቡ መረጃዎች ጸድተዋል (0 ተሳታፊዎች)።', 'info');
  }

  function handleClearAll() {
    setPendingAction({ kind: 'clear-all' });
  }

  function handleClearLegacyDemo() {
    setState((prev) => {
      const filtered = prev.participants.filter((p) => p.source !== 'sample');
      const nextDraw = emptyDrawState(prev.rules);
      const nextState: PersistedAppState = {
        ...prev,
        participants: filtered,
        draw: nextDraw,
        assignments: {},
        pickedNumbers: [],
        undoStack: [],
      };
      savePersistedState(nextState);
      return nextState;
    });
    notify('የቀድሞ ዲሞ/ናሙና መረጃዎች ጸድተዋል።', 'success');
  }

  function handleRulesChange(rules: MatchRules) {
    setState((prev) => ({
      ...prev,
      rules,
      draw: { ...prev.draw, rules },
    }));
  }

  function executeStartDraw() {
    const result = createInitialDrawState(state.participants, state.rules);
    if (result.error) {
      notify(result.error, 'error');
      return;
    }
    setState((prev) => ({
      ...prev,
      draw: result.draw,
      assignments: { ...result.draw.preAssignments },
      pickedNumbers: [],
      undoStack: [],
    }));
    setActiveTab('live');
    if (result.stats) {
      notify(
        `እጣው ተጀምሯል! ${result.stats.total} ተሳታፊዎች (${result.stats.crossGender} ተሻጋሪ ወ↔ሴ)።`,
        'success'
      );
    }
  }

  function handleStartDraw() {
    if (state.draw.isStarted && state.draw.picks.length > 0) {
      setPendingAction({ kind: 'restart-draw' });
      return;
    }
    executeStartDraw();
  }

  function handleConfirmPendingAction() {
    if (!pendingAction) return;
    const action = pendingAction;
    setPendingAction(null);
    if (action.kind === 'delete-participant') {
      executeDeleteParticipant(action.participant.id);
    } else if (action.kind === 'deduplicate') {
      executeDeduplicate();
    } else if (action.kind === 'clear-all') {
      executeClearAll();
    } else if (action.kind === 'replace-import') {
      applyAddParticipants(action.rows, 'replace');
      notify(`${action.rows.length} አዲስ ተሳታፊዎች ተተክተዋል።`, 'success');
    } else if (action.kind === 'restart-draw') {
      executeStartDraw();
    } else if (action.kind === 'finish-all') {
      executeFinishAllRolls();
    }
  }

  function executeFinishAllRolls() {
    setState((prev) => {
      if (!prev.draw.isStarted) return prev;
      const pickedGiverIds = new Set(prev.draw.picks.map((p) => p.giverId));
      const pickedNums = new Set(prev.draw.picks.map((p) => p.number));

      const remainingGivers = prev.draw.giverQueue.filter((id) => !pickedGiverIds.has(id));
      const openNumbers = prev.draw.boardOrder.filter((n) => !pickedNums.has(n));

      if (remainingGivers.length === 0) {
        return prev;
      }

      // Shuffle open mystery numbers for fairness
      const shuffledOpen = [...openNumbers];
      for (let i = shuffledOpen.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffledOpen[i], shuffledOpen[j]] = [shuffledOpen[j], shuffledOpen[i]];
      }

      const nowIso = new Date().toISOString();
      const newPicks = [];
      for (let i = 0; i < remainingGivers.length && i < shuffledOpen.length; i += 1) {
        const giverId = remainingGivers[i];
        const assignment = prev.draw.preAssignments[giverId];
        if (!assignment) continue;
        newPicks.push({
          number: shuffledOpen[i],
          giverId,
          receiverId: assignment.receiverId,
          pickedAt: nowIso,
          recorded: true,
          isCrossGender: assignment.isCrossGender,
          sameGenderFallback: assignment.sameGenderFallback,
        });
      }

      if (newPicks.length === 0) return prev;

      const updatedExisting = prev.draw.picks.map((p) => ({ ...p, recorded: true }));
      const nextPicks = [...updatedExisting, ...newPicks];
      const nextUndo = pushUndoSnapshot(prev, `ቀሪ ${newPicks.length} እጣዎች ተጠናቀቁ`);

      notify(`ሁሉም ${newPicks.length} ቀሪ እጣዎች ተጠናቀው ተመዝግበዋል።`, 'success');

      return {
        ...prev,
        undoStack: nextUndo,
        pickedNumbers: nextPicks,
        draw: {
          ...prev.draw,
          picks: nextPicks,
          activeGiverId: null,
          skippedGiverIds: [],
          lastRevealNumber: null,
        },
      };
    });
  }

  function handleFinishAllRolls() {
    const pickedGiverIds = new Set(state.draw.picks.map((p) => p.giverId));
    const remainingCount = state.draw.giverQueue.filter((id) => !pickedGiverIds.has(id)).length;
    if (remainingCount === 0) return;
    setPendingAction({ kind: 'finish-all', remainingCount });
  }

  function handleMarkAllRecorded() {
    setState((prev) => {
      const hasPending = prev.draw.picks.some((p) => !p.recorded);
      if (!hasPending) return prev;
      const nextUndo = pushUndoSnapshot(prev, 'ሁሉም እጣዎች ተመዝግበዋል');
      const nextPicks = prev.draw.picks.map((p) => ({ ...p, recorded: true }));
      notify('ሁሉም የወጡ እጣዎች ተመዝግበዋል።', 'success');
      return {
        ...prev,
        undoStack: nextUndo,
        pickedNumbers: nextPicks,
        draw: {
          ...prev.draw,
          picks: nextPicks,
        },
      };
    });
  }

  function handlePickNumber(num: number) {
    setState((prev) => {
      if (!prev.draw.isStarted) return prev;
      if (prev.draw.picks.some((p) => p.number === num)) {
        return {
          ...prev,
          draw: { ...prev.draw, lastRevealNumber: num },
        };
      }

      const giverId = prev.draw.activeGiverId;
      if (!giverId) {
        notify('ሁሉም ተሳታፊዎች እጣቸውን አውጥተዋል።', 'info');
        return prev;
      }

      const check = resolveSafeAssignmentForPick(prev.draw, prev.participants, giverId);
      if (!check.ok || !check.assignment) {
        notify(
          check.error || 'ለዚህ ተሳታፊ ማዛመጃ አልተገኘም። እባክዎ እጣውን እንደገና ያመንጩ።',
          'error'
        );
        return prev;
      }

      if (check.repaired) {
        notify('ራስን መምረጥ ወይም ተመላላሽ ጥንድ ተገኝቶ ቀሪው ሰንሰለት በራስ-ሰር ተስተካክሏል።', 'info');
      }

      const nextPreAssignments = check.updatedPreAssignments ?? prev.draw.preAssignments;
      const assignment = check.assignment;

      const newPick = {
        number: num,
        giverId,
        receiverId: assignment.receiverId,
        pickedAt: new Date().toISOString(),
        recorded: false,
        isCrossGender: assignment.isCrossGender,
        sameGenderFallback: assignment.sameGenderFallback,
      };

      const nextPicks = [...prev.draw.picks, newPick];
      const nextUndo = pushUndoSnapshot(prev, `ቁጥር #${num} ምርጫ`);

      return {
        ...prev,
        undoStack: nextUndo,
        assignments: nextPreAssignments,
        pickedNumbers: nextPicks,
        draw: {
          ...prev.draw,
          preAssignments: nextPreAssignments,
          picks: nextPicks,
          lastRevealNumber: num,
          skippedGiverIds: prev.draw.skippedGiverIds.filter((id) => id !== giverId),
        },
      };
    });
  }

  function handleConfirmRecorded(num: number, advance = true) {
    setState((prev) => {
      const target = prev.draw.picks.find((p) => p.number === num);
      if (!target) return prev;

      const nextPicks = prev.draw.picks.map((p) =>
        p.number === num ? { ...p, recorded: true } : p
      );
      const pickedGiverIds = new Set(nextPicks.map((p) => p.giverId));
      const skippedSet = new Set(prev.draw.skippedGiverIds);

      let nextActive = prev.draw.activeGiverId;
      if (advance && (!nextActive || pickedGiverIds.has(nextActive))) {
        nextActive = findNextUnpickedGiver(
          prev.draw,
          target.giverId,
          pickedGiverIds,
          skippedSet
        );
      }

      const nextUndo = pushUndoSnapshot(prev, `ቁጥር #${num} ተመዝግቧል`);

      return {
        ...prev,
        undoStack: nextUndo,
        pickedNumbers: nextPicks,
        draw: {
          ...prev.draw,
          picks: nextPicks,
          activeGiverId: nextActive,
          lastRevealNumber: advance ? null : prev.draw.lastRevealNumber,
        },
      };
    });
  }

  function handleToggleRecorded(num: number) {
    setState((prev) => {
      const target = prev.draw.picks.find((p) => p.number === num);
      if (!target) return prev;
      const nextUndo = pushUndoSnapshot(prev, `ቁጥር #${num} ሁኔታ ተቀይሯል`);
      const nextPicks = prev.draw.picks.map((p) =>
        p.number === num ? { ...p, recorded: !p.recorded } : p
      );
      return {
        ...prev,
        undoStack: nextUndo,
        pickedNumbers: nextPicks,
        draw: {
          ...prev.draw,
          picks: nextPicks,
        },
      };
    });
  }

  function handleSkipGiver() {
    setState((prev) => {
      const cur = prev.draw.activeGiverId;
      if (!cur) return prev;
      const pickedIds = new Set(prev.draw.picks.map((p) => p.giverId));
      const nextSkipped = prev.draw.skippedGiverIds.includes(cur)
        ? prev.draw.skippedGiverIds
        : [...prev.draw.skippedGiverIds, cur];
      const nextActive = findNextUnpickedGiver(
        prev.draw,
        cur,
        pickedIds,
        new Set(nextSkipped)
      );

      const giverName = participantsById.get(cur)?.name ?? 'ሰጪ';
      const nextUndo = pushUndoSnapshot(prev, `${giverName} ታልፏል`);
      notify(`${giverName} ወደ መጨረሻ ተዘዋውሯል።`, 'info');

      return {
        ...prev,
        undoStack: nextUndo,
        draw: {
          ...prev.draw,
          skippedGiverIds: nextSkipped,
          activeGiverId: nextActive,
        },
      };
    });
  }

  function handleSelectActiveGiver(giverId: string) {
    setState((prev) => ({
      ...prev,
      draw: {
        ...prev.draw,
        activeGiverId: giverId,
        lastRevealNumber: null,
      },
    }));
  }

  function handleFocusReveal(num: number | null) {
    setState((prev) => ({
      ...prev,
      draw: { ...prev.draw, lastRevealNumber: num },
    }));
  }

  // Build detailed dialog copy for delete-participant / destructive actions
  const dialogProps = useMemo(() => {
    if (!pendingAction) return null;

    if (pendingAction.kind === 'delete-participant') {
      const p = pendingAction.participant;
      const gavePick = state.draw.picks.find((pk) => pk.giverId === p.id);
      const receivedPick = state.draw.picks.find((pk) => pk.receiverId === p.id);
      const receiverName = gavePick
        ? participantsById.get(gavePick.receiverId)?.name ?? '—'
        : null;
      const giverName = receivedPick
        ? participantsById.get(receivedPick.giverId)?.name ?? '—'
        : null;

      return {
        title: `"${p.name || 'ተሳታፊ'}"ን ለመሰረዝ እርግጠኛ ነዎት?`,
        confirmLabel: 'አዎ፣ ሰርዝ እና እጣውን ዳግም አስጀምር',
        description: (
          <>
            <p>
              ይህ ተሳታፊ ({formatGenderAmharic(p.gender)}) አሁን በመካሄድ ላይ ባለው እጣ ውስጥ ተመዝግቧል።
            </p>
            <div className="space-y-1.5 rounded-lg border border-[#E2DCCE] bg-[#F7F4EC] p-3 text-xs text-[#1A2420]">
              <p>
                <strong>ስጦታ ሰጥቷል/ለች:</strong>{' '}
                {gavePick
                  ? `አዎ — ቁጥር #${gavePick.number} ለ "${receiverName}"`
                  : 'ገና አልሰጠም/ችም'}
              </p>
              <p>
                <strong>ስጦታ ተቀብሏል/ለች:</strong>{' '}
                {receivedPick
                  ? `አዎ — ከ "${giverName}" በቁጥር #${receivedPick.number}`
                  : 'ገና አልተቀበለም/ችም'}
              </p>
            </div>
            <p className="text-xs text-[#A83232]">
              ማሳሰቢያ: መሰረዙ የአሁኑን እጣ ውጤቶች ({state.draw.picks.length} የወጡ ቁጥሮች) ያስጀምራል።
            </p>
          </>
        ),
      };
    }

    if (pendingAction.kind === 'deduplicate') {
      return {
        title: `${pendingAction.count} ተደጋጋሚ ረድፎችን ለማጥራት እርግጠኛ ነዎት?`,
        confirmLabel: 'አዎ፣ ተደጋጋሚ አጥራ',
        description: (
          <p>
            እጣው ተጀምሯል ({state.draw.picks.length} የወጡ ቁጥሮች)። ተደጋጋሚ ረድፎችን ማስወገድ የአሁኑን እጣ
            እንደገና እንዲጀመር ያደርጋል።
          </p>
        ),
      };
    }

    if (pendingAction.kind === 'clear-all') {
      return {
        title: 'ሁሉንም ዲሞ እና የተመዘገቡ መረጃዎች ማጽዳት?',
        confirmLabel: 'አዎ፣ ሁሉንም አጽዳ',
        description: (
          <p>
            {state.participants.length} ተሳታፊዎች እና {state.draw.picks.length} የወጡ የእጣ ውጤቶች ከአሳሽዎ
            ይሰረዛሉ። ይህን ከማድረግዎ በፊት JSON ምትኬ ማውረድ ይችላሉ።
          </p>
        ),
      };
    }

    if (pendingAction.kind === 'replace-import') {
      return {
        title: 'ያለውን እጣ እና ዝርዝር መተካት?',
        confirmLabel: 'አዎ፣ በአዲስ ተካ',
        description: (
          <p>
            በአዲሱ {pendingAction.rows.length} ረድፎች መተካቱ አሁን ያለውን እጣ ({state.draw.picks.length}{' '}
            የወጡ ቁጥሮች) ይሰርዛል።
          </p>
        ),
      };
    }

    if (pendingAction.kind === 'finish-all') {
      return {
        title: `ሁሉንም ${pendingAction.remainingCount} ቀሪ እጣዎች አሁን መጨረስ?`,
        confirmLabel: `አዎ፣ ${pendingAction.remainingCount} ቀሪ እጣዎችን አውጣ`,
        tone: 'primary' as const,
        description: (
          <p>
            ቀሪዎቹ <strong>{pendingAction.remainingCount}</strong> ተሳታፊዎች በቀጥታ በክፍት ቁጥሮች ላይ
            እንዲመደቡ እና ሁሉም የወጡ ውጤቶች እንደ <strong>ተመዝግቧል</strong> እንዲያዙ ይደረጋል። ካስፈለገ በ
            <strong>መልስ (Undo)</strong> አንድ ጊዜ ተመልሶ መቀየር ይችላል።
          </p>
        ),
      };
    }

    return {
      title: 'እጣውን እንደገና ማመንጨት?',
      confirmLabel: 'አዎ፣ እጣውን ዳግም አመንጭ',
      tone: 'danger' as const,
      description: (
        <p>
          እስካሁን {state.draw.picks.length} ቁጥሮች ተመርጠዋል። እጣውን እንደገና ማመንጨት የወጡትን ቁጥሮችና
          ምልክቶች ያጸዳል።
        </p>
      ),
    };
  }, [pendingAction, state.draw.picks, state.participants.length, participantsById]);

  return (
    <div className="min-h-dvh bg-[#F7F4EC] text-[#1A2420]">
      {/* Hidden shared JSON Restore file input */}
      <input
        ref={restoreInputRef}
        type="file"
        accept=".json,application/json"
        onChange={(e) => void handleRestoreFileChange(e)}
        className="hidden"
      />

      <TopBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        privacyMode={state.privacyMode}
        onTogglePrivacy={() =>
          setState((prev) => ({ ...prev, privacyMode: !prev.privacyMode }))
        }
        undoCount={state.undoStack.length}
        onUndo={handleUndo}
        participantCount={state.participants.length}
        pickedCount={state.draw.picks.length}
        isDrawStarted={state.draw.isStarted}
      />

      {/* Corrupt-Data Recovery Banner (blocks auto-overwrite until user acts!) */}
      {corruptInfo && (
        <section
          role="alert"
          className="no-print border-b border-[#E2BABA] bg-[#F9EBEB] px-4 py-3 text-[#A83232]"
        >
          <div className="mx-auto flex max-w-7xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:px-2">
            <div className="flex items-start gap-2.5 text-xs sm:text-sm">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="font-bold">የተቀመጠው መረጃ ማንበብ አልተቻለም</p>
                <p className="mt-0.5 text-xs text-[#7D2424]">
                  {corruptInfo.error} ዋናው መረጃ እንዳይጠፋ በራስ-ሰር መቀመጥ ቆሟል።
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {corruptInfo.rawData && (
                <button
                  type="button"
                  onClick={() => downloadRawCorruptBackup(corruptInfo.rawData!)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#A83232] bg-white px-3 text-xs font-semibold text-[#A83232] hover:bg-[#fdf5f5]"
                >
                  <Download className="h-3.5 w-3.5" />
                  ጥሬ ዳታ አውርድ
                </button>
              )}
              <button
                type="button"
                onClick={handleTriggerJsonRestore}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0F3D2E] px-3 text-xs font-semibold text-[#FCFBF7] hover:bg-[#0B2F23]"
              >
                <FolderUp className="h-3.5 w-3.5" />
                JSON ምትኬ መልስ
              </button>
              <button
                type="button"
                onClick={handleDismissCorruptReset}
                className="inline-flex min-h-[38px] items-center rounded-lg border border-[#E2BABA] bg-transparent px-3 text-xs font-medium text-[#7D2424] hover:bg-white/60"
              >
                አዲስ ጀምር
              </button>
            </div>
          </div>
        </section>
      )}

      <main className="mx-auto max-w-7xl px-4 pt-5 sm:px-6 sm:pt-7">
        {/* Non-sticky mobile tab switcher (keeps total mobile sticky height well under 15%) */}
        <div
          role="tablist"
          aria-label="ገጾች"
          className="no-print mb-5 grid grid-cols-3 gap-1 rounded-xl border border-[#E2DCCE] bg-[#FCFBF7] p-1 md:hidden"
        >
          {(
            [
              { id: 'setup', label: `ዝግጅት (${state.participants.length})` },
              {
                id: 'live',
                label: state.draw.isStarted
                  ? `እጣ (${state.draw.picks.length}/${state.draw.totalNumbers})`
                  : 'ቀጥታ እጣ',
              },
              { id: 'results', label: 'ውጤት' },
            ] as Array<{ id: AppTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[40px] rounded-lg px-2 text-xs font-semibold whitespace-nowrap tabular-nums transition-colors ${
                activeTab === tab.id
                  ? 'bg-[#0F3D2E] text-[#FCFBF7]'
                  : 'text-[#52615B] hover:text-[#1A2420]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === 'setup' && (
          <SetupView
            eventTitle={state.eventTitle}
            onEventTitleChange={(title) =>
              setState((prev) => ({ ...prev, eventTitle: title }))
            }
            participants={state.participants}
            validation={validation}
            rules={state.rules}
            onRulesChange={handleRulesChange}
            onStageRawImport={handleStageRawImport}
            onUpdateParticipant={handleUpdateParticipant}
            onDeleteParticipant={handleDeleteParticipant}
            onAddBlankParticipant={handleAddBlankParticipant}
            onDeduplicate={handleDeduplicate}
            onClearAll={handleClearAll}
            onClearLegacyDemo={handleClearLegacyDemo}
            onStartDraw={handleStartDraw}
            isDrawStarted={state.draw.isStarted}
            activeDrawParticipantIds={activeDrawParticipantIds}
            lastSavedAt={lastSavedAt}
            schemaVersion={state.schemaVersion}
            onExportJsonBackup={handleExportJsonBackup}
            onTriggerJsonRestore={handleTriggerJsonRestore}
            onResumeLive={() => setActiveTab('live')}
            onNotify={notify}
            ocrBusy={ocrBusy}
            onRunOcrImage={handleRunOcrImage}
          />
        )}

        {activeTab === 'live' && (
          <LiveBoardView
            draw={state.draw}
            participants={state.participants}
            participantsById={participantsById}
            privacyMode={state.privacyMode}
            undoCount={state.undoStack.length}
            onPickNumber={handlePickNumber}
            onConfirmRecorded={handleConfirmRecorded}
            onSkipGiver={handleSkipGiver}
            onSelectActiveGiver={handleSelectActiveGiver}
            onFocusReveal={handleFocusReveal}
            onUndo={handleUndo}
            onStartDraw={handleStartDraw}
            onOpenResults={() => setActiveTab('results')}
            onGoToSetup={() => setActiveTab('setup')}
            onExportJsonBackup={handleExportJsonBackup}
            onFinishAllRolls={handleFinishAllRolls}
            invariantReport={invariantReport}
          />
        )}

        {activeTab === 'results' && (
          <ResultsView
            eventTitle={state.eventTitle}
            eventDate={state.eventDate}
            draw={state.draw}
            participantsById={participantsById}
            privacyMode={state.privacyMode}
            invariantReport={invariantReport}
            onToggleRecorded={handleToggleRecorded}
            onMarkAllRecorded={handleMarkAllRecorded}
            onGoToLive={() => setActiveTab('live')}
            onExportJsonBackup={handleExportJsonBackup}
            onTriggerJsonRestore={handleTriggerJsonRestore}
            onNotify={notify}
          />
        )}
      </main>

      {/* Staging Preview Queue Modal for OCR / Excel / Paste imports */}
      <ImportPreviewModal
        batch={importPreview}
        onUpdateCandidate={handleUpdatePreviewCandidate}
        onSelectAllValid={handleSelectAllValidPreview}
        onConfirm={handleConfirmStagingImport}
        onCancel={() => setImportPreview(null)}
      />

      {/* Destructive / In-Draw Delete Protection Dialog */}
      <ConfirmDialog
        open={Boolean(pendingAction && dialogProps)}
        title={dialogProps?.title ?? ''}
        description={dialogProps?.description ?? null}
        confirmLabel={dialogProps?.confirmLabel ?? 'አረጋግጥ'}
        tone={dialogProps?.tone ?? 'danger'}
        secondaryAction={{
          label: 'መጀመሪያ JSON ምትኬ (Backup) አውርድ',
          onClick: handleExportJsonBackup,
        }}
        onConfirm={handleConfirmPendingAction}
        onCancel={() => setPendingAction(null)}
      />

      {/* JSON Backup Restore Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(pendingRestore)}
        title="JSON ምትኬውን ለመመለስ እርግጠኛ ነዎት?"
        confirmLabel="አዎ፣ ምትኬውን መልስ"
        tone="primary"
        description={
          pendingRestore ? (
            <>
              <p>የሚመለሰው ምትኬ ዝርዝር:</p>
              <div className="space-y-1 rounded-lg border border-[#E2DCCE] bg-[#F7F4EC] p-3 text-xs text-[#1A2420] tabular-nums">
                <p>
                  <strong>ዝግጅት:</strong> {pendingRestore.summary.eventTitle}
                </p>
                <p>
                  <strong>ተሳታፊዎች:</strong> {pendingRestore.summary.participantCount}
                </p>
                <p>
                  <strong>የወጡ እጣዎች:</strong> {pendingRestore.summary.pickedCount} (
                  {pendingRestore.summary.recordedCount} ተመዝግበዋል)
                </p>
                <p>
                  <strong>የምትኬ ቀን:</strong>{' '}
                  {new Date(pendingRestore.summary.updatedAt).toLocaleString('am-ET')}
                </p>
              </div>
              <p className="text-xs text-[#52615B]">
                አሁን ያለው ዝርዝርና ውጤት በዚህ ምትኬ ይተካል።
              </p>
            </>
          ) : null
        }
        onConfirm={confirmJsonRestore}
        onCancel={() => setPendingRestore(null)}
      />

      {/* Non-blocking Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print animate-fade-in fixed right-4 bottom-4 left-4 z-50 mx-auto flex max-w-md items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-medium shadow-lg sm:left-auto sm:mx-0"
          style={{
            backgroundColor:
              toast.tone === 'error'
                ? '#F9EBEB'
                : toast.tone === 'success'
                  ? '#0F3D2E'
                  : '#FCFBF7',
            borderColor:
              toast.tone === 'error'
                ? '#E2BABA'
                : toast.tone === 'success'
                  ? '#0F3D2E'
                  : '#C99E3A',
            color:
              toast.tone === 'error'
                ? '#A83232'
                : toast.tone === 'success'
                  ? '#FCFBF7'
                  : '#1A2420',
          }}
        >
          {toast.tone === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0" />
          ) : toast.tone === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#E4C26B]" />
          ) : (
            <Info className="h-4 w-4 shrink-0 text-[#9B7722]" />
          )}
          <span className="flex-1 leading-snug">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="ዝጋ"
            className="shrink-0 opacity-75 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
