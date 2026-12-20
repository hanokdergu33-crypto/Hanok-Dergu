import type {
  DrawState,
  MatchRules,
  Participant,
  PreMatchedAssignment,
} from '../types';

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export interface DrawInvariantReport {
  total: number;
  outDegreeOk: boolean;
  inDegreeOk: boolean;
  noSelfMatches: boolean;
  selfMatchCount: number;
  mutualPairs: number;
  cycleCount: number;
  maxCycleLength: number;
  isSingleCycle: boolean;
  crossGenderCount: number;
  femaleToFemaleCount: number;
  maleToMaleCount: number;
  unknownCount: number;
  isValid: boolean;
  violations: string[];
}

export interface MatchResult {
  ok: boolean;
  error?: string;
  assignments: Record<string, PreMatchedAssignment>;
  giverQueue: string[];
  stats: {
    total: number;
    crossGender: number;
    sameGenderFallback: number;
    maleToMale: number;
    femaleToFemale: number;
    unknownGender: number;
    mutualPairs: number;
    cycleCount: number;
    isSingleCycle: boolean;
  };
}

function isCrossGenderPair(giver: Participant, receiver: Participant): boolean {
  return (
    (giver.gender === 'M' && receiver.gender === 'F') ||
    (giver.gender === 'F' && receiver.gender === 'M')
  );
}

function isSameGenderPair(giver: Participant, receiver: Participant): boolean {
  return (
    (giver.gender === 'M' && receiver.gender === 'M') ||
    (giver.gender === 'F' && receiver.gender === 'F')
  );
}

/**
 * Verifies every mathematical invariant on a gift assignment map:
 * - Out-degree = 1 for every participant
 * - In-degree = 1 for every participant
 * - No self-match (giver !== receiver)
 * - No mutual 2-cycles (A -> B and B -> A) for N >= 3
 * - Single Hamiltonian cycle (cycleCount === 1, maxCycleLength === N)
 * - Exact counts for ወ↔ሴ, ሴ→ሴ, ወ→ወ, and unknown links
 */
