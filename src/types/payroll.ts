export type Designation = string;

export const DESIGNATIONS: Designation[] = [
  'গার্ড',
  'সুপারভাইজার',
  'ইনচার্জ',
  'অফিসার',
];

export type DutyRoleOption = 'গার্ড' | 'সুপারভাইজার' | 'ইনচার্জ' | 'অফিসার';

export type ActiveView =
  | 'sheet'
  | 'duty-entry'
  | 'work-summary'
  | 'new-member'
  | 'pdf'
  | 'leave'
  | 'former';

export type AppLang = 'bn' | 'en';

export type WorkPeriod = 'daily' | 'weekly' | 'monthly';

export interface WorkDutyEntry {
  mainDuty: number;
  overtime: number;
  replacementDuty: number;
  replacementDeductionDuty?: number;
  remarks: string;
}

export interface WorkLogsStore {
  daily: Record<string, Record<string, WorkDutyEntry>>;
  weekly: Record<string, Record<string, WorkDutyEntry>>;
  monthly: Record<string, Record<string, WorkDutyEntry>>;
}

export type LeaveRecordType = 'leave' | 'absent';

export interface LeaveRecord {
  id: string;
  staffId: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD (empty string when ongoing/not filled)
  recordType?: LeaveRecordType;
}

export type DepartureReason =
  | 'resignation'
  | 'discharge'
  | 'dismissal'
  | 'absconding';

export const DEPARTURE_REASON_OPTIONS: {
  value: DepartureReason;
  bn: string;
  en: string;
}[] = [
  { value: 'resignation', bn: 'পদত্যাগ', en: 'Resignation' },
  { value: 'discharge', bn: 'অব্যাহতি', en: 'Discharge' },
  { value: 'dismissal', bn: 'বরখাস্ত', en: 'Dismissal' },
  { value: 'absconding', bn: 'পলায়ন', en: 'Absconding' },
];

export function normalizeDepartureReason(raw?: string | null): DepartureReason {
  switch (raw) {
    case 'resignation':
    case 'resigned':
      return 'resignation';
    case 'discharge':
    case 'other':
      return 'discharge';
    case 'dismissal':
      return 'dismissal';
    case 'absconding':
    case 'absconded':
      return 'absconding';
    default:
      return 'resignation';
  }
}

export function getDepartureReasonLabel(
  raw: string | undefined | null,
  lang: AppLang
): string {
  const normalized = normalizeDepartureReason(raw);
  const option = DEPARTURE_REASON_OPTIONS.find((opt) => opt.value === normalized);
  if (!option) return lang === 'en' ? 'Resignation' : 'পদত্যাগ';
  return lang === 'en' ? option.en : option.bn;
}

export type PdfSortMode = 'card_numeric' | 'designation_then_card';

export interface StaffMember {
  id: string;
  cardNo: string;
  designation: Designation;
  name: string;
  defaultBasicSalary: number;
  accountNumber?: string;
  phone?: string;
  nidNumber?: string;
  joiningDate?: string;
  otherNote?: string;
  mainDuty?: number;
  workOvertime?: number;
  workReplacementDuty?: number;
  workRemarks?: string;
}

export interface FormerStaffMember extends StaffMember {
  archivedDate: string; // YYYY-MM-DD
  departureReason?: DepartureReason;
}

export interface MonthlySalaryData {
  basicSalary: number;
  overtime: number;
  allowance: number; // ৭. ভাতা (হাজিরা / টিএ-ডিএ)
  replacementDuty: number; // ৮. বদলি ডিউটি
  bonus: number; // ৯. বোনাস
  replacementDeduction: number; // ১০. বদলি কর্তন
  otherDeduction: number; // ১১. অন্যান্য কর্তন
  remarks: string; // ১৪. মন্তব্য
  signatureText?: string; // ১৩. স্বাক্ষর (ঐচ্ছিক নোট বা স্বাক্ষরের ঘর)
}

export interface PayrollRowCalculated extends StaffMember, MonthlySalaryData {
  grossTotal: number;
  totalDeduction: number;
  netSalary: number; // ১২. মোট বেতন
}

export interface SignatureOption {
  id: string;
  label: string;
  enabled: boolean;
}

export interface CompanySettings {
  companyName: string;
  companyAddress: string;
  companyPhone: string;
  sheetTitle: string;
  col7Label: string;
  preparedByLabel: string;
  supervisorLabel?: string;
  verifiedByLabel: string;
  approvedByLabel: string;
  showPreparedBy?: boolean;
  showSupervisor?: boolean;
  showIncharge?: boolean;
  showManagingDirector?: boolean;
  signatureOptions?: SignatureOption[];
}

export type MonthlyEntriesMap = Record<string, Record<string, MonthlySalaryData>>;

const DESIGNATION_RANK: Record<string, number> = {
  'অফিসার': 1,
  'ইনচার্জ': 2,
  'সিকিউরিটি ইনচার্জ': 2,
  'সুপারভাইজার': 3,
  'গার্ড': 4,
};

