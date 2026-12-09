import { useMemo, useState } from 'react';
import {
  AppLang,
  CompanySettings,
  DEPARTURE_REASON_OPTIONS,
  DepartureReason,
  FormerStaffMember,
  formatAmountOrEmpty,
  getDepartureReasonLabel,
  normalizeDepartureReason,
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
} from '../utils/search';
import { Printer, Search, Trash2, X } from 'lucide-react';

interface FormerMembersViewProps {
  formerStaff: FormerStaffMember[];
  onUpdateFormerStaff: (
    id: string,
    patch: Partial<Pick<FormerStaffMember, 'departureReason' | 'otherNote'>>
  ) => void;
  onDeletePermanent: (id: string) => void;
  companySettings: CompanySettings;
  lang?: AppLang;
}

type ReasonFilter = 'all' | DepartureReason;

function formatDateDisplay(dateStr?: string, lang: AppLang = 'en'): string {
  if (!dateStr) return '—';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return localizeDigits(dateStr, lang);
  return localizeDigits(`${parts[2]}-${parts[1]}-${parts[0]}`, lang);
}

export default function FormerMembersView({
  formerStaff,
  onUpdateFormerStaff,
  onDeletePermanent,
  companySettings,
  lang = 'bn',
}: FormerMembersViewProps) {
  const isEn = lang === 'en';
  const [reasonFilter, setReasonFilter] = useState<ReasonFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const displaySettings = useMemo(
    () => getLocalizedCompanySettings(companySettings, lang),
    [companySettings, lang]
  );

  const activeSignatures = useMemo(
    () => getActiveSignatures(companySettings, lang),
    [companySettings, lang]
  );
  const signatureGridClass = getSignatureGridClass(activeSignatures.length);

  const sortedFormer = useMemo(() => {
    return [...formerStaff].sort((a, b) =>
      (b.archivedDate || '').localeCompare(a.archivedDate || '')
    );
  }, [formerStaff]);

  const counts = useMemo(() => {
    const byReason: Record<DepartureReason, number> = {
      resignation: 0,
      discharge: 0,
      dismissal: 0,
      absconding: 0,
    };
    sortedFormer.forEach((m) => {
      const reason = normalizeDepartureReason(m.departureReason);
      byReason[reason] += 1;
    });
    return {
      total: sortedFormer.length,
      ...byReason,
    };
  }, [sortedFormer]);

  const filteredIndexedList = useMemo(() => {
    const byReason =
      reasonFilter === 'all'
        ? sortedFormer
        : sortedFormer.filter(
            (member) =>
              normalizeDepartureReason(member.departureReason) === reasonFilter
          );

    return filterIndexedListWithSerialSearch(
      byReason,
      searchQuery,
      (member, q) => {
        const localizedName = getLocalizedSampleText(member.name, lang);
        const localizedDesignation = getDesignationLabel(
          member.designation,
          lang
        );
        return (
          matchesSearchField(member.cardNo, q) ||
          matchesSearchField(member.name, q) ||
          matchesSearchField(localizedName, q) ||
          matchesSearchField(member.designation, q) ||
          matchesSearchField(localizedDesignation, q) ||
          matchesSearchField(member.phone, q) ||
          matchesSearchField(member.nidNumber, q) ||
          matchesSearchField(member.accountNumber, q)
        );
      },
      (member) => [member.cardNo, member.nidNumber]
    );
  }, [sortedFormer, reasonFilter, searchQuery, lang]);

  const filteredList = useMemo(
    () => filteredIndexedList.map((entry) => entry.item),
    [filteredIndexedList]
  );

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header */}
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[clamp(1.05rem,4.4vw,1.65rem)] font-bold text-slate-900 tracking-tight leading-tight whitespace-nowrap">
            {displaySettings.companyName}
          </h1>
          <p className="text-sm sm:text-base font-semibold text-slate-600 mt-1 leading-snug">
            {isEn ? 'Former Members Archive' : 'প্রাক্তন সদস্যদের তালিকা'}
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
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg p-3">
        <div
          role="group"
          aria-label={isEn ? 'Filter by reason for removal' : 'অপসারণের কারণ অনুযায়ী ফিল্টার'}
          className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md"
        >
          <button
            type="button"
            onClick={() => setReasonFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              reasonFilter === 'all'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {isEn ? 'All' : 'সকল'} ({localizeDigits(counts.total, lang)})
          </button>
          {DEPARTURE_REASON_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setReasonFilter(opt.value)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                reasonFilter === opt.value
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isEn ? opt.en : opt.bn} ({localizeDigits(counts[opt.value], lang)})
            </button>
          ))}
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

      {/* Former Members Table */}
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
              {isEn ? 'Former Members Archive' : 'প্রাক্তন সদস্যদের তালিকা'}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-700">
            <span>
              {isEn ? 'Order:' : 'বিন্যাস:'}{' '}
              {isEn
                ? 'Latest Departure First'
                : 'সর্বশেষ বিদায়ের তারিখ অনুযায়ী'}
            </span>
            <span>
              {isEn ? 'Total Former Members:' : 'মোট প্রাক্তন সদস্য:'}{' '}
              <strong className="font-numeric">
                {localizeDigits(filteredList.length, lang)}
              </strong>{' '}
              {isEn ? '' : 'জন'}
            </span>
          </div>
        </div>

        {filteredList.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2">
            <p className="text-base font-semibold text-slate-900">
              {formerStaff.length === 0
                ? isEn
                  ? 'No former members recorded yet'
                  : 'এখনো কোনো প্রাক্তন সদস্যের তথ্য জমা হয়নি'
                : isEn
                ? 'No matching records found'
                : 'ফিল্টার বা অনুসন্ধানের সাথে মিলে এমন কোনো তথ্য পাওয়া যায়নি'}
            </p>
            <p className="text-sm text-slate-500">
              {formerStaff.length === 0
                ? isEn
                  ? 'When a member is deleted from the Member List, their details are permanently saved here.'
                  : 'সদস্য তালিকা থেকে কোনো সদস্যকে মুছে ফেললে তার তথ্য এখানে স্থায়ীভাবে জমা থাকবে।'
                : isEn
                ? 'Try changing the filter or search query.'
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
                  <th className="py-2 px-2.5 w-32 border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap">
                    {isEn ? 'Designation' : 'পদবী'}
                  </th>
                  <th className="py-2 px-2.5 min-w-[165px] border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap">
                    {isEn ? 'Name' : 'নাম'}
                  </th>
                  <th className="py-2 px-2.5 w-28 text-right border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap">
                    {isEn ? 'Basic Salary (৳)' : 'মূল বেতন (৳)'}
                  </th>
                  <th className="py-2 px-2.5 w-32 border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap">
                    {isEn ? 'Mobile Number' : 'মোবাইল নম্বর'}
                  </th>
                  <th className="py-2 px-2.5 w-36 border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap">
                    {isEn ? 'NID Number' : 'NID নাম্বার'}
                  </th>
                  <th className="py-2 px-2.5 w-28 text-center border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap">
                    {isEn ? 'Joining Date' : 'যোগদানের তারিখ'}
                  </th>
                  <th className="py-2 px-2.5 w-28 text-center border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap">
                    {isEn ? 'Left Date' : 'বিদায়ের তারিখ'}
                  </th>
                  <th className="py-2 px-2.5 min-w-[132px] border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap">
                    {isEn ? 'Reason for Removal' : 'অপসারণের কারণ'}
                  </th>
                  <th className="py-2 px-2.5 min-w-[150px] border-r border-slate-200 print:border-r-0 print:border print:border-slate-700 whitespace-nowrap">
                    {isEn ? 'Other' : 'অন্যান্য'}
                  </th>
                  <th className="no-print py-2 px-2.5 w-24 text-center whitespace-nowrap">
                    {isEn ? 'Delete' : 'ডিলিট'}
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200 print:divide-slate-700">
                {filteredIndexedList.map(({ item: member, serialNo }) => {
                  const reason: DepartureReason = normalizeDepartureReason(
                    member.departureReason
                  );
                  return (
                    <tr
                      key={member.id}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td
                        className={`py-1 px-2.5 text-center ${
                          isEn ? 'font-numeric' : 'tabular-nums'
                        } font-semibold text-slate-900 border-r border-slate-200 print:border print:border-slate-700`}
                      >
                        {formatSerialNumber(serialNo, lang)}
                      </td>
                      <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 font-numeric font-semibold text-slate-900 whitespace-nowrap">
                        {localizeDigits(member.cardNo, lang)}
                      </td>
                      <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 text-slate-700 print:text-slate-900 whitespace-nowrap font-medium">
                        {getDesignationLabel(member.designation, lang)}
                      </td>
                      <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 font-medium text-slate-900 whitespace-nowrap">
                        {getLocalizedSampleText(member.name, lang)}
                      </td>
                      <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 text-right font-numeric font-semibold text-slate-900 whitespace-nowrap">
                        {formatAmountOrEmpty(member.defaultBasicSalary, lang)}
                      </td>
                      <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 font-numeric text-slate-700 whitespace-nowrap">
                        {localizeDigits(member.phone, lang) || ''}
                      </td>
                      <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 font-numeric text-slate-700 whitespace-nowrap">
                        {localizeDigits(member.nidNumber, lang) || ''}
                      </td>
                      <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 text-center font-numeric text-slate-700 whitespace-nowrap">
                        {formatDateDisplay(member.joiningDate, lang)}
                      </td>
                      <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 text-center font-numeric text-slate-700 whitespace-nowrap">
                        {formatDateDisplay(member.archivedDate, lang)}
                      </td>
                      <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap font-medium">
                        <span
                          className={
                            reason === 'absconding' || reason === 'dismissal'
                              ? 'text-red-700 print:text-slate-950'
                              : 'text-slate-800 print:text-slate-950'
                          }
                        >
                          {getDepartureReasonLabel(reason, lang)}
                        </span>
                      </td>
                      <td className="py-0.5 px-1.5 border-r border-slate-200 print:border-r-0 print:border print:border-slate-700 text-slate-700 text-xs">
                        <input
                          type="text"
                          aria-label={`${member.name} ${isEn ? 'Other' : 'অন্যান্য'}`}
                          value={getLocalizedSampleText(member.otherNote, lang)}
                          onChange={(e) =>
                            onUpdateFormerStaff(member.id, {
                              otherNote: e.target.value,
                            })
                          }
                          placeholder={isEn ? 'Add note' : 'মন্তব্য লিখুন'}
                          className="no-print w-full px-1.5 py-0.5 text-xs bg-transparent border border-transparent hover:border-slate-200 focus:bg-white focus:border-slate-900 rounded focus:outline-none"
                        />
                        <span className="hidden print:inline text-xs">
                          {getLocalizedSampleText(member.otherNote, lang)}
                        </span>
                      </td>
                      <td className="no-print py-0.5 px-2 text-center whitespace-nowrap">
                        {confirmDeleteId === member.id ? (
                          <div className="inline-flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onDeletePermanent(member.id);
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
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(member.id)}
                            title={
                              isEn
                                ? 'Delete permanently from website'
                                : 'চিরতরে মুছে ফেলুন'
                            }
                            aria-label={
                              isEn
                                ? 'Delete permanently from website'
                                : 'চিরতরে মুছে ফেলুন'
                            }
                            className="p-1 text-slate-400 hover:text-red-700 rounded hover:bg-red-50 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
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
