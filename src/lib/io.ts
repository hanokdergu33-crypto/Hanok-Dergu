import * as XLSX from 'xlsx';
import type { BackupSummary, PairRecord, Participant, PersistedAppState } from '../types';
import {
  extractFieldsFromRawLine,
  formatGenderAmharic,
  normalizeGender,
} from './validation';
import {
  buildVersionedPayload,
  normalizePersistedPayload,
  summarizeBackupState,
} from './storage';

const NAME_HEADERS = [
  'name',
  'full name',
  'fullname',
  'participant',
  'ስም',
  'ሙሉ ስም',
  'የተሳታፊ ስም',
  'የሰው ስም',
];
const GENDER_HEADERS = ['gender', 'sex', 'ጾታ', 'ፆታ', 'm/f', 'ወ/ሴ'];
const AGE_HEADERS = ['age', 'ዕድሜ', 'እድሜ', 'years'];
const PHONE_HEADERS = ['phone', 'mobile', 'tel', 'telephone', 'number', 'ስልክ', 'ስልክ ቁጥር', 'ሞባይል'];

export interface RawImportedRow {
  name: string;
  gender: string;
  age: string;
  phone: string;
  rawLine: string;
}

function matchHeaderIndex(headers: string[], candidates: string[]): number {
  const norm = headers.map((h) => h.trim().toLowerCase());
  for (const c of candidates) {
    const exact = norm.findIndex((h) => h === c);
    if (exact !== -1) return exact;
  }
  for (const c of candidates) {
    if (c.length <= 1) continue;
    const partial = norm.findIndex((h) => h.includes(c));
    if (partial !== -1) return partial;
  }
  return -1;
}

function looksLikeHeaderRow(row: string[]): boolean {
  const joined = row.map((c) => c.trim().toLowerCase()).join(' ');
  const keywords = ['name', 'gender', 'sex', 'age', 'phone', 'ስም', 'ጾታ', 'ፆታ', 'ዕድሜ', 'እድሜ', 'ስልክ', 'ተ.ቁ'];
  let hits = 0;
  for (const k of keywords) {
    if (joined.includes(k)) hits += 1;
  }
  return hits >= 2;
}

/**
 * Parses a matrix of cells into RawImportedRow[] ready for the Staging Preview Queue.
 * Keeps potential noise lines tagged with rawLine so the preview shows exact Parsed vs Accepted counts.
 */
function matrixToRawRows(rows: string[][]): RawImportedRow[] {
  const nonEmpty = rows
    .map((r) => r.map((c) => String(c ?? '').trim()))
    .filter((r) => r.some((c) => c.length > 0));

  if (nonEmpty.length === 0) return [];

  let startRow = 0;
  let nameIdx = -1;
  let genderIdx = -1;
  let ageIdx = -1;
  let phoneIdx = -1;

  if (looksLikeHeaderRow(nonEmpty[0])) {
    const headers = nonEmpty[0];
    nameIdx = matchHeaderIndex(headers, NAME_HEADERS);
    genderIdx = matchHeaderIndex(headers, GENDER_HEADERS);
    ageIdx = matchHeaderIndex(headers, AGE_HEADERS);
    phoneIdx = matchHeaderIndex(headers, PHONE_HEADERS);
    startRow = 1;
  }

  const out: RawImportedRow[] = [];

  for (let r = startRow; r < nonEmpty.length; r += 1) {
    const row = nonEmpty[r];
    const rawLine = row.filter(Boolean).join(' | ');

    let name = '';
    let gender = '';
    let age = '';
    let phone = '';

    if (startRow === 1 && nameIdx !== -1) {
      name = row[nameIdx] ?? '';
      gender = genderIdx !== -1 ? row[genderIdx] ?? '' : '';
      age = ageIdx !== -1 ? row[ageIdx] ?? '' : '';
      phone = phoneIdx !== -1 ? row[phoneIdx] ?? '' : '';
    } else if (row.length === 1) {
      // Single column text/OCR line: run Amharic-aware field extractor
      const extracted = extractFieldsFromRawLine(row[0]);
      name = extracted.name || row[0];
      gender = extracted.gender;
      age = extracted.age;
      phone = extracted.phone;
    } else {
      // Multi-column without headers: strip leading row-index cell if purely numeric
      let cells = row;
      if (row.length >= 2 && /^\d{1,3}[.)]?$/.test(row[0])) {
        cells = row.slice(1);
      }

      name = cells[0] ?? '';
      for (let c = 1; c < cells.length; c += 1) {
        const val = cells[c];
        if (!val) continue;
        const g = normalizeGender(val);
        if (!gender && g) {
          gender = g;
        } else if (!phone && /[\d+]{7,}/.test(val.replace(/[\s\-()]/g, ''))) {
          phone = val;
        } else if (!age && /^\d{1,2}$/.test(val)) {
          age = val;
        } else if (!name) {
          name = val;
        }
      }
    }

    out.push({
      name: name.trim(),
      gender: gender.trim(),
      age: age.trim(),
      phone: phone.trim(),
      rawLine,
    });
  }

  return out;
}