/**
 * Extracts the primary numeric portion of a Card No. so seniority sorting
 * treats "001", "1", "002", "10", "105", "SC-04" in natural ascending order.
 */
export function extractCardNumericValue(cardNo: string): number | null {
  const trimmed = cardNo.trim();
  const match = trimmed.match(/\d+/);
  if (!match) return null;
  return parseInt(match[0], 10);
}

export function compareCardSeniority(aCardNo: string, bCardNo: string): number {
  const numA = extractCardNumericValue(aCardNo);
  const numB = extractCardNumericValue(bCardNo);

  if (numA !== null && numB !== null && numA !== numB) {
    return numA - numB;
  }
  return aCardNo.trim().localeCompare(bCardNo.trim(), undefined, {
    numeric: true,
    sensitivity: 'base',
  });
}

export function compareRowsByMode(
  a: StaffMember,
  b: StaffMember,
  mode: PdfSortMode
): number {
  if (mode === 'designation_then_card') {
    const rankDiff =
      (DESIGNATION_RANK[a.designation] ?? 99) -
      (DESIGNATION_RANK[b.designation] ?? 99);
    if (rankDiff !== 0) return rankDiff;
  }
  return compareCardSeniority(a.cardNo, b.cardNo);
}

export function calculatePayrollRow(
  member: StaffMember,
  entry?: Partial<MonthlySalaryData>
): PayrollRowCalculated {
  const basicSalary = Number(entry?.basicSalary ?? member.defaultBasicSalary) || 0;
  const overtime = Number(entry?.overtime ?? 0) || 0;
  const allowance = Number(entry?.allowance ?? 0) || 0;
  const replacementDuty = Number(entry?.replacementDuty ?? 0) || 0;
  const bonus = Number(entry?.bonus ?? 0) || 0;
  const replacementDeduction = Number(entry?.replacementDeduction ?? 0) || 0;
  const otherDeduction = Number(entry?.otherDeduction ?? 0) || 0;
  const remarks = entry?.remarks ?? '';
  const signatureText = entry?.signatureText ?? '';

  const grossTotal =
    basicSalary + overtime + allowance + replacementDuty + bonus;
  const totalDeduction = replacementDeduction + otherDeduction;
  const netSalary = grossTotal - totalDeduction;

  return {
    ...member,
    basicSalary,
    overtime,
    allowance,
    replacementDuty,
    bonus,
    replacementDeduction,
    otherDeduction,
    remarks,
    signatureText,
    grossTotal,
    totalDeduction,
    netSalary,
  };
}

const BENGALI_AMOUNT_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function formatAmount(amount: number, lang: AppLang = 'en'): string {
  const rounded = Math.round(amount * 100) / 100;
  const formatted = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 2,
  }).format(rounded);
  if (lang === 'bn') {
    return formatted.replace(/\d/g, (d) => BENGALI_AMOUNT_DIGITS[Number(d)] ?? d);
  }
  return formatted;
}

export function formatAmountOrEmpty(
  amount: number,
  lang: AppLang = 'en'
): string {
  if (Math.abs(amount) < 0.005) return '';
  return formatAmount(amount, lang);
}