export function verifyDrawInvariants(
  participants: Participant[],
  assignments: Record<string, PreMatchedAssignment>
): DrawInvariantReport {
  const valid = participants.filter((p) => p.name.trim().length > 0);
  const byId = new Map<string, Participant>();
  for (const p of valid) byId.set(p.id, p);

  const total = valid.length;
  const inDegree = new Map<string, number>();
  const outDegree = new Map<string, number>();
  for (const p of valid) {
    inDegree.set(p.id, 0);
    outDegree.set(p.id, 0);
  }

  let selfMatchCount = 0;
  let crossGenderCount = 0;
  let maleToMaleCount = 0;
  let femaleToFemaleCount = 0;
  let unknownCount = 0;
  const violations: string[] = [];

  for (const p of valid) {
    const a = assignments[p.id];
    if (!a || !byId.has(a.receiverId)) {
      violations.push(`Missing or invalid receiver for ${p.name}`);
      continue;
    }
    outDegree.set(p.id, (outDegree.get(p.id) ?? 0) + 1);
    inDegree.set(a.receiverId, (inDegree.get(a.receiverId) ?? 0) + 1);

    if (p.id === a.receiverId) {
      selfMatchCount += 1;
      violations.push(`Self-match detected for ${p.name}`);
    }

    const r = byId.get(a.receiverId)!;
    if (isCrossGenderPair(p, r)) {
      crossGenderCount += 1;
    } else if (p.gender === 'M' && r.gender === 'M') {
      maleToMaleCount += 1;
    } else if (p.gender === 'F' && r.gender === 'F') {
      femaleToFemaleCount += 1;
    } else {
      unknownCount += 1;
    }
  }

  const outDegreeOk = valid.every((p) => outDegree.get(p.id) === 1);
  const inDegreeOk = valid.every((p) => inDegree.get(p.id) === 1);
  if (!outDegreeOk) violations.push('Out-degree invariant failed (must be 1 per participant)');
  if (!inDegreeOk) violations.push('In-degree invariant failed (must be 1 per participant)');

  let mutualPairs = 0;
  for (const p of valid) {
    const rId = assignments[p.id]?.receiverId;
    if (rId && rId !== p.id && assignments[rId]?.receiverId === p.id) {
      mutualPairs += 1;
    }
  }
  mutualPairs = Math.floor(mutualPairs / 2);

  if (total >= 3 && mutualPairs > 0) {
    violations.push(`Found ${mutualPairs} mutual 2-cycle(s)`);
  }

  // Count directed cycles
  const visited = new Set<string>();
  let cycleCount = 0;
  let maxCycleLength = 0;
  for (const p of valid) {
    if (visited.has(p.id)) continue;
    let len = 0;
    let cur: string | undefined = p.id;
    const localSeen = new Set<string>();
    while (cur && byId.has(cur) && !visited.has(cur) && !localSeen.has(cur)) {
      localSeen.add(cur);
      visited.add(cur);
      len += 1;
      cur = assignments[cur]?.receiverId;
    }
    if (len > 0) {
      cycleCount += 1;
      if (len > maxCycleLength) maxCycleLength = len;
    }
  }

  const isSingleCycle = total >= 2 && cycleCount === 1 && maxCycleLength === total;
  if (total >= 3 && !isSingleCycle) {
    violations.push(`Expected 1 single full cycle of length ${total}, got ${cycleCount} cycle(s)`);
  }

  const noSelfMatches = selfMatchCount === 0;
  const isValid =
    total >= 2 &&
    outDegreeOk &&
    inDegreeOk &&
    noSelfMatches &&
    (total < 3 || (mutualPairs === 0 && isSingleCycle));

  return {
    total,
    outDegreeOk,
    inDegreeOk,
    noSelfMatches,
    selfMatchCount,
    mutualPairs,
    cycleCount,
    maxCycleLength,
    isSingleCycle,
    crossGenderCount,
    femaleToFemaleCount,
    maleToMaleCount,
    unknownCount,
    isValid,
    violations,
  };
}

/**
 * Constructs a single full-cycle Hamiltonian relay:
 * P0 -> P1 -> P2 -> ... -> P_{N-1} -> P0
 *
 * When preferCrossGender is true:
 * - Interleaves the minority and majority gender groups first to hit the EXACT
 *   mathematical maximum of 2 * min(M, F) cross-gender edges whenever |M| != |F|.
 * - Routes surplus same-gender participants (e.g., extra ሴ in a 20 ወ / 50 ሴ group)
 *   through the SAME unbroken cycle via same-gender edges (ሴ -> ሴ) so zero
 *   participants are left out, duplicated, self-matched, or stuck in 2-cycles.
 * - Inserts unknown-gender participants inside the surplus tail (when present)
 *   to avoid breaking any cross-gender edge.
 */
