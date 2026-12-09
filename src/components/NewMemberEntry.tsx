import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  ActiveView,
  AppLang,
  CompanySettings,
  DESIGNATIONS,
  Designation,
  FormerStaffMember,
  MonthlySalaryData,
  StaffMember,
  compareCardSeniority,
  formatAmount,
} from '../types/payroll';
import {
  formatMonthYearByLang,
  formatSerialNumber,
  getDesignationLabel,
  getLocalizedCompanySettings,
  getLocalizedSampleText,
  localizeDigits,
} from '../utils/i18n';
import {
  findMemberByNidOrPhone,
  normalizeIdentifier,
} from '../utils/search';
import {
  getCardPlaceholderForDesignation,
  getCardRuleHintForDesignation,
  getNextSerialCardNoForDesignation,
  normalizeCardNumber,
  validateCardNumberForDesignation,
} from '../utils/cardNumber';
import { ArrowLeft, CheckCircle2, UserPlus } from 'lucide-react';
import MonthNavigator from './MonthNavigator';

interface NewMemberEntryProps {
  existingStaff: StaffMember[];
  formerStaff?: FormerStaffMember[];
  monthKey: string;
  onChangeMonth: (monthKey: string) => void;
  companySettings: CompanySettings;
  onAddMember: (
    member: Omit<StaffMember, 'id'>,
    initialMonthEntry: MonthlySalaryData
  ) => void;
  onRestoreFormerMember?: (formerId: string) => StaffMember | null;
  onNavigate: (view: ActiveView) => void;
  lang?: AppLang;
}

const NEW_MEMBER_DRAFT_KEY = 'security_payroll_new_member_draft_v1';

interface NewMemberDraft {
  cardNo: string;
  designation: Designation;
  name: string;
  phone: string;
  nidNumber: string;
  accountNumber: string;
  joiningDate: string;
  otherNote: string;
  basicSalary: string;
  overtime: string;
  allowance: string;
  replacementDuty: string;
  bonus: string;
  replacementDeduction: string;
  otherDeduction: string;
  remarks: string;
}