export function getCurrentMonthKey(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function formatBengaliMonthYear(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const monthIndex = parseInt(monthStr, 10) - 1;
  const bengaliMonths = [
    'জানুয়ারি',
    'ফেব্রুয়ারি',
    'মার্চ',
    'এপ্রিল',
    'মে',
    'জুন',
    'জুলাই',
    'আগস্ট',
    'সেপ্টেম্বর',
    'অক্টোবর',
    'নভেম্বর',
    'ডিসেম্বর',
  ];
  const bengaliDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  const bnYear = yearStr.replace(/\d/g, (d) => bengaliDigits[Number(d)] ?? d);
  const monthName = bengaliMonths[monthIndex] ?? monthStr;
  return `${monthName} ${bnYear}`;
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  if (Number.isNaN(year) || Number.isNaN(month)) return monthKey;

  const date = new Date(year, month - 1 + deltaMonths, 1);
  const nextYear = date.getFullYear();
  const nextMonth = String(date.getMonth() + 1).padStart(2, '0');
  return `${nextYear}-${nextMonth}`;
}

export function getWeekStartForDateKey(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const start = new Date(y, m - 1, d - 6);
  return `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(
    start.getDate()
  ).padStart(2, '0')}`;
}

export interface MonthlyDutySalaryBreakdown {
  mainDuty: number;
  overtime: number;
  replacementEarnDuty: number;
  replacementDeductDuty: number;
  remarks: string;
}

export function computeMonthlyDutySplitForStaff(
  workLogs: WorkLogsStore,
  monthKey: string,
  staffId: string
): MonthlyDutySalaryBreakdown {
  const monthlyOverride = workLogs.monthly[monthKey]?.[staffId];
  if (monthlyOverride) {
    const mainDuty = monthlyOverride.mainDuty || 0;
    const overtime = monthlyOverride.overtime || 0;
    const repPlus = monthlyOverride.replacementDuty || 0;
    const repMinus = monthlyOverride.replacementDeductionDuty || 0;
    return {
      mainDuty,
      overtime,
      replacementEarnDuty: mainDuty > 0 || overtime > 0 ? repPlus : 0,
      replacementDeductDuty:
        repMinus + (mainDuty <= 0 && overtime <= 0 ? repPlus : 0),
      remarks: monthlyOverride.remarks || '',
    };
  }

  const monthPrefix = `${monthKey}-`;
  let mainDuty = 0;
  let overtime = 0;
  let replacementEarnDuty = 0;
  let replacementDeductDuty = 0;
  let remarks = '';

  const coveredDates = new Set<string>();
  for (const [weekStart, map] of Object.entries(workLogs.weekly)) {
    const entry = map?.[staffId];
    if (!entry) continue;
    const [y, mo, d] = weekStart.split('-').map(Number);
    if (!y || !mo || !d) continue;
    const datesInWeek: string[] = [];
    for (let i = 0; i < 7; i++) {
      const dt = new Date(y, mo - 1, d + i);
      datesInWeek.push(
        `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
          dt.getDate()
        ).padStart(2, '0')}`
      );
    }
    const weekEnd = datesInWeek[6];
    if (!weekEnd.startsWith(monthPrefix)) continue;

    const m = entry.mainDuty || 0;
    const ot = entry.overtime || 0;
    const repPlus = entry.replacementDuty || 0;
    const repMinus = entry.replacementDeductionDuty || 0;
    mainDuty += m;
    overtime += ot;
    if (m > 0 || ot > 0) {
      replacementEarnDuty += repPlus;
    } else {
      replacementDeductDuty += repPlus;
    }
    replacementDeductDuty += repMinus;
    if (entry.remarks?.trim()) {
      remarks = entry.remarks.trim();
    }
    datesInWeek.forEach((dk) => coveredDates.add(dk));
  }

  const matchingDates = Object.keys(workLogs.daily)
    .filter((d) => d.startsWith(monthPrefix) && !coveredDates.has(d))
    .sort();

  for (const d of matchingDates) {
    const entry = workLogs.daily[d]?.[staffId];
    if (entry) {
      const m = entry.mainDuty || 0;
      const ot = entry.overtime || 0;
      const repPlus = entry.replacementDuty || 0;
      const repMinus = entry.replacementDeductionDuty || 0;
      mainDuty += m;
      overtime += ot;
      if (m > 0 || ot > 0) {
        replacementEarnDuty += repPlus;
      } else {
        replacementDeductDuty += repPlus;
      }
      replacementDeductDuty += repMinus;
      if (entry.remarks?.trim()) {
        remarks = entry.remarks.trim();
      }
    }
  }

  return {
    mainDuty,
    overtime,
    replacementEarnDuty,
    replacementDeductDuty,
    remarks,
  };
}

export function computeMonthlyDutyTotalsForStaff(
  workLogs: WorkLogsStore,
  monthKey: string,
  staffId: string
): WorkDutyEntry {
  const split = computeMonthlyDutySplitForStaff(workLogs, monthKey, staffId);
  return {
    mainDuty: split.mainDuty,
    overtime: split.overtime,
    replacementDuty: split.replacementEarnDuty,
    replacementDeductionDuty: split.replacementDeductDuty,
    remarks: split.remarks,
  };
}

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

export function calculateSalaryFromDuty(
  defaultBasicSalary: number,
  duty:
    | Pick<
        WorkDutyEntry,
        'mainDuty' | 'overtime' | 'replacementDuty' | 'replacementDeductionDuty'
      >
    | MonthlyDutySalaryBreakdown
): {
  basicSalary: number;
  replacementDuty: number;
  overtime: number;
  replacementDeduction: number;
} {
  const maxBasic = Math.max(0, Number(defaultBasicSalary) || 0);
  const hourlyBasic = maxBasic / 26 / 8;
  const mainHours = Number(duty.mainDuty) || 0;
  const otHours = Number(duty.overtime) || 0;

  let repEarnHours = 0;
  let repDeductHours = 0;
  if ('replacementEarnDuty' in duty) {
    repEarnHours = Number(duty.replacementEarnDuty) || 0;
    repDeductHours = Number(duty.replacementDeductDuty) || 0;
  } else {
    const repPlus = Number(duty.replacementDuty) || 0;
    const repMinus = Number(duty.replacementDeductionDuty) || 0;
    if (mainHours > 0 || otHours > 0) repEarnHours = repPlus;
    else repDeductHours = repPlus;
    repDeductHours += repMinus;
  }

  return {
    basicSalary: Math.min(roundCurrency(mainHours * hourlyBasic), maxBasic),
    replacementDuty: roundCurrency(repEarnHours * hourlyBasic),
    overtime: roundCurrency(otHours * hourlyBasic * 2),
    replacementDeduction: roundCurrency(repDeductHours * hourlyBasic),
  };
}
