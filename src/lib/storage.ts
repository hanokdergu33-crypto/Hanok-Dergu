import type {
  BackupSummary,
  DrawState,
  MatchRules,
  PairRecord,
  Participant,
  PersistedAppState,
  PreMatchedAssignment,
  StorageLoadResult,
  UndoSnapshot,
} from '../types';
import { emptyDrawState } from './matching';

export const STORAGE_KEY = 'gena_gift_exchange_v3';
const LEGACY_STORAGE_KEYS = ['gena_gift_exchange_v2', 'gena_gift_exchange_v1'];
const CORRUPT_BACKUP_KEY = 'gena_gift_exchange_corrupt_backup';
export const CURRENT_SCHEMA_VERSION = 3;

export const DEFAULT_RULES: MatchRules = {
  preferCrossGender: true,
  strictCrossGender: false,
  avoidMutualPairs: true,
};

/**
 * Always initializes with ZERO demo/seed participants.
 * Real participants are only added through explicit user import or manual entry.
 */
export function createDefaultState(): PersistedAppState {
  const rules = { ...DEFAULT_RULES };
  const draw = emptyDrawState(rules);
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    version: CURRENT_SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    eventTitle: 'የገና ስጦታ እጣ',
    eventDate: new Date().toISOString().slice(0, 10),
    participants: [],
    rules,
    draw,
    assignments: {},
    pickedNumbers: [],
    privacyMode: false,
    undoStack: [],
  };
}

function sanitizeParticipant(raw: unknown): Participant | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  if (typeof p.id !== 'string' || !p.id.trim()) return null;
  const gender = p.gender === 'M' || p.gender === 'F' ? p.gender : '';
  const source =
    p.source === 'excel' ||
    p.source === 'ocr' ||
    p.source === 'paste' ||
    p.source === 'manual' ||
    p.source === 'sample'
      ? p.source
      : 'manual';
  return {
    id: p.id,
    name: String(p.name ?? ''),
    gender,
    age: String(p.age ?? ''),
    phone: String(p.phone ?? ''),
    source,
  };
}

function sanitizePairRecord(raw: unknown): PairRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const num = Number(r.number);
  if (!Number.isFinite(num) || num <= 0) return null;
  if (typeof r.giverId !== 'string' || typeof r.receiverId !== 'string') return null;
  return {
    number: Math.floor(num),
    giverId: r.giverId,
    receiverId: r.receiverId,
    pickedAt: typeof r.pickedAt === 'string' ? r.pickedAt : new Date().toISOString(),
    recorded: Boolean(r.recorded),
    isCrossGender: Boolean(r.isCrossGender),
    sameGenderFallback: Boolean(r.sameGenderFallback),
  };
}

function sanitizeAssignments(
  raw: unknown
): Record<string, PreMatchedAssignment> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, PreMatchedAssignment> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!val || typeof val !== 'object') continue;
    const item = val as Record<string, unknown>;
    if (typeof item.giverId !== 'string' || typeof item.receiverId !== 'string') continue;
    result[key] = {
      giverId: item.giverId,
      receiverId: item.receiverId,
      isCrossGender: Boolean(item.isCrossGender),
      sameGenderFallback: Boolean(item.sameGenderFallback),
    };
  }
  return result;
}

function sanitizeUndoSnapshot(raw: unknown): UndoSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  const picks = Array.isArray(s.picks)
    ? s.picks.map(sanitizePairRecord).filter((x): x is PairRecord => x !== null)
    : [];
  return {
    picks,
    activeGiverId: typeof s.activeGiverId === 'string' ? s.activeGiverId : null,
    skippedGiverIds: Array.isArray(s.skippedGiverIds)
      ? s.skippedGiverIds.filter((id): id is string => typeof id === 'string')
      : [],
    lastRevealNumber:
      typeof s.lastRevealNumber === 'number' && Number.isFinite(s.lastRevealNumber)
        ? s.lastRevealNumber
        : null,
    actionLabel: typeof s.actionLabel === 'string' ? s.actionLabel : 'እርምጃ',
  };
}

/**
 * Normalizes any parsed payload (current v3, legacy v2/v1, or JSON backup file)
 * into a strictly typed PersistedAppState. Returns null if the object is malformed.
 */
