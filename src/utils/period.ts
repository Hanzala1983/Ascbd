import {
  AppLang,
  MonthlyDutySalaryBreakdown,
  WorkLogsStore,
  WorkPeriod,
  computeMonthlyDutySplitForStaff,
} from '../types/payroll';
import { localizeDigits } from './i18n';

export const WORK_PERIOD_OPTIONS: { id: WorkPeriod; bn: string; en: string }[] = [
  { id: 'daily', bn: 'দৈনিক', en: 'Daily' },
  { id: 'weekly', bn: 'সাপ্তাহিক', en: 'Weekly' },
  { id: 'monthly', bn: 'মাসিক', en: 'Monthly' },
];

export function formatDateDisplay(dateStr?: string, lang: AppLang = 'en'): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  const formatted =
    parts.length !== 3 ? dateStr : `${parts[2]}-${parts[1]}-${parts[0]}`;
  return localizeDigits(formatted, lang);
}

export function formatShortDateDisplay(
  dateStr?: string,
  lang: AppLang = 'en'
): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  const formatted = parts.length !== 3 ? dateStr : `${parts[2]}-${parts[1]}`;
  return localizeDigits(formatted, lang);
}

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftDateKey(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const next = new Date(y, m - 1, d + deltaDays);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(next.getDate()).padStart(2, '0')}`;
}

export function parseDateKeyLocal(dateStr: string): Date | null {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

export function calculateInclusiveDays(
  startDate: string,
  endDate: string
): number {
  if (!startDate || !endDate) return 0;
  const start = parseDateKeyLocal(startDate);
  const end = parseDateKeyLocal(endDate);
  if (!start || !end) return 0;
  const diffDays = Math.round((end.getTime() - start.getTime()) / 86_400_000);
  if (diffDays < 0) return 0;
  return diffDays + 1;
}

export function getWeekRange(dateStr: string): {
  weekStart: string;
  weekEnd: string;
  dates: string[];
} {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) {
    return { weekStart: dateStr, weekEnd: dateStr, dates: [dateStr] };
  }
  // Rolling 7-day window ending on dateStr (dateStr - 6 days ... dateStr)
  const dates: string[] = [];
  for (let i = -6; i <= 0; i++) {
    dates.push(shiftDateKey(dateStr, i));
  }
  return {
    weekStart: dates[0],
    weekEnd: dates[6],
    dates,
  };
}

export function getMonthDatesUpToToday(monthKey: string): string[] {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  if (Number.isNaN(year) || Number.isNaN(month)) return [];

  const daysInMonth = new Date(year, month, 0).getDate();
  const todayKey = getTodayDateKey();
  const todayMonthKey = todayKey.slice(0, 7);
  if (monthKey > todayMonthKey) return [];

  const lastDay =
    monthKey === todayMonthKey
      ? Math.min(daysInMonth, parseInt(todayKey.slice(8, 10), 10) || daysInMonth)
      : daysInMonth;

  const dates: string[] = [];
  for (let day = 1; day <= lastDay; day++) {
    dates.push(
      `${yearStr}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    );
  }
  return dates;
}

export function computeDailyDutySplitForStaff(
  workLogs: WorkLogsStore | undefined,
  dateKey: string,
  staffId: string
): MonthlyDutySalaryBreakdown {
  const entry = workLogs?.daily[dateKey]?.[staffId];
  if (!entry) {
    return {
      mainDuty: 0,
      overtime: 0,
      replacementEarnDuty: 0,
      replacementDeductDuty: 0,
      remarks: '',
    };
  }
  const mainDuty = entry.mainDuty || 0;
  const overtime = entry.overtime || 0;
  const repPlus = entry.replacementDuty || 0;
  const repMinus = entry.replacementDeductionDuty || 0;
  return {
    mainDuty,
    overtime,
    replacementEarnDuty: mainDuty > 0 || overtime > 0 ? repPlus : 0,
    replacementDeductDuty:
      repMinus + (mainDuty <= 0 && overtime <= 0 ? repPlus : 0),
    remarks: entry.remarks || '',
  };
}

export function computeWeeklyDutySplitForStaff(
  workLogs: WorkLogsStore | undefined,
  weekStart: string,
  weekDates: string[],
  staffId: string
): MonthlyDutySalaryBreakdown {
  if (!workLogs) {
    return {
      mainDuty: 0,
      overtime: 0,
      replacementEarnDuty: 0,
      replacementDeductDuty: 0,
      remarks: '',
    };
  }

  const override = workLogs.weekly[weekStart]?.[staffId];
  if (override) {
    const mainDuty = override.mainDuty || 0;
    const overtime = override.overtime || 0;
    const repPlus = override.replacementDuty || 0;
    const repMinus = override.replacementDeductionDuty || 0;
    return {
      mainDuty,
      overtime,
      replacementEarnDuty: mainDuty > 0 || overtime > 0 ? repPlus : 0,
      replacementDeductDuty:
        repMinus + (mainDuty <= 0 && overtime <= 0 ? repPlus : 0),
      remarks: override.remarks || '',
    };
  }

  let mainDuty = 0;
  let overtime = 0;
  let replacementEarnDuty = 0;
  let replacementDeductDuty = 0;
  let remarks = '';

  for (const d of weekDates) {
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

export function computePeriodDutySplitForStaff(
  workLogs: WorkLogsStore | undefined,
  period: WorkPeriod,
  selectedDate: string,
  monthKey: string,
  staffId: string
): MonthlyDutySalaryBreakdown {
  if (period === 'daily') {
    return computeDailyDutySplitForStaff(workLogs, selectedDate, staffId);
  }
  if (period === 'weekly') {
    const range = getWeekRange(selectedDate);
    return computeWeeklyDutySplitForStaff(
      workLogs,
      range.weekStart,
      range.dates,
      staffId
    );
  }
  if (!workLogs) {
    return {
      mainDuty: 0,
      overtime: 0,
      replacementEarnDuty: 0,
      replacementDeductDuty: 0,
      remarks: '',
    };
  }
  return computeMonthlyDutySplitForStaff(workLogs, monthKey, staffId);
}
