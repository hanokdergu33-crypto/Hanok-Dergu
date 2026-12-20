import type {
  Gender,
  Participant,
  StagingCandidate,
  ValidationReport,
} from '../types';

export function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function normalizePhone(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  if (!digits) return '';
  // Normalize Ethiopian numbers: +2519..., 2519..., 09..., 9... -> last 9 digits when >= 9
  if (digits.startsWith('251') && digits.length >= 12) {
    return digits.slice(3);
  }
  if (digits.startsWith('0') && digits.length >= 10) {
    return digits.slice(1);
  }
  return digits;
}

export function normalizeGender(raw: string): Gender {
  const value = raw.trim().replace(/[()[\]{}.,:;|/\\-]+/g, '').toLowerCase();
  if (!value) return '';
  if (
    value === 'm' ||
    value === 'male' ||
    value === 'boy' ||
    value === 'man' ||
    value === 'ወ' ||
    value === 'ወንድ' ||
    value === 'ወን' ||
    value.startsWith('ወንድ') ||
    value === 'males'
  ) {
    return 'M';
  }
  if (
    value === 'f' ||
    value === 'female' ||
    value === 'girl' ||
    value === 'woman' ||
    value === 'ሴ' ||
    value === 'ሴት' ||
    value.startsWith('ሴት') ||
    value === 'females'
  ) {
    return 'F';
  }
  return '';
}

export function formatGenderAmharic(gender: Gender): string {
  if (gender === 'M') return 'ወንድ';
  if (gender === 'F') return 'ሴት';
  return 'ያልተሞላ';
}

export function formatGenderShort(gender: Gender): string {
  if (gender === 'M') return 'ወ';
  if (gender === 'F') return 'ሴ';
  return '—';
}

export function maskPhone(phone: string, privacyMode: boolean): string {
  if (!phone.trim()) return '—';
  if (!privacyMode) return phone.trim();
  const clean = phone.trim();
  if (clean.length <= 4) return '••••';
  return `${clean.slice(0, 2)}••••${clean.slice(-2)}`;
}

export function maskName(name: string, privacyMode: boolean, revealed: boolean): string {
  if (!privacyMode || revealed) return name;
  const parts = name.trim().split(/\s+/);
  return parts
    .map((p) => (p.length <= 1 ? '•' : `${p[0]}${'•'.repeat(Math.min(3, p.length - 1))}`))
    .join(' ');
}

const NOISE_EXACT_TERMS = new Set([
  '#',
  'no',
  'no.',
  'num',
  'number',
  'id',
  's/n',
  'sn',
  'seq',
  'ተ.ቁ',
  'ተቁ',
  'ተራ ቁጥር',
  'ቁጥር',
  'ቁ',
  'ስም',
  'ሙሉ ስም',
  'የተሳታፊ ስም',
  'የተሳታፊዎች ስም',
  'የሰው ስም',
  'የስጦታ እጣ',
  'የገና ስጦታ',
  'ዝርዝር',
  'ጾታ',
  'ፆታ',
  'ዕድሜ',
  'እድሜ',
  'ስልክ',
  'ስልክ ቁጥር',
  'ሞባይል',
  'ፊርማ',
  'ቀን',
  'ድምር',
  'ጠቅላላ',
  'ማስታወሻ',
  'ገጽ',
  'name',
  'full name',
  'fullname',
  'participant',
  'participants',
  'gender',
  'sex',
  'age',
  'phone',
  'mobile',
  'tel',
  'telephone',
  'signature',
  'sign',
  'date',
  'total',
  'subtotal',
  'note',
  'notes',
  'remark',
  'remarks',
  'page',
  'm',
  'f',
  'male',
  'female',
  'ወ',
  'ሴ',
  'ወንድ',
  'ሴት',
  'ወ/ሴ',
  'm/f',
  'n/a',
  'na',
  'none',
  'null',
  'undefined',
  'unknown',
]);