export function normalizePersistedPayload(
  parsed: unknown,
  options?: { stripDemoRows?: boolean }
): PersistedAppState | null {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const obj = parsed as Record<string, unknown>;

  if (!Array.isArray(obj.participants)) return null;

  const rawRules = (obj.rules && typeof obj.rules === 'object'
    ? obj.rules
    : {}) as Record<string, unknown>;

  const rules: MatchRules = {
    preferCrossGender:
      typeof rawRules.preferCrossGender === 'boolean'
        ? rawRules.preferCrossGender
        : DEFAULT_RULES.preferCrossGender,
    strictCrossGender:
      typeof rawRules.strictCrossGender === 'boolean'
        ? rawRules.strictCrossGender
        : DEFAULT_RULES.strictCrossGender,
    avoidMutualPairs:
      typeof rawRules.avoidMutualPairs === 'boolean'
        ? rawRules.avoidMutualPairs
        : DEFAULT_RULES.avoidMutualPairs,
  };

  let participants = obj.participants
    .map(sanitizeParticipant)
    .filter((p): p is Participant => p !== null);

  let strippedDemoCount = 0;
  if (options?.stripDemoRows) {
    const before = participants.length;
    participants = participants.filter((p) => p.source !== 'sample');
    strippedDemoCount = before - participants.length;
  }

  const rawDraw =
    obj.draw && typeof obj.draw === 'object'
      ? (obj.draw as Record<string, unknown>)
      : null;

  const baseDraw = emptyDrawState(rules);

  // If demo rows were stripped during migration, drop draw state that referenced them
  const keepDraw = strippedDemoCount === 0;

  const assignments = keepDraw
    ? sanitizeAssignments(obj.assignments ?? rawDraw?.preAssignments ?? {})
    : {};
  const pickedNumbersRaw = keepDraw
    ? Array.isArray(obj.pickedNumbers)
      ? obj.pickedNumbers
      : Array.isArray(rawDraw?.picks)
        ? rawDraw.picks
        : []
    : [];
  const pickedNumbers = pickedNumbersRaw
    .map(sanitizePairRecord)
    .filter((p): p is PairRecord => p !== null);

  const boardOrder =
    keepDraw && Array.isArray(rawDraw?.boardOrder)
      ? rawDraw.boardOrder
          .map((n) => Number(n))
          .filter((n) => Number.isFinite(n) && n > 0)
      : [];

  const totalNumbers = keepDraw
    ? typeof rawDraw?.totalNumbers === 'number' && Number.isFinite(rawDraw.totalNumbers)
      ? Math.max(0, Math.floor(rawDraw.totalNumbers))
      : boardOrder.length
    : 0;

  const draw: DrawState = {
    ...baseDraw,
    isStarted: keepDraw && Boolean(rawDraw?.isStarted) && totalNumbers > 0,
    totalNumbers,
    boardOrder:
      boardOrder.length > 0
        ? boardOrder
        : totalNumbers > 0
          ? Array.from({ length: totalNumbers }, (_, i) => i + 1)
          : [],
    activeGiverId:
      keepDraw && typeof rawDraw?.activeGiverId === 'string'
        ? rawDraw.activeGiverId
        : null,
    giverQueue:
      keepDraw && Array.isArray(rawDraw?.giverQueue)
        ? rawDraw.giverQueue.filter((id): id is string => typeof id === 'string')
        : [],
    skippedGiverIds:
      keepDraw && Array.isArray(rawDraw?.skippedGiverIds)
        ? rawDraw.skippedGiverIds.filter((id): id is string => typeof id === 'string')
        : [],
    preAssignments: assignments,
    picks: pickedNumbers,
    lastRevealNumber:
      keepDraw &&
      typeof rawDraw?.lastRevealNumber === 'number' &&
      Number.isFinite(rawDraw.lastRevealNumber)
        ? rawDraw.lastRevealNumber
        : null,
    rules,
    startedAt:
      keepDraw && typeof rawDraw?.startedAt === 'string' ? rawDraw.startedAt : null,
  };

  const undoStack =
    keepDraw && Array.isArray(obj.undoStack)
      ? obj.undoStack
          .map(sanitizeUndoSnapshot)
          .filter((x): x is UndoSnapshot => x !== null)
          .slice(-40)
      : [];

  const updatedAt =
    typeof obj.updatedAt === 'string' && !Number.isNaN(Date.parse(obj.updatedAt))
      ? obj.updatedAt
      : new Date().toISOString();

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    version: CURRENT_SCHEMA_VERSION,
    updatedAt,
    eventTitle:
      typeof obj.eventTitle === 'string' && obj.eventTitle.trim()
        ? obj.eventTitle
        : 'የገና ስጦታ እጣ',
    eventDate:
      typeof obj.eventDate === 'string' && obj.eventDate.trim()
        ? obj.eventDate
        : new Date().toISOString().slice(0, 10),
    participants,
    rules,
    draw,
    assignments,
    pickedNumbers,
    privacyMode: Boolean(obj.privacyMode),
    undoStack,
  };
}

