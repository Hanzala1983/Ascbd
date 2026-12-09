const BENGALI_TO_ASCII_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

export function normalizeSearchDigits(value: string): string {
  return value.replace(/[০-৯]/g, (ch) => BENGALI_TO_ASCII_DIGITS[ch] ?? ch);
}

/**
 * Matches a text/ID field against a search query, supporting both English and
 * Bengali digits as well as optional spaces/hyphens inside ID or phone numbers.
 */
export function matchesSearchField(
  value: string | undefined,
  rawQuery: string
): boolean {
  if (!value) return false;
  const qLower = rawQuery.trim().toLowerCase();
  if (!qLower) return true;

  const valLower = value.toLowerCase();
  if (valLower.includes(qLower)) return true;

  const valNorm = normalizeSearchDigits(valLower);
  const qNorm = normalizeSearchDigits(qLower);
  if (valNorm.includes(qNorm)) return true;

  const qCompact = qNorm.replace(/[\s-]+/g, '');
  if (qCompact.length >= 3) {
    const valCompact = valNorm.replace(/[\s-]+/g, '');
    if (valCompact.includes(qCompact)) return true;
  }

  return false;
}

/**
 * Parses a search query to check whether the user is querying 1-based serial numbers
 * (e.g., "১,৪,৫,৭", "1, 4, 5, 7", "১,৪,", "৪", "4").
 * Returns a Set of requested 1-based serial numbers, or null to fall back to normal text search.
 */
export function parseSerialNumberQuery(
  rawQuery: string,
  listLength: number,
  hasExactIdMatch = false
): Set<number> | null {
  const trimmed = rawQuery.trim();
  if (!trimmed) return null;

  const normalized = normalizeSearchDigits(trimmed).replace(/[،、，]+/g, ',');

  const hasSeparator = normalized.includes(',') || /\s+/.test(normalized);
  const tokens = normalized
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length === 0) return null;

  if (hasSeparator) {
    if (!tokens.every((t) => /^[1-9]\d*$/.test(t))) {
      return null;
    }
    const serials = new Set<number>();
    tokens.forEach((t) => {
      const n = Number.parseInt(t, 10);
      if (n >= 1) serials.add(n);
    });
    return serials.size > 0 ? serials : null;
  }

  const single = tokens[0];
  if (!/^[1-9]\d*$/.test(single)) {
    return null;
  }

  const num = Number.parseInt(single, 10);

  if (hasExactIdMatch || num > listLength) {
    return null;
  }

  return new Set([num]);
}

export interface IndexedSearchMatch<T> {
  item: T;
  serialNo: number;
}

function splitMultiSearchTokens(
  rawQuery: string,
  exactIdSet: Set<string>
): string[] | null {
  const unifiedCommas = rawQuery.trim().replace(/[،、，;।]+/g, ',');
  if (!unifiedCommas) return null;

  if (unifiedCommas.includes(',')) {
    const commaParts = unifiedCommas
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);

    if (commaParts.length === 0) return null;

    const expanded: string[] = [];
    for (const part of commaParts) {
      const spaceTokens = part.split(/\s+/).filter(Boolean);
      if (
        spaceTokens.length > 1 &&
        spaceTokens.every((t) => {
          const norm = normalizeIdentifier(t);
          return /^\d+$/.test(norm) || exactIdSet.has(norm);
        })
      ) {
        expanded.push(...spaceTokens);
      } else {
        expanded.push(part);
      }
    }
    return expanded;
  }

  const spaceTokens = unifiedCommas.split(/\s+/).filter(Boolean);
  if (
    spaceTokens.length > 1 &&
    spaceTokens.every((t) => {
      const norm = normalizeIdentifier(t);
      return /^\d+$/.test(norm) || exactIdSet.has(norm);
    })
  ) {
    return spaceTokens;
  }

  return null;
}