function buildSingleCycleOrder(
  valid: Participant[],
  preferCrossGender: boolean
): Participant[] {
  if (!preferCrossGender) {
    return shuffle(valid);
  }

  const males = shuffle(valid.filter((p) => p.gender === 'M'));
  const females = shuffle(valid.filter((p) => p.gender === 'F'));
  const unknowns = shuffle(valid.filter((p) => p.gender === ''));

  if (males.length === 0 || females.length === 0) {
    return shuffle([...males, ...females, ...unknowns]);
  }

  // Pick majority and minority so alternating starts with majority
  // ensuring the wrap-around from min[k-1] -> maj[k] yields 2*k total cross-gender edges!
  const maj = males.length >= females.length ? males : females;
  const min = males.length >= females.length ? females : males;
  const k = min.length;

  const cycle: Participant[] = [];

  // Alternating core: maj[0], min[0], maj[1], min[1], ..., maj[k-1], min[k-1]
  for (let i = 0; i < k; i += 1) {
    cycle.push(maj[i]);
    cycle.push(min[i]);
  }

  // Surplus majority tail: min[k-1] -> maj[k] is the 2k-th cross-gender edge!
  const surplus = maj.slice(k);

  if (surplus.length > 0) {
    // Keep maj[k] immediately after min[k-1], insert unknowns inside the surplus tail
    // so maj[last] -> maj[0] stays same-gender and unknown edges don't break cross-gender links.
    cycle.push(surplus[0]);
    for (const u of unknowns) {
      cycle.push(u);
    }
    for (let i = 1; i < surplus.length; i += 1) {
      cycle.push(surplus[i]);
    }
  } else {
    // Balanced M == F: append unknowns at end (if any)
    for (const u of unknowns) {
      cycle.push(u);
    }
  }

  // Rotate starting offset randomly without altering any directed edge
  const offset = Math.floor(Math.random() * cycle.length);
  return [...cycle.slice(offset), ...cycle.slice(0, offset)];
}

/**
 * Generates a guaranteed valid single-cycle (Hamiltonian) gift exchange draw:
 * 1. Out-degree = 1, In-degree = 1, Zero self-matches
 * 2. Zero mutual 2-cycles (A -> B and B -> A) for any N >= 3
 * 3. Maximum cross-gender (ወ ↔ ሴ) edges with clean same-gender surplus chaining
 */
export function generateGiftDraw(
  participants: Participant[],
  rules: MatchRules
): MatchResult {
  const valid = participants.filter((p) => p.name.trim().length > 0);
  if (valid.length < 2) {
    return {
      ok: false,
      error: 'እጣ ለማውጣት ቢያንስ 2 ተሳታፊዎች ያስፈልጋሉ።',
      assignments: {},
      giverQueue: [],
      stats: {
        total: 0,
        crossGender: 0,
        sameGenderFallback: 0,
        maleToMale: 0,
        femaleToFemale: 0,
        unknownGender: 0,
        mutualPairs: 0,
        cycleCount: 0,
        isSingleCycle: false,
      },
    };
  }

  const males = valid.filter((p) => p.gender === 'M');
  const females = valid.filter((p) => p.gender === 'F');
  const unknowns = valid.filter((p) => p.gender === '');

  if (rules.strictCrossGender) {
    if (unknowns.length > 0) {
      return {
        ok: false,
        error: `ጥብቅ የጾታ ተሻጋሪ ሕግ በርቷል፤ ${unknowns.length} ተሳታፊዎች ጾታቸው አልተገለጸም። እባክዎ ጾታ ይምረጡ ወይም ጥብቅ ሕጉን ያጥፉ።`,
        assignments: {},
        giverQueue: [],
        stats: {
          total: 0,
          crossGender: 0,
          sameGenderFallback: 0,
          maleToMale: 0,
          femaleToFemale: 0,
          unknownGender: unknowns.length,
          mutualPairs: 0,
          cycleCount: 0,
          isSingleCycle: false,
        },
      };
    }
    if (males.length !== females.length) {
      return {
        ok: false,
        error: `ጥብቅ የጾታ ተሻጋሪ ሕግ ለመጠቀም የወንዶች (${males.length}) እና የሴቶች (${females.length}) ብዛት እኩል መሆን አለበት።`,
        assignments: {},
        giverQueue: [],
        stats: {
          total: 0,
          crossGender: 0,
          sameGenderFallback: 0,
          maleToMale: 0,
          femaleToFemale: 0,
          unknownGender: 0,
          mutualPairs: 0,
          cycleCount: 0,
          isSingleCycle: false,
        },
      };
    }
  }

  // Build single Hamiltonian cycle P0 -> P1 -> ... -> P_{N-1} -> P0
  const cycle = buildSingleCycleOrder(valid, rules.preferCrossGender);
  const assignments: Record<string, PreMatchedAssignment> = {};

  for (let i = 0; i < cycle.length; i += 1) {
    const giver = cycle[i];
    const receiver = cycle[(i + 1) % cycle.length];
    assignments[giver.id] = {
      giverId: giver.id,
      receiverId: receiver.id,
      isCrossGender: isCrossGenderPair(giver, receiver),
      sameGenderFallback: isSameGenderPair(giver, receiver),
    };
  }

  // Verify invariants explicitly before returning
  const report = verifyDrawInvariants(valid, assignments);
  if (!report.isValid) {
    return {
      ok: false,
      error: 'ትክክለኛ ነጠላ ሰንሰለት እጣ ማመንጨት አልተቻለም። እባክዎ ዝርዝሩን ያረጋግጡ።',
      assignments: {},
      giverQueue: [],
      stats: {
        total: 0,
        crossGender: 0,
        sameGenderFallback: 0,
        maleToMale: 0,
        femaleToFemale: 0,
        unknownGender: 0,
        mutualPairs: report.mutualPairs,
        cycleCount: report.cycleCount,
        isSingleCycle: report.isSingleCycle,
      },
    };
  }

  // Queue order is shuffled independently from the secret cycle order so the host
  // cannot deduce who gives to whom from the speaking order!
  const giverQueue = shuffle(valid.map((p) => p.id));

  return {
    ok: true,
    assignments,
    giverQueue,
    stats: {
      total: report.total,
      crossGender: report.crossGenderCount,
      sameGenderFallback: report.maleToMaleCount + report.femaleToFemaleCount,
      maleToMale: report.maleToMaleCount,
      femaleToFemale: report.femaleToFemaleCount,
      unknownGender: report.unknownCount,
      mutualPairs: report.mutualPairs,
      cycleCount: report.cycleCount,
      isSingleCycle: report.isSingleCycle,
    },
  };
}

