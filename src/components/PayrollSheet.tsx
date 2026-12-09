import { useMemo, useState } from 'react';
import {
  ActiveView,
  AppLang,
  CompanySettings,
  Designation,
  MonthlySalaryData,
  PayrollRowCalculated,
  StaffMember,
  WorkLogsStore,
  WorkPeriod,
  calculatePayrollRow,
  calculateSalaryFromDuty,
  compareCardSeniority,
  formatAmount,
  formatAmountOrEmpty,
  getCurrentMonthKey,
  shiftMonthKey,
} from '../types/payroll';
import {
  formatMonthYearByLang,
  formatSerialNumber,
  getActiveSignatures,
  getDesignationLabel,
  getFilterDesignations,
  getLocalizedCompanySettings,
  getLocalizedSampleText,
  getSignatureGridClass,
  localizeDigits,
} from '../utils/i18n';
import {
  WORK_PERIOD_OPTIONS,
  computePeriodDutySplitForStaff,
  formatDateDisplay,
  getTodayDateKey,
  getWeekRange,
  shiftDateKey,
} from '../utils/period';
import { filterListWithSerialSearch, matchesSearchField } from '../utils/search';
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';

interface PayrollSheetProps {
  staff: StaffMember[];
  monthKey: string;
  onChangeMonth: (monthKey: string) => void;
  monthlyEntries: Record<string, MonthlySalaryData>;
  hasPrevMonthData: boolean;
  onCopyFromPrevMonth: () => void;
  onUpdateEntry: (staffId: string, patch: Partial<MonthlySalaryData>) => void;
  onResetMonthVariables: () => void;
  onNavigate: (view: ActiveView) => void;
  companySettings: CompanySettings;
  workLogs?: WorkLogsStore;
  period?: WorkPeriod;
  onChangePeriod?: (period: WorkPeriod) => void;
  selectedDate?: string;
  onChangeSelectedDate?: (dateKey: string) => void;
  lang?: AppLang;
}