const HEADER_PHRASE_PATTERNS = [
  /^(page|ገጽ)\s*\d+(\s*(\/|of|ከ)\s*\d+)?$/i,
  /^[\d\s.\-_/\\|#:;,+*()[\]{}]+$/,
  /^([ወሴmf]\s*[/\\|]\s*[ወሴmf])$/i,
  /^(ስም|name)\s+.*(ጾታ|ፆታ|gender|sex|ስልክ|phone|ዕድሜ|age)/i,
  /^(ተ\.?\s*ቁ|no\.?)\s+(ስም|name)/i,
  /^\+?\d[\d\s\-()]{5,}$/,
];

/**
 * Checks whether an OCR/parsed candidate name is table noise (header, border,
 * pure number, phone number, single symbol, gender token, or page footer).
 */
export function detectNoiseReason(rawName: string): string | null {
  const trimmed = rawName.replace(/\s+/g, ' ').trim();
  if (!trimmed) return 'ባዶ መስመር';

  // Strip surrounding table borders/bullets
  const stripped = trimmed.replace(/^[|\s•·\-_=*+.,;:()[\]{}#\d.)]+|[|\s•·\-_=*+.,;:()[\]{}]+$/g, '').trim();
  if (!stripped || stripped.length < 2) return 'ቁጥር/ምልክት ብቻ';

  // Must contain at least 2 Unicode letters (Ethiopic, Latin, etc.)
  const letters = trimmed.match(/\p{L}/gu) ?? [];
  if (letters.length < 2) return 'ፊደላት አይበቁም';

  const lower = trimmed.toLowerCase();
  const strippedLower = stripped.toLowerCase();
  if (NOISE_EXACT_TERMS.has(lower) || NOISE_EXACT_TERMS.has(strippedLower)) {
    return 'የሰንጠረዥ ርዕስ/ቃል';
  }

  for (const rx of HEADER_PHRASE_PATTERNS) {
    if (rx.test(trimmed)) return 'የሰንጠረዥ ርዕስ/ድንበር';
  }

  // Reject lines dominated by digits (e.g. phone/date/ID fragments)
  const digits = trimmed.match(/\d/g) ?? [];
  if (digits.length >= 6 && digits.length >= letters.length) {
    return 'ስልክ/ቁጥር ብቻ';
  }

  // Reject long sentence/paragraph OCR fragments
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (trimmed.length > 65 || words.length > 6) {
    return 'ረጅም ጽሑፍ/ማስታወሻ';
  }

  return null;
}

/**
 * Amharic-aware extractor for messy single-line OCR/WhatsApp text rows:
 * e.g. "12. ሰላማዊት ከበደ (ሴ) 26 0911223344" -> { name: "ሰላማዊት ከበደ", gender: "F", age: "26", phone: "0911223344" }
 * Never invents gender: returns "" if no reliable gender token is present.
 */
export function extractFieldsFromRawLine(rawLine: string): {
  name: string;
  gender: Gender;
  age: string;
  phone: string;
} {
  let working = rawLine.replace(/\u200b/g, '').replace(/\s+/g, ' ').trim();

  // Strip leading table index like "1.", "12)", "04 -", "#5", "| 3 |"
  working = working.replace(/^[|\s#]*\d{1,3}\s*[.)\-:|]\s*/, '');
  working = working.replace(/^[|\s]+|[|\s]+$/g, '');

  // Extract phone number (Ethiopian 09/07/+251/251 or 8-13 digits)
  let phone = '';
  const phoneMatch = working.match(/(?:\+?251[\s\-]?|0)[79]\d(?:[\s\-]?\d){7}|\b\d{9,13}\b/);
  if (phoneMatch) {
    phone = phoneMatch[0].replace(/\s+/g, '').trim();
    working = working.replace(phoneMatch[0], ' ');
  }

  // Extract explicit parenthesized gender first: "(ወ)", "(ሴ)", "(M)", "(F)", "(ወንድ)", "(ሴት)"
  let gender: Gender = '';
  const parenGenderMatch = working.match(/[([](ወንድ|ሴት|ወ|ሴ|male|female|m|f)[)\]]/i);
  if (parenGenderMatch) {
    gender = normalizeGender(parenGenderMatch[1]);
    working = working.replace(parenGenderMatch[0], ' ');
  }

  // Tokenize remaining text to peel off standalone gender keyword or 1-3 digit age
  const tokens = working
    .replace(/[,;|/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);

  let age = '';
  const nameTokens: string[] = [];

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    const cleanedTok = tok.replace(/[.,:;\-()[\]{}]/g, '');

    if (!gender) {
      const g = normalizeGender(cleanedTok);
      // Only treat single-char gender token (ወ/ሴ/M/F) as gender when at least 1 name token exists
      const isShortGender = cleanedTok.length === 1;
      if (g && (!isShortGender || nameTokens.length >= 1)) {
        gender = g;
        continue;
      }
    }

    if (!age && /^\d{1,2}$/.test(cleanedTok)) {
      const num = Number(cleanedTok);
      if (num >= 5 && num <= 99) {
        age = String(num);
        continue;
      }
    }

    nameTokens.push(tok);
  }

  const name = nameTokens
    .join(' ')
    .replace(/^[\-–—_.:,;|•·\s]+|[\-–—_.:,;|•·\s]+$/g, '')
    .trim();

  return { name, gender, age, phone };
}

/**
 * Sanitizes, filters noise, extracts clean Amharic/English fields, and flags
 * duplicates before putting OCR / paste / Excel rows into the Staging Preview Queue.
 * Guarantees 70 rows can NEVER explode into 1,600 duplicate/fragment entries.
 */
export function buildStagingCandidates(
  rawRows: Array<{
    name: string;
    gender?: string;
    age?: string;
    phone?: string;
    rawLine?: string;
  }>,
  source: StagingCandidate['source'],
  existingParticipants: Participant[],
  mode: 'append' | 'replace'
): StagingCandidate[] {
  const existingNames = new Set<string>();
  const existingPhones = new Set<string>();

  if (mode === 'append') {
    for (const p of existingParticipants) {
      const nn = normalizeName(p.name);
      const np = normalizePhone(p.phone);
      if (nn) existingNames.add(nn);
      if (np.length >= 6) existingPhones.add(np);
    }
  }

  const batchNames = new Set<string>();
  const batchPhones = new Set<string>();
  const candidates: StagingCandidate[] = [];

  for (const row of rawRows) {
    const rawName = String(row.name ?? '').trim();
    const rawGender = String(row.gender ?? '').trim();
    const rawAge = String(row.age ?? '').trim();
    const rawPhone = String(row.phone ?? '').trim();

    // Extract inline index, phone, gender, and age BEFORE checking digit-ratio noise
    // because Ethiopic full names (e.g. ዳዊት ተስፋዬ = 7 chars) are shorter than phone numbers (10 digits)!
    let name = rawName;
    let gender: Gender = normalizeGender(rawGender);
    let age = rawAge.replace(/[^\d]/g, '').slice(0, 3);
    let phone = rawPhone;

    const extracted = extractFieldsFromRawLine(rawName);
    if (extracted.name) {
      name = extracted.name;
    }
    if (!gender && extracted.gender) gender = extracted.gender;
    if (!age && extracted.age) age = extracted.age;
    if (!phone && extracted.phone) phone = extracted.phone;

    // Also guard against raw header phrases like "ስም   ጾታ   ስልክ"
    const rawIsHeaderPhrase = HEADER_PHRASE_PATTERNS.some((rx) => rx.test(rawName));
    const noiseReason = rawIsHeaderPhrase
      ? 'የሰንጠረዥ ርዕስ/ድንበር'
      : detectNoiseReason(name);
    if (noiseReason) {
      candidates.push({
        id: generateId(),
        name: rawName || '(ባዶ)',
        gender,
        age,
        phone,
        source,
        status: 'noise',
        reason: noiseReason,
        selected: false,
        rawLine: row.rawLine ?? rawName,
      });
      continue;
    }

    const normName = normalizeName(name);
    const normPhone = normalizePhone(phone);

    const dupInExisting =
      (normName && existingNames.has(normName)) ||
      (normPhone.length >= 6 && existingPhones.has(normPhone));
    const dupInBatch =
      (normName && batchNames.has(normName)) ||
      (normPhone.length >= 6 && batchPhones.has(normPhone));

    if (dupInExisting || dupInBatch) {
      candidates.push({
        id: generateId(),
        name,
        gender,
        age,
        phone,
        source,
        status: 'duplicate',
        reason: dupInExisting ? 'ቀድሞ የተመዘገበ' : 'በዚህ ዝርዝር ተደጋግሟል',
        selected: false,
        rawLine: row.rawLine ?? rawName,
      });
      continue;
    }

    batchNames.add(normName);
    if (normPhone.length >= 6) batchPhones.add(normPhone);

    const missingGender = gender === '';
    candidates.push({
      id: generateId(),
      name,
      gender,
      age,
      phone,
      source,
      status: missingGender ? 'missing-gender' : 'clean',
      reason: missingGender ? 'ጾታ ያልተሞላ' : undefined,
      selected: true, // Keep row selected even if gender is missing; host fills ወ/ሴ before/after import
      rawLine: row.rawLine ?? rawName,
    });
  }

  return candidates;
}

export function computeValidation(participants: Participant[]): ValidationReport {
  const missingGenderIds = new Set<string>();
  const emptyNameIds = new Set<string>();
  const duplicateNameIds = new Set<string>();
  const duplicatePhoneIds = new Set<string>();

  const nameMap: Record<string, string[]> = {};
  const phoneMap: Record<string, string[]> = {};

  let maleCount = 0;
  let femaleCount = 0;

  for (const p of participants) {
    const normName = normalizeName(p.name);
    if (!normName) {
      emptyNameIds.add(p.id);
    } else {
      if (!nameMap[normName]) nameMap[normName] = [];
      nameMap[normName].push(p.id);
    }

    const normPhone = normalizePhone(p.phone);
    if (normPhone.length >= 6) {
      if (!phoneMap[normPhone]) phoneMap[normPhone] = [];
      phoneMap[normPhone].push(p.id);
    }

    if (p.gender === 'M') maleCount += 1;
    else if (p.gender === 'F') femaleCount += 1;
    else missingGenderIds.add(p.id);
  }

  const duplicateNameGroups: Record<string, string[]> = {};
  for (const [key, ids] of Object.entries(nameMap)) {
    if (ids.length > 1) {
      duplicateNameGroups[key] = ids;
      ids.forEach((id) => duplicateNameIds.add(id));
    }
  }

  const duplicatePhoneGroups: Record<string, string[]> = {};
  for (const [key, ids] of Object.entries(phoneMap)) {
    if (ids.length > 1) {
      duplicatePhoneGroups[key] = ids;
      ids.forEach((id) => duplicatePhoneIds.add(id));
    }
  }

  const readyCount = participants.filter(
    (p) => !emptyNameIds.has(p.id) && (p.gender === 'M' || p.gender === 'F')
  ).length;

  return {
    total: participants.length,
    maleCount,
    femaleCount,
    missingGenderIds,
    emptyNameIds,
    duplicateNameIds,
    duplicatePhoneIds,
    duplicateNameGroups,
    duplicatePhoneGroups,
    readyCount,
    hasCriticalErrors: emptyNameIds.size > 0 || participants.length < 2,
    genderDiff: Math.abs(maleCount - femaleCount),
  };
}

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `p_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}