function loadNewMemberDraft(): Partial<NewMemberDraft> {
  try {
    const raw = localStorage.getItem(NEW_MEMBER_DRAFT_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<NewMemberDraft>;
  } catch {
    return {};
  }
}

export default function NewMemberEntry({
  existingStaff,
  formerStaff = [],
  monthKey,
  onChangeMonth,
  companySettings,
  onAddMember,
  onRestoreFormerMember,
  onNavigate,
  lang = 'bn',
}: NewMemberEntryProps) {
  const isEn = lang === 'en';
  const displaySettings = useMemo(
    () => getLocalizedCompanySettings(companySettings, lang),
    [companySettings, lang]
  );

  const [initialDraft] = useState<Partial<NewMemberDraft>>(() =>
    loadNewMemberDraft()
  );

  const [designation, setDesignation] = useState<Designation>(
    () => initialDraft.designation ?? 'গার্ড'
  );
  const [cardNo, setCardNo] = useState(() => {
    if (initialDraft.cardNo?.trim()) return initialDraft.cardNo;
    return getNextSerialCardNoForDesignation(
      initialDraft.designation ?? 'গার্ড',
      existingStaff
    );
  });
  const [isCardManuallyEdited, setIsCardManuallyEdited] = useState<boolean>(() => {
    if (!initialDraft.cardNo?.trim()) return false;
    const autoCard = getNextSerialCardNoForDesignation(
      initialDraft.designation ?? 'গার্ড',
      existingStaff
    );
    return normalizeCardNumber(initialDraft.cardNo) !== autoCard;
  });
  const [name, setName] = useState(() => initialDraft.name ?? '');
  const [phone, setPhone] = useState(() => initialDraft.phone ?? '');
  const [nidNumber, setNidNumber] = useState(
    () => initialDraft.nidNumber ?? ''
  );
  const [accountNumber, setAccountNumber] = useState(
    () => initialDraft.accountNumber ?? ''
  );
  const [joiningDate, setJoiningDate] = useState(
    () => initialDraft.joiningDate ?? ''
  );
  const [otherNote, setOtherNote] = useState(
    () => initialDraft.otherNote ?? ''
  );

  const [basicSalary, setBasicSalary] = useState<string>(
    () => initialDraft.basicSalary ?? '16000'
  );
  const [overtime, setOvertime] = useState<string>(
    () => initialDraft.overtime ?? ''
  );
  const [allowance, setAllowance] = useState<string>(
    () => initialDraft.allowance ?? ''
  );
  const [replacementDuty, setReplacementDuty] = useState<string>(
    () => initialDraft.replacementDuty ?? ''
  );
  const [bonus, setBonus] = useState<string>(() => initialDraft.bonus ?? '');
  const [replacementDeduction, setReplacementDeduction] = useState<string>(
    () => initialDraft.replacementDeduction ?? ''
  );
  const [otherDeduction, setOtherDeduction] = useState<string>(
    () => initialDraft.otherDeduction ?? ''
  );
  const [remarks, setRemarks] = useState(() => initialDraft.remarks ?? '');

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successName, setSuccessName] = useState<string | null>(null);
  const [dismissedFormerKey, setDismissedFormerKey] = useState<string | null>(null);

  useEffect(() => {
    if (!successName) return;
    const timer = window.setTimeout(() => {
      setSuccessName(null);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [successName]);

  useEffect(() => {
    try {
      const payload: NewMemberDraft = {
        cardNo,
        designation,
        name,
        phone,
        nidNumber,
        accountNumber,
        joiningDate,
        otherNote,
        basicSalary,
        overtime,
        allowance,
        replacementDuty,
        bonus,
        replacementDeduction,
        otherDeduction,
        remarks,
      };
      localStorage.setItem(NEW_MEMBER_DRAFT_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    cardNo,
    designation,
    name,
    phone,
    nidNumber,
    accountNumber,
    joiningDate,
    otherNote,
    basicSalary,
    overtime,
    allowance,
    replacementDuty,
    bonus,
    replacementDeduction,
    otherDeduction,
    remarks,
  ]);

  const numBasic = Number(basicSalary) || 0;
  const numOvertime = Number(overtime) || 0;
  const numAllowance = Number(allowance) || 0;
  const numReplacementDuty = Number(replacementDuty) || 0;
  const numBonus = Number(bonus) || 0;
  const numReplacementDeduction = Number(replacementDeduction) || 0;
  const numOtherDeduction = Number(otherDeduction) || 0;

  const grossTotal =
    numBasic + numOvertime + numAllowance + numReplacementDuty + numBonus;
  const totalDeduction = numReplacementDeduction + numOtherDeduction;
  const netSalary = grossTotal - totalDeduction;

  const isDuplicateCard = useMemo(() => {
    const normalized = normalizeCardNumber(cardNo).toLowerCase();
    if (!normalized) return false;
    return existingStaff.some(
      (s) => normalizeCardNumber(s.cardNo).toLowerCase() === normalized
    );
  }, [cardNo, existingStaff]);

  const cardValidation = useMemo(() => {
    if (!cardNo.trim()) return null;
    return validateCardNumberForDesignation(cardNo, designation, lang);
  }, [cardNo, designation, lang]);

  const matchedActiveMember = useMemo(
    () => findMemberByNidOrPhone(existingStaff, phone, nidNumber),
    [existingStaff, phone, nidNumber]
  );

  const matchedFormerMember = useMemo(() => {
    if (matchedActiveMember) return null;
    return findMemberByNidOrPhone(formerStaff, phone, nidNumber);
  }, [matchedActiveMember, formerStaff, phone, nidNumber]);

  const currentFormerMatchKey = matchedFormerMember
    ? `${matchedFormerMember.id}::${normalizeIdentifier(phone)}::${normalizeIdentifier(nidNumber)}`
    : null;

  const showFormerRestorePrompt =
    Boolean(matchedFormerMember) &&
    dismissedFormerKey !== currentFormerMatchKey;

  const handleConfirmRestoreFormer = (former: FormerStaffMember) => {
    if (!onRestoreFormerMember) return;
    const restored = onRestoreFormerMember(former.id);
    if (!restored) return;

    setErrorMsg(null);
    setDismissedFormerKey(null);
    setSuccessName(
      `${restored.name} (${isEn ? 'Card No.' : 'কার্ড নং'}: ${localizeDigits(restored.cardNo, lang)})`
    );
    setIsCardManuallyEdited(false);
    setCardNo(
      getNextSerialCardNoForDesignation(designation, [...existingStaff, restored])
    );
    setName('');
    setAccountNumber('');
    setPhone('');
    setNidNumber('');
    setJoiningDate('');
    setOtherNote('');
    setOvertime('');
    setAllowance('');
    setReplacementDuty('');
    setBonus('');
    setReplacementDeduction('');
    setOtherDeduction('');
    setRemarks('');
  };

  const seniorityPreviewList = useMemo(() => {
    const trimmedCard = cardNo.trim();
    const list: {
      id: string;
      cardNo: string;
      name: string;
      designation: Designation;
      isPreviewNew: boolean;
    }[] = existingStaff.map((s) => ({
      id: s.id,
      cardNo: s.cardNo,
      name: getLocalizedSampleText(s.name, lang),
      designation: s.designation,
      isPreviewNew: false,
    }));

    if (trimmedCard) {
      list.push({
        id: '__preview__',
        cardNo: trimmedCard,
        name: name.trim() || (isEn ? 'New Member' : 'নতুন সদস্য'),
        designation,
        isPreviewNew: true,
      });
    }

    return list.sort((a, b) => compareCardSeniority(a.cardNo, b.cardNo));
  }, [existingStaff, cardNo, name, designation, isEn, lang]);

  const handleDesignationSelect = (role: Designation) => {
    setDesignation(role);
    if (role === 'অফিসার') {
      setBasicSalary('35000');
    } else if (role === 'ইনচার্জ' || role === 'সিকিউরিটি ইনচার্জ') {
      setBasicSalary('25000');
    } else if (role === 'সুপারভাইজার') {
      setBasicSalary('20000');
    } else if (role === 'গার্ড') {
      setBasicSalary('16000');
    }
    if (!isCardManuallyEdited) {
      setCardNo(getNextSerialCardNoForDesignation(role, existingStaff));
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessName(null);

    if (matchedActiveMember) {
      setErrorMsg(
        isEn
          ? 'This person is already listed'
          : 'এই ব্যক্তি পূর্ব থেকেই তালিকাভুক্ত রয়েছেন'
      );
      return;
    }

    if (matchedFormerMember) {
      setDismissedFormerKey(null);
      return;
    }

    const trimmedName = name.trim();
    const cardCheck = validateCardNumberForDesignation(
      cardNo,
      designation,
      lang
    );

    if (!cardCheck.valid) {
      setErrorMsg(
        cardCheck.error ??
          (isEn ? 'Invalid Card No.' : 'কার্ড নাম্বার সঠিক নয়।')
      );
      return;
    }
    const trimmedCard = cardCheck.normalized;
    if (isDuplicateCard) {
      setErrorMsg(
        isEn
          ? `Card No. "${localizeDigits(trimmedCard, lang)}" already exists. Please use a different Card No.`
          : `কার্ড নং "${localizeDigits(trimmedCard, lang)}" ইতিমধ্যেই তালিকায় রয়েছে। অনুগ্রহ করে ভিন্ন কার্ড নং দিন।`
      );
      return;
    }
    if (!trimmedName) {
      setErrorMsg(
        isEn ? 'Please enter member name.' : 'অনুগ্রহ করে সদস্যের নাম লিখুন।'
      );
      return;
    }

    onAddMember(
      {
        cardNo: trimmedCard,
        designation,
        name: trimmedName,
        defaultBasicSalary: numBasic,
        accountNumber: accountNumber.trim() || undefined,
        phone: phone.trim() || undefined,
        nidNumber: nidNumber.trim() || undefined,
        joiningDate: joiningDate || undefined,
        otherNote: otherNote.trim() || undefined,
      },
      {
        basicSalary: numBasic,
        overtime: numOvertime,
        allowance: numAllowance,
        replacementDuty: numReplacementDuty,
        bonus: numBonus,
        replacementDeduction: numReplacementDeduction,
        otherDeduction: numOtherDeduction,
        remarks: remarks.trim(),
      }
    );

    setSuccessName(
      `${trimmedName} (${isEn ? 'Card No.' : 'কার্ড নং'}: ${localizeDigits(trimmedCard, lang)})`
    );
    setIsCardManuallyEdited(false);
    setCardNo(
      getNextSerialCardNoForDesignation(designation, [
        ...existingStaff,
        {
          id: '__just_added__',
          cardNo: trimmedCard,
          designation,
          name: trimmedName,
          defaultBasicSalary: numBasic,
        },
      ])
    );
    setName('');
    setAccountNumber('');
    setPhone('');
    setNidNumber('');
    setJoiningDate('');
    setOtherNote('');
    setOvertime('');
    setAllowance('');
    setReplacementDuty('');
    setBonus('');
    setReplacementDeduction('');
    setOtherDeduction('');
    setRemarks('');
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight text-balance">
            {isEn
              ? 'New Member Entry (Guard, Supervisor & Incharge)'
              : 'নতুন সদস্য এন্ট্রি (গার্ড, সুপারভাইজার ও ইনচার্জ)'}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {isEn ? (
              <>
                New members are added directly to the{' '}
                <span className="font-semibold text-slate-800">
                  {formatMonthYearByLang(monthKey, lang)}
                </span>{' '}
                salary sheet and ordered by Card No. seniority in PDF.
              </>
            ) : (
              <>
                নতুন সদস্য যুক্ত করলে তা সরাসরি{' '}
                <span className="font-semibold text-slate-800">
                  {formatMonthYearByLang(monthKey, lang)}
                </span>{' '}
                এর বেতন শীটে এবং কার্ড নং সিনিয়রিটি অনুযায়ী পিডিএফে যুক্ত হবে।
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <MonthNavigator
            monthKey={monthKey}
            onChangeMonth={onChangeMonth}
            compact
            lang={lang}
          />
          <button
            type="button"
            onClick={() => onNavigate('sheet')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>{isEn ? 'Back to Salary Sheet' : 'বেতন শীটে ফিরে যান'}</span>
          </button>
        </div>
      </div>

      {/* 2-Column Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Form Area */}
        <form
          onSubmit={handleSubmit}
          onKeyDown={(e) => {
            if (
              e.key === 'Enter' &&
              (e.target as HTMLElement | null)?.tagName === 'INPUT'
            ) {
              e.preventDefault();
            }
          }}
          className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-6 space-y-6 flex flex-col justify-between"
        >
          <div className="space-y-6">
            {errorMsg && (
              <div
                role="alert"
                className="p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-md"
              >
                {errorMsg}
              </div>
            )}

            {successName && (
              <div
                role="status"
                className="p-3.5 text-sm text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-md flex flex-wrap items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2">
                  <CheckCircle2
                    className="w-4 h-4 text-emerald-700 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    <strong>{successName}</strong>{' '}
                    {isEn ? 'added successfully.' : 'সফলভাবে যুক্ত হয়েছে।'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('pdf')}
                  className="text-xs font-semibold text-emerald-900 underline underline-offset-2 hover:text-emerald-700"
                >
                  {isEn ? 'View PDF Preview' : 'PDF প্রিভিউ দেখুন'}
                </button>
              </div>
            )}

            {/* Section 1: Identity & Card Seniority */}
            <div className="space-y-4">
              <h2 className="text-base font-semibold text-slate-900 pb-2 border-b border-slate-100">
                {isEn
                  ? 'Member Identity & Designation'
                  : 'সদস্যের পরিচিতি ও পদবী'}
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label
                    htmlFor="member-card-no"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    {isEn ? 'Card No.' : 'কার্ড নং'}{' '}
                    <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="member-card-no"
                    type="text"
                    required
                    value={cardNo}
                    onChange={(e) => {
                      setCardNo(e.target.value);
                      setIsCardManuallyEdited(true);
                      setErrorMsg(null);
                    }}
                    placeholder={getCardPlaceholderForDesignation(designation, lang)}
                    className={`w-full px-3 py-2 text-sm font-numeric border rounded-md focus:outline-none focus:ring-2 ${
                      isDuplicateCard || (cardValidation && !cardValidation.valid)
                        ? 'border-red-400 focus:ring-red-600 bg-red-50/40'
                        : 'border-slate-300 focus:ring-slate-900'
                    }`}
                  />
                  {isDuplicateCard ? (
                    <p className="mt-1 text-xs text-red-700">
                      {isEn
                        ? 'This Card No. already exists'
                        : 'এই কার্ড নং আগে থেকেই আছে'}
                    </p>
                  ) : cardValidation && !cardValidation.valid ? (
                    <p className="mt-1 text-xs text-red-700">
                      {cardValidation.error}
                    </p>
                  ) : (
                    <p className="mt-1 text-[11px] text-slate-500">
                      {getCardRuleHintForDesignation(designation, lang)}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="member-designation"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    {isEn ? 'Designation' : 'পদবী'}{' '}
                    <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="member-designation"
                    type="text"
                    required
                    list="new-member-designation-options"
                    value={designation}
                    onChange={(e) => handleDesignationSelect(e.target.value)}
                    placeholder={isEn ? 'Enter designation' : 'পদবী লিখুন'}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                  <datalist id="new-member-designation-options">
                    {DESIGNATIONS.map((role) => (
                      <option key={role} value={role} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label
                    htmlFor="member-account-no"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    {isEn ? 'Account Number' : 'একাউন্ট নাম্বার'}
                  </label>
                  <input
                    id="member-account-no"
                    type="text"
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)}
                    placeholder={
                      isEn ? 'Bank / Account No.' : 'ব্যাংক/একাউন্ট নম্বর'
                    }
                    className="w-full px-3 py-2 text-sm font-numeric border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="member-phone"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    {isEn ? 'Mobile Number (Optional)' : 'মোবাইল নম্বর (ঐচ্ছিক)'}
                  </label>
                  <input
                    id="member-phone"
                    type="text"
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      setErrorMsg(null);
                      setDismissedFormerKey(null);
                    }}
                    placeholder={isEn ? '017XX-XXXXXX' : '০১৭XX-XXXXXX'}
                    className="w-full px-3 py-2 text-sm font-numeric border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label
                    htmlFor="member-name"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    {isEn ? 'Full Name' : 'পূর্ণ নাম'}{' '}
                    <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="member-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={isEn ? 'Enter full name' : 'পূর্ণ নাম লিখুন'}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="member-nid-no"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    {isEn ? 'NID / Birth Reg. No.' : 'NID নাম্বার'}
                  </label>
                  <input
                    id="member-nid-no"
                    type="text"
                    value={nidNumber}
                    onChange={(e) => {
                      setNidNumber(e.target.value);
                      setErrorMsg(null);
                      setDismissedFormerKey(null);
                    }}
                    placeholder={
                      isEn
                        ? 'NID or Birth Reg. No.'
                        : 'জাতীয় পরিচয় পত্র / জন্ম নিবন্ধন'
                    }
                    className="w-full px-3 py-2 text-sm font-numeric border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="member-joining-date"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    {isEn ? 'Joining Date' : 'যোগদানের তারিখ'}
                  </label>
                  <input
                    id="member-joining-date"
                    type="date"
                    value={joiningDate}
                    onChange={(e) => setJoiningDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-numeric border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="member-other-note"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    {isEn
                      ? 'Other Info (Post / Dept)'
                      : 'অন্যান্য তথ্য (পোস্ট/বিভাগ)'}
                  </label>
                  <input
                    id="member-other-note"
                    type="text"
                    value={otherNote}
                    onChange={(e) => setOtherNote(e.target.value)}
                    placeholder={
                      isEn ? 'e.g. Main Gate Duty' : 'যেমন: মেইন গেট ডিউটি'
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
              </div>
            </div>

            {/* Section 2: Salary Figures */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <h2 className="text-base font-semibold text-slate-900">
                  {isEn
                    ? `Salary & Deduction Figures (${formatMonthYearByLang(monthKey, lang)})`
                    : `বেতন ও ভাতা-কর্তন হিসাব (${formatMonthYearByLang(monthKey, lang)})`}
                </h2>
                <span className="text-xs text-slate-500">
                  {isEn
                    ? 'You can save with just the basic salary if needed'
                    : 'প্রয়োজন হলে শুধু বেসিক বেতন দিয়েও সংরক্ষণ করতে পারবেন'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <label
                    htmlFor="entry-basic"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    {isEn ? 'Basic Salary (৳)' : 'বেসিক বেতন (৳)'}
                  </label>
                  <input
                    id="entry-basic"
                    type="number"
                    min={0}
                    value={basicSalary}
                    onChange={(e) => setBasicSalary(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-numeric text-right border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="entry-overtime"
                    className="block text-xs font-semibold text-emerald-800 mb-1.5"
                  >
                    {isEn ? 'Overtime (+)' : 'ওভারটাইম (+)'}
                  </label>
                  <input
                    id="entry-overtime"
                    type="number"
                    min={0}
                    value={overtime}
                    onChange={(e) => setOvertime(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-numeric text-right border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="entry-allowance"
                    className="block text-xs font-semibold text-emerald-800 mb-1.5"
                  >
                    {displaySettings.col7Label} (+)
                  </label>
                  <input
                    id="entry-allowance"
                    type="number"
                    min={0}
                    value={allowance}
                    onChange={(e) => setAllowance(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-numeric text-right border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="entry-rep-duty"
                    className="block text-xs font-semibold text-emerald-800 mb-1.5"
                  >
                    {isEn ? 'Replacement Duty (+)' : 'বদলি ডিউটি (+)'}
                  </label>
                  <input
                    id="entry-rep-duty"
                    type="number"
                    min={0}
                    value={replacementDuty}
                    onChange={(e) => setReplacementDuty(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-numeric text-right border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="entry-bonus"
                    className="block text-xs font-semibold text-emerald-800 mb-1.5"
                  >
                    {isEn ? 'Bonus (+)' : 'বোনাস (+)'}
                  </label>
                  <input
                    id="entry-bonus"
                    type="number"
                    min={0}
                    value={bonus}
                    onChange={(e) => setBonus(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-numeric text-right border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="entry-rep-deduct"
                    className="block text-xs font-semibold text-red-800 mb-1.5"
                  >
                    {isEn ? 'Replacement Ded. (−)' : 'বদলি কর্তন (−)'}
                  </label>
                  <input
                    id="entry-rep-deduct"
                    type="number"
                    min={0}
                    value={replacementDeduction}
                    onChange={(e) => setReplacementDeduction(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-numeric text-right border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="entry-other-deduct"
                    className="block text-xs font-semibold text-red-800 mb-1.5"
                  >
                    {isEn ? 'Other Ded. (−)' : 'অন্যান্য কর্তন (−)'}
                  </label>
                  <input
                    id="entry-other-deduct"
                    type="number"
                    min={0}
                    value={otherDeduction}
                    onChange={(e) => setOtherDeduction(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-numeric text-right border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="entry-remarks"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    {isEn ? 'Remarks' : 'মন্তব্য'}
                  </label>
                  <input
                    id="entry-remarks"
                    type="text"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder={isEn ? 'e.g. New Joiner' : 'যেমন: নতুন নিয়োগ'}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Live One-Line Calculation Preview & Submit */}
          <div className="pt-4 border-t border-slate-200 space-y-4">
            <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <div>
                  <span className="text-slate-500">
                    {isEn ? 'Total Earnings:' : 'মোট উপার্জন:'}
                  </span>{' '}
                  <span className="font-numeric font-semibold text-emerald-700">
                    + ৳ {formatAmount(grossTotal, lang)}
                  </span>
                </div>
                <span className="text-slate-300" aria-hidden="true">
                  |
                </span>
                <div>
                  <span className="text-slate-500">
                    {isEn ? 'Total Deduction:' : 'মোট কর্তন:'}
                  </span>{' '}
                  <span className="font-numeric font-semibold text-red-700">
                    − ৳ {formatAmount(totalDeduction, lang)}
                  </span>
                </div>
              </div>

              <div className="text-sm">
                <span className="text-slate-600 font-medium">
                  {isEn ? 'Net Salary: ' : 'নিট মোট বেতন: '}
                </span>
                <span className="font-numeric text-lg font-bold text-slate-900">
                  ৳ {formatAmount(netSalary, lang)}
                </span>
              </div>
            </div>

            {matchedActiveMember && (
              <div
                role="alert"
                className="p-3.5 text-sm text-red-900 bg-red-50 border border-red-200 rounded-md space-y-0.5"
              >
                <p className="font-semibold">
                  {isEn
                    ? 'This person is already listed'
                    : 'এই ব্যক্তি পূর্ব থেকেই তালিকাভুক্ত রয়েছেন'}
                </p>
                <p className="text-xs text-red-700">
                  {getLocalizedSampleText(matchedActiveMember.name, lang)} ·{' '}
                  {getDesignationLabel(matchedActiveMember.designation, lang)} (
                  {isEn ? 'Card No.' : 'কার্ড নং'}:{' '}
                  {localizeDigits(matchedActiveMember.cardNo, lang)})
                </p>
              </div>
            )}

            {showFormerRestorePrompt && matchedFormerMember && (
              <div
                role="alert"
                className="p-4 bg-amber-50 border border-amber-300 rounded-md space-y-2.5 text-amber-950"
              >
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold">
                    {isEn
                      ? 'This person\'s information is in the "Former Members" list'
                      : 'এই ব্যক্তির তথ্য "প্রাক্তন সদস্য" তালিকায় যুক্ত রয়েছে'}
                  </p>
                  <p className="text-xs text-amber-800">
                    {getLocalizedSampleText(matchedFormerMember.name, lang)} ·{' '}
                    {getDesignationLabel(matchedFormerMember.designation, lang)} (
                    {isEn ? 'Card No.' : 'কার্ড নং'}:{' '}
                    {localizeDigits(matchedFormerMember.cardNo, lang)})
                  </p>
                </div>

                <div className="pt-1.5 border-t border-amber-200/80 space-y-1.5">
                  <p className="text-xs font-bold text-slate-900">
                    {isEn ? 'Add' : 'যোগ করুন'}
                  </p>
                  <div className="flex flex-col items-start gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        handleConfirmRestoreFormer(matchedFormerMember)
                      }
                      className="min-w-[88px] px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded hover:bg-slate-800 transition-colors text-center"
                    >
                      {isEn ? 'Yes' : 'হ্যাঁ'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDismissedFormerKey(currentFormerMatchKey)
                      }
                      className="min-w-[88px] px-3.5 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded hover:bg-slate-100 transition-colors text-center"
                    >
                      {isEn ? 'No' : 'না'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-3">
              <button
                type="submit"
                disabled={
                  isDuplicateCard ||
                  Boolean(matchedActiveMember) ||
                  Boolean(cardValidation && !cardValidation.valid)
                }
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                <UserPlus className="w-4 h-4" aria-hidden="true" />
                <span>
                  {isEn
                    ? 'Save Member & Add to Sheet'
                    : 'সদস্য সংরক্ষণ ও শীটে যোগ করুন'}
                </span>
              </button>
            </div>
          </div>
        </form>

        {/* Right Panel: Live Seniority Placement Preview */}
        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
          <div className="pb-3 border-b border-slate-100">
            <h2 className="text-base font-semibold text-slate-900">
              {isEn
                ? 'Card No. Seniority Order (Preview)'
                : 'কার্ড নং সিনিয়রিটি ক্রম (প্রিভিউ)'}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {isEn
                ? 'Enter a Card No. to see where the new member will appear in the PDF sheet.'
                : 'কার্ড নাম্বার দিলে এখানে দেখতে পাবেন পিডিএফ শীটে নতুন সদস্যের অবস্থান কোন সিরিয়ালে থাকবে।'}
            </p>
          </div>

          <div className="mt-3 flex-1 overflow-y-auto max-h-[440px] divide-y divide-slate-100">
            {seniorityPreviewList.map((item, idx) => (
              <div
                key={item.id}
                className={`py-2.5 px-2.5 flex items-center justify-between gap-2 text-xs rounded ${
                  item.isPreviewNew
                    ? 'bg-slate-900 text-white font-semibold my-1'
                    : 'text-slate-700'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-6 text-center ${
                      isEn ? 'font-numeric' : 'tabular-nums'
                    } font-semibold shrink-0 ${
                      item.isPreviewNew ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    {formatSerialNumber(idx + 1, lang)}.
                  </span>
                  <span className="font-numeric font-semibold shrink-0">
                    #{localizeDigits(item.cardNo, lang)}
                  </span>
                  <span className="truncate">{item.name}</span>
                </div>
                <span
                  className={`shrink-0 text-[11px] ${
                    item.isPreviewNew ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  {getDesignationLabel(item.designation, lang)}
                </span>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