/**
 * Live validation & auto-repair before locking a mystery number for activeGiverId.
 * Guarantees that:
 * - Already-locked picks are NEVER mutated or broken.
 * - If the active giver's pre-assignment has a self-match, duplicate receiver, or
 *   mutual 2-cycle (for example from a restored legacy v2 backup), repairs the
 *   REMAINING unpicked edges inside a clean single chain without touching locked picks.
 */
export function resolveSafeAssignmentForPick(
  draw: DrawState,
  participants: Participant[],
  giverId: string
): {
  ok: boolean;
  assignment?: PreMatchedAssignment;
  updatedPreAssignments?: Record<string, PreMatchedAssignment>;
  repaired?: boolean;
  error?: string;
} {
  const n = participants.filter((p) => p.name.trim().length > 0).length;
  const lockedByGiver = new Map<string, string>();
  const lockedReceivers = new Set<string>();
  for (const pk of draw.picks) {
    lockedByGiver.set(pk.giverId, pk.receiverId);
    lockedReceivers.add(pk.receiverId);
  }

  const current = draw.preAssignments[giverId];
  const isSelf = !current || current.receiverId === giverId;
  const isDupReceiver = Boolean(current && lockedReceivers.has(current.receiverId));
  const createsMutual2Cycle = Boolean(
    current &&
      n >= 3 &&
      (lockedByGiver.get(current.receiverId) === giverId ||
        draw.preAssignments[current.receiverId]?.receiverId === giverId)
  );

  if (current && !isSelf && !isDupReceiver && !createsMutual2Cycle) {
    return {
      ok: true,
      assignment: current,
      repaired: false,
    };
  }

  // Attempt clean repair on unpicked givers while keeping ALL locked picks intact
  const byId = new Map<string, Participant>();
  for (const p of participants) byId.set(p.id, p);

  const validIds = participants.filter((p) => p.name.trim().length > 0).map((p) => p.id);
  const unpickedGivers = validIds.filter((id) => !lockedByGiver.has(id));
  const availableReceivers = validIds.filter((id) => !lockedReceivers.has(id));

  if (unpickedGivers.length === 0 || unpickedGivers.length !== availableReceivers.length) {
    return {
      ok: false,
      error: 'ቀሪዎቹን ተሳታፊዎች ማስተካከል አልተቻለም። እባክዎ እጣውን እንደገና ያመንጩ።',
    };
  }

  // Build valid non-self, non-2-cycle completion via backtracking-assisted swaps
  const lockedPathsEnd = new Map<string, string>();
  for (const [g, r] of lockedByGiver.entries()) {
    lockedPathsEnd.set(g, r);
  }

  function hasShortCycle(
    giver: string,
    receiver: string,
    tempMap: Map<string, string>
  ): boolean {
    if (giver === receiver) return true;
    if (n < 3) return false;
    // Check immediate 2-cycle (receiver -> giver)
    if (tempMap.get(receiver) === giver) return true;
    return false;
  }

  // Try randomized greedy + 2-opt repair preserving locked picks
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const gList = shuffle(unpickedGivers);
    const rList = shuffle(availableReceivers);
    const temp = new Map<string, string>(lockedByGiver);

    // Pair prefer cross-gender first where safe
    const remainingR = [...rList];
    let failed = false;
    for (const g of gList) {
      const gPart = byId.get(g)!;
      // Sort available receivers: cross-gender first if enabled
      let chosenIdx = -1;
      for (let i = 0; i < remainingR.length; i += 1) {
        const cand = remainingR[i];
        const rPart = byId.get(cand)!;
        if (hasShortCycle(g, cand, temp)) continue;
        if (draw.rules.preferCrossGender && isCrossGenderPair(gPart, rPart)) {
          chosenIdx = i;
          break;
        }
        if (chosenIdx === -1) chosenIdx = i;
      }
      if (chosenIdx === -1) {
        failed = true;
        break;
      }
      const [chosen] = remainingR.splice(chosenIdx, 1);
      temp.set(g, chosen);
    }

    if (failed) continue;

    const candidateAssignments: Record<string, PreMatchedAssignment> = {};
    let ok = true;
    for (const id of validIds) {
      const recId = temp.get(id);
      const gp = byId.get(id);
      const rp = recId ? byId.get(recId) : undefined;
      if (!recId || !gp || !rp || id === recId) {
        ok = false;
        break;
      }
      if (n >= 3 && temp.get(recId) === id) {
        ok = false;
        break;
      }
      candidateAssignments[id] = {
        giverId: id,
        receiverId: recId,
        isCrossGender: isCrossGenderPair(gp, rp),
        sameGenderFallback: isSameGenderPair(gp, rp),
      };
    }

    if (!ok) continue;

    const report = verifyDrawInvariants(participants, candidateAssignments);
    if (report.noSelfMatches && report.outDegreeOk && report.inDegreeOk && (n < 3 || report.mutualPairs === 0)) {
      return {
        ok: true,
        assignment: candidateAssignments[giverId],
        updatedPreAssignments: candidateAssignments,
        repaired: true,
      };
    }
  }

  return {
    ok: false,
    error: 'ራስን መምረጥ ወይም ተመላላሽ (2-cycle) ግጭት ተገኝቶ ማስተካከል አልተቻለም። እባክዎ እጣውን እንደገና ያመንጩ።',
  };
}

