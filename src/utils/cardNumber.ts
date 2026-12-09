import { AppLang, Designation, StaffMember } from '../types/payroll';
import { normalizeSearchDigits } from './search';

export type CardRoleCategory =
  | 'officer'
  | 'incharge'
  | 'supervisor'
  | 'guard'
  | 'other';

export function getCardRoleCategory(designation: Designation): CardRoleCategory {
  const d = designation.trim().toLowerCase();
  if (d === 'অফিসার' || d === 'officer') return 'officer';
  if (
    d === 'ইনচার্জ' ||
    d === 'সিকিউরিটি ইনচার্জ' ||
    d === 'incharge' ||
    d === 'security incharge'
  ) {
    return 'incharge';
  }
  if (d === 'সুপারভাইজার' || d === 'supervisor') return 'supervisor';
  if (d === 'গার্ড' || d === 'guard') return 'guard';
  return 'other';
}

export function normalizeCardNumber(rawCardNo: string): string {
  return normalizeSearchDigits(rawCardNo.trim());
}

export interface CardValidationResult {
  valid: boolean;
  normalized: string;
  error: string | null;
}

export function validateCardNumberForDesignation(
  rawCardNo: string,
  designation: Designation,
  lang: AppLang
): CardValidationResult {
  const isEn = lang === 'en';
  const normalized = normalizeCardNumber(rawCardNo);

  if (!normalized) {
    return {
      valid: false,
      normalized: '',
      error: isEn ? 'Please enter Card No.' : 'অনুগ্রহ করে কার্ড নাম্বার লিখুন।',
    };
  }

  if (!/^\d+$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: isEn
        ? 'Card No. must contain digits only.'
        : 'কার্ড নাম্বার শুধুমাত্র সংখ্যায় লিখুন।',
    };
  }

  const category = getCardRoleCategory(designation);

  if (category === 'officer') {
    if (!/^1\d{2}$/.test(normalized)) {
      return {
        valid: false,
        normalized,
        error: isEn
          ? 'Officer Card No. must be 3 digits starting with 1 (e.g. 101).'
          : 'অফিসারদের কার্ড নাম্বার অবশ্যই ৩ সংখ্যার হতে হবে এবং ১ দিয়ে শুরু হবে (যেমন: ১০১)।',
      };
    }
    return { valid: true, normalized, error: null };
  }

  if (category === 'incharge') {
    if (!/^2\d{2}$/.test(normalized)) {
      return {
        valid: false,
        normalized,
        error: isEn
          ? 'Security Incharge Card No. must be 3 digits starting with 2 (e.g. 201).'
          : 'সিকিউরিটি ইনচার্জদের কার্ড নাম্বার অবশ্যই ৩ সংখ্যার হতে হবে এবং ২ দিয়ে শুরু হবে (যেমন: ২০১)।',
      };
    }
    return { valid: true, normalized, error: null };
  }

  if (category === 'supervisor') {
    if (!/^3\d{2}$/.test(normalized)) {
      return {
        valid: false,
        normalized,
        error: isEn
          ? 'Supervisor Card No. must be 3 digits starting with 3 (e.g. 301).'
          : 'সুপারভাইজারদের কার্ড নাম্বার অবশ্যই ৩ সংখ্যার হতে হবে এবং ৩ দিয়ে শুরু হবে (যেমন: ৩০১)।',
      };
    }
    return { valid: true, normalized, error: null };
  }

  if (category === 'guard') {
    if (normalized.length < 3) {
      return {
        valid: false,
        normalized,
        error: isEn
          ? 'Guard Card No. must be at least 3 digits (e.g. 401 or 4001).'
          : 'গার্ডদের কার্ড নাম্বার কমপক্ষে ৩ সংখ্যার হতে হবে (যেমন: ৪০১ বা ৪০০১)।',
      };
    }
    if (/^[123]/.test(normalized)) {
      return {
        valid: false,
        normalized,
        error: isEn
          ? 'Guard Card No. cannot start with 1, 2, or 3 (start with 4, 5, 6..., e.g. 401).'
          : 'গার্ডদের কার্ড নাম্বার ১, ২ অথবা ৩ দিয়ে শুরু হতে পারবে না (৪, ৫, ৬... দিয়ে শুরু করুন)।',
      };
    }
    if (/^0/.test(normalized)) {
      return {
        valid: false,
        normalized,
        error: isEn
          ? 'Guard Card No. should start with 4, 5, 6... (e.g. 401).'
          : 'গার্ডদের কার্ড নাম্বার ৪, ৫, ৬... দিয়ে শুরু করুন (যেমন: ৪০১)।',
      };
    }
    return { valid: true, normalized, error: null };
  }

  if (!/^\d{3}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: isEn
        ? 'Card No. must be exactly 3 digits.'
        : 'কার্ড নাম্বার অবশ্যই ৩ সংখ্যার হতে হবে।',
    };
  }

  return { valid: true, normalized, error: null };
}

