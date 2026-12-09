import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActiveView,
  AppLang,
  CompanySettings,
  Designation,
  MonthlySalaryData,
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
  getLocalizedSignatureLabel,
  getSignatureGridClass,
  localizeDigits,
  resolveSignatureOptions,
} from '../utils/i18n';
import {
  WORK_PERIOD_OPTIONS,
  computePeriodDutySplitForStaff,
  formatDateDisplay,
  getTodayDateKey,
  getWeekRange,
  shiftDateKey,
} from '../utils/period';
import {
  PdfColumnKey,
  PdfVisibleColumns,
  exportPayrollCsv,
  exportPayrollPdfFast,
} from '../utils/pdfExport';
import {
  filterIndexedListWithSerialSearch,
  matchesSearchField,
} from '../utils/search';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileDown,
  LayoutDashboard,
  PenLine,
  Plus,
  Printer,
  Search,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';

const DEFAULT_VISIBLE_COLUMNS: PdfVisibleColumns = {
  sl: true,
  cardNo: true,
  designation: true,
  name: true,
  basicSalary: true,
  overtime: true,
  replacementDuty: true,
  replacementDeduction: true,
  bonus: true,
  allowance: true,
  otherDeduction: true,
  netSalary: true,
  signature: true,
  remarks: true,
};

interface PdfPreviewSheetProps {
  staff: StaffMember[];
  monthKey: string;
  onChangeMonth: (monthKey: string) => void;
  monthlyEntries: Record<string, MonthlySalaryData>;
  companySettings: CompanySettings;
  onUpdateCompanySettings: (patch: Partial<CompanySettings>) => void;
  onNavigate?: (view: ActiveView) => void;
  workLogs?: WorkLogsStore;
  period?: WorkPeriod;
  onChangePeriod?: (period: WorkPeriod) => void;
  selectedDate?: string;
  onChangeSelectedDate?: (dateKey: string) => void;
  lang?: AppLang;
}

