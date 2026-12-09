import {
  AppLang,
  CompanySettings,
  DESIGNATIONS,
  Designation,
  DutyRoleOption,
  SignatureOption,
  StaffMember,
  formatBengaliMonthYear,
} from '../types/payroll';

const ENGLISH_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function formatMonthYearByLang(monthKey: string, lang: AppLang): string {
  if (lang === 'bn') {
    return formatBengaliMonthYear(monthKey);
  }
  const [yearStr, monthStr] = monthKey.split('-');
  const monthIndex = parseInt(monthStr, 10) - 1;
  const monthName = ENGLISH_MONTHS[monthIndex] ?? monthStr;
  return `${monthName} ${yearStr}`;
}

export function getDesignationLabel(
  designation: Designation,
  lang: AppLang
): string {
  if (lang === 'bn') return designation;
  switch (designation) {
    case 'ইনচার্জ':
      return 'Incharge';
    case 'সিকিউরিটি ইনচার্জ':
      return 'Security Incharge';
    case 'সুপারভাইজার':
      return 'Supervisor';
    case 'গার্ড':
      return 'Guard';
    case 'অফিসার':
      return 'Officer';
    default:
      return designation;
  }
}

export function getFilterDesignations(staff: StaffMember[]): Designation[] {
  const seen = new Set<string>(DESIGNATIONS);
  const extras: string[] = [];
  staff.forEach((member) => {
    const trimmed = member.designation.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      extras.push(trimmed);
    }
  });
  return [...DESIGNATIONS, ...extras];
}

export function getRoleOptionLabel(role: DutyRoleOption, lang: AppLang): string {
  if (lang === 'bn') return role;
  switch (role) {
    case 'গার্ড':
      return 'Guard';
    case 'সুপারভাইজার':
      return 'Supervisor';
    case 'ইনচার্জ':
      return 'Incharge';
    case 'অফিসার':
      return 'Officer';
  }
}

export function getRolePluralLabel(role: DutyRoleOption, lang: AppLang): string {
  if (lang === 'bn') return `${role}দের`;
  switch (role) {
    case 'গার্ড':
      return 'Guards';
    case 'সুপারভাইজার':
      return 'Supervisors';
    case 'ইনচার্জ':
      return 'Security Incharges';
    case 'অফিসার':
      return 'Officers';
  }
}

export function getLocalizedCompanySettings(
  settings: CompanySettings,
  lang: AppLang
): CompanySettings {
  const base: CompanySettings = {
    ...settings,
    supervisorLabel: settings.supervisorLabel ?? 'সুপারভাইজার',
    showPreparedBy: settings.showPreparedBy ?? true,
    showSupervisor: settings.showSupervisor ?? false,
    showIncharge: settings.showIncharge ?? true,
    showManagingDirector: settings.showManagingDirector ?? true,
  };
  if (lang === 'bn') {
    return {
      ...base,
      companyPhone: localizeDigits(base.companyPhone, 'bn'),
    };
  }
  return {
    ...base,
    companyName:
      base.companyName === 'অ্যাকিলিস সিকিউরিটি কোম্পানি লিঃ'
        ? 'Achilles Security Company Ltd.'
        : base.companyName,
    companyAddress:
      base.companyAddress === 'বাড়ি-২৪, রোড-০৭, সেক্টর-০৪, উত্তরা, ঢাকা-১২৩০'
        ? 'House-24, Road-07, Sector-04, Uttara, Dhaka-1230'
        : base.companyAddress,
    companyPhone:
      base.companyPhone === '০১৭০০-০০০০০০'
        ? '01700-000000'
        : localizeDigits(base.companyPhone, 'en'),
    sheetTitle:
      base.sheetTitle === 'মাসিক বেতন ও ভাতা হিসাব বিবরণী'
        ? 'Monthly Salary & Allowance Statement'
        : base.sheetTitle,
    col7Label: base.col7Label === 'ভাতা' ? 'Allowance' : base.col7Label,
    preparedByLabel:
      base.preparedByLabel === 'প্রস্তুতকারক'
        ? 'Prepared By'
        : base.preparedByLabel,
    supervisorLabel:
      base.supervisorLabel === 'সুপারভাইজার'
        ? 'Supervisor'
        : base.supervisorLabel,
    verifiedByLabel:
      base.verifiedByLabel === 'সিকিউরিটি ইনচার্জ'
        ? 'Security Incharge'
        : base.verifiedByLabel,
    approvedByLabel:
      base.approvedByLabel === 'ব্যবস্থাপনা পরিচালক'
        ? 'Managing Director'
        : base.approvedByLabel,
  };
}

const SIGNATURE_LABEL_EN_MAP: Record<string, string> = {
  প্রস্তুতকারক: 'Prepared By',
  সুপারভাইজার: 'Supervisor',
  ইনচার্জ: 'Incharge',
  'সিকিউরিটি ইনচার্জ': 'Security Incharge',
  'ব্যবস্থাপনা পরিচালক': 'Managing Director',
};