export async function parseSpreadsheetToRawRows(file: File): Promise<RawImportedRow[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', raw: false });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];
  const sheet = workbook.Sheets[firstSheetName];
  const matrix = XLSX.utils.sheet_to_json<string[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });
  return matrixToRawRows(matrix);
}

export function parsePastedTextToRawRows(text: string): RawImportedRow[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const matrix = lines.map((line) => {
    if (line.includes('\t')) return line.split('\t');
    if (line.includes('|')) return line.split('|');
    if (line.includes(';')) return line.split(';');
    if (line.includes(',')) {
      const out: string[] = [];
      let cur = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') {
            cur += '"';
            i += 1;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (ch === ',' && !inQuotes) {
          out.push(cur);
          cur = '';
        } else {
          cur += ch;
        }
      }
      out.push(cur);
      return out;
    }
    return [line];
  });

  return matrixToRawRows(matrix);
}

/**
 * Escapes CSV cell values and protects against spreadsheet formula injection (=, +, -, @).
 */
function escapeCsvCell(value: string | number): string {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  const escaped = s.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function exportResultsToCsv(
  eventTitle: string,
  picks: PairRecord[],
  participantsById: Map<string, Participant>
): void {
  const headers = [
    'ቁጥር',
    'ሰጪ (Giver)',
    'የሰጪ ጾታ',
    'የሰጪ ስልክ',
    'ተቀባይ (Receiver)',
    'የተቀባይ ጾታ',
    'የተቀባይ ዕድሜ',
    'የተቀባይ ስልክ',
    'ማዛመጃ ዓይነት',
    'ተመዝግቧል',
    'የተመረጠበት ሰዓት',
  ];

  const sorted = [...picks].sort((a, b) => a.number - b.number);
  const lines = [headers.map((h) => escapeCsvCell(h)).join(',')];

  for (const pick of sorted) {
    const giver = participantsById.get(pick.giverId);
    const receiver = participantsById.get(pick.receiverId);
    const pairType = pick.isCrossGender
      ? 'ተሻጋሪ (ወ↔ሴ)'
      : pick.sameGenderFallback
        ? 'ተመሳሳይ ጾታ'
        : 'ጾታ ያልተሞላ';
    const timeStr = pick.pickedAt
      ? new Date(pick.pickedAt).toLocaleString('am-ET')
      : '';

    lines.push(
      [
        escapeCsvCell(pick.number),
        escapeCsvCell(giver?.name ?? '—'),
        escapeCsvCell(giver ? formatGenderAmharic(giver.gender) : '—'),
        escapeCsvCell(giver?.phone ?? ''),
        escapeCsvCell(receiver?.name ?? '—'),
        escapeCsvCell(receiver ? formatGenderAmharic(receiver.gender) : '—'),
        escapeCsvCell(receiver?.age ?? ''),
        escapeCsvCell(receiver?.phone ?? ''),
        escapeCsvCell(pairType),
        escapeCsvCell(pick.recorded ? 'አዎ' : 'አይ'),
        escapeCsvCell(timeStr),
      ].join(',')
    );
  }

  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const safeTitle = (eventTitle || 'gena-gift-exchange')
    .replace(/[^\p{L}\p{N}\-_]+/gu, '_')
    .slice(0, 40);
  const dateTag = new Date().toISOString().slice(0, 10);

  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeTitle}_${dateTag}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportResultsToXlsx(
  eventTitle: string,
  picks: PairRecord[],
  participantsById: Map<string, Participant>
): void {
  const sorted = [...picks].sort((a, b) => a.number - b.number);
  const data = sorted.map((pick) => {
    const giver = participantsById.get(pick.giverId);
    const receiver = participantsById.get(pick.receiverId);
    return {
      ቁጥር: pick.number,
      ሰጪ: giver?.name ?? '—',
      'የሰጪ ጾታ': giver ? formatGenderAmharic(giver.gender) : '—',
      'የሰጪ ስልክ': giver?.phone ?? '',
      ተቀባይ: receiver?.name ?? '—',
      'የተቀባይ ጾታ': receiver ? formatGenderAmharic(receiver.gender) : '—',
      'የተቀባይ ዕድሜ': receiver?.age ?? '',
      'የተቀባይ ስልክ': receiver?.phone ?? '',
      ማዛመጃ: pick.isCrossGender
        ? 'ተሻጋሪ (ወ↔ሴ)'
        : pick.sameGenderFallback
          ? 'ተመሳሳይ ጾታ'
          : 'ያልተሞላ',
      ተመዝግቧል: pick.recorded ? 'አዎ' : 'አይ',
      ሰዓት: pick.pickedAt ? new Date(pick.pickedAt).toLocaleString('am-ET') : '',
    };
  });

  const ws = XLSX.utils.json_to_sheet(data);
  ws['!cols'] = [
    { wch: 7 },
    { wch: 22 },
    { wch: 11 },
    { wch: 15 },
    { wch: 22 },
    { wch: 11 },
    { wch: 10 },
    { wch: 15 },
    { wch: 15 },
    { wch: 10 },
    { wch: 20 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'እጣ ውጤቶች');

  const safeTitle = (eventTitle || 'gena-gift-exchange')
    .replace(/[^\p{L}\p{N}\-_]+/gu, '_')
    .slice(0, 40);
  const dateTag = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `${safeTitle}_${dateTag}.xlsx`);
}

export function exportParticipantsTemplateCsv(): void {
  const rows = [
    ['ስም', 'ጾታ', 'ዕድሜ', 'ስልክ'],
    ['ዳዊት ተስፋዬ', 'ወ', '29', '0911223344'],
    ['ሰላማዊት ከበደ', 'ሴ', '26', '0922334455'],
  ];
  const csv = `\uFEFF${rows.map((r) => r.map((c) => escapeCsvCell(c)).join(',')).join('\r\n')}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'gena_participants_template.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportJsonBackup(state: PersistedAppState): void {
  const payload = buildVersionedPayload(state);
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const safeTitle = (state.eventTitle || 'gena-gift-exchange')
    .replace(/[^\p{L}\p{N}\-_]+/gu, '_')
    .slice(0, 40);
  const dateTag = new Date().toISOString().slice(0, 10);

  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeTitle}_backup_${dateTag}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function parseJsonBackupFile(
  file: File
): Promise<
  | { ok: true; state: PersistedAppState; summary: BackupSummary }
  | { ok: false; error: string }
> {
  try {
    const text = await file.text();
    const parsed = JSON.parse(text) as unknown;
    const normalized = normalizePersistedPayload(parsed);
    if (!normalized) {
      return {
        ok: false,
        error: 'የተመረጠው JSON ፋይል ትክክለኛ የገና ስጦታ እጣ ምትኬ አይደለም።',
      };
    }
    return {
      ok: true,
      state: normalized,
      summary: summarizeBackupState(normalized),
    };
  } catch {
    return {
      ok: false,
      error: 'JSON ፋይሉን ማንበብ አልተቻለም። እባክዎ ፋይሉ ያልተበላሸ መሆኑን ያረጋግጡ።',
    };
  }
}

export function downloadRawCorruptBackup(rawData: string): void {
  const blob = new Blob([rawData], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `gena_corrupt_recovery_${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
