import {
  CompanySettings,
  LeaveRecord,
  MonthlyEntriesMap,
  StaffMember,
} from '../types/payroll';

export const DEFAULT_COMPANY_SETTINGS: CompanySettings = {
  companyName: 'অ্যাকিলিস সিকিউরিটি কোম্পানি লিঃ',
  companyAddress: 'বাড়ি-২৪, রোড-০৭, সেক্টর-০৪, উত্তরা, ঢাকা-১২৩০',
  companyPhone: '০১৭০০-০০০০০০',
  sheetTitle: 'মাসিক বেতন ও ভাতা হিসাব বিবরণী',
  col7Label: 'ভাতা',
  preparedByLabel: 'প্রস্তুতকারক',
  supervisorLabel: 'সুপারভাইজার',
  verifiedByLabel: 'সিকিউরিটি ইনচার্জ',
  approvedByLabel: 'ব্যবস্থাপনা পরিচালক',
  showPreparedBy: true,
  showSupervisor: false,
  showIncharge: true,
  showManagingDirector: true,
  signatureOptions: [
    { id: 'preparedBy', label: 'প্রস্তুতকারক', enabled: true },
    { id: 'supervisor', label: 'সুপারভাইজার', enabled: false },
    { id: 'incharge', label: 'সিকিউরিটি ইনচার্জ', enabled: true },
    { id: 'managingDirector', label: 'ব্যবস্থাপনা পরিচালক', enabled: true },
  ],
};

export const INITIAL_STAFF_MEMBERS: StaffMember[] = [
  {
    id: 'staff-0',
    cardNo: '101',
    designation: 'অফিসার',
    name: 'মেজর (অবঃ) তানভীর আহমেদ',
    defaultBasicSalary: 35000,
    phone: '01711-100001',
    joiningDate: '2021-03-10',
    otherNote: 'অপারেশন ও প্রশাসন',
  },
  {
    id: 'staff-8',
    cardNo: '102',
    designation: 'অফিসার',
    name: 'মোঃ মাহবুবুর রহমান',
    defaultBasicSalary: 28000,
    phone: '01811-100002',
    joiningDate: '2022-01-15',
    otherNote: 'এইচআর ও ডিউটি রোস্টার',
  },
  {
    id: 'staff-1',
    cardNo: '201',
    designation: 'ইনচার্জ',
    name: 'মোঃ রফিকুল ইসলাম',
    defaultBasicSalary: 22000,
    phone: '01711-234501',
    joiningDate: '2022-06-01',
    otherNote: 'প্রধান গেট ও তদারকি',
  },
  {
    id: 'staff-2',
    cardNo: '302',
    designation: 'সুপারভাইজার',
    name: 'মোঃ কামরুল হাসান',
    defaultBasicSalary: 16500,
    phone: '01812-345602',
    joiningDate: '2023-02-12',
    otherNote: 'নাইট শিফট সুপারভিশন',
  },
  {
    id: 'staff-3',
    cardNo: '301',
    designation: 'সুপারভাইজার',
    name: 'আব্দুর রহিম মিয়া',
    defaultBasicSalary: 17000,
    phone: '01913-456703',
    joiningDate: '2022-11-20',
    otherNote: 'ডে শিফট সুপারভিশন',
  },
  {
    id: 'staff-4',
    cardNo: '401',
    designation: 'গার্ড',
    name: 'মোঃ সোহেল রানা',
    defaultBasicSalary: 12000,
    phone: '01714-567804',
    joiningDate: '2024-01-05',
    otherNote: 'গেট নং-১ ডিউটি',
  },
  {
    id: 'staff-5',
    cardNo: '404',
    designation: 'গার্ড',
    name: 'মোঃ জহিরুল হক',
    defaultBasicSalary: 12000,
    phone: '01615-678905',
    joiningDate: '2024-04-18',
    otherNote: 'গেট নং-২ ডিউটি',
  },
  {
    id: 'staff-6',
    cardNo: '402',
    designation: 'গার্ড',
    name: 'মোঃ সাইফুল ইসলাম',
    defaultBasicSalary: 12500,
    phone: '01716-789006',
    joiningDate: '2024-02-10',
    otherNote: 'পার্কিং ও ভিজিটর জোন',
  },
  {
    id: 'staff-7',
    cardNo: '408',
    designation: 'গার্ড',
    name: 'মোঃ নুরুল আমিন',
    defaultBasicSalary: 11500,
    phone: '01817-890107',
    joiningDate: '2024-07-01',
    otherNote: 'সাব-স্টেশন পোস্ট',
  },
];

export function getInitialMonthKey(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function createInitialMonthlyEntries(
  monthKey: string
): MonthlyEntriesMap {
  return {
    [monthKey]: {
      'staff-1': {
        basicSalary: 22000,
        overtime: 2500,
        allowance: 1500,
        replacementDuty: 0,
        bonus: 2000,
        replacementDeduction: 0,
        otherDeduction: 0,
        remarks: 'প্রধান গেট ও তদারকি',
      },
      'staff-2': {
        basicSalary: 16500,
        overtime: 1800,
        allowance: 1000,
        replacementDuty: 1200,
        bonus: 1500,
        replacementDeduction: 0,
        otherDeduction: 500,
        remarks: 'নাইট শিফট সুপারভিশন',
      },
      'staff-3': {
        basicSalary: 17000,
        overtime: 2000,
        allowance: 1000,
        replacementDuty: 600,
        bonus: 1500,
        replacementDeduction: 0,
        otherDeduction: 0,
        remarks: 'ডে শিফট সুপারভিশন',
      },
      'staff-4': {
        basicSalary: 12000,
        overtime: 1500,
        allowance: 500,
        replacementDuty: 800,
        bonus: 1000,
        replacementDeduction: 400,
        otherDeduction: 0,
        remarks: '১ দিন বদলি কর্তন',
      },
      'staff-5': {
        basicSalary: 12000,
        overtime: 1200,
        allowance: 500,
        replacementDuty: 1200,
        bonus: 1000,
        replacementDeduction: 0,
        otherDeduction: 0,
        remarks: 'অতিরিক্ত ২টি বদলি ডিউটি',
      },
      'staff-6': {
        basicSalary: 12500,
        overtime: 1600,
        allowance: 500,
        replacementDuty: 0,
        bonus: 1000,
        replacementDeduction: 0,
        otherDeduction: 500,
        remarks: 'অগ্রিম ৫০০/- সমন্বয়',
      },
      'staff-7': {
        basicSalary: 11500,
        overtime: 1000,
        allowance: 500,
        replacementDuty: 400,
        bonus: 1000,
        replacementDeduction: 400,
        otherDeduction: 0,
        remarks: 'সাব-স্টেশন পোস্ট',
      },
    },
  };
}

function offsetDateKey(daysOffset: number): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysOffset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function createInitialLeaveRecords(): LeaveRecord[] {
  return [
    {
      id: 'leave-1',
      staffId: 'staff-3',
      startDate: offsetDateKey(-18),
      endDate: offsetDateKey(-14),
    },
    {
      id: 'leave-2',
      staffId: 'staff-4',
      startDate: offsetDateKey(-1),
      endDate: offsetDateKey(2),
    },
    {
      id: 'leave-3',
      staffId: 'staff-5',
      startDate: offsetDateKey(-10),
      endDate: offsetDateKey(-8),
    },
    {
      id: 'leave-4',
      staffId: 'staff-7',
      startDate: offsetDateKey(-2),
      endDate: offsetDateKey(1),
    },
  ];
}