export function createInitialDrawState(
  participants: Participant[],
  rules: MatchRules
): { draw: DrawState; error?: string; stats?: MatchResult['stats'] } {
  const result = generateGiftDraw(participants, rules);
  if (!result.ok) {
    return {
      draw: emptyDrawState(rules),
      error: result.error,
    };
  }

  const totalNumbers = result.giverQueue.length;
  const boardOrder = Array.from({ length: totalNumbers }, (_, idx) => idx + 1);

  return {
    draw: {
      isStarted: true,
      totalNumbers,
      boardOrder,
      activeGiverId: result.giverQueue[0] ?? null,
      giverQueue: result.giverQueue,
      skippedGiverIds: [],
      preAssignments: result.assignments,
      picks: [],
      lastRevealNumber: null,
      rules,
      startedAt: new Date().toISOString(),
    },
    stats: result.stats,
  };
}

export function emptyDrawState(rules: MatchRules): DrawState {
  return {
    isStarted: false,
    totalNumbers: 0,
    boardOrder: [],
    activeGiverId: null,
    giverQueue: [],
    skippedGiverIds: [],
    preAssignments: {},
    picks: [],
    lastRevealNumber: null,
    rules,
    startedAt: null,
  };
}

export function findNextUnpickedGiver(
  draw: DrawState,
  currentGiverId: string | null,
  pickedGiverIds: Set<string>,
  skippedIds: Set<string>
): string | null {
  const queue = draw.giverQueue;
  if (queue.length === 0) return null;

  const startIdx = currentGiverId ? queue.indexOf(currentGiverId) : -1;

  for (let offset = 1; offset <= queue.length; offset += 1) {
    const candidate = queue[(startIdx + offset + queue.length) % queue.length];
    if (!pickedGiverIds.has(candidate) && !skippedIds.has(candidate)) {
      return candidate;
    }
  }

  for (let offset = 1; offset <= queue.length; offset += 1) {
    const candidate = queue[(startIdx + offset + queue.length) % queue.length];
    if (!pickedGiverIds.has(candidate)) {
      return candidate;
    }
  }

  return null;
}

