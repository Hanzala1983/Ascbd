import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { AppLang, getCurrentMonthKey, shiftMonthKey } from '../types/payroll';
import { formatMonthYearByLang } from '../utils/i18n';

interface MonthNavigatorProps {
  monthKey: string;
  onChangeMonth: (nextMonthKey: string) => void;
  compact?: boolean;
  lang?: AppLang;
}

export default function MonthNavigator({
  monthKey,
  onChangeMonth,
  compact = false,
  lang = 'bn',
}: MonthNavigatorProps) {
  const currentMonthKey = getCurrentMonthKey();
  const prevMonthKey = shiftMonthKey(monthKey, -1);
  const nextMonthKey = shiftMonthKey(monthKey, 1);
  const isAtCurrentOrFuture = monthKey >= currentMonthKey;
  const isEn = lang === 'en';

  const handleMonthSelect = (nextValue: string) => {
    if (!nextValue) return;
    onChangeMonth(nextValue > currentMonthKey ? currentMonthKey : nextValue);
  };

  return (
    <div
      role="group"
      aria-label={isEn ? 'Change Month' : 'মাস পরিবর্তন'}
      className="inline-flex items-center bg-white border border-slate-200 rounded-md divide-x divide-slate-200 shrink-0"
    >
      <button
        type="button"
        onClick={() => onChangeMonth(prevMonthKey)}
        title={`${isEn ? 'Previous Month' : 'পূর্ববর্তী মাস'}: ${formatMonthYearByLang(prevMonthKey, lang)}`}
        className={`inline-flex items-center gap-1 font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 rounded-l-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-xs sm:text-sm'
        }`}
      >
        <ChevronLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>{isEn ? 'Prev Month' : 'পূর্ববর্তী মাস'}</span>
      </button>

      <label
        className={`relative inline-flex items-center justify-center gap-1.5 bg-slate-50/70 hover:bg-slate-100/70 transition-colors cursor-pointer ${
          compact ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2 text-xs sm:text-sm'
        }`}
      >
        <span className="font-semibold text-slate-900 whitespace-nowrap">
          {formatMonthYearByLang(monthKey, lang)}
        </span>
        <ChevronDown
          className="w-3.5 h-3.5 text-slate-500 shrink-0"
          aria-hidden="true"
        />
        <input
          type="month"
          aria-label={isEn ? 'Select month and year' : 'মাস ও বছর নির্বাচন করুন'}
          value={monthKey}
          max={currentMonthKey}
          onChange={(e) => handleMonthSelect(e.target.value)}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        />
      </label>

      <button
        type="button"
        disabled={isAtCurrentOrFuture}
        onClick={() => {
          if (!isAtCurrentOrFuture) {
            onChangeMonth(
              nextMonthKey > currentMonthKey ? currentMonthKey : nextMonthKey
            );
          }
        }}
        title={
          isAtCurrentOrFuture
            ? isEn
              ? 'Cannot go beyond current month'
              : 'বর্তমান মাসের পরের মাসে যাওয়া যাবে না'
            : `${isEn ? 'Next Month' : 'পরবর্তী মাস'}: ${formatMonthYearByLang(nextMonthKey, lang)}`
        }
        className={`inline-flex items-center gap-1 font-medium transition-colors whitespace-nowrap shrink-0 rounded-r-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-xs sm:text-sm'
        } ${
          isAtCurrentOrFuture
            ? 'text-slate-300 bg-slate-50/50 cursor-not-allowed'
            : 'text-slate-700 hover:text-slate-900 hover:bg-slate-50'
        }`}
      >
        <span>{isEn ? 'Next Month' : 'পরবর্তী মাস'}</span>
        <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
      </button>
    </div>
  );
}