export default function PayrollSheet({
  staff,
  monthKey,
  onChangeMonth,
  monthlyEntries,
  hasPrevMonthData,
  onCopyFromPrevMonth,
  onUpdateEntry,
  onResetMonthVariables,
  onNavigate,
  companySettings,
  workLogs,
  period: controlledPeriod,
  onChangePeriod,
  selectedDate: controlledSelectedDate,
  onChangeSelectedDate,
  lang = 'bn',
}: PayrollSheetProps) {
  const isEn = lang === 'en';
  const displaySettings = useMemo(
    () => getLocalizedCompanySettings(companySettings, lang),
    [companySettings, lang]
  );

  const activeSignatures = useMemo(
    () => getActiveSignatures(companySettings, lang),
    [companySettings, lang]
  );

  const signatureGridClass = getSignatureGridClass(activeSignatures.length);

  const [internalPeriod, setInternalPeriod] = useState<WorkPeriod>('daily');
  const [internalSelectedDate, setInternalSelectedDate] = useState<string>(() =>
    getTodayDateKey()
  );

  const activePeriod = controlledPeriod ?? internalPeriod;
  const setActivePeriod = (nextPeriod: WorkPeriod) => {
    if (onChangePeriod) {
      onChangePeriod(nextPeriod);
    } else {
      setInternalPeriod(nextPeriod);
    }
  };

  const selectedDate = controlledSelectedDate ?? internalSelectedDate;
  const setSelectedDate = (updater: string | ((prev: string) => string)) => {
    const today = getTodayDateKey();
    const rawNext =
      typeof updater === 'function' ? updater(selectedDate) : updater;
    const nextDate = rawNext > today ? today : rawNext;
    if (onChangeSelectedDate) {
      onChangeSelectedDate(nextDate);
    } else {
      setInternalSelectedDate(nextDate);
    }
  };

  const [designationFilter, setDesignationFilter] = useState<'all' | Designation>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBySeniority, setSortBySeniority] = useState(true);
  const [confirmResetMonth, setConfirmResetMonth] = useState(false);
  const [confirmCopyPrev, setConfirmCopyPrev] = useState(false);

  const weekRange = useMemo(() => getWeekRange(selectedDate), [selectedDate]);

  const activePeriodLabel =
    activePeriod === 'daily'
      ? isEn
        ? 'Daily'
        : 'দৈনিক'
      : activePeriod === 'weekly'
      ? isEn
        ? 'Weekly'
        : 'সাপ্তাহিক'
      : isEn
      ? 'Monthly'
      : 'মাসিক';

  const activePeriodDisplay =
    activePeriod === 'daily'
      ? formatDateDisplay(selectedDate, lang)
      : activePeriod === 'weekly'
      ? `${formatDateDisplay(weekRange.weekStart, lang)} — ${formatDateDisplay(
          weekRange.weekEnd,
          lang
        )}`
      : formatMonthYearByLang(monthKey, lang);

  const isMonthlyEditable = activePeriod === 'monthly';

  const calculatedRows: PayrollRowCalculated[] = useMemo(() => {
    const rows = staff.map((member) => {
      if (activePeriod === 'monthly') {
        const entry = monthlyEntries[member.id];
        if (entry && member.defaultBasicSalary > 0) {
          const dutySplit = computePeriodDutySplitForStaff(
            workLogs,
            'monthly',
            selectedDate,
            monthKey,
            member.id
          );
          if (
            dutySplit.mainDuty > 0 &&
            entry.basicSalary > member.defaultBasicSalary
          ) {
            return calculatePayrollRow(member, {
              ...entry,
              basicSalary: member.defaultBasicSalary,
            });
          }
        }
        return calculatePayrollRow(member, entry);
      }

      const dutySplit = computePeriodDutySplitForStaff(
        workLogs,
        activePeriod,
        selectedDate,
        monthKey,
        member.id
      );
      const salary = calculateSalaryFromDuty(
        member.defaultBasicSalary,
        dutySplit
      );

      return calculatePayrollRow(member, {
        basicSalary: salary.basicSalary,
        overtime: salary.overtime,
        allowance: 0,
        replacementDuty: salary.replacementDuty,
        bonus: 0,
        replacementDeduction: salary.replacementDeduction,
        otherDeduction: 0,
        remarks: dutySplit.remarks,
        signatureText: '',
      });
    });

    if (sortBySeniority) {
      return [...rows].sort((a, b) => compareCardSeniority(a.cardNo, b.cardNo));
    }
    return rows;
  }, [
    staff,
    activePeriod,
    monthlyEntries,
    workLogs,
    selectedDate,
    monthKey,
    sortBySeniority,
  ]);

  const filteredRows = useMemo(() => {
    const byDesignation =
      designationFilter === 'all'
        ? calculatedRows
        : calculatedRows.filter((row) => row.designation === designationFilter);

    return filterListWithSerialSearch(
      byDesignation,
      searchQuery,
      (row, q) =>
        matchesSearchField(row.cardNo, q) ||
        matchesSearchField(row.name, q) ||
        matchesSearchField(getLocalizedSampleText(row.name, lang), q) ||
        matchesSearchField(row.designation, q) ||
        matchesSearchField(getDesignationLabel(row.designation, lang), q) ||
        matchesSearchField(row.phone, q) ||
        matchesSearchField(row.nidNumber, q) ||
        matchesSearchField(row.remarks, q) ||
        matchesSearchField(getLocalizedSampleText(row.remarks, lang), q),
      (row) => [row.cardNo, row.nidNumber]
    );
  }, [calculatedRows, designationFilter, searchQuery, lang]);

  const totals = useMemo(() => {
    return filteredRows.reduce(
      (acc, row) => {
        acc.basicSalary += row.basicSalary;
        acc.overtime += row.overtime;
        acc.allowance += row.allowance;
        acc.replacementDuty += row.replacementDuty;
        acc.bonus += row.bonus;
        acc.replacementDeduction += row.replacementDeduction;
        acc.otherDeduction += row.otherDeduction;
        acc.grossTotal += row.grossTotal;
        acc.totalDeduction += row.totalDeduction;
        acc.netSalary += row.netSalary;
        return acc;
      },
      {
        basicSalary: 0,
        overtime: 0,
        allowance: 0,
        replacementDuty: 0,
        bonus: 0,
        replacementDeduction: 0,
        otherDeduction: 0,
        grossTotal: 0,
        totalDeduction: 0,
        netSalary: 0,
      }
    );
  }, [filteredRows]);

  const filterDesignations = useMemo(
    () => getFilterDesignations(staff),
    [staff]
  );

  const roleCounts = useMemo(() => {
    const counts: Record<string, number> = {
      অফিসার: 0,
      ইনচার্জ: 0,
      সুপারভাইজার: 0,
      গার্ড: 0,
    };
    staff.forEach((s) => {
      counts[s.designation] = (counts[s.designation] || 0) + 1;
    });
    return counts;
  }, [staff]);

  const handleNumericChange = (
    staffId: string,
    field: keyof Omit<MonthlySalaryData, 'remarks' | 'signatureText'>,
    rawValue: string
  ) => {
    if (rawValue === '') {
      onUpdateEntry(staffId, { [field]: 0 });
      return;
    }
    const parsed = Number(rawValue);
    if (!Number.isNaN(parsed) && parsed >= 0) {
      onUpdateEntry(staffId, { [field]: parsed });
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Workspace Header */}
      <div className="no-print flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[clamp(1.05rem,4.4vw,1.65rem)] font-bold text-slate-900 tracking-tight leading-tight whitespace-nowrap">
            {displaySettings.companyName}
          </h1>
          <p className="text-sm sm:text-base font-semibold text-slate-600 mt-1 leading-snug whitespace-nowrap">
            {isEn
              ? `Salary Calculation Register (${activePeriodLabel})`
              : `বেতন হিসাব রেজিস্টার (${activePeriodLabel})`}
          </p>
        </div>
      </div>

      {/* Single-Line Period Selector + Date/Week/Month Navigator (Matches Work Summary) */}
      <div className="no-print space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <div
            role="tablist"
            aria-label={isEn ? 'Salary Sheet Period' : 'হিসাবের সময়কাল'}
            className="inline-flex items-center gap-0.5 sm:gap-1 p-1 bg-slate-100 border border-slate-200 rounded-md shrink-0"
          >
            {WORK_PERIOD_OPTIONS.map((opt) => {
              const isActive = activePeriod === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => {
                    if (opt.id === 'weekly') {
                      const today = getTodayDateKey();
                      if (selectedDate > today) {
                        setSelectedDate(today);
                      }
                    }
                    setActivePeriod(opt.id);
                    setConfirmCopyPrev(false);
                    setConfirmResetMonth(false);
                  }}
                  className={`px-2.5 sm:px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${
                    isActive
                      ? 'bg-slate-900 text-white font-semibold shadow-xs'
                      : 'text-slate-700 hover:text-slate-900 hover:bg-white/70'
                  }`}
                >
                  {isEn ? opt.en : opt.bn}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center bg-white border border-slate-200 rounded-md overflow-hidden text-xs sm:text-sm">
              <button
                type="button"
                onClick={() => {
                  if (activePeriod === 'daily') {
                    const nextDate = shiftDateKey(selectedDate, -1);
                    setSelectedDate(nextDate);
                    const nextM = nextDate.slice(0, 7);
                    if (nextM <= getCurrentMonthKey()) onChangeMonth(nextM);
                  } else if (activePeriod === 'weekly') {
                    const nextDate = shiftDateKey(selectedDate, -1);
                    setSelectedDate(nextDate);
                    const nextM = nextDate.slice(0, 7);
                    if (nextM <= getCurrentMonthKey()) onChangeMonth(nextM);
                  } else {
                    onChangeMonth(shiftMonthKey(monthKey, -1));
                  }
                }}
                aria-label={isEn ? 'Previous' : 'পূর্ববর্তী'}
                className="px-2.5 py-1.5 text-slate-700 hover:bg-slate-100 border-r border-slate-200 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>

              {activePeriod === 'daily' ? (
                <label className="relative inline-flex items-center px-3 py-1.5 font-numeric font-medium text-slate-900 hover:bg-slate-50 cursor-pointer whitespace-nowrap">
                  <span>{activePeriodDisplay}</span>
                  <input
                    type="date"
                    aria-label={isEn ? 'Select Date' : 'তারিখ নির্বাচন'}
                    value={selectedDate}
                    max={getTodayDateKey()}
                    onChange={(e) => {
                      if (e.target.value) {
                        const today = getTodayDateKey();
                        const clamped =
                          e.target.value > today ? today : e.target.value;
                        setSelectedDate(clamped);
                        const nextM = clamped.slice(0, 7);
                        const curM = getCurrentMonthKey();
                        onChangeMonth(nextM > curM ? curM : nextM);
                      }
                    }}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                </label>
              ) : activePeriod === 'monthly' ? (
                <label className="relative inline-flex items-center px-3 py-1.5 font-numeric font-medium text-slate-900 hover:bg-slate-50 cursor-pointer whitespace-nowrap">
                  <span>{activePeriodDisplay}</span>
                  <input
                    type="month"
                    aria-label={
                      isEn ? 'Select month and year' : 'মাস ও বছর নির্বাচন করুন'
                    }
                    value={monthKey}
                    max={getCurrentMonthKey()}
                    onChange={(e) => {
                      if (e.target.value) {
                        const curM = getCurrentMonthKey();
                        onChangeMonth(
                          e.target.value > curM ? curM : e.target.value
                        );
                      }
                    }}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                </label>
              ) : (
                <label className="relative inline-flex items-center px-3 py-1.5 font-numeric font-medium text-slate-900 hover:bg-slate-50 cursor-pointer whitespace-nowrap">
                  <span>{activePeriodDisplay}</span>
                  <input
                    type="date"
                    aria-label={
                      isEn ? 'Select 7-day end date' : 'সপ্তাহের শেষ তারিখ নির্বাচন করুন'
                    }
                    value={selectedDate}
                    max={getTodayDateKey()}
                    onChange={(e) => {
                      if (e.target.value) {
                        const today = getTodayDateKey();
                        const clamped =
                          e.target.value > today ? today : e.target.value;
                        setSelectedDate(clamped);
                        const nextM = clamped.slice(0, 7);
                        const curM = getCurrentMonthKey();
                        onChangeMonth(nextM > curM ? curM : nextM);
                      }
                    }}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                </label>
              )}

              <button
                type="button"
                disabled={
                  (activePeriod === 'monthly' &&
                    monthKey >= getCurrentMonthKey()) ||
                  ((activePeriod === 'daily' || activePeriod === 'weekly') &&
                    selectedDate >= getTodayDateKey())
                }
                onClick={() => {
                  if (activePeriod === 'daily' || activePeriod === 'weekly') {
                    const today = getTodayDateKey();
                    const rawNext = shiftDateKey(selectedDate, 1);
                    const nextDate = rawNext > today ? today : rawNext;
                    setSelectedDate(nextDate);
                    const nextM = nextDate.slice(0, 7);
                    if (nextM <= getCurrentMonthKey()) onChangeMonth(nextM);
                  } else {
                    const currentMonthKey = getCurrentMonthKey();
                    const next = shiftMonthKey(monthKey, 1);
                    onChangeMonth(next > currentMonthKey ? currentMonthKey : next);
                  }
                }}
                aria-label={isEn ? 'Next' : 'পরবর্তী'}
                className={`px-2.5 py-1.5 border-l border-slate-200 transition-colors ${
                  (activePeriod === 'monthly' &&
                    monthKey >= getCurrentMonthKey()) ||
                  ((activePeriod === 'daily' || activePeriod === 'weekly') &&
                    selectedDate >= getTodayDateKey())
                    ? 'text-slate-300 bg-slate-50/50 cursor-not-allowed'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 4-Column Flat KPI Strip */}
      <div className="no-print grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="px-3.5 py-2 sm:px-4 sm:py-2.5">
          <div className="text-[11px] leading-tight font-medium text-slate-500">
            {isEn ? 'Total Manpower (Members)' : 'মোট জনবল (সদস্য)'}
          </div>
          <div className="mt-0.5 text-lg sm:text-xl leading-tight font-bold text-slate-900 font-numeric">
            {localizeDigits(filteredRows.length, lang)}{' '}
            {isEn ? 'Staff' : 'জন'}
          </div>
          <div className="mt-0.5 text-[11px] leading-tight text-slate-500 flex flex-wrap items-center gap-1.5">
            <span>
              {isEn ? 'Officer' : 'অফিসার'}{' '}
              {localizeDigits(roleCounts['অফিসার'] || 0, lang)}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {isEn ? 'Incharge' : 'ইনচার্জ'}{' '}
              {localizeDigits(
                (roleCounts['ইনচার্জ'] || 0) +
                  (roleCounts['সিকিউরিটি ইনচার্জ'] || 0),
                lang
              )}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {isEn ? 'Supervisor' : 'সুপারভাইজার'}{' '}
              {localizeDigits(roleCounts['সুপারভাইজার'] || 0, lang)}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {isEn ? 'Guard' : 'গার্ড'}{' '}
              {localizeDigits(roleCounts['গার্ড'] || 0, lang)}
            </span>
          </div>
        </div>

        <div className="px-3.5 py-2 sm:px-4 sm:py-2.5">
          <div className="text-[11px] leading-tight font-medium text-slate-500">
            {isEn
              ? `Total Earnings (${activePeriodLabel})`
              : `মোট উপার্জন (${activePeriodLabel})`}
          </div>
          <div className="mt-0.5 text-lg sm:text-xl leading-tight font-bold text-emerald-700 font-numeric">
            ৳ {formatAmount(totals.grossTotal, lang)}
          </div>
          <div className="mt-0.5 text-[11px] leading-tight text-slate-500 font-numeric">
            {isEn ? 'Basic' : 'বেসিক'} ৳ {formatAmount(totals.basicSalary, lang)}{' '}
            · {isEn ? 'Overtime' : 'ওভারটাইম'} ৳{' '}
            {formatAmount(totals.overtime, lang)}
          </div>
        </div>

        <div className="px-3.5 py-2 sm:px-4 sm:py-2.5">
          <div className="text-[11px] leading-tight font-medium text-slate-500">
            {isEn
              ? `Total Deduction (${activePeriodLabel})`
              : `মোট কর্তন (${activePeriodLabel})`}
          </div>
          <div className="mt-0.5 text-lg sm:text-xl leading-tight font-bold text-red-700 font-numeric">
            ৳ {formatAmount(totals.totalDeduction, lang)}
          </div>
          <div className="mt-0.5 text-[11px] leading-tight text-slate-500 font-numeric">
            {isEn ? 'Replacement' : 'বদলি'} ৳{' '}
            {formatAmount(totals.replacementDeduction, lang)} ·{' '}
            {isEn ? 'Other' : 'অন্যান্য'} ৳{' '}
            {formatAmount(totals.otherDeduction, lang)}
          </div>
        </div>

        <div className="px-3.5 py-2 sm:px-4 sm:py-2.5 bg-slate-600 text-white rounded-b-lg sm:rounded-b-none sm:rounded-r-lg">
          <div className="text-[11px] leading-tight font-medium text-slate-100">
            {isEn
              ? `Net Payable Salary (${activePeriodLabel})`
              : `নিট প্রদেয় বেতন (${activePeriodLabel})`}
          </div>
          <div className="mt-0.5 text-lg sm:text-xl leading-tight font-bold font-numeric">
            ৳ {formatAmount(totals.netSalary, lang)}
          </div>
          <div className="mt-0.5 text-[11px] leading-tight text-slate-100">
            {activePeriodDisplay}
          </div>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="no-print flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 bg-white border border-slate-200 rounded-lg p-3">
        {/* Designation Filter Tabs */}
        <div
          role="group"
          aria-label={isEn ? 'Filter by designation' : 'পদবী অনুযায়ী ফিল্টার'}
          className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md w-fit"
        >
          <button
            type="button"
            onClick={() => setDesignationFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              designationFilter === 'all'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {isEn ? 'All' : 'সকল'} ({localizeDigits(staff.length, lang)})
          </button>
          {filterDesignations.map((role) => (
            <button
              key={role}
              type="button"
              onClick={() => setDesignationFilter(role)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                designationFilter === role
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {getDesignationLabel(role, lang)} (
              {localizeDigits(roleCounts[role] || 0, lang)})
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Seniority Sort Button + Search Bar directly on its right */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setSortBySeniority((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-medium border rounded-md transition-colors whitespace-nowrap shrink-0 bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
            >
              <ArrowUpDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>
                {sortBySeniority
                  ? isEn
                    ? 'Card No. Seniority Order'
                    : 'কার্ড নং সিনিয়রিটি ক্রম'
                  : isEn
                  ? 'Entry Order'
                  : 'এন্ট্রি ক্রম'}
              </span>
            </button>

            <div className="relative flex-1 min-w-0 sm:flex-none sm:w-64">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isEn
                    ? 'Card No., Name or SL (1,4,5)...'
                    : 'কার্ড নং, নাম বা ক্র/নং (১,৪,৫)...'
                }
                aria-label={isEn ? 'Search salary sheet' : 'বেতন শীট অনুসন্ধান'}
                className="w-full pl-8 sm:pl-9 pr-7 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={isEn ? 'Clear search' : 'সার্চ মুছুন'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {isMonthlyEditable &&
            hasPrevMonthData &&
            (confirmCopyPrev ? (
              <div className="flex items-center gap-1.5 bg-slate-100 border border-slate-300 rounded-md px-2.5 py-1.5 text-xs">
                <span className="text-slate-800 font-medium whitespace-nowrap">
                  {isEn
                    ? 'Copy previous month figures?'
                    : 'আগের মাসের হিসাব কপি করবেন?'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onCopyFromPrevMonth();
                    setConfirmCopyPrev(false);
                  }}
                  className="px-2 py-1 bg-slate-900 text-white rounded font-medium hover:bg-slate-800 whitespace-nowrap"
                >
                  {isEn ? 'Yes' : 'হ্যাঁ'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmCopyPrev(false)}
                  className="px-2 py-1 bg-white text-slate-700 border border-slate-200 rounded font-medium hover:bg-slate-50 whitespace-nowrap"
                >
                  {isEn ? 'No' : 'না'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (Object.keys(monthlyEntries).length === 0) {
                    onCopyFromPrevMonth();
                  } else {
                    setConfirmCopyPrev(true);
                  }
                }}
                title={
                  isEn
                    ? 'Copy salary and allowance entries from the previous month'
                    : 'পূর্ববর্তী মাসের বেতন ও ভাতার হিসাব এই মাসে নিয়ে আসুন'
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:text-slate-900 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isEn ? 'Copy Prev Month' : 'আগের মাস থেকে কপি'}</span>
              </button>
            ))}

          {isMonthlyEditable &&
            (confirmResetMonth ? (
              <div className="flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-md px-2.5 py-1.5 text-xs">
                <span className="text-red-800 font-medium whitespace-nowrap">
                  {isEn
                    ? 'Reset overtime/deductions to 0?'
                    : 'এই মাসের ওভারটাইম/কর্তন ০ করবেন?'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onResetMonthVariables();
                    setConfirmResetMonth(false);
                  }}
                  className="px-2 py-1 bg-red-700 text-white rounded font-medium hover:bg-red-800 whitespace-nowrap"
                >
                  {isEn ? 'Yes' : 'হ্যাঁ'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetMonth(false)}
                  className="px-2 py-1 bg-white text-slate-700 border border-slate-200 rounded font-medium hover:bg-slate-50 whitespace-nowrap"
                >
                  {isEn ? 'No' : 'না'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmResetMonth(true)}
                title={
                  isEn
                    ? 'Reset variable fields for this month to zero'
                    : 'এই মাসের পরিবর্তনশীল ঘরগুলো শূন্য করুন'
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:text-slate-900 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isEn ? 'Reset Month' : 'মাস রিসেট'}</span>
              </button>
            ))}
        </div>
      </div>

      {/* Formula Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 px-1">
        <div>
          <span className="font-semibold text-slate-800">
            {isEn ? 'Formula:' : 'হিসাব সূত্র:'}
          </span>{' '}
          <span>
            {isMonthlyEditable
              ? isEn
                ? `Total Salary = (Basic + Overtime + Replacement Duty + Bonus + ${displaySettings.col7Label}) − (Replacement Deduction + Other Deduction)`
                : `মোট বেতন = (মূল বেতন + ওভারটাইম + বদলি ডিউটি + বোনাস + ${displaySettings.col7Label}) − (বদলি কর্তন + অন্যান্য কর্তন)`
              : isEn
              ? `${activePeriodLabel} salary is calculated live from Work Summary duty logs (Hourly Basic = Basic ÷ 26 ÷ 8, Overtime = 2×)`
              : `${activePeriodLabel} বেতন হিসাব "কর্ম বিবরণী" এর ডিউটি থেকে স্বয়ংক্রিয়ভাবে নির্ধারিত হয় (ঘণ্টা হার = মূল বেতন ÷ ২৬ ÷ ৮)`}
          </span>
        </div>
        <div className="text-slate-500">
          {isMonthlyEditable
            ? isEn
              ? 'Press Tab to move quickly between cells'
              : 'ট্যাব (Tab) চেপে দ্রুত পরবর্তী ঘরে যান'
            : activePeriodDisplay}
        </div>
      </div>

      {/* Payroll Table Container */}
      <div className="print-only-container bg-white border border-slate-200 rounded-lg overflow-hidden print:border-none print:rounded-none">
        {/* Print-only Company Letterhead */}
        <div className="hidden print:block text-center border-b-2 border-slate-900 pb-3 mb-4">
          <h2 className="text-xl font-bold text-slate-950">
            {displaySettings.companyName}
          </h2>
          <p className="text-xs text-slate-700 mt-0.5">
            {displaySettings.companyAddress} · {isEn ? 'Phone:' : 'ফোন:'}{' '}
            {localizeDigits(displaySettings.companyPhone, lang)}
          </p>
          <div className="mt-2 inline-block border-y border-slate-800 px-6 py-1">
            <span className="text-sm font-bold text-slate-950">
              {`${displaySettings.sheetTitle} (${activePeriodLabel}) — ${activePeriodDisplay}`}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-700">
            <span>
              {isEn ? 'Order:' : 'বিন্যাস:'}{' '}
              {sortBySeniority
                ? isEn
                  ? 'Card No. Seniority Order'
                  : 'কার্ড নং সিনিয়রিটি ক্রম'
                : isEn
                ? 'Entry Order'
                : 'এন্ট্রি ক্রম'}
              {designationFilter !== 'all'
                ? ` · ${isEn ? 'Designation:' : 'পদবী:'} ${getDesignationLabel(
                    designationFilter,
                    lang
                  )}`
                : ''}
              {searchQuery.trim()
                ? ` · ${isEn ? 'Search:' : 'অনুসন্ধান:'} "${searchQuery.trim()}"`
                : ''}
            </span>
            <span>
              {isEn ? 'Total Staff:' : 'মোট সদস্য:'}{' '}
              <strong className="font-numeric">
                {localizeDigits(filteredRows.length, lang)}
              </strong>{' '}
              {isEn ? '' : 'জন '}·{' '}
              {isEn ? 'Total Payable:' : 'সর্বমোট প্রদেয়:'}{' '}
              <strong className="font-numeric">
                ৳ {formatAmount(totals.netSalary, lang)}
              </strong>
            </span>
          </div>
        </div>

        {filteredRows.length === 0 ? (
          <div className="py-16 px-6 text-center space-y-3">
            <p className="text-base font-semibold text-slate-900">
              {staff.length === 0
                ? isEn
                  ? 'No guards or supervisors added yet'
                  : 'এখনো কোনো গার্ড বা সুপারভাইজার যোগ করা হয়নি'
                : isEn
                ? 'No matching members found for this filter'
                : 'ফিল্টারের সাথে মিলে এমন কোনো সদস্য পাওয়া যায়নি'}
            </p>
            <p className="text-sm text-slate-500">
              {staff.length === 0
                ? isEn
                  ? 'Add a new member to start calculating salaries.'
                  : 'নতুন সদস্য এন্ট্রি করে এক লাইনে বেতন হিসাব শুরু করুন।'
                : isEn
                ? 'Try changing the search or designation filter.'
                : 'অনুসন্ধান বা পদবী ফিল্টার পরিবর্তন করে আবার চেষ্টা করুন।'}
            </p>
            <div className="pt-2">
              {staff.length === 0 ? (
                <button
                  type="button"
                  onClick={() => onNavigate('new-member')}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {isEn ? 'Add First Member' : 'প্রথম সদস্য এন্ট্রি করুন'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setDesignationFilter('all');
                    setSearchQuery('');
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200"
                >
                  {isEn ? 'Clear Filters' : 'ফিল্টার পরিষ্কার করুন'}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="print-table w-full border-collapse text-left text-xs sm:text-[13px] leading-tight print:text-[11px]">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-200 text-xs text-slate-700 print:text-slate-950 font-semibold">
                  <th className="py-2 px-2 border-r border-slate-200 print:border print:border-slate-700 text-center w-12 whitespace-nowrap">
                    {isEn ? 'SL' : 'ক্র/নং'}
                  </th>
                  <th className="py-2 px-2.5 border-r border-slate-200 print:border print:border-slate-700 w-20 whitespace-nowrap">
                    {isEn ? 'Card No.' : 'কার্ড নং'}
                  </th>
                  <th className="py-2 px-2.5 border-r border-slate-200 print:border print:border-slate-700 min-w-[125px] whitespace-nowrap">
                    {isEn ? 'Designation' : 'পদবী'}
                  </th>
                  <th className="py-2 px-2.5 border-r border-slate-200 print:border print:border-slate-700 min-w-[145px] whitespace-nowrap">
                    {isEn ? 'Name' : 'নাম'}
                  </th>
                  <th className="py-2 px-2 border-r border-slate-200 print:border print:border-slate-700 text-right min-w-[92px] whitespace-nowrap">
                    {isEn ? 'Basic Salary' : 'মূল বেতন'}
                  </th>
                  <th className="py-2 px-2 border-r border-slate-200 print:border print:border-slate-700 text-right min-w-[84px] whitespace-nowrap text-emerald-800 print:text-slate-950">
                    {isEn ? 'Overtime (+)' : 'ওভারটাইম (+)'}
                  </th>
                  <th className="py-2 px-2 border-r border-slate-200 print:border print:border-slate-700 text-right min-w-[84px] whitespace-nowrap text-emerald-800 print:text-slate-950">
                    {isEn ? 'Rep. Duty (+)' : 'বদলি ডিউটি (+)'}
                  </th>
                  <th className="py-2 px-2 border-r border-slate-200 print:border print:border-slate-700 text-right min-w-[78px] whitespace-nowrap text-emerald-800 print:text-slate-950">
                    {isEn ? 'Bonus (+)' : 'বোনাস (+)'}
                  </th>
                  <th className="py-2 px-2 border-r border-slate-200 print:border print:border-slate-700 text-right min-w-[78px] whitespace-nowrap text-emerald-800 print:text-slate-950">
                    {displaySettings.col7Label} (+)
                  </th>
                  <th className="py-2 px-2 border-r border-slate-200 print:border print:border-slate-700 text-right min-w-[84px] whitespace-nowrap text-red-800 print:text-slate-950">
                    {isEn ? 'Rep. Ded. (−)' : 'বদলি কর্তন (−)'}
                  </th>
                  <th className="py-2 px-2 border-r border-slate-200 print:border print:border-slate-700 text-right min-w-[86px] whitespace-nowrap text-red-800 print:text-slate-950">
                    {isEn ? 'Other Ded. (−)' : 'অন্যান্য কর্তন (−)'}
                  </th>
                  <th className="py-2 px-2.5 border-r border-slate-200 print:border print:border-slate-700 text-right min-w-[104px] whitespace-nowrap bg-slate-200/70 text-slate-900">
                    {isEn ? 'Net Salary' : 'মোট বেতন'}
                  </th>
                  <th className="py-2 px-2 border-r border-slate-200 print:border print:border-slate-700 text-center min-w-[82px] whitespace-nowrap">
                    {isEn ? 'Signature' : 'স্বাক্ষর'}
                  </th>
                  <th className="py-2 px-2.5 print:border print:border-slate-700 min-w-[135px] whitespace-nowrap">
                    {isEn ? 'Remarks' : 'মন্তব্য'}
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200">
                {filteredRows.map((row, idx) => (
                  <tr
                    key={row.id}
                    className="hover:bg-slate-50/90 focus-within:bg-blue-50/40 transition-colors"
                  >
                    {/* ক্র/নং */}
                    <td
                      className={`py-1 px-2 border-r border-slate-200 print:border print:border-slate-700 text-center ${
                        isEn ? 'font-numeric' : 'tabular-nums'
                      } text-slate-900 font-semibold`}
                    >
                      {formatSerialNumber(idx + 1, lang)}
                    </td>

                    {/* কার্ড নং */}
                    <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 font-numeric font-semibold text-slate-900 whitespace-nowrap">
                      {localizeDigits(row.cardNo, lang)}
                    </td>

                    {/* পদবী */}
                    <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 text-slate-700 print:text-slate-900 whitespace-nowrap font-medium">
                      {getDesignationLabel(row.designation, lang)}
                    </td>

                    {/* নাম */}
                    <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 text-slate-900 font-medium whitespace-nowrap">
                      {getLocalizedSampleText(row.name, lang)}
                    </td>

                    {/* মূল বেতন */}
                    <td className="py-0.5 px-1 print:py-1 print:px-1.5 border-r border-slate-200 print:border print:border-slate-700 text-right">
                      {isMonthlyEditable ? (
                        <>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            aria-label={`${row.name} ${
                              isEn ? 'Basic Salary' : 'মূল বেতন'
                            }`}
                            value={row.basicSalary || ''}
                            onChange={(e) =>
                              handleNumericChange(
                                row.id,
                                'basicSalary',
                                e.target.value
                              )
                            }
                            className="print:hidden w-full px-1.5 py-0.5 text-right font-numeric text-xs text-slate-900 bg-transparent rounded hover:bg-slate-100/80 focus:bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                          />
                          <span className="hidden print:inline font-numeric">
                            {formatAmountOrEmpty(row.basicSalary, lang)}
                          </span>
                        </>
                      ) : (
                        <span className="inline-block px-1.5 py-0.5 font-numeric text-xs text-slate-900">
                          {formatAmountOrEmpty(row.basicSalary, lang)}
                        </span>
                      )}
                    </td>

                    {/* ওভারটাইম */}
                    <td className="py-0.5 px-1 print:py-1 print:px-1.5 border-r border-slate-200 print:border print:border-slate-700 text-right">
                      {isMonthlyEditable ? (
                        <>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            aria-label={`${row.name} ${
                              isEn ? 'Overtime' : 'ওভারটাইম'
                            }`}
                            value={row.overtime || ''}
                            onChange={(e) =>
                              handleNumericChange(
                                row.id,
                                'overtime',
                                e.target.value
                              )
                            }
                            className="print:hidden w-full px-1.5 py-0.5 text-right font-numeric text-xs text-emerald-800 bg-transparent rounded hover:bg-slate-100/80 focus:bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                          />
                          <span className="hidden print:inline font-numeric">
                            {formatAmountOrEmpty(row.overtime, lang)}
                          </span>
                        </>
                      ) : (
                        <span className="inline-block px-1.5 py-0.5 font-numeric text-xs text-emerald-800 print:text-slate-900">
                          {formatAmountOrEmpty(row.overtime, lang)}
                        </span>
                      )}
                    </td>

                    {/* বদলি ডিউটি */}
                    <td className="py-0.5 px-1 print:py-1 print:px-1.5 border-r border-slate-200 print:border print:border-slate-700 text-right">
                      {isMonthlyEditable ? (
                        <>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            aria-label={`${row.name} ${
                              isEn ? 'Replacement Duty' : 'বদলি ডিউটি'
                            }`}
                            value={row.replacementDuty || ''}
                            onChange={(e) =>
                              handleNumericChange(
                                row.id,
                                'replacementDuty',
                                e.target.value
                              )
                            }
                            className="print:hidden w-full px-1.5 py-0.5 text-right font-numeric text-xs text-emerald-800 bg-transparent rounded hover:bg-slate-100/80 focus:bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                          />
                          <span className="hidden print:inline font-numeric">
                            {formatAmountOrEmpty(row.replacementDuty, lang)}
                          </span>
                        </>
                      ) : (
                        <span className="inline-block px-1.5 py-0.5 font-numeric text-xs text-emerald-800 print:text-slate-900">
                          {formatAmountOrEmpty(row.replacementDuty, lang)}
                        </span>
                      )}
                    </td>

                    {/* বোনাস */}
                    <td className="py-0.5 px-1 print:py-1 print:px-1.5 border-r border-slate-200 print:border print:border-slate-700 text-right">
                      {isMonthlyEditable ? (
                        <>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            aria-label={`${row.name} ${
                              isEn ? 'Bonus' : 'বোনাস'
                            }`}
                            value={row.bonus || ''}
                            onChange={(e) =>
                              handleNumericChange(
                                row.id,
                                'bonus',
                                e.target.value
                              )
                            }
                            className="print:hidden w-full px-1.5 py-0.5 text-right font-numeric text-xs text-emerald-800 bg-transparent rounded hover:bg-slate-100/80 focus:bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                          />
                          <span className="hidden print:inline font-numeric">
                            {formatAmountOrEmpty(row.bonus, lang)}
                          </span>
                        </>
                      ) : (
                        <span className="inline-block px-1.5 py-0.5 font-numeric text-xs text-slate-400">
                          {formatAmountOrEmpty(row.bonus, lang)}
                        </span>
                      )}
                    </td>

                    {/* ভাতা */}
                    <td className="py-0.5 px-1 print:py-1 print:px-1.5 border-r border-slate-200 print:border print:border-slate-700 text-right">
                      {isMonthlyEditable ? (
                        <>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            aria-label={`${row.name} ${displaySettings.col7Label}`}
                            value={row.allowance || ''}
                            onChange={(e) =>
                              handleNumericChange(
                                row.id,
                                'allowance',
                                e.target.value
                              )
                            }
                            className="print:hidden w-full px-1.5 py-0.5 text-right font-numeric text-xs text-emerald-800 bg-transparent rounded hover:bg-slate-100/80 focus:bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                          />
                          <span className="hidden print:inline font-numeric">
                            {formatAmountOrEmpty(row.allowance, lang)}
                          </span>
                        </>
                      ) : (
                        <span className="inline-block px-1.5 py-0.5 font-numeric text-xs text-slate-400">
                          {formatAmountOrEmpty(row.allowance, lang)}
                        </span>
                      )}
                    </td>

                    {/* বদলি কর্তন */}
                    <td className="py-0.5 px-1 print:py-1 print:px-1.5 border-r border-slate-200 print:border print:border-slate-700 text-right">
                      {isMonthlyEditable ? (
                        <>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            aria-label={`${row.name} ${
                              isEn ? 'Replacement Deduction' : 'বদলি কর্তন'
                            }`}
                            value={row.replacementDeduction || ''}
                            onChange={(e) =>
                              handleNumericChange(
                                row.id,
                                'replacementDeduction',
                                e.target.value
                              )
                            }
                            className="print:hidden w-full px-1.5 py-0.5 text-right font-numeric text-xs text-red-700 bg-transparent rounded hover:bg-slate-100/80 focus:bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                          />
                          <span className="hidden print:inline font-numeric">
                            {formatAmountOrEmpty(row.replacementDeduction, lang)}
                          </span>
                        </>
                      ) : (
                        <span className="inline-block px-1.5 py-0.5 font-numeric text-xs text-red-700 print:text-slate-900">
                          {formatAmountOrEmpty(row.replacementDeduction, lang)}
                        </span>
                      )}
                    </td>

                    {/* অন্যান্য কর্তন */}
                    <td className="py-0.5 px-1 print:py-1 print:px-1.5 border-r border-slate-200 print:border print:border-slate-700 text-right">
                      {isMonthlyEditable ? (
                        <>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            aria-label={`${row.name} ${
                              isEn ? 'Other Deduction' : 'অন্যান্য কর্তন'
                            }`}
                            value={row.otherDeduction || ''}
                            onChange={(e) =>
                              handleNumericChange(
                                row.id,
                                'otherDeduction',
                                e.target.value
                              )
                            }
                            className="print:hidden w-full px-1.5 py-0.5 text-right font-numeric text-xs text-red-700 bg-transparent rounded hover:bg-slate-100/80 focus:bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                          />
                          <span className="hidden print:inline font-numeric">
                            {formatAmountOrEmpty(row.otherDeduction, lang)}
                          </span>
                        </>
                      ) : (
                        <span className="inline-block px-1.5 py-0.5 font-numeric text-xs text-slate-400">
                          {formatAmountOrEmpty(row.otherDeduction, lang)}
                        </span>
                      )}
                    </td>

                    {/* মোট বেতন */}
                    <td
                      className={`py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 text-right font-numeric font-bold text-xs sm:text-[13px] print:text-xs whitespace-nowrap bg-slate-50 ${
                        row.netSalary < 0 ? 'text-red-700' : 'text-slate-900'
                      }`}
                    >
                      {formatAmountOrEmpty(row.netSalary, lang)}
                    </td>

                    {/* স্বাক্ষর */}
                    <td className="py-0.5 px-1 print:py-1 print:px-1.5 border-r border-slate-200 print:border print:border-slate-700 text-center">
                      {isMonthlyEditable ? (
                        <>
                          <input
                            type="text"
                            aria-label={`${row.name} ${
                              isEn ? 'Signature' : 'স্বাক্ষর বা নোট'
                            }`}
                            value={row.signatureText ?? ''}
                            placeholder={isEn ? 'Signature' : 'স্বাক্ষর ঘর'}
                            onChange={(e) =>
                              onUpdateEntry(row.id, {
                                signatureText: e.target.value,
                              })
                            }
                            className="print:hidden w-full px-1.5 py-0.5 text-center text-[11px] text-slate-600 placeholder:text-slate-300 bg-transparent rounded hover:bg-slate-100/80 focus:bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                          />
                          <span className="hidden print:inline text-[10px]">
                            {row.signatureText || ''}
                          </span>
                        </>
                      ) : (
                        <span className="text-[10px] text-slate-400"></span>
                      )}
                    </td>

                    {/* মন্তব্য */}
                    <td className="py-0.5 px-1 print:py-1 print:px-1.5 print:border print:border-slate-700">
                      {isMonthlyEditable ? (
                        <>
                          <input
                            type="text"
                            aria-label={`${row.name} ${
                              isEn ? 'Remarks' : 'মন্তব্য'
                            }`}
                            value={getLocalizedSampleText(row.remarks, lang)}
                            placeholder={
                              isEn ? 'Add remarks...' : 'মন্তব্য লিখুন...'
                            }
                            onChange={(e) =>
                              onUpdateEntry(row.id, { remarks: e.target.value })
                            }
                            className="print:hidden w-full px-2 py-0.5 text-xs text-slate-700 placeholder:text-slate-300 bg-transparent rounded hover:bg-slate-100/80 focus:bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                          />
                          <span className="hidden print:inline text-[11px]">
                            {getLocalizedSampleText(row.remarks, lang)}
                          </span>
                        </>
                      ) : (
                        <span className="inline-block px-2 py-0.5 text-xs text-slate-700">
                          {getLocalizedSampleText(row.remarks, lang)}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>

              <tfoot>
                <tr className="bg-slate-900 print:bg-slate-100 text-white print:text-slate-950 font-semibold border-t-2 border-slate-900">
                  <td
                    colSpan={4}
                    className="py-1.5 px-2.5 text-right text-xs print:border print:border-slate-700"
                  >
                    {isEn
                      ? `Total (${filteredRows.length} Staff) :`
                      : `সর্বমোট (${localizeDigits(filteredRows.length, lang)} জন সদস্য) :`}
                  </td>
                  <td className="py-1.5 px-2.5 text-right font-numeric text-xs print:border print:border-slate-700">
                    {formatAmountOrEmpty(totals.basicSalary, lang)}
                  </td>
                  <td className="py-1.5 px-2.5 text-right font-numeric text-xs text-emerald-300 print:text-slate-950 print:border print:border-slate-700">
                    {formatAmountOrEmpty(totals.overtime, lang)}
                  </td>
                  <td className="py-1.5 px-2.5 text-right font-numeric text-xs text-emerald-300 print:text-slate-950 print:border print:border-slate-700">
                    {formatAmountOrEmpty(totals.replacementDuty, lang)}
                  </td>
                  <td className="py-1.5 px-2.5 text-right font-numeric text-xs text-emerald-300 print:text-slate-950 print:border print:border-slate-700">
                    {formatAmountOrEmpty(totals.bonus, lang)}
                  </td>
                  <td className="py-1.5 px-2.5 text-right font-numeric text-xs text-emerald-300 print:text-slate-950 print:border print:border-slate-700">
                    {formatAmountOrEmpty(totals.allowance, lang)}
                  </td>
                  <td className="py-1.5 px-2.5 text-right font-numeric text-xs text-red-300 print:text-slate-950 print:border print:border-slate-700">
                    {formatAmountOrEmpty(totals.replacementDeduction, lang)}
                  </td>
                  <td className="py-1.5 px-2.5 text-right font-numeric text-xs text-red-300 print:text-slate-950 print:border print:border-slate-700">
                    {formatAmountOrEmpty(totals.otherDeduction, lang)}
                  </td>
                  <td className="py-1.5 px-2.5 text-right font-numeric text-sm font-bold bg-slate-800 print:bg-slate-200 print:border print:border-slate-700">
                    ৳ {formatAmount(totals.netSalary, lang)}
                  </td>
                  <td
                    colSpan={2}
                    className="py-1.5 px-2.5 text-xs text-slate-400 print:text-slate-950 print:border print:border-slate-700"
                  >
                    <span className="print:hidden">
                      {isMonthlyEditable
                        ? isEn
                          ? 'Sorted by Card No. Seniority'
                          : 'কার্ড নং সিনিয়রিটি অনুযায়ী সাজানো'
                        : activePeriodDisplay}
                    </span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {/* Print-Only Signature Footer */}
        {activeSignatures.length > 0 && (
          <div
            className={`hidden print:grid print-signature-block mt-10 pt-4 ${signatureGridClass} gap-8 text-center text-xs text-slate-800`}
          >
            {activeSignatures.map((sig) => (
              <div key={sig.key}>
                <div className="border-t border-slate-700 pt-1.5 mx-4 font-semibold">
                  {sig.label}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