export function filterIndexedListWithSerialSearch<T>(
  items: T[],
  rawQuery: string,
  textMatcher: (item: T, normalizedLowerQuery: string) => boolean,
  getExactIds?: (item: T) => string | Array<string | undefined>
): IndexedSearchMatch<T>[] {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return items.map((item, idx) => ({ item, serialNo: idx + 1 }));
  }

  const exactIndexMap = new Map<string, number[]>();
  const primaryCards: Array<string | undefined> = [];
  if (getExactIds) {
    items.forEach((item, idx) => {
      const raw = getExactIds(item);
      const candidates = Array.isArray(raw) ? raw : [raw];
      primaryCards[idx] = candidates[0];
      for (const id of candidates) {
        const idNorm = normalizeIdentifier(id);
        if (!idNorm) continue;
        const list = exactIndexMap.get(idNorm);
        if (list) {
          list.push(idx);
        } else {
          exactIndexMap.set(idNorm, [idx]);
        }
      }
    });
  }

  const exactIdSet = new Set(exactIndexMap.keys());
  const multiTokens = splitMultiSearchTokens(trimmed, exactIdSet);

  const matchSingleToken = (token: string, matchedIndices: Set<number>) => {
    const tokenTrimmed = token.trim();
    if (!tokenTrimmed) return;

    const tokenNorm = normalizeIdentifier(tokenTrimmed);
    const exactMatches = tokenNorm ? exactIndexMap.get(tokenNorm) : undefined;
    if (exactMatches && exactMatches.length > 0) {
      exactMatches.forEach((idx) => matchedIndices.add(idx));
      return;
    }

    const asciiDigits = normalizeSearchDigits(tokenTrimmed);
    if (/^[1-9]\d*$/.test(asciiDigits)) {
      const serialNum = Number.parseInt(asciiDigits, 10);
      if (serialNum >= 1 && serialNum <= items.length) {
        matchedIndices.add(serialNum - 1);
        return;
      }

      // Avoid false hits against phone/NID substrings for short out-of-range
      // serial numbers (e.g. searching "8" or "12" when list length is smaller).
      if (asciiDigits.length <= 2 && getExactIds) {
        items.forEach((_, idx) => {
          if (matchesSearchField(primaryCards[idx], asciiDigits)) {
            matchedIndices.add(idx);
          }
        });
        return;
      }
    }

    const tokenLower = tokenTrimmed.toLowerCase();
    items.forEach((item, idx) => {
      if (textMatcher(item, tokenLower)) {
        matchedIndices.add(idx);
      }
    });
  };

  const matchedIndices = new Set<number>();
  if (multiTokens && multiTokens.length > 0) {
    for (const token of multiTokens) {
      matchSingleToken(token, matchedIndices);
    }
  } else {
    matchSingleToken(trimmed, matchedIndices);
  }

  const results: IndexedSearchMatch<T>[] = [];
  items.forEach((item, idx) => {
    if (matchedIndices.has(idx)) {
      results.push({ item, serialNo: idx + 1 });
    }
  });
  return results;
}

export function filterListWithSerialSearch<T>(
  items: T[],
  rawQuery: string,
  textMatcher: (item: T, normalizedLowerQuery: string) => boolean,
  getExactIds?: (item: T) => string | Array<string | undefined>
): T[] {
  return filterIndexedListWithSerialSearch(
    items,
    rawQuery,
    textMatcher,
    getExactIds
  ).map((entry) => entry.item);
}

export function normalizeIdentifier(value: string | undefined): string {
  if (!value) return '';
  return normalizeSearchDigits(value.trim().toLowerCase()).replace(/[\s-]+/g, '');
}

export function findMemberByNidOrPhone<
  T extends { nidNumber?: string; phone?: string }
>(members: T[], phoneInput: string, nidInput: string): T | null {
  const normPhone = normalizeIdentifier(phoneInput);
  const normNid = normalizeIdentifier(nidInput);
  if (!normPhone && !normNid) return null;

  return (
    members.find((m) => {
      const mPhone = normalizeIdentifier(m.phone);
      const mNid = normalizeIdentifier(m.nidNumber);
      const phoneMatch =
        normPhone.length > 0 && mPhone.length > 0 && mPhone === normPhone;
      const nidMatch =
        normNid.length > 0 && mNid.length > 0 && mNid === normNid;
      return phoneMatch || nidMatch;
    }) ?? null
  );
}