export function getLocalizedSignatureLabel(label: string, lang: AppLang): string {
  if (lang === 'bn') return label;
  return SIGNATURE_LABEL_EN_MAP[label.trim()] ?? label;
}

export function resolveSignatureOptions(
  settings: CompanySettings
): SignatureOption[] {
  if (Array.isArray(settings.signatureOptions)) {
    return settings.signatureOptions;
  }
  return [
    {
      id: 'preparedBy',
      label: settings.preparedByLabel || 'প্রস্তুতকারক',
      enabled: settings.showPreparedBy ?? true,
    },
    {
      id: 'supervisor',
      label: settings.supervisorLabel || 'সুপারভাইজার',
      enabled: settings.showSupervisor ?? false,
    },
    {
      id: 'incharge',
      label: settings.verifiedByLabel || 'সিকিউরিটি ইনচার্জ',
      enabled: settings.showIncharge ?? true,
    },
    {
      id: 'managingDirector',
      label: settings.approvedByLabel || 'ব্যবস্থাপনা পরিচালক',
      enabled: settings.showManagingDirector ?? true,
    },
  ];
}

export function getActiveSignatures(
  settings: CompanySettings,
  lang: AppLang
): { key: string; label: string }[] {
  return resolveSignatureOptions(settings)
    .filter((opt) => opt.enabled && opt.label.trim().length > 0)
    .map((opt) => ({
      key: opt.id,
      label: getLocalizedSignatureLabel(opt.label, lang),
    }));
}

export function getSignatureGridClass(count: number): string {
  switch (count) {
    case 1:
      return 'grid-cols-1 max-w-xs mx-auto';
    case 2:
      return 'grid-cols-2 max-w-2xl mx-auto';
    case 3:
      return 'grid-cols-3';
    case 4:
      return 'grid-cols-4';
    case 5:
      return 'grid-cols-5';
    default:
      return 'grid-cols-4 gap-y-12';
  }
}

const SAMPLE_TEXT_EN_MAP: Record<string, string> = {
  'মেজর (অবঃ) তানভীর আহমেদ': 'Major (Retd.) Tanvir Ahmed',
  'মোঃ মাহবুবুর রহমান': 'Md. Mahbubur Rahman',
  'মোঃ রফিকুল ইসলাম': 'Md. Rafiqul Islam',
  'মোঃ কামরুল হাসান': 'Md. Kamrul Hasan',
  'আব্দুর রহিম মিয়া': 'Abdur Rahim Mia',
  'মোঃ সোহেল রানা': 'Md. Sohel Rana',
  'মোঃ জহিরুল হক': 'Md. Jahirul Haque',
  'মোঃ সাইফুল ইসলাম': 'Md. Saiful Islam',
  'মোঃ নুরুল আমিন': 'Md. Nurul Amin',
  'অপারেশন ও প্রশাসন': 'Operations & Admin',
  'এইচআর ও ডিউটি রোস্টার': 'HR & Duty Roster',
  'প্রধান গেট ও তদারকি': 'Main Gate & Supervision',
  'নাইট শিফট সুপারভিশন': 'Night Shift Supervision',
  'ডে শিফট সুপারভিশন': 'Day Shift Supervision',
  'গেট নং-১ ডিউটি': 'Gate No-1 Duty',
  'গেট নং-২ ডিউটি': 'Gate No-2 Duty',
  'পার্কিং ও ভিজিটর জোন': 'Parking & Visitor Zone',
  'সাব-স্টেশন পোস্ট': 'Sub-Station Post',
  '১ দিন বদলি কর্তন': '1 day replacement deduction',
  'অতিরিক্ত ২টি বদলি ডিউটি': '2 extra replacement duties',
  'অগ্রিম ৫০০/- সমন্বয়': 'Advance 500/- adjusted',
};

export function getLocalizedSampleText(
  text: string | undefined,
  lang: AppLang
): string {
  if (!text) return '';
  if (lang === 'bn') return text;
  return SAMPLE_TEXT_EN_MAP[text] ?? text;
}

const BENGALI_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
const BENGALI_TO_ASCII: Record<string, string> = {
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

export function localizeDigits(
  value: string | number | undefined | null,
  lang: AppLang
): string {
  if (value === undefined || value === null) return '';
  const str = String(value);
  if (lang === 'en') {
    return str.replace(/[০-৯]/g, (d) => BENGALI_TO_ASCII[d] ?? d);
  }
  return str.replace(/\d/g, (d) => BENGALI_DIGITS[Number(d)] ?? d);
}

export function formatSerialNumber(num: number, lang: AppLang): string {
  return localizeDigits(num, lang);
}