export function getCardPlaceholderForDesignation(
  designation: Designation,
  lang: AppLang
): string {
  const isEn = lang === 'en';
  switch (getCardRoleCategory(designation)) {
    case 'officer':
      return isEn ? 'e.g. 101 (3 digits)' : 'যেমন: ১০১ (৩ সংখ্যা)';
    case 'incharge':
      return isEn ? 'e.g. 201 (3 digits)' : 'যেমন: ২০১ (৩ সংখ্যা)';
    case 'supervisor':
      return isEn ? 'e.g. 301 (3 digits)' : 'যেমন: ৩০১ (৩ সংখ্যা)';
    case 'guard':
      return isEn ? 'e.g. 401 or 4001' : 'যেমন: ৪০১ বা ৪০০১';
    default:
      return isEn ? '3 digits (e.g. 401)' : '৩ সংখ্যা (যেমন: ৪০১)';
  }
}

export function getCardRuleHintForDesignation(
  designation: Designation,
  lang: AppLang
): string {
  const isEn = lang === 'en';
  switch (getCardRoleCategory(designation)) {
    case 'officer':
      return isEn
        ? '3 digits starting with 1 (100–199)'
        : '৩ সংখ্যা ও ১ দিয়ে শুরু (যেমন: ১০১)';
    case 'incharge':
      return isEn
        ? '3 digits starting with 2 (200–299)'
        : '৩ সংখ্যা ও ২ দিয়ে শুরু (যেমন: ২০১)';
    case 'supervisor':
      return isEn
        ? '3 digits starting with 3 (300–399)'
        : '৩ সংখ্যা ও ৩ দিয়ে শুরু (যেমন: ৩০১)';
    case 'guard':
      return isEn
        ? '3+ digits, starting with 4, 5, 6... (not 1, 2, 3)'
        : '৩ বা ততোধিক সংখ্যা, ৪/৫/৬... দিয়ে শুরু (১/২/৩ নয়)';
    default:
      return isEn ? 'Must be 3 digits' : '৩ সংখ্যার হতে হবে';
  }
}

export function resolveNonConflictingCardNo(
  preferredCardNo: string,
  designation: Designation,
  existingStaff: StaffMember[]
): string {
  const used = new Set(
    existingStaff.map((s) => normalizeCardNumber(s.cardNo).toLowerCase())
  );
  const normPreferred = normalizeCardNumber(preferredCardNo);
  if (normPreferred && !used.has(normPreferred.toLowerCase())) {
    return normPreferred;
  }

  const category = getCardRoleCategory(designation);
  const start =
    category === 'officer'
      ? 101
      : category === 'incharge'
      ? 201
      : category === 'supervisor'
      ? 301
      : 401;
  const max =
    category === 'officer'
      ? 199
      : category === 'incharge'
      ? 299
      : category === 'supervisor'
      ? 399
      : 99999;

  for (let n = start; n <= max; n++) {
    const candidate = String(n);
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  return normPreferred || String(start);
}

export function getNextSerialCardNoForDesignation(
  designation: Designation,
  existingStaff: StaffMember[]
): string {
  const category = getCardRoleCategory(designation);
  const used = new Set(
    existingStaff.map((s) => normalizeCardNumber(s.cardNo).toLowerCase())
  );

  const baseStart =
    category === 'officer'
      ? 101
      : category === 'incharge'
      ? 201
      : category === 'supervisor'
      ? 301
      : 401;

  const rangeMin =
    category === 'officer'
      ? 100
      : category === 'incharge'
      ? 200
      : category === 'supervisor'
      ? 300
      : category === 'guard'
      ? 400
      : 100;

  const rangeMax =
    category === 'officer'
      ? 199
      : category === 'incharge'
      ? 299
      : category === 'supervisor'
      ? 399
      : category === 'guard'
      ? 999999
      : 999;

  const normalizedTargetDesignation = designation.trim().toLowerCase();
  let maxCardInRole: number | null = null;

  for (const member of existingStaff) {
    const memberCat = getCardRoleCategory(member.designation);
    const sameRole =
      category === 'other'
        ? memberCat === 'other' &&
          member.designation.trim().toLowerCase() === normalizedTargetDesignation
        : memberCat === category;

    if (!sameRole) continue;

    const norm = normalizeCardNumber(member.cardNo);
    if (!/^\d+$/.test(norm)) continue;
    if (!validateCardNumberForDesignation(norm, designation, 'en').valid) {
      continue;
    }

    const num = parseInt(norm, 10);
    if (maxCardInRole === null || num > maxCardInRole) {
      maxCardInRole = num;
    }
  }

  if (maxCardInRole !== null) {
    for (let n = maxCardInRole + 1; n <= rangeMax; n++) {
      const candidate = String(n);
      if (
        !used.has(candidate) &&
        validateCardNumberForDesignation(candidate, designation, 'en').valid
      ) {
        return candidate;
      }
    }
  }

  for (let n = baseStart; n <= rangeMax; n++) {
    const candidate = String(n);
    if (
      !used.has(candidate) &&
      validateCardNumberForDesignation(candidate, designation, 'en').valid
    ) {
      return candidate;
    }
  }

  for (let n = rangeMin; n < baseStart; n++) {
    const candidate = String(n);
    if (
      !used.has(candidate) &&
      validateCardNumberForDesignation(candidate, designation, 'en').valid
    ) {
      return candidate;
    }
  }

  return String(baseStart);
}