function removeLegacyStorageKeys(): void {
  for (const key of LEGACY_STORAGE_KEYS) {
    try {
      localStorage.removeItem(key);
    } catch {
      // ignore
    }
  }
}

export function loadPersistedStateWithStatus(): StorageLoadResult {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw !== null) {
      // Always clean up obsolete legacy demo keys once v3 exists
      removeLegacyStorageKeys();
      try {
        const parsed = JSON.parse(raw) as unknown;
        const normalized = normalizePersistedPayload(parsed);
        if (!normalized) {
          throw new Error('Invalid schema structure');
        }
        return {
          state: normalized,
          status: 'ok',
          lastSavedAt: normalized.updatedAt,
        };
      } catch (parseErr) {
        try {
          localStorage.setItem(CORRUPT_BACKUP_KEY, raw);
        } catch {
          // ignore
        }
        return {
          state: createDefaultState(),
          status: 'corrupt',
          error:
            parseErr instanceof Error
              ? 'በአሳሽዎ ውስጥ የተቀመጠው መረጃ ተበላሽቷል ወይም ቅርጹ ተለውጧል።'
              : 'የተቀመጠው መረጃ ማንበብ አልተቻለም።',
          rawCorruptData: raw,
        };
      }
    }

    // Migrate from legacy keys while stripping any demo/sample rows
    for (const legacyKey of LEGACY_STORAGE_KEYS) {
      const legacyRaw = localStorage.getItem(legacyKey);
      if (!legacyRaw) continue;
      try {
        const parsed = JSON.parse(legacyRaw) as unknown;
        const normalized = normalizePersistedPayload(parsed, { stripDemoRows: true });
        removeLegacyStorageKeys();
        if (normalized) {
          savePersistedState(normalized);
          return {
            state: normalized,
            status: 'migrated',
            lastSavedAt: normalized.updatedAt,
          };
        }
      } catch {
        // continue
      }
    }
    removeLegacyStorageKeys();

    return {
      state: createDefaultState(),
      status: 'empty',
    };
  } catch {
    return {
      state: createDefaultState(),
      status: 'corrupt',
      error: 'የአሳሽ ማከማቻ (localStorage) መድረስ አልተቻለም።',
    };
  }
}

export function loadPersistedState(): PersistedAppState {
  return loadPersistedStateWithStatus().state;
}

export function buildVersionedPayload(state: PersistedAppState): PersistedAppState {
  const updatedAt = new Date().toISOString();
  return {
    ...state,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    version: CURRENT_SCHEMA_VERSION,
    updatedAt,
    assignments: { ...state.draw.preAssignments },
    pickedNumbers: state.draw.picks.map((p) => ({ ...p })),
    undoStack: state.undoStack.slice(-40),
  };
}

export function savePersistedState(
  state: PersistedAppState
): { ok: boolean; updatedAt?: string; error?: string } {
  try {
    const payload = buildVersionedPayload(state);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return { ok: true, updatedAt: payload.updatedAt };
  } catch {
    return {
      ok: false,
      error: 'የአሳሽ ማከማቻ (localStorage) ሞልቷል ወይም ተዘግቷል። እባክዎ JSON ምትኬ (Backup) ያውርዱ።',
    };
  }
}

export function clearAllDemoAndStorageKeys(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(CORRUPT_BACKUP_KEY);
    removeLegacyStorageKeys();
  } catch {
    // ignore
  }
}

export function clearCorruptBackup(): void {
  try {
    localStorage.removeItem(CORRUPT_BACKUP_KEY);
  } catch {
    // ignore
  }
}

export function summarizeBackupState(state: PersistedAppState): BackupSummary {
  const recordedCount = state.draw.picks.filter((p) => p.recorded).length;
  return {
    eventTitle: state.eventTitle,
    updatedAt: state.updatedAt,
    participantCount: state.participants.length,
    pickedCount: state.draw.picks.length,
    recordedCount,
    assignmentCount: Object.keys(state.draw.preAssignments).length,
    schemaVersion: state.schemaVersion,
  };
}
