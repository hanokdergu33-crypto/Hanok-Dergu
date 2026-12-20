export type Gender = 'M' | 'F' | '';

export interface Participant {
  id: string;
  name: string;
  gender: Gender;
  age: string;
  phone: string;
  source?: 'excel' | 'ocr' | 'paste' | 'manual' | 'sample';
}

export interface MatchRules {
  preferCrossGender: boolean;
  strictCrossGender: boolean;
  avoidMutualPairs: boolean;
}

export interface PairRecord {
  number: number; // 1..N mystery number picked on the live board
  giverId: string;
  receiverId: string;
  pickedAt: string; // ISO string
  recorded: boolean; // one-tap "ተመዝግቧል" confirmation
  isCrossGender: boolean;
  sameGenderFallback: boolean;
}

export interface PreMatchedAssignment {
  giverId: string;
  receiverId: string;
  isCrossGender: boolean;
  sameGenderFallback: boolean;
}

export interface DrawState {
  isStarted: boolean;
  totalNumbers: number; // Usually matches participants.length (min 1, scales to 70+)
  boardOrder: number[]; // Always [1..N]
  activeGiverId: string | null;
  giverQueue: string[]; // Deterministic shuffled order of giver IDs
  skippedGiverIds: string[]; // Givers temporarily skipped with "እለፍ"
  preAssignments: Record<string, PreMatchedAssignment>; // giverId -> guaranteed receiver
  picks: PairRecord[]; // Completed reveals
  lastRevealNumber: number | null; // Most recently opened number for reveal card
  rules: MatchRules;
  startedAt: string | null;
}

export interface UndoSnapshot {
  picks: PairRecord[];
  activeGiverId: string | null;
  skippedGiverIds: string[];
  lastRevealNumber: number | null;
  actionLabel: string;
}

export type AppTab = 'setup' | 'live' | 'results';

export interface ValidationReport {
  total: number;
  maleCount: number;
  femaleCount: number;
  missingGenderIds: Set<string>;
  emptyNameIds: Set<string>;
  duplicateNameIds: Set<string>;
  duplicatePhoneIds: Set<string>;
  duplicateNameGroups: Record<string, string[]>;
  duplicatePhoneGroups: Record<string, string[]>;
  readyCount: number;
  hasCriticalErrors: boolean;
  genderDiff: number; // |male - female|
}

export interface PersistedAppState {
  schemaVersion: number;
  updatedAt: string;
  version: number; // kept for legacy compatibility
  eventTitle: string;
  eventDate: string;
  participants: Participant[];
  rules: MatchRules;
  draw: DrawState;
  assignments: Record<string, PreMatchedAssignment>;
  pickedNumbers: PairRecord[];
  privacyMode: boolean;
  undoStack: UndoSnapshot[];
}

export interface StorageLoadResult {
  state: PersistedAppState;
  status: 'ok' | 'empty' | 'migrated' | 'corrupt';
  error?: string;
  rawCorruptData?: string;
  lastSavedAt?: string;
}

export interface BackupSummary {
  eventTitle: string;
  updatedAt: string;
  participantCount: number;
  pickedCount: number;
  recordedCount: number;
  assignmentCount: number;
  schemaVersion: number;
}

export type CandidateStatus = 'clean' | 'missing-gender' | 'duplicate' | 'noise';

export interface StagingCandidate {
  id: string;
  name: string;
  gender: Gender;
  age: string;
  phone: string;
  source: 'ocr' | 'paste' | 'excel';
  status: CandidateStatus;
  reason?: string;
  selected: boolean;
  rawLine?: string;
}

export interface ImportPreviewBatch {
  source: 'ocr' | 'paste' | 'excel';
  label: string;
  parsedCount: number;
  candidates: StagingCandidate[];
  mode: 'append' | 'replace';
}
