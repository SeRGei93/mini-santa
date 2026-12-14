import crypto from 'node:crypto';

export interface ExclusionPair {
  giverId: number;
  receiverId: number;
}

export interface DrawAssignment {
  giverId: number;
  receiverId: number;
}

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Computes a valid random Secret Santa derangement respecting directed exclusions.
 * Uses randomized candidate ordering + Minimum Remaining Values (MRV) backtracking.
 * Returns null if no valid assignment exists.
 */
export function computeDraw(
  participantIds: number[],
  exclusions: ExclusionPair[]
): DrawAssignment[] | null {
  const uniqueIds = Array.from(new Set(participantIds));
  if (uniqueIds.length < 3) {
    return null;
  }

  const forbidden = new Map<number, Set<number>>();
  for (const id of uniqueIds) {
    forbidden.set(id, new Set([id]));
  }
  for (const ex of exclusions) {
    forbidden.get(ex.giverId)?.add(ex.receiverId);
  }

  const allowedCandidates = new Map<number, number[]>();
  for (const giver of uniqueIds) {
    const blocked = forbidden.get(giver)!;
    const candidates = uniqueIds.filter((r) => !blocked.has(r));
    if (candidates.length === 0) {
      return null;
    }
    allowedCandidates.set(giver, shuffleInPlace(candidates));
  }

  const usedReceivers = new Set<number>();
  const result = new Map<number, number>();
  const unassigned = new Set<number>(uniqueIds);

  let steps = 0;
  const maxSteps = 200_000;

  function backtrack(): boolean {
    if (unassigned.size === 0) {
      return true;
    }
    if (steps > maxSteps) {
      return false;
    }
    steps += 1;

    // Pick unassigned giver with fewest currently available receivers (MRV heuristic)
    let chosenGiver: number | null = null;
    let chosenOptions: number[] = [];

    for (const giver of unassigned) {
      const options = allowedCandidates.get(giver)!.filter((r) => !usedReceivers.has(r));
      if (options.length === 0) {
        return false;
      }
      if (chosenGiver === null || options.length < chosenOptions.length) {
        chosenGiver = giver;
        chosenOptions = options;
        if (options.length === 1) break;
      }
    }

    if (chosenGiver === null) return false;

    unassigned.delete(chosenGiver);
    for (const receiver of chosenOptions) {
      usedReceivers.add(receiver);
      result.set(chosenGiver, receiver);

      if (backtrack()) {
        return true;
      }

      result.delete(chosenGiver);
      usedReceivers.delete(receiver);
    }
    unassigned.add(chosenGiver);
    return false;
  }

  if (!backtrack()) {
    return null;
  }

  return uniqueIds.map((giverId) => ({
    giverId,
    receiverId: result.get(giverId)!,
  }));
}