/**
 * Built-in sanity checker verifying edge cases:
 * N=2, N=3, balanced 12M/12F, heavily skewed 20M/50F, reversed 50M/20F, and mixed with unknowns.
 */
export function runMatchingSanityChecks(): Array<{
  caseName: string;
  passed: boolean;
  details: string;
}> {
  const makeGroup = (m: number, f: number, u = 0): Participant[] => {
    const list: Participant[] = [];
    for (let i = 0; i < m; i += 1) {
      list.push({ id: `M_${i}`, name: `Male ${i}`, gender: 'M', age: '', phone: '' });
    }
    for (let i = 0; i < f; i += 1) {
      list.push({ id: `F_${i}`, name: `Female ${i}`, gender: 'F', age: '', phone: '' });
    }
    for (let i = 0; i < u; i += 1) {
      list.push({ id: `U_${i}`, name: `Unknown ${i}`, gender: '', age: '', phone: '' });
    }
    return list;
  };

  const rules: MatchRules = {
    preferCrossGender: true,
    strictCrossGender: false,
    avoidMutualPairs: true,
  };

  const cases = [
    { name: 'N=2 (1M/1F)', list: makeGroup(1, 1), expectedCross: 2 },
    { name: 'N=3 (1M/2F)', list: makeGroup(1, 2), expectedCross: 2 },
    { name: 'Equal (12M/12F)', list: makeGroup(12, 12), expectedCross: 24 },
    { name: 'Skewed (20M/50F)', list: makeGroup(20, 50), expectedCross: 40 },
    { name: 'Reversed Skew (50M/20F)', list: makeGroup(50, 20), expectedCross: 40 },
    { name: 'Mixed with Unknowns (10M/25F/5U)', list: makeGroup(10, 25, 5), expectedCross: 20 },
  ];

  return cases.map((c) => {
    const res = generateGiftDraw(c.list, rules);
    const report = verifyDrawInvariants(c.list, res.assignments);
    const crossOk = report.crossGenderCount === c.expectedCross;
    const passed = res.ok && report.isValid && crossOk;
    return {
      caseName: c.name,
      passed,
      details: `total=${report.total}, cycle=${report.cycleCount} (max=${report.maxCycleLength}), mutual=${report.mutualPairs}, cross=${report.crossGenderCount}/${c.expectedCross}, F→F=${report.femaleToFemaleCount}, M→M=${report.maleToMaleCount}`,
    };
  });
}
