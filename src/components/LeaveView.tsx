import { FormEvent, useMemo, useState } from 'react';
import {
  AppLang,
  CompanySettings,
  LeaveRecord,
  LeaveRecordType,
  StaffMember,
  compareCardSeniority,
} from '../types/payroll';
import {
  formatSerialNumber,
  getActiveSignatures,
  getDesignationLabel,
  getLocalizedCompanySettings,
  getLocalizedSampleText,
  getSignatureGridClass,
  localizeDigits,
} from '../utils/i18n';
import {
  filterIndexedListWithSerialSearch,
  matchesSearchField,
  normalizeSearchDigits,
} from '../utils/search';
import { calculateInclusiveDays, getTodayDateKey } from '../utils/period';
import {
  CalendarPlus,
  Check,
  Pencil,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';

interface LeaveViewProps {
  staff: StaffMember[];
  leaveRecords: LeaveRecord[];
  onAddLeave: (record: Omit<LeaveRecord, 'id'>) => void;
  onUpdateLeave: (id: string, patch: Partial<Omit<LeaveRecord, 'id'>>) => void;
  onDeleteLeave: (id: string) => void;
  companySettings: CompanySettings;
  todayKey?: string;
  lang?: AppLang;
}

type LeaveStatusFilter = 'all' | 'active' | 'absent' | 'completed';

function formatDateDisplay(dateStr?: string, lang: AppLang = 'en'): string {
  if (!dateStr) return '—';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return localizeDigits(dateStr, lang);
  return localizeDigits(`${parts[2]}-${parts[1]}-${parts[0]}`, lang);
}

function getLeaveStatus(
  endDate: string,
  todayKey: string
): 'active' | 'absent' | 'completed' {
  if (!endDate || !endDate.trim()) return 'absent';
  return endDate < todayKey ? 'completed' : 'active';
}

export default function LeaveView({
  staff,
  leaveRecords,
  onAddLeave,
  onUpdateLeave,
  onDeleteLeave,
  companySettings,
  todayKey: todayKeyProp,
  lang = 'bn',
}: LeaveViewProps) {
  const isEn = lang === 'en';
  const todayKey = todayKeyProp || getTodayDateKey();

  const displaySettings = useMemo(
    () => getLocalizedCompanySettings(companySettings, lang),
    [companySettings, lang]
  );

  const activeSignatures = useMemo(
    () => getActiveSignatures(companySettings, lang),
    [companySettings, lang]
  );
  const signatureGridClass = getSignatureGridClass(activeSignatures.length);

  const sortedStaff = useMemo(
    () => [...staff].sort((a, b) => compareCardSeniority(a.cardNo, b.cardNo)),
    [staff]
  );

  const staffById = useMemo(() => {
    const map = new Map<string, StaffMember>();
    staff.forEach((m) => map.set(m.id, m));
    return map;
  }, [staff]);

  const [statusFilter, setStatusFilter] = useState<LeaveStatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [showAddForm, setShowAddForm] = useState(false);
  const [newCardNo, setNewCardNo] = useState<string>('');
  const [newStartDate, setNewStartDate] = useState<string>(todayKey);
  const [newEndDate, setNewEndDate] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  const matchedMember = useMemo(() => {
    const normalizedInput = normalizeSearchDigits(
      newCardNo.trim()
    ).toLowerCase();
    if (!normalizedInput) return null;
    const exact = staff.find(
      (m) =>
        normalizeSearchDigits(m.cardNo.trim()).toLowerCase() ===
        normalizedInput
    );
    if (exact) return exact;
    if (/^\d+$/.test(normalizedInput)) {
      const targetNum = parseInt(normalizedInput, 10);
      const numericMatches = staff.filter((m) => {
        const mNorm = normalizeSearchDigits(m.cardNo.trim());
        return /^\d+$/.test(mNorm) && parseInt(mNorm, 10) === targetNum;
      });
      if (numericMatches.length === 1) return numericMatches[0];
    }
    return null;
  }, [newCardNo, staff]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    staffId: string;
    startDate: string;
    endDate: string;
  }>({ staffId: '', startDate: '', endDate: '' });
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const resolvedRows = useMemo(() => {
    return leaveRecords
      .map((rec) => {
        const member = staffById.get(rec.staffId);
        if (!member) return null;
        const recordType: LeaveRecordType = rec.endDate?.trim()
          ? 'leave'
          : 'absent';
        const effectiveEndDate = rec.endDate?.trim() ? rec.endDate : todayKey;
        const days = calculateInclusiveDays(rec.startDate, effectiveEndDate);
        const status = getLeaveStatus(rec.endDate, todayKey);
        return {
          ...rec,
          recordType,
          member,
          days,
          status,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null)
      .sort((a, b) => {
        const aEnd = a.endDate || '9999-12-31';
        const bEnd = b.endDate || '9999-12-31';
        const endCmp = bEnd.localeCompare(aEnd);
        if (endCmp !== 0) return endCmp;
        const startCmp = b.startDate.localeCompare(a.startDate);
        if (startCmp !== 0) return startCmp;
        return compareCardSeniority(a.member.cardNo, b.member.cardNo);
      });
  }, [leaveRecords, staffById, todayKey]);

  const counts = useMemo(() => {
    let active = 0;
    let absent = 0;
    let completed = 0;
    resolvedRows.forEach((row) => {
      if (row.status === 'absent') absent += 1;
      else if (row.status === 'active') active += 1;
      else completed += 1;
    });
    return {
      total: resolvedRows.length,
      active,
      absent,
      completed,
    };
  }, [resolvedRows]);

  const filteredIndexedRows = useMemo(() => {
    const byStatus =
      statusFilter === 'all'
        ? resolvedRows
        : resolvedRows.filter((row) => row.status === statusFilter);

    return filterIndexedListWithSerialSearch(
      byStatus,
      searchQuery,
      (row, q) => {
        const localizedName = getLocalizedSampleText(row.member.name, lang);
        const localizedDesignation = getDesignationLabel(
          row.member.designation,
          lang
        );
        return (
          matchesSearchField(row.member.cardNo, q) ||
          matchesSearchField(row.member.name, q) ||
          matchesSearchField(localizedName, q) ||
          matchesSearchField(row.member.designation, q) ||
          matchesSearchField(localizedDesignation, q) ||
          matchesSearchField(row.member.phone, q) ||
          matchesSearchField(row.member.nidNumber, q)
        );
      },
      (row) => [row.member.cardNo, row.member.nidNumber]
    );
  }, [resolvedRows, statusFilter, searchQuery, lang]);

  const filteredRows = useMemo(
    () => filteredIndexedRows.map((entry) => entry.item),
    [filteredIndexedRows]
  );

  const handleToggleAddForm = () => {
    setFormError(null);
    setShowAddForm((prev) => !prev);
  };

  const handleAddSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!newCardNo.trim()) {
      setFormError(
        isEn ? 'Please enter a card number.' : 'অনুগ্রহ করে কার্ড নম্বর লিখুন।'
      );
      return;
    }
    if (!matchedMember) {
      setFormError(
        isEn
          ? `No member found with Card No. "${localizeDigits(newCardNo.trim(), lang)}" in the Member List.`
          : `কার্ড নম্বর "${localizeDigits(newCardNo.trim(), lang)}" এর কোনো সদস্য সদস্য তালিকায় পাওয়া যায়নি।`
      );
      return;
    }
    if (!newStartDate) {
      setFormError(
        isEn
          ? 'Please select a start date.'
          : 'অনুগ্রহ করে শুরুর তারিখ নির্বাচন করুন।'
      );
      return;
    }
    if (newEndDate && newEndDate < newStartDate) {
      setFormError(
        isEn
          ? 'End date cannot be earlier than start date.'
          : 'শেষ তারিখ শুরুর তারিখের আগে হতে পারবে না।'
      );
      return;
    }

    const trimmedEndDate = newEndDate.trim();
    const derivedRecordType: LeaveRecordType = trimmedEndDate
      ? 'leave'
      : 'absent';

    onAddLeave({
      staffId: matchedMember.id,
      startDate: newStartDate,
      endDate: trimmedEndDate,
      recordType: derivedRecordType,
    });

    setShowAddForm(false);
    setNewCardNo('');
    setNewStartDate(todayKey);
    setNewEndDate('');
  };

  const startEdit = (row: (typeof resolvedRows)[number]) => {
    setConfirmDeleteId(null);
    setEditingId(row.id);
    setEditDraft({
      staffId: row.staffId,
      startDate: row.startDate,
      endDate: row.endDate,
    });
  };

  const saveEdit = (id: string) => {
    const trimmedEndDate = editDraft.endDate.trim();
    if (
      !editDraft.staffId ||
      !editDraft.startDate ||
      (trimmedEndDate && trimmedEndDate < editDraft.startDate)
    ) {
      return;
    }
    onUpdateLeave(id, {
      staffId: editDraft.staffId,
      startDate: editDraft.startDate,
      endDate: trimmedEndDate,
      recordType: trimmedEndDate ? 'leave' : 'absent',
    });
    setEditingId(null);
  };

  const newLeavePreviewDays = calculateInclusiveDays(
    newStartDate,
    newEndDate.trim() ? newEndDate : todayKey
  );
  const canSubmitNew =
    sortedStaff.length > 0 &&
    Boolean(newStartDate) &&
    (!newEndDate || newEndDate >= newStartDate);

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header */}
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[clamp(1.05rem,4.4vw,1.65rem)] font-bold text-slate-900 tracking-tight leading-tight whitespace-nowrap">
            {displaySettings.companyName}
          </h1>
          <p className="text-sm sm:text-base font-semibold text-slate-600 mt-1 leading-snug">
            {isEn
              ? 'Leave & Absence Register'
              : 'ছুটি ও অনুপস্থিতির তালিকা'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 active:bg-slate-100 whitespace-nowrap"
          >
            <Printer className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{isEn ? 'Print' : 'প্রিন্ট'}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleAddForm}
            aria-expanded={showAddForm}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap ${
              showAddForm
                ? 'bg-slate-200 text-slate-900 hover:bg-slate-300'
                : 'bg-slate-900 text-white hover:bg-slate-800'
            }`}
          >
            <CalendarPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{isEn ? 'Add' : 'যোগ করুন'}</span>
          </button>
        </div>
      </div>

      {/* 4-Column Flat Summary Strip */}
      <div className="no-print grid grid-cols-2 sm:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">
            {isEn ? 'Total Records' : 'মোট তালিকা'}
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900 font-numeric">
            {localizeDigits(counts.total, lang)} {isEn ? 'Entries' : 'জন'}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">
            {isEn ? 'Currently On Leave' : 'ছুটিতে রয়েছে'}
          </div>
          <div className="mt-1 text-2xl font-bold text-amber-700 font-numeric">
            {localizeDigits(counts.active, lang)} {isEn ? 'Staff' : 'জন'}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">
            {isEn ? 'Absent' : 'অনুপস্থিত'}
          </div>
          <div className="mt-1 text-2xl font-bold text-red-700 font-numeric">
            {localizeDigits(counts.absent, lang)} {isEn ? 'Staff' : 'জন'}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">
            {isEn ? 'Leave Completed' : 'ছুটি কাটিয়েছে'}
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-700 font-numeric">
            {localizeDigits(counts.completed, lang)} {isEn ? 'Staff' : 'জন'}
          </div>
        </div>
      </div>

      {/* Collapsible Add Leave Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddSubmit}
          onKeyDown={(e) => {
            if (
              e.key === 'Enter' &&
              (e.target as HTMLElement | null)?.tagName === 'INPUT'
            ) {
              e.preventDefault();
            }
          }}
          className="no-print bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <h2 className="text-sm font-bold text-slate-900">
              {isEn
                ? 'Add Leave / Absence Entry'
                : 'নতুন ছুটি/অনুপস্থিতির তথ্য যোগ করুন'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setShowAddForm(false);
                setFormError(null);
              }}
              aria-label={isEn ? 'Close form' : 'ফর্ম বন্ধ করুন'}
              className="text-slate-400 hover:text-slate-700"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {formError && (
            <div
              role="alert"
              className="p-2.5 text-xs sm:text-sm text-red-800 bg-red-50 border border-red-200 rounded-md"
            >
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2 lg:col-span-1">
              <label
                htmlFor="leave-card-input"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                {isEn ? 'Member (Card Number)' : 'সদস্য (কার্ড নম্বর)'}{' '}
                <span className="text-red-600">*</span>
              </label>
              <input
                id="leave-card-input"
                type="text"
                required
                list="leave-staff-cards"
                value={newCardNo}
                onChange={(e) => {
                  setNewCardNo(e.target.value);
                  setFormError(null);
                }}
                placeholder={
                  isEn ? 'Enter Card No. (e.g. 401)' : 'কার্ড নং লিখুন (যেমন: ৪০১)'
                }
                className="w-full px-3 py-2 text-sm font-numeric border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
              <datalist id="leave-staff-cards">
                {sortedStaff.map((member) => (
                  <option
                    key={member.id}
                    value={localizeDigits(member.cardNo, lang)}
                    label={`${getLocalizedSampleText(member.name, lang)} (${getDesignationLabel(member.designation, lang)})`}
                  />
                ))}
              </datalist>
              {newCardNo.trim() !== '' && (
                <p
                  className={`mt-1 text-xs ${
                    matchedMember
                      ? 'text-emerald-700 font-medium'
                      : 'text-red-600'
                  }`}
                >
                  {matchedMember
                    ? `${getLocalizedSampleText(matchedMember.name, lang)} · ${getDesignationLabel(matchedMember.designation, lang)}`
                    : isEn
                    ? 'No member found with this card number'
                    : 'এই কার্ড নম্বরে কোনো সদস্য পাওয়া যায়নি'}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="leave-start-date"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                {isEn ? 'From Date' : 'তারিখ হইতে'}{' '}
                <span className="text-red-600">*</span>
              </label>
              <input
                id="leave-start-date"
                type="date"
                required
                value={newStartDate}
                onChange={(e) => {
                  const nextStart = e.target.value;
                  setNewStartDate(nextStart);
                  if (newEndDate && nextStart > newEndDate) {
                    setNewEndDate(nextStart);
                  }
                  setFormError(null);
                }}
                className="w-full px-3 py-2 text-sm font-numeric border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="leave-end-date"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                {isEn ? 'To Date' : 'তারিখ পর্যন্ত'}
              </label>
              <input
                id="leave-end-date"
                type="date"
                min={newStartDate || undefined}
                value={newEndDate}
                onChange={(e) => {
                  setNewEndDate(e.target.value);
                  setFormError(null);
                }}
                className="w-full px-3 py-2 text-sm font-numeric border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div className="flex flex-col justify-end">
              <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-md text-xs sm:text-sm flex items-center justify-between">
                <span className="text-slate-600 font-medium">
                  {!newEndDate.trim()
                    ? isEn
                      ? 'Remarks:'
                      : 'মন্তব্য:'
                    : isEn
                    ? 'Leave Days:'
                    : 'ছুটির দিন:'}
                </span>
                <span
                  className={`font-numeric font-bold ${
                    !newEndDate.trim() ? 'text-red-700' : 'text-slate-900'
                  }`}
                >
                  {!newEndDate.trim()
                    ? newLeavePreviewDays > 0
                      ? `${isEn ? 'Absent' : 'অনুপস্থিত'} (${localizeDigits(newLeavePreviewDays, lang)} ${isEn ? 'days' : 'দিন'})`
                      : isEn
                      ? 'Absent'
                      : 'অনুপস্থিত'
                    : newLeavePreviewDays > 0
                    ? `${localizeDigits(newLeavePreviewDays, lang)} ${isEn ? 'days' : 'দিন'}`
                    : '—'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                setShowAddForm(false);
                setFormError(null);
              }}
              className="px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 transition-colors whitespace-nowrap"
            >
              {isEn ? 'Cancel' : 'বাতিল'}
            </button>
            <button
              type="submit"
              disabled={!canSubmitNew}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            >
              <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{isEn ? 'Save' : 'সংরক্ষণ করুন'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Filter & Search Toolbar */}
      <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg p-3">
        <div
          role="group"
          aria-label={isEn ? 'Filter by leave status' : 'ছুটির অবস্থা অনুযায়ী ফিল্টার'}
          className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md"
        >
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              statusFilter === 'all'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {isEn ? 'All' : 'সকল'} ({localizeDigits(counts.total, lang)})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('active')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              statusFilter === 'active'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {isEn ? 'On Leave' : 'ছুটিতে রয়েছে'} ({localizeDigits(counts.active, lang)})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('absent')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              statusFilter === 'absent'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {isEn ? 'Absent' : 'অনুপস্থিত'} ({localizeDigits(counts.absent, lang)})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('completed')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              statusFilter === 'completed'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {isEn ? 'Leave Completed' : 'ছুটি কাটিয়েছে'} ({localizeDigits(counts.completed, lang)})
          </button>
        </div>

        <div className="relative flex-1 lg:flex-none lg:w-72">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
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
            className="w-full pl-9 pr-8 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label={isEn ? 'Clear search' : 'সার্চ মুছুন'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Leave Register Table */}
      <div className="print-only-container bg-white border border-slate-200 rounded-lg overflow-hidden print:border-none print:rounded-none">
        {/* Print-only Company Letterhead */}
        <div className="hidden print:block text-center border-b-2 border-slate-900 pb-3 mb-4">
          <h2 className="text-xl font-bold text-slate-950">
            {displaySettings.companyName}
          </h2>
          <p className="text-xs text-slate-700 mt-0.5">
            {displaySettings.companyAddress} · {isEn ? 'Phone:' : 'ফোন:'}{' '}
            {displaySettings.companyPhone}
          </p>
          <div className="mt-2 inline-block border-y border-slate-800 px-6 py-1">
            <span className="text-sm font-bold text-slate-950">
              {isEn ? 'Leave & Absence Register' : 'ছুটি ও অনুপস্থিতির তালিকা'}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-700">
            <span>
              {isEn ? 'Order:' : 'বিন্যাস:'}{' '}
              {isEn
                ? 'By Leave End Date (Latest First)'
                : 'ছুটির শেষ তারিখ সিনিয়রিটি অনুযায়ী'}
            </span>
            <span>
              {isEn ? 'Total Entries:' : 'মোট তালিকা:'}{' '}
              <strong className="font-numeric">
                {localizeDigits(filteredRows.length, lang)}
              </strong>{' '}
              {isEn ? '' : 'জন'}
            </span>
          </div>
        </div>

        {filteredRows.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2">
            <p className="text-base font-semibold text-slate-900">
              {leaveRecords.length === 0
                ? isEn
                  ? 'No leave or absence records added yet'
                  : 'এখনো কোনো ছুটি বা অনুপস্থিতির তথ্য যোগ করা হয়নি'
                : isEn
                ? 'No matching records found'
                : 'ফিল্টার বা অনুসন্ধানের সাথে মিলে এমন কোনো তথ্য পাওয়া যায়নি'}
            </p>
            <p className="text-sm text-slate-500">
              {leaveRecords.length === 0
                ? isEn
                  ? 'Click "Add" above to record leave or absence.'
                  : 'উপরের "যোগ করুন" বাটনে ক্লিক করে তথ্য যোগ করুন।'
                : isEn
                ? 'Try changing the status filter or search query.'
                : 'অন্য ফিল্টার নির্বাচন করে বা অনুসন্ধান পরিষ্কার করে চেষ্টা করুন।'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="print-table w-full border-collapse text-left text-xs sm:text-[13px] leading-tight print:text-xs">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-200 text-xs font-semibold text-slate-700 print:text-slate-950">
                  <th className="py-2 px-2.5 text-center w-14 border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap">
                    {isEn ? 'SL' : 'ক্র/নং'}
                  </th>
                  <th className="py-2 px-2.5 w-24 border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap">
                    {isEn ? 'Card No.' : 'কার্ড নং'}
                  </th>
                  <th className="py-2 px-2.5 w-36 border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap">
                    {isEn ? 'Designation' : 'পদবী'}
                  </th>
                  <th className="py-2 px-2.5 min-w-[170px] border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap">
                    {isEn ? 'Name' : 'নাম'}
                  </th>
                  <th className="py-2 px-2.5 w-32 text-center border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap">
                    {isEn ? 'From Date' : 'তারিখ হইতে'}
                  </th>
                  <th className="py-2 px-2.5 w-32 text-center border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap">
                    {isEn ? 'To Date' : 'তারিখ পর্যন্ত'}
                  </th>
                  <th className="py-2 px-2.5 w-28 text-center border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap">
                    {isEn ? 'Leave Days' : 'ছুটির দিন'}
                  </th>
                  <th className="py-2 px-2.5 min-w-[140px] border-r border-slate-200 print:border-r print:border print:border-slate-700 whitespace-nowrap">
                    {isEn ? 'Remarks' : 'মন্তব্য'}
                  </th>
                  <th className="no-print py-2 px-2.5 w-24 text-center whitespace-nowrap">
                    {isEn ? 'Edit' : 'সম্পাদনা'}
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200 print:divide-slate-700">
                {filteredIndexedRows.map(({ item: row, serialNo }) => {
                  const isEditing = editingId === row.id;
                  const editDays = isEditing
                    ? calculateInclusiveDays(
                        editDraft.startDate,
                        editDraft.endDate.trim() ? editDraft.endDate : todayKey
                      )
                    : row.days;
                  const effectiveStatus = isEditing
                    ? getLeaveStatus(editDraft.endDate, todayKey)
                    : row.status;

                  return (
                    <tr
                      key={row.id}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      {/* ক্র/নং */}
                      <td
                        className={`py-1 px-2.5 text-center ${
                          isEn ? 'font-numeric' : 'tabular-nums'
                        } font-semibold text-slate-900 border-r border-slate-200 print:border print:border-slate-700`}
                      >
                        {formatSerialNumber(serialNo, lang)}
                      </td>

                      {/* কার্ড নং */}
                      <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 font-numeric font-semibold text-slate-900 whitespace-nowrap">
                        {localizeDigits(row.member.cardNo, lang)}
                      </td>

                      {/* পদবী */}
                      <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 text-slate-700 print:text-slate-900 whitespace-nowrap font-medium">
                        {getDesignationLabel(row.member.designation, lang)}
                      </td>

                      {/* নাম */}
                      <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 font-medium text-slate-900 whitespace-nowrap">
                        {isEditing ? (
                          <select
                            value={editDraft.staffId}
                            onChange={(e) =>
                              setEditDraft((d) => ({
                                ...d,
                                staffId: e.target.value,
                              }))
                            }
                            aria-label={isEn ? 'Member' : 'সদস্য'}
                            className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                          >
                            {sortedStaff.map((member) => (
                              <option key={member.id} value={member.id}>
                                #{localizeDigits(member.cardNo, lang)} —{' '}
                                {getLocalizedSampleText(member.name, lang)}
                              </option>
                            ))}
                          </select>
                        ) : (
                          getLocalizedSampleText(row.member.name, lang)
                        )}
                      </td>

                      {/* তারিখ হইতে */}
                      <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 text-center font-numeric text-slate-800 whitespace-nowrap">
                        {isEditing ? (
                          <input
                            type="date"
                            value={editDraft.startDate}
                            onChange={(e) => {
                              const nextStart = e.target.value;
                              setEditDraft((d) => ({
                                ...d,
                                startDate: nextStart,
                                endDate:
                                  d.endDate && nextStart > d.endDate
                                    ? nextStart
                                    : d.endDate,
                              }));
                            }}
                            className="w-full px-2 py-0.5 text-xs font-numeric border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-slate-900"
                          />
                        ) : (
                          formatDateDisplay(row.startDate, lang)
                        )}
                      </td>

                      {/* তারিখ পর্যন্ত */}
                      <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 text-center font-numeric text-slate-800 whitespace-nowrap">
                        {isEditing ? (
                          <input
                            type="date"
                            min={editDraft.startDate || undefined}
                            value={editDraft.endDate}
                            onChange={(e) =>
                              setEditDraft((d) => ({
                                ...d,
                                endDate: e.target.value,
                              }))
                            }
                            className="w-full px-2 py-0.5 text-xs font-numeric border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-slate-900"
                          />
                        ) : (
                          formatDateDisplay(row.endDate, lang)
                        )}
                      </td>

                      {/* ছুটির দিন */}
                      <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 text-center font-numeric font-semibold text-slate-900 whitespace-nowrap">
                        {editDays > 0
                          ? `${localizeDigits(editDays, lang)} ${isEn ? 'days' : 'দিন'}`
                          : '—'}
                      </td>

                      {/* মন্তব্য */}
                      <td
                        className={`py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 font-semibold whitespace-nowrap ${
                          effectiveStatus === 'absent'
                            ? 'text-red-700 print:text-slate-950'
                            : effectiveStatus === 'active'
                            ? 'text-slate-900 print:text-slate-950'
                            : 'text-emerald-700 print:text-slate-950'
                        }`}
                      >
                        {effectiveStatus === 'absent'
                          ? isEn
                            ? 'Absent'
                            : 'অনুপস্থিত'
                          : effectiveStatus === 'active'
                          ? isEn
                            ? 'On Leave'
                            : 'ছুটিতে রয়েছে'
                          : isEn
                          ? 'Leave Completed'
                          : 'ছুটি কাটিয়েছে'}
                      </td>

                      {/* Edit & Delete Actions */}
                      <td className="no-print py-0.5 px-2 text-center whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => saveEdit(row.id)}
                              disabled={
                                !editDraft.startDate ||
                                Boolean(
                                  editDraft.endDate &&
                                    editDraft.endDate < editDraft.startDate
                                )
                              }
                              title={isEn ? 'Save' : 'সংরক্ষণ'}
                              className="p-1 text-white bg-emerald-700 rounded hover:bg-emerald-800 disabled:opacity-50"
                            >
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              title={isEn ? 'Cancel' : 'বাতিল'}
                              className="p-1 text-slate-700 bg-slate-200 rounded hover:bg-slate-300"
                            >
                              <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        ) : confirmDeleteId === row.id ? (
                          <div className="inline-flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteLeave(row.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2 py-0.5 text-[11px] font-semibold bg-red-700 text-white rounded hover:bg-red-800"
                            >
                              {isEn ? 'Yes' : 'হ্যাঁ'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-0.5 text-[11px] font-medium bg-slate-200 text-slate-700 rounded hover:bg-slate-300"
                            >
                              {isEn ? 'No' : 'না'}
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center justify-center gap-1">
                            {(row.status === 'active' ||
                              row.status === 'absent') && (
                              <button
                                type="button"
                                onClick={() => startEdit(row)}
                                title={isEn ? 'Edit' : 'তথ্য সম্পাদনা'}
                                aria-label={isEn ? 'Edit' : 'তথ্য সম্পাদনা'}
                                className="p-1 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100 transition-colors"
                              >
                                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                            {(row.status === 'completed' ||
                              row.status === 'absent') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(null);
                                  setConfirmDeleteId(row.id);
                                }}
                                title={isEn ? 'Delete' : 'মুছুন'}
                                aria-label={isEn ? 'Delete' : 'মুছুন'}
                                className="p-1 text-slate-400 hover:text-red-700 rounded hover:bg-red-50 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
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