export default function PdfPreviewSheet({
  staff,
  monthKey,
  onChangeMonth,
  monthlyEntries,
  companySettings,
  onUpdateCompanySettings,
  workLogs,
  period: controlledPeriod,
  onChangePeriod,
  selectedDate: controlledSelectedDate,
  onChangeSelectedDate,
  lang = 'bn',
}: PdfPreviewSheetProps) {
  const isEn = lang === 'en';
  const displaySettings = useMemo(
    () => getLocalizedCompanySettings(companySettings, lang),
    [companySettings, lang]
  );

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

  const resolvedPeriodTitle = useMemo(() => {
    const baseTitle = displaySettings.sheetTitle.trim();
    if (activePeriod === 'monthly') {
      return `${baseTitle} — ${activePeriodDisplay}`;
    }
    if (baseTitle === 'মাসিক বেতন ও ভাতা হিসাব বিবরণী') {
      const prefix = activePeriod === 'daily' ? 'দৈনিক' : 'সাপ্তাহিক';
      return `${prefix} বেতন ও ভাতা হিসাব বিবরণী — ${activePeriodDisplay}`;
    }
    if (baseTitle === 'Monthly Salary & Allowance Statement') {
      const prefix = activePeriod === 'daily' ? 'Daily' : 'Weekly';
      return `${prefix} Salary & Allowance Statement — ${activePeriodDisplay}`;
    }
    return `${baseTitle} (${activePeriodLabel}) — ${activePeriodDisplay}`;
  }, [
    displaySettings.sheetTitle,
    activePeriod,
    activePeriodLabel,
    activePeriodDisplay,
  ]);

  const exportFileSlug =
    activePeriod === 'daily'
      ? `daily-${selectedDate}`
      : activePeriod === 'weekly'
      ? `weekly-${weekRange.weekStart}_to_${weekRange.weekEnd}`
      : monthKey;

  const [roleFilter, setRoleFilter] = useState<'all' | Designation>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showHeaderSettings, setShowHeaderSettings] = useState(false);
  const [showSignatureSettings, setShowSignatureSettings] = useState(false);
  const [newSignatureLabel, setNewSignatureLabel] = useState('');
  const [columnMenuOpen, setColumnMenuOpen] = useState(false);
  const columnMenuRef = useRef<HTMLDivElement | null>(null);
  const [visibleColumns, setVisibleColumns] = useState<PdfVisibleColumns>(
    DEFAULT_VISIBLE_COLUMNS
  );

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        columnMenuRef.current &&
        !columnMenuRef.current.contains(event.target as Node)
      ) {
        setColumnMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setColumnMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const toggleableColumnOptions = useMemo<
    { key: PdfColumnKey; label: string }[]
  >(
    () => [
      { key: 'sl', label: isEn ? 'SL' : 'ক্র/নং' },
      { key: 'basicSalary', label: isEn ? 'Basic Salary' : 'মূল বেতন' },
      { key: 'overtime', label: isEn ? 'Overtime' : 'ওভারটাইম' },
      { key: 'replacementDuty', label: isEn ? 'Rep. (+)' : 'বদলি (+)' },
      { key: 'replacementDeduction', label: isEn ? 'Rep. (-)' : 'বদলি (-)' },
      { key: 'bonus', label: isEn ? 'Bonus' : 'বোনাস' },
      { key: 'allowance', label: displaySettings.col7Label },
      { key: 'otherDeduction', label: isEn ? 'Deduction' : 'কর্তন' },
      { key: 'netSalary', label: isEn ? 'Net Salary' : 'মোট বেতন' },
      { key: 'signature', label: isEn ? 'Signature' : 'স্বাক্ষর' },
      { key: 'remarks', label: isEn ? 'Remarks' : 'মন্তব্য' },
    ],
    [isEn, displaySettings.col7Label]
  );

  const handleToggleColumn = (key: PdfColumnKey) => {
    setVisibleColumns((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const prefixColCount = (visibleColumns.sl ? 1 : 0) + 3;
  const tailColCount =
    (visibleColumns.signature ? 1 : 0) + (visibleColumns.remarks ? 1 : 0);
  const visibleColumnCount = (
    Object.values(visibleColumns) as boolean[]
  ).filter(Boolean).length;

  const signatureOptions = useMemo(
    () => resolveSignatureOptions(companySettings),
    [companySettings]
  );

  const filterDesignations = useMemo(
    () => getFilterDesignations(staff),
    [staff]
  );

  const activeSignatures = useMemo(
    () => getActiveSignatures(companySettings, lang),
    [companySettings, lang]
  );

  const signatureGridClass = getSignatureGridClass(activeSignatures.length);

  const handleToggleSignature = (id: string, enabled: boolean) => {
    const nextOptions = signatureOptions.map((opt) =>
      opt.id === id ? { ...opt, enabled } : opt
    );
    onUpdateCompanySettings({ signatureOptions: nextOptions });
  };

  const handleDeleteSignature = (id: string) => {
    const nextOptions = signatureOptions.filter((opt) => opt.id !== id);
    onUpdateCompanySettings({ signatureOptions: nextOptions });
  };

  const handleAddSignature = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newSignatureLabel.trim();
    if (!trimmed) return;
    const nextOptions = [
      ...signatureOptions,
      {
        id: `sig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label: trimmed,
        enabled: true,
      },
    ];
    onUpdateCompanySettings({ signatureOptions: nextOptions });
    setNewSignatureLabel('');
  };

  const seniorityIndexedRows = useMemo(() => {
    const rows = staff
      .filter((s) => roleFilter === 'all' || s.designation === roleFilter)
      .sort((a, b) => compareCardSeniority(a.cardNo, b.cardNo))
      .map((member) => {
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

    return filterIndexedListWithSerialSearch(
      rows,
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
  }, [
    staff,
    roleFilter,
    activePeriod,
    monthlyEntries,
    workLogs,
    selectedDate,
    monthKey,
    searchQuery,
    lang,
  ]);

  const senioritySortedRows = useMemo(
    () => seniorityIndexedRows.map((entry) => entry.item),
    [seniorityIndexedRows]
  );

  const senioritySerialNumbers = useMemo(
    () => seniorityIndexedRows.map((entry) => entry.serialNo),
    [seniorityIndexedRows]
  );

  const totals = useMemo(() => {
    return senioritySortedRows.reduce(
      (acc, r) => {
        acc.basicSalary += r.basicSalary;
        acc.overtime += r.overtime;
        acc.allowance += r.allowance;
        acc.replacementDuty += r.replacementDuty;
        acc.bonus += r.bonus;
        acc.replacementDeduction += r.replacementDeduction;
        acc.otherDeduction += r.otherDeduction;
        acc.netSalary += r.netSalary;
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
        netSalary: 0,
      }
    );
  }, [senioritySortedRows]);

  const handlePrintPdf = () => {
    window.print();
  };

  const handleDownloadPdf = () => {
    try {
      exportPayrollPdfFast({
        rows: senioritySortedRows,
        totals,
        displaySettings,
        monthKey,
        roleFilter,
        activeSignatures,
        lang,
        periodTitle: resolvedPeriodTitle,
        fileSlug: exportFileSlug,
        serialNumbers: senioritySerialNumbers,
        visibleColumns,
      });
    } catch {
      window.print();
    }
  };

  const handleDownloadCsv = () => {
    exportPayrollCsv({
      rows: senioritySortedRows,
      totals,
      displaySettings,
      monthKey,
      lang,
      fileSlug: exportFileSlug,
      serialNumbers: senioritySerialNumbers,
      visibleColumns,
    });
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-5">
      {/* Control Toolbar (hidden when printing PDF) */}
      <div className="no-print space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setShowHeaderSettings((v) => !v)}
              aria-expanded={showHeaderSettings}
              className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium border rounded-md whitespace-nowrap transition-colors ${
                showHeaderSettings
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Settings2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{isEn ? 'Company Header' : 'কোম্পানি শিরোনাম'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSignatureSettings((v) => !v)}
              aria-expanded={showSignatureSettings}
              className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium border rounded-md whitespace-nowrap transition-colors ${
                showSignatureSettings
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <PenLine className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{isEn ? 'Signatures' : 'স্বাক্ষর নির্বাচন'}</span>
            </button>
          </div>

          <div className="flex items-center gap-2 w-full lg:w-auto">
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="flex-1 lg:flex-none inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 active:bg-slate-100 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
              <span>{isEn ? 'Excel (CSV)' : 'এক্সেল (CSV)'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrintPdf}
              className="shrink-0 inline-flex items-center justify-center gap-1 px-2 sm:px-2.5 py-2 text-xs sm:text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 active:bg-slate-100 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
              <span>{isEn ? 'Print' : 'প্রিন্ট'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              className="flex-1 lg:flex-none inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 active:bg-slate-100 whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
              <span>{isEn ? 'PDF Load' : 'PDF লোড'}</span>
            </button>
          </div>
        </div>

        {/* Options Bar */}
        <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-3">
          <div className="flex items-center justify-between gap-2 sm:gap-3">
            {/* Period Tabs: Daily / Weekly / Monthly */}
            <div
              role="tablist"
              aria-label={isEn ? 'Statement Period' : 'হিসাবের সময়কাল'}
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

            {/* Search Bar */}
            <div className="relative flex-1 min-w-0 sm:flex-none sm:w-72 md:w-80">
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
                aria-label={
                  isEn ? 'Search statement' : 'হিসাব বিবরণী অনুসন্ধান'
                }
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

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center justify-between sm:justify-start gap-2.5 w-full sm:w-auto">
              {/* Date / Week / Month Navigator */}
              <div className="inline-flex items-center bg-white border border-slate-200 rounded-md overflow-hidden text-xs sm:text-sm shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (activePeriod === 'daily' || activePeriod === 'weekly') {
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
                <label className="relative inline-flex items-center gap-1.5 px-3 py-1.5 font-numeric font-medium text-slate-900 hover:bg-slate-50 cursor-pointer whitespace-nowrap">
                  <span>{activePeriodDisplay}</span>
                  <ChevronDown
                    className="w-3.5 h-3.5 text-slate-500 shrink-0"
                    aria-hidden="true"
                  />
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
                <label className="relative inline-flex items-center gap-1.5 px-3 py-1.5 font-numeric font-medium text-slate-900 hover:bg-slate-50 cursor-pointer whitespace-nowrap">
                  <span>{activePeriodDisplay}</span>
                  <ChevronDown
                    className="w-3.5 h-3.5 text-slate-500 shrink-0"
                    aria-hidden="true"
                  />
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
                <label className="relative inline-flex items-center gap-1.5 px-3 py-1.5 font-numeric font-medium text-slate-900 hover:bg-slate-50 cursor-pointer whitespace-nowrap">
                  <span>{activePeriodDisplay}</span>
                  <ChevronDown
                    className="w-3.5 h-3.5 text-slate-500 shrink-0"
                    aria-hidden="true"
                  />
                  <input
                    type="date"
                    aria-label={
                      isEn
                        ? 'Select 7-day end date'
                        : 'সপ্তাহের শেষ তারিখ নির্বাচন করুন'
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

              {/* Column Visibility Dashboard Toggle */}
              <div ref={columnMenuRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setColumnMenuOpen((open) => !open)}
                  aria-expanded={columnMenuOpen}
                  aria-haspopup="menu"
                  aria-label={isEn ? 'Column Dashboard' : 'কলাম ড্যাশবোর্ড'}
                  title={isEn ? 'Select Columns' : 'কলাম নির্বাচন'}
                  className={`inline-flex items-center justify-center p-2 border rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${
                    columnMenuOpen
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <LayoutDashboard className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
                </button>

                {columnMenuOpen && (
                  <div
                    role="menu"
                    aria-label={isEn ? 'Visible Columns' : 'দৃশ্যমান কলাম'}
                    className="absolute right-0 sm:left-0 sm:right-auto mt-2 w-56 bg-white border border-slate-200 rounded-lg shadow-lg py-2 z-40 max-h-80 overflow-y-auto"
                  >
                    <div className="px-3.5 pb-1.5 mb-1 border-b border-slate-100 text-[11px] font-semibold text-slate-500">
                      {isEn ? 'Columns to Display' : 'তালিকার কলাম সমূহ'}
                    </div>
                    {toggleableColumnOptions.map((col) => {
                      const isChecked = visibleColumns[col.key];
                      return (
                        <label
                          key={col.key}
                          className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-slate-800 hover:bg-slate-50 cursor-pointer select-none"
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleColumn(col.key)}
                            className="w-4 h-4 accent-slate-900 rounded cursor-pointer shrink-0"
                          />
                          <span className="font-medium truncate">
                            {col.label}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md w-fit">
              <button
                type="button"
                onClick={() => setRoleFilter('all')}
                className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap ${
                  roleFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isEn ? 'All' : 'সকল'}
              </button>
              {filterDesignations.map((role) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => setRoleFilter(role)}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap ${
                    roleFilter === role
                      ? 'bg-white text-slate-900 shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {getDesignationLabel(role, lang)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Collapsible Company Header Settings */}
        {showHeaderSettings && (
          <div className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {isEn ? 'Company Name' : 'কোম্পানির নাম'}
              </label>
              <input
                type="text"
                value={companySettings.companyName}
                onChange={(e) =>
                  onUpdateCompanySettings({ companyName: e.target.value })
                }
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {isEn ? 'Address' : 'ঠিকানা'}
              </label>
              <input
                type="text"
                value={companySettings.companyAddress}
                onChange={(e) =>
                  onUpdateCompanySettings({ companyAddress: e.target.value })
                }
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {isEn ? 'Sheet Title' : 'শীটের শিরোনাম'}
              </label>
              <input
                type="text"
                value={companySettings.sheetTitle}
                onChange={(e) =>
                  onUpdateCompanySettings({ sheetTitle: e.target.value })
                }
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
            </div>
          </div>
        )}

        {/* Collapsible Signature Visibility Settings */}
        {showSignatureSettings && (
          <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                {isEn
                  ? 'Required Signatures on Sheet'
                  : 'শীটের নিচে যাদের স্বাক্ষর থাকবে'}
              </h3>
              <span className="text-xs text-slate-500">
                {isEn
                  ? 'Check to show, uncheck to hide, or add/delete options'
                  : 'টিক দিলে নিচে দেখা যাবে, উঠিয়ে দিলে দেখা যাবে না'}
              </span>
            </div>

            {signatureOptions.length === 0 ? (
              <p className="text-xs sm:text-sm text-slate-500 py-2">
                {isEn
                  ? 'No signature options left. Add a person below.'
                  : 'কোনো স্বাক্ষরের অপশন নেই। নিচ থেকে নতুন ব্যক্তি যোগ করুন।'}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {signatureOptions.map((item) => {
                  const displayLabel = getLocalizedSignatureLabel(
                    item.label,
                    lang
                  );
                  return (
                    <div
                      key={item.id}
                      className={`flex items-center justify-between gap-2 px-3 py-2 border rounded-md transition-colors ${
                        item.enabled
                          ? 'bg-slate-50 border-slate-900 text-slate-900'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <label className="flex items-center gap-3 flex-1 min-w-0 cursor-pointer select-none py-0.5">
                        <input
                          type="checkbox"
                          checked={item.enabled}
                          onChange={(e) =>
                            handleToggleSignature(item.id, e.target.checked)
                          }
                          className="w-4 h-4 accent-slate-900 rounded cursor-pointer shrink-0"
                        />
                        <span className="text-sm font-semibold truncate">
                          {displayLabel}
                        </span>
                      </label>
                      <button
                        type="button"
                        onClick={() => handleDeleteSignature(item.id)}
                        title={
                          isEn
                            ? `Delete ${displayLabel}`
                            : `${displayLabel} মুছুন`
                        }
                        aria-label={
                          isEn
                            ? `Delete ${displayLabel}`
                            : `${displayLabel} মুছুন`
                        }
                        className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded transition-colors shrink-0"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <form
              onSubmit={handleAddSignature}
              className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-3 border-t border-slate-100"
            >
              <input
                type="text"
                value={newSignatureLabel}
                onChange={(e) => setNewSignatureLabel(e.target.value)}
                placeholder={
                  isEn
                    ? 'Add new person / designation (e.g. Manager)...'
                    : 'নতুন ব্যক্তির পদবী বা নাম লিখুন (যেমন: ম্যানেজার)...'
                }
                aria-label={
                  isEn
                    ? 'New signature person title'
                    : 'নতুন স্বাক্ষরকারীর পদবী বা নাম'
                }
                className="flex-1 min-w-0 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
              <button
                type="submit"
                disabled={!newSignatureLabel.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>{isEn ? 'Add Person' : 'ব্যক্তি যোগ করুন'}</span>
              </button>
            </form>
          </div>
        )}
      </div>

      {/* A4 Landscape Printable Sheet */}
      <div className="overflow-x-auto pb-4">
        <div
          className="print-only-container bg-white border border-slate-300 rounded-md p-6 sm:p-8 min-w-[1120px] max-w-[1280px] mx-auto shadow-xs text-slate-950"
        >
          {/* Letterhead */}
          <div className="text-center border-b-2 border-slate-900 pb-3 mb-4">
            <h2 className="text-xl font-bold tracking-tight text-slate-950">
              {displaySettings.companyName}
            </h2>
            <p className="text-xs text-slate-700 mt-0.5">
              {displaySettings.companyAddress} · {isEn ? 'Phone:' : 'ফোন:'}{' '}
              {localizeDigits(displaySettings.companyPhone, lang)}
            </p>
            <div className="mt-2 inline-block border-y border-slate-800 px-6 py-1">
              <span className="text-sm font-bold text-slate-950">
                {resolvedPeriodTitle}
              </span>
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-700">
              <span>
                {isEn ? 'Order:' : 'বিন্যাস:'}{' '}
                {isEn
                  ? 'By Card No. Seniority'
                  : 'কার্ড নং সিনিয়রিটি অনুযায়ী'}
                {roleFilter !== 'all'
                  ? ` (${getDesignationLabel(roleFilter, lang)})`
                  : ''}
                {searchQuery.trim()
                  ? ` · ${isEn ? 'Search:' : 'অনুসন্ধান:'} "${searchQuery.trim()}"`
                  : ''}
              </span>
              <span>
                {isEn ? 'Total Staff:' : 'মোট সদস্য:'}{' '}
                <strong className="font-numeric">
                  {localizeDigits(senioritySortedRows.length, lang)}
                </strong>{' '}
                {isEn ? '' : 'জন '}·{' '}
                {isEn ? 'Total Payable:' : 'সর্বমোট প্রদেয়:'}{' '}
                <strong className="font-numeric">
                  ৳ {formatAmount(totals.netSalary, lang)}
                </strong>
              </span>
            </div>
          </div>

          {/* 14-Column Official Audit Table */}
          <table className="print-table w-full border-collapse text-[11px] leading-tight">
            <thead>
              <tr className="bg-slate-100 text-slate-950 font-bold">
                {visibleColumns.sl && (
                  <th className="border border-slate-700 py-1.5 px-2 text-center whitespace-nowrap">
                    {isEn ? 'SL' : 'ক্র/নং'}
                  </th>
                )}
                <th className="border border-slate-700 py-1.5 px-2 text-center whitespace-nowrap">
                  {isEn ? 'Card No.' : 'কার্ড নং'}
                </th>
                <th className="border border-slate-700 py-1.5 px-2 text-left whitespace-nowrap">
                  {isEn ? 'Designation' : 'পদবী'}
                </th>
                <th className="border border-slate-700 py-1.5 px-2 text-left min-w-[125px] whitespace-nowrap">
                  {isEn ? 'Name' : 'নাম'}
                </th>
                {visibleColumns.basicSalary && (
                  <th className="border border-slate-700 py-1.5 px-2 text-right whitespace-nowrap">
                    {isEn ? 'Basic Salary' : 'মূল বেতন'}
                  </th>
                )}
                {visibleColumns.overtime && (
                  <th className="border border-slate-700 py-1.5 px-2 text-right whitespace-nowrap">
                    {isEn ? 'Overtime' : 'ওভারটাইম'}
                  </th>
                )}
                {visibleColumns.replacementDuty && (
                  <th className="border border-slate-700 py-1.5 px-2 text-right whitespace-nowrap">
                    {isEn ? 'Rep. (+)' : 'বদলি (+)'}
                  </th>
                )}
                {visibleColumns.replacementDeduction && (
                  <th className="border border-slate-700 py-1.5 px-2 text-right whitespace-nowrap">
                    {isEn ? 'Rep. (-)' : 'বদলি (-)'}
                  </th>
                )}
                {visibleColumns.bonus && (
                  <th className="border border-slate-700 py-1.5 px-2 text-right whitespace-nowrap">
                    {isEn ? 'Bonus' : 'বোনাস'}
                  </th>
                )}
                {visibleColumns.allowance && (
                  <th className="border border-slate-700 py-1.5 px-2 text-right whitespace-nowrap">
                    {displaySettings.col7Label}
                  </th>
                )}
                {visibleColumns.otherDeduction && (
                  <th className="border border-slate-700 py-1.5 px-2 text-right whitespace-nowrap">
                    {isEn ? 'Deduction' : 'কর্তন'}
                  </th>
                )}
                {visibleColumns.netSalary && (
                  <th className="border border-slate-700 py-1.5 px-2 text-right bg-slate-200 whitespace-nowrap">
                    {isEn ? 'Net Salary' : 'মোট বেতন'}
                  </th>
                )}
                {visibleColumns.signature && (
                  <th className="border border-slate-700 py-1.5 px-2 text-center whitespace-nowrap">
                    {isEn ? 'Signature' : 'স্বাক্ষর'}
                  </th>
                )}
                {visibleColumns.remarks && (
                  <th className="border border-slate-700 py-1.5 px-2 text-left min-w-[100px] whitespace-nowrap">
                    {isEn ? 'Remarks' : 'মন্তব্য'}
                  </th>
                )}
              </tr>
            </thead>

            <tbody>
              {senioritySortedRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={visibleColumnCount}
                    className="border border-slate-700 py-8 text-center text-slate-500"
                  >
                    {isEn
                      ? 'No members found to display.'
                      : 'প্রকাশ করার মতো কোনো সদস্য পাওয়া যায়নি।'}
                  </td>
                </tr>
              ) : (
                seniorityIndexedRows.map(({ item: row, serialNo }) => (
                  <tr key={row.id} className="even:bg-slate-50/60">
                    {visibleColumns.sl && (
                      <td
                        className={`border border-slate-700 py-1 px-1.5 text-center ${
                          isEn ? 'font-numeric' : 'tabular-nums'
                        } font-semibold text-slate-950`}
                      >
                        {formatSerialNumber(serialNo, lang)}
                      </td>
                    )}
                    <td className="border border-slate-700 py-1 px-1.5 text-center font-numeric font-bold">
                      {localizeDigits(row.cardNo, lang)}
                    </td>
                    <td className="border border-slate-700 py-1 px-2 text-left">
                      {getDesignationLabel(row.designation, lang)}
                    </td>
                    <td className="border border-slate-700 py-1 px-2 text-left font-medium">
                      {getLocalizedSampleText(row.name, lang)}
                    </td>
                    {visibleColumns.basicSalary && (
                      <td className="border border-slate-700 py-1 px-1.5 text-right font-numeric">
                        {formatAmountOrEmpty(row.basicSalary, lang)}
                      </td>
                    )}
                    {visibleColumns.overtime && (
                      <td className="border border-slate-700 py-1 px-1.5 text-right font-numeric">
                        {formatAmountOrEmpty(row.overtime, lang)}
                      </td>
                    )}
                    {visibleColumns.replacementDuty && (
                      <td className="border border-slate-700 py-1 px-1.5 text-right font-numeric">
                        {formatAmountOrEmpty(row.replacementDuty, lang)}
                      </td>
                    )}
                    {visibleColumns.replacementDeduction && (
                      <td className="border border-slate-700 py-1 px-1.5 text-right font-numeric">
                        {formatAmountOrEmpty(row.replacementDeduction, lang)}
                      </td>
                    )}
                    {visibleColumns.bonus && (
                      <td className="border border-slate-700 py-1 px-1.5 text-right font-numeric">
                        {formatAmountOrEmpty(row.bonus, lang)}
                      </td>
                    )}
                    {visibleColumns.allowance && (
                      <td className="border border-slate-700 py-1 px-1.5 text-right font-numeric">
                        {formatAmountOrEmpty(row.allowance, lang)}
                      </td>
                    )}
                    {visibleColumns.otherDeduction && (
                      <td className="border border-slate-700 py-1 px-1.5 text-right font-numeric">
                        {formatAmountOrEmpty(row.otherDeduction, lang)}
                      </td>
                    )}
                    {visibleColumns.netSalary && (
                      <td className="border border-slate-700 py-1 px-2 text-right font-numeric font-bold bg-slate-100">
                        {formatAmountOrEmpty(row.netSalary, lang)}
                      </td>
                    )}
                    {visibleColumns.signature && (
                      <td className="border border-slate-700 py-1 px-2 text-center text-[10px] text-slate-600">
                        {row.signatureText || ''}
                      </td>
                    )}
                    {visibleColumns.remarks && (
                      <td className="border border-slate-700 py-1 px-2 text-left">
                        {getLocalizedSampleText(row.remarks, lang)}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>

            <tfoot>
              <tr className="bg-slate-100 font-bold text-slate-950">
                <td
                  colSpan={prefixColCount}
                  className="border border-slate-700 py-1.5 px-2 text-right"
                >
                  {isEn
                    ? `Grand Total (${senioritySortedRows.length} Staff) :`
                    : `সর্বমোট (${localizeDigits(senioritySortedRows.length, lang)} জন) :`}
                </td>
                {visibleColumns.basicSalary && (
                  <td className="border border-slate-700 py-1.5 px-1.5 text-right font-numeric">
                    {formatAmountOrEmpty(totals.basicSalary, lang)}
                  </td>
                )}
                {visibleColumns.overtime && (
                  <td className="border border-slate-700 py-1.5 px-1.5 text-right font-numeric">
                    {formatAmountOrEmpty(totals.overtime, lang)}
                  </td>
                )}
                {visibleColumns.replacementDuty && (
                  <td className="border border-slate-700 py-1.5 px-1.5 text-right font-numeric">
                    {formatAmountOrEmpty(totals.replacementDuty, lang)}
                  </td>
                )}
                {visibleColumns.replacementDeduction && (
                  <td className="border border-slate-700 py-1.5 px-1.5 text-right font-numeric">
                    {formatAmountOrEmpty(totals.replacementDeduction, lang)}
                  </td>
                )}
                {visibleColumns.bonus && (
                  <td className="border border-slate-700 py-1.5 px-1.5 text-right font-numeric">
                    {formatAmountOrEmpty(totals.bonus, lang)}
                  </td>
                )}
                {visibleColumns.allowance && (
                  <td className="border border-slate-700 py-1.5 px-1.5 text-right font-numeric">
                    {formatAmountOrEmpty(totals.allowance, lang)}
                  </td>
                )}
                {visibleColumns.otherDeduction && (
                  <td className="border border-slate-700 py-1.5 px-1.5 text-right font-numeric">
                    {formatAmountOrEmpty(totals.otherDeduction, lang)}
                  </td>
                )}
                {visibleColumns.netSalary && (
                  <td className="border border-slate-700 py-1.5 px-2 text-right font-numeric bg-slate-200 text-xs">
                    ৳ {formatAmount(totals.netSalary, lang)}
                  </td>
                )}
                {tailColCount > 0 && (
                  <td
                    colSpan={tailColCount}
                    className="border border-slate-700 py-1.5 px-2"
                  />
                )}
              </tr>
            </tfoot>
          </table>

          {/* Official Signature Footer */}
          {activeSignatures.length > 0 && (
            <div
              className={`print-signature-block mt-12 pt-4 grid ${signatureGridClass} gap-8 text-center text-xs text-slate-800`}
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
    </div>
  );
}
