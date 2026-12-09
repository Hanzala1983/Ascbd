import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppLang,
  CompanySettings,
  DEPARTURE_REASON_OPTIONS,
  DESIGNATIONS,
  DepartureReason,
  Designation,
  DutyRoleOption,
  FormerStaffMember,
  MonthlySalaryData,
  StaffMember,
  WorkDutyEntry,
  WorkLogsStore,
  WorkPeriod,
  compareCardSeniority,
  compareRowsByMode,
  computeMonthlyDutyTotalsForStaff,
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
  getLocalizedCompanySettings,
  getLocalizedSampleText,
  getRoleOptionLabel,
  getRolePluralLabel,
  getSignatureGridClass,
  localizeDigits,
} from '../utils/i18n';
import {
  filterIndexedListWithSerialSearch,
  findMemberByNidOrPhone,
  matchesSearchField,
  normalizeIdentifier,
} from '../utils/search';
import {
  getCardPlaceholderForDesignation,
  getCardRuleHintForDesignation,
  getNextSerialCardNoForDesignation,
  normalizeCardNumber,
  validateCardNumberForDesignation,
} from '../utils/cardNumber';
import {
  WORK_PERIOD_OPTIONS,
  formatDateDisplay,
  getTodayDateKey,
  getWeekRange,
  shiftDateKey,
} from '../utils/period';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  Pencil,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';

interface DutyEntryViewProps {
  mode?: 'nominal' | 'work-summary';
  staff: StaffMember[];
  formerStaff?: FormerStaffMember[];
  companySettings: CompanySettings;
  onUpdateStaff: (id: string, patch: Partial<Omit<StaffMember, 'id'>>) => void;
  onDeleteStaff?: (id: string, departureReason: DepartureReason) => void;
  onAddMember?: (
    member: Omit<StaffMember, 'id'>,
    initialMonthEntry: MonthlySalaryData
  ) => void;
  onRestoreFormerMember?: (formerId: string) => StaffMember | null;
  workLogs?: WorkLogsStore;
  onUpdateWorkLog?: (
    period: WorkPeriod,
    periodKey: string,
    staffId: string,
    entry: WorkDutyEntry
  ) => void;
  workPeriod?: WorkPeriod;
  onChangeWorkPeriod?: (period: WorkPeriod) => void;
  selectedDate?: string;
  onChangeSelectedDate?: (dateKey: string) => void;
  selectedMonth?: string;
  onChangeSelectedMonth?: (monthKey: string) => void;
  lang?: AppLang;
}

const ROLE_OPTIONS: {
  id: DutyRoleOption;
  label: string;
  targetDesignation: Designation;
  subtitle: string;
}[] = [
  {
    id: 'গার্ড',
    label: 'গার্ড',
    targetDesignation: 'গার্ড',
    subtitle: 'সিকিউরিটি গার্ডদের কার্ড নং সিনিয়রিটি তালিকা',
  },
  {
    id: 'সুপারভাইজার',
    label: 'সুপারভাইজার',
    targetDesignation: 'সুপারভাইজার',
    subtitle: 'সুপারভাইজারদের কার্ড নং সিনিয়রিটি তালিকা',
  },
  {
    id: 'ইনচার্জ',
    label: 'ইনচার্জ',
    targetDesignation: 'ইনচার্জ',
    subtitle: 'ইনচার্জদের কার্ড নং সিনিয়রিটি তালিকা',
  },
  {
    id: 'অফিসার',
    label: 'অফিসার',
    targetDesignation: 'অফিসার',
    subtitle: 'অফিসারদের কার্ড নং সিনিয়রিটি তালিকা',
  },
];

function getRoleIcon(role: DutyRoleOption) {
  switch (role) {
    case 'গার্ড':
      return Shield;
    case 'সুপারভাইজার':
      return ShieldCheck;
    case 'ইনচার্জ':
      return ShieldAlert;
    case 'অফিসার':
      return UserCheck;
  }
}

function matchesDutyRole(member: StaffMember, role: DutyRoleOption): boolean {
  if (role === 'ইনচার্জ') {
    return (
      member.designation === 'ইনচার্জ' ||
      member.designation === 'সিকিউরিটি ইনচার্জ'
    );
  }
  return member.designation === role;
}

function getTargetDesignationForRole(role: DutyRoleOption): Designation {
  return (
    ROLE_OPTIONS.find((opt) => opt.id === role)?.targetDesignation ?? 'গার্ড'
  );
}

function getRoleForDesignation(designation: Designation): DutyRoleOption | null {
  if (designation === 'ইনচার্জ' || designation === 'সিকিউরিটি ইনচার্জ') {
    return 'ইনচার্জ';
  }
  if (
    designation === 'গার্ড' ||
    designation === 'সুপারভাইজার' ||
    designation === 'অফিসার'
  ) {
    return designation;
  }
  return null;
}

function getDefaultBasicForDesignation(designation: Designation): string {
  switch (designation) {
    case 'অফিসার':
      return '35000';
    case 'ইনচার্জ':
    case 'সিকিউরিটি ইনচার্জ':
      return '25000';
    case 'সুপারভাইজার':
      return '20000';
    default:
      return '16000';
  }
}

const EMPTY_WORK_ENTRY: WorkDutyEntry = {
  mainDuty: 0,
  overtime: 0,
  replacementDuty: 0,
  replacementDeductionDuty: 0,
  remarks: '',
};

const MAX_DAILY_DUTY_HOURS = 12;

type EditableWorkDutyField =
  | 'mainDuty'
  | 'overtime'
  | 'replacementDuty'
  | 'replacementDeductionDuty';

function applyDutyFieldUpdate(
  current: WorkDutyEntry,
  field: EditableWorkDutyField,
  rawValue: string,
  enforceDailyMaxTwelve: boolean
): { entry: WorkDutyEntry | null; maxExceeded?: boolean } {
  if (
    field === 'replacementDuty' &&
    current.mainDuty <= 0 &&
    current.overtime <= 0
  ) {
    return { entry: null };
  }

  if (rawValue === '') {
    const next: WorkDutyEntry = {
      ...current,
      [field]: 0,
    };
    if (next.mainDuty <= 0 && next.overtime <= 0) {
      next.replacementDuty = 0;
    }
    return { entry: next };
  }

  const parsed = Number(rawValue);
  if (Number.isNaN(parsed) || parsed < 0) {
    return { entry: null };
  }

  if (enforceDailyMaxTwelve && parsed > MAX_DAILY_DUTY_HOURS) {
    return { entry: null, maxExceeded: true };
  }

  const next: WorkDutyEntry = {
    ...current,
    [field]: parsed,
  };
  if (next.mainDuty <= 0 && next.overtime <= 0) {
    next.replacementDuty = 0;
  }

  return { entry: next };
}



interface DutyDraftStorage {
  selectedRole: DutyRoleOption | null;
  showAddForm: boolean;
  newCardNo: string;
  newDesignation: Designation;
  newName: string;
  newBasicSalary: string;
  newAccountNumber: string;
  newPhone: string;
  newNidNumber: string;
  newJoiningDate: string;
  newOtherNote: string;
  editingId: string | null;
  editDraft: Partial<StaffMember>;
}

function loadDutyDraft(storageKey: string): Partial<DutyDraftStorage> {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<DutyDraftStorage>;
  } catch {
    return {};
  }
}

export default function DutyEntryView({
  mode = 'nominal',
  staff,
  formerStaff = [],
  companySettings,
  onUpdateStaff,
  onDeleteStaff,
  onAddMember,
  onRestoreFormerMember,
  workLogs,
  onUpdateWorkLog,
  workPeriod: controlledWorkPeriod,
  onChangeWorkPeriod,
  selectedDate: controlledSelectedDate,
  onChangeSelectedDate,
  selectedMonth: controlledSelectedMonth,
  onChangeSelectedMonth,
  lang = 'bn',
}: DutyEntryViewProps) {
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
  const isWorkSummary = mode === 'work-summary';
  const draftStorageKey = `security_payroll_duty_draft_${mode}_v1`;
  const [initialDraft] = useState<Partial<DutyDraftStorage>>(() =>
    loadDutyDraft(draftStorageKey)
  );

  const [selectedRole, setSelectedRole] = useState<DutyRoleOption | null>(null);
  const [internalWorkPeriod, setInternalWorkPeriod] = useState<WorkPeriod>('daily');
  const [internalSelectedDate, setInternalSelectedDate] = useState<string>(() =>
    getTodayDateKey()
  );
  const [internalSelectedMonth, setInternalSelectedMonth] = useState<string>(() =>
    getTodayDateKey().slice(0, 7)
  );

  const workPeriod = controlledWorkPeriod ?? internalWorkPeriod;
  const setWorkPeriod = (nextPeriod: WorkPeriod) => {
    if (onChangeWorkPeriod) {
      onChangeWorkPeriod(nextPeriod);
    } else {
      setInternalWorkPeriod(nextPeriod);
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

  const selectedMonth = controlledSelectedMonth ?? internalSelectedMonth;
  const setSelectedMonth = (updater: string | ((prev: string) => string)) => {
    const nextMonth =
      typeof updater === 'function' ? updater(selectedMonth) : updater;
    if (onChangeSelectedMonth) {
      onChangeSelectedMonth(nextMonth);
    } else {
      setInternalSelectedMonth(nextMonth);
    }
  };

  const [dashboardOpen, setDashboardOpen] = useState(false);
  const dashboardMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dashboardMenuRef.current &&
        !dashboardMenuRef.current.contains(event.target as Node)
      ) {
        setDashboardOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDashboardOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);
  const [searchByRole, setSearchByRole] = useState<Record<DutyRoleOption, string>>({
    গার্ড: '',
    সুপারভাইজার: '',
    ইনচার্জ: '',
    অফিসার: '',
  });
  const [workSearch, setWorkSearch] = useState('');
  const [allNominalSearch, setAllNominalSearch] = useState('');

  const [editingId, setEditingId] = useState<string | null>(() => {
    if (!isWorkSummary) return null;
    const savedId = initialDraft.editingId ?? null;
    return savedId && staff.some((m) => m.id === savedId) ? savedId : null;
  });
  const [editDraft, setEditDraft] = useState<Partial<StaffMember>>(() =>
    isWorkSummary ? (initialDraft.editDraft ?? {}) : {}
  );
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [removalReasonMemberId, setRemovalReasonMemberId] = useState<string | null>(null);

  const [showAddForm, setShowAddForm] = useState<boolean>(() =>
    isWorkSummary ? Boolean(initialDraft.showAddForm) : false
  );
  const [newDesignation, setNewDesignation] = useState<Designation>(() => {
    if (isWorkSummary) {
      if (initialDraft.newDesignation) return initialDraft.newDesignation;
      if (initialDraft.selectedRole) {
        return getTargetDesignationForRole(initialDraft.selectedRole);
      }
    }
    return 'গার্ড';
  });
  const [newCardNo, setNewCardNo] = useState(() => {
    if (isWorkSummary) {
      if (initialDraft.newCardNo?.trim()) return initialDraft.newCardNo;
      if (initialDraft.showAddForm) {
        const initDesignation =
          initialDraft.newDesignation ??
          (initialDraft.selectedRole
            ? getTargetDesignationForRole(initialDraft.selectedRole)
            : 'গার্ড');
        return getNextSerialCardNoForDesignation(initDesignation, staff);
      }
    }
    return '';
  });
  const [isCardManuallyEdited, setIsCardManuallyEdited] = useState<boolean>(() => {
    if (!isWorkSummary || !initialDraft.newCardNo?.trim()) return false;
    const initDesignation =
      initialDraft.newDesignation ??
      (initialDraft.selectedRole
        ? getTargetDesignationForRole(initialDraft.selectedRole)
        : 'গার্ড');
    const autoCard = getNextSerialCardNoForDesignation(initDesignation, staff);
    return normalizeCardNumber(initialDraft.newCardNo) !== autoCard;
  });
  const [newName, setNewName] = useState(() =>
    isWorkSummary ? (initialDraft.newName ?? '') : ''
  );
  const [newBasicSalary, setNewBasicSalary] = useState(() =>
    isWorkSummary ? (initialDraft.newBasicSalary ?? '16000') : '16000'
  );
  const [newAccountNumber, setNewAccountNumber] = useState(() =>
    isWorkSummary ? (initialDraft.newAccountNumber ?? '') : ''
  );
  const [newPhone, setNewPhone] = useState(() =>
    isWorkSummary ? (initialDraft.newPhone ?? '') : ''
  );
  const [newNidNumber, setNewNidNumber] = useState(() =>
    isWorkSummary ? (initialDraft.newNidNumber ?? '') : ''
  );
  const [newJoiningDate, setNewJoiningDate] = useState(() =>
    isWorkSummary ? (initialDraft.newJoiningDate ?? '') : ''
  );
  const [newOtherNote, setNewOtherNote] = useState(() =>
    isWorkSummary ? (initialDraft.newOtherNote ?? '') : ''
  );
  const [addFormError, setAddFormError] = useState<string | null>(null);
  const [addSuccessMsg, setAddSuccessMsg] = useState<string | null>(null);
  const [workDutyError, setWorkDutyError] = useState<string | null>(null);
  const [dismissedFormerKey, setDismissedFormerKey] = useState<string | null>(null);

  useEffect(() => {
    if (!addSuccessMsg) return;
    const timer = window.setTimeout(() => {
      setAddSuccessMsg(null);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [addSuccessMsg]);

  useEffect(() => {
    if (!workDutyError) return;
    const timer = window.setTimeout(() => {
      setWorkDutyError(null);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [workDutyError]);

  useEffect(() => {
    if (!removalReasonMemberId) return;
    const onEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setRemovalReasonMemberId(null);
      }
    };
    document.addEventListener('keydown', onEsc);
    return () => document.removeEventListener('keydown', onEsc);
  }, [removalReasonMemberId]);

  const removalReasonMember = removalReasonMemberId
    ? staff.find((m) => m.id === removalReasonMemberId) ?? null
    : null;

  useEffect(() => {
    try {
      const payload: DutyDraftStorage = {
        selectedRole,
        showAddForm,
        newCardNo,
        newDesignation,
        newName,
        newBasicSalary,
        newAccountNumber,
        newPhone,
        newNidNumber,
        newJoiningDate,
        newOtherNote,
        editingId,
        editDraft,
      };
      localStorage.setItem(draftStorageKey, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    draftStorageKey,
    selectedRole,
    showAddForm,
    newCardNo,
    newDesignation,
    newName,
    newBasicSalary,
    newAccountNumber,
    newPhone,
    newNidNumber,
    newJoiningDate,
    newOtherNote,
    editingId,
    editDraft,
  ]);

  const roleCounts = useMemo(() => {
    return {
      গার্ড: staff.filter((m) => matchesDutyRole(m, 'গার্ড')).length,
      সুপারভাইজার: staff.filter((m) => matchesDutyRole(m, 'সুপারভাইজার')).length,
      ইনচার্জ: staff.filter((m) => matchesDutyRole(m, 'ইনচার্জ')).length,
      অফিসার: staff.filter((m) => matchesDutyRole(m, 'অফিসার')).length,
    };
  }, [staff]);

  const weekRange = useMemo(() => getWeekRange(selectedDate), [selectedDate]);

  const activePeriodKey =
    workPeriod === 'daily'
      ? selectedDate
      : workPeriod === 'weekly'
      ? weekRange.weekStart
      : selectedMonth;

  const activePeriodDisplay =
    workPeriod === 'daily'
      ? formatDateDisplay(selectedDate, lang)
      : workPeriod === 'weekly'
      ? `${formatDateDisplay(weekRange.weekStart, lang)} — ${formatDateDisplay(weekRange.weekEnd, lang)}`
      : formatMonthYearByLang(selectedMonth, lang);

  const activePeriodLabel =
    workPeriod === 'daily'
      ? isEn
        ? 'Daily'
        : 'দৈনিক'
      : workPeriod === 'weekly'
      ? isEn
        ? 'Weekly'
        : 'সাপ্তাহিক'
      : isEn
      ? 'Monthly'
      : 'মাসিক';

  const getWorkEntry = (memberId: string): WorkDutyEntry => {
    if (!workLogs) return EMPTY_WORK_ENTRY;

    if (workPeriod === 'daily') {
      return workLogs.daily[selectedDate]?.[memberId] ?? EMPTY_WORK_ENTRY;
    }

    if (workPeriod === 'weekly') {
      const override = workLogs.weekly[weekRange.weekStart]?.[memberId];
      if (override) return override;

      let mainDuty = 0;
      let overtime = 0;
      let replacementDuty = 0;
      let replacementDeductionDuty = 0;
      let remarks = '';
      for (const d of weekRange.dates) {
        const entry = workLogs.daily[d]?.[memberId];
        if (entry) {
          mainDuty += entry.mainDuty || 0;
          overtime += entry.overtime || 0;
          replacementDuty += entry.replacementDuty || 0;
          replacementDeductionDuty += entry.replacementDeductionDuty || 0;
          if (entry.remarks?.trim()) {
            remarks = entry.remarks.trim();
          }
        }
      }
      return {
        mainDuty,
        overtime,
        replacementDuty,
        replacementDeductionDuty,
        remarks,
      };
    }

    return computeMonthlyDutyTotalsForStaff(
      workLogs,
      selectedMonth,
      memberId
    );
  };

  const activeSearch = selectedRole ? searchByRole[selectedRole] : '';
  const effectiveRoleSearch = isWorkSummary ? workSearch : activeSearch;

  const filteredIndexed = useMemo(() => {
    if (!selectedRole) return [];
    const roleMembers = staff
      .filter((m) => matchesDutyRole(m, selectedRole))
      .sort((a, b) => compareCardSeniority(a.cardNo, b.cardNo));

    return filterIndexedListWithSerialSearch(
      roleMembers,
      effectiveRoleSearch,
      (m, q) => {
        if (isWorkSummary) {
          return (
            matchesSearchField(m.cardNo, q) ||
            matchesSearchField(m.name, q) ||
            matchesSearchField(getLocalizedSampleText(m.name, lang), q) ||
            matchesSearchField(m.phone, q) ||
            matchesSearchField(m.nidNumber, q)
          );
        }
        return (
          matchesSearchField(m.cardNo, q) ||
          matchesSearchField(m.name, q) ||
          matchesSearchField(getLocalizedSampleText(m.name, lang), q) ||
          matchesSearchField(m.accountNumber, q) ||
          matchesSearchField(m.phone, q) ||
          matchesSearchField(m.nidNumber, q) ||
          matchesSearchField(m.otherNote, q) ||
          matchesSearchField(getLocalizedSampleText(m.otherNote, lang), q)
        );
      },
      (m) => [m.cardNo, m.nidNumber]
    );
  }, [staff, selectedRole, effectiveRoleSearch, isWorkSummary, lang]);

  const filteredList = useMemo(
    () => filteredIndexed.map((entry) => entry.item),
    [filteredIndexed]
  );

  const allStaffIndexed = useMemo(() => {
    const sorted = [...staff].sort((a, b) =>
      compareRowsByMode(a, b, 'designation_then_card')
    );
    const activeAllQuery = isWorkSummary ? workSearch : allNominalSearch;
    return filterIndexedListWithSerialSearch(
      sorted,
      activeAllQuery,
      (m, q) => {
        if (isWorkSummary) {
          return (
            matchesSearchField(m.cardNo, q) ||
            matchesSearchField(m.name, q) ||
            matchesSearchField(getLocalizedSampleText(m.name, lang), q) ||
            matchesSearchField(m.phone, q) ||
            matchesSearchField(m.nidNumber, q)
          );
        }
        return (
          matchesSearchField(m.cardNo, q) ||
          matchesSearchField(m.name, q) ||
          matchesSearchField(getLocalizedSampleText(m.name, lang), q) ||
          matchesSearchField(m.designation, q) ||
          matchesSearchField(getDesignationLabel(m.designation, lang), q) ||
          matchesSearchField(m.phone, q) ||
          matchesSearchField(m.nidNumber, q) ||
          matchesSearchField(m.accountNumber, q) ||
          matchesSearchField(m.otherNote, q) ||
          matchesSearchField(getLocalizedSampleText(m.otherNote, lang), q)
        );
      },
      (m) => [m.cardNo, m.nidNumber]
    );
  }, [staff, isWorkSummary, workSearch, allNominalSearch, lang]);

  const allStaffByDesignation = useMemo(
    () => allStaffIndexed.map((entry) => entry.item),
    [allStaffIndexed]
  );

  const hasNonCardAddDraft = Boolean(
    newName.trim() ||
      newPhone.trim() ||
      newNidNumber.trim() ||
      newAccountNumber.trim() ||
      newJoiningDate ||
      newOtherNote.trim()
  );

  const handleSelectRole = (role: DutyRoleOption) => {
    setSelectedRole(role);
    setDashboardOpen(false);
    setEditingId(null);
    setEditError(null);
    setWorkDutyError(null);
    setConfirmDeleteId(null);
    if (!hasNonCardAddDraft) {
      const targetDesignation = getTargetDesignationForRole(role);
      setNewDesignation(targetDesignation);
      setNewBasicSalary(getDefaultBasicForDesignation(targetDesignation));
      if (showAddForm && !isCardManuallyEdited) {
        setNewCardNo(
          getNextSerialCardNoForDesignation(targetDesignation, staff)
        );
      } else if (!showAddForm) {
        setNewCardNo('');
        setIsCardManuallyEdited(false);
      }
    }
    setAddFormError(null);
    setAddSuccessMsg(null);
  };

  const handleToggleAddForm = () => {
    setAddFormError(null);
    setAddSuccessMsg(null);
    const next = !showAddForm;
    setShowAddForm(next);

    if (next) {
      const targetDesignation =
        selectedRole && !hasNonCardAddDraft
          ? getTargetDesignationForRole(selectedRole)
          : newDesignation;
      if (!hasNonCardAddDraft) {
        setNewDesignation(targetDesignation);
        setNewBasicSalary(getDefaultBasicForDesignation(targetDesignation));
      }
      if (!isCardManuallyEdited || !newCardNo.trim()) {
        setNewCardNo(
          getNextSerialCardNoForDesignation(targetDesignation, staff)
        );
        setIsCardManuallyEdited(false);
      }
    } else if (!hasNonCardAddDraft) {
      setNewCardNo('');
      setIsCardManuallyEdited(false);
    }
  };

  const isDuplicateNewCard = useMemo(() => {
    const normalized = normalizeCardNumber(newCardNo).toLowerCase();
    if (!normalized) return false;
    return staff.some(
      (s) => normalizeCardNumber(s.cardNo).toLowerCase() === normalized
    );
  }, [newCardNo, staff]);

  const cardValidation = useMemo(() => {
    if (!newCardNo.trim()) return null;
    return validateCardNumberForDesignation(newCardNo, newDesignation, lang);
  }, [newCardNo, newDesignation, lang]);

  const matchedActiveMember = useMemo(
    () => findMemberByNidOrPhone(staff, newPhone, newNidNumber),
    [staff, newPhone, newNidNumber]
  );

  const matchedFormerMember = useMemo(() => {
    if (matchedActiveMember) return null;
    return findMemberByNidOrPhone(formerStaff, newPhone, newNidNumber);
  }, [matchedActiveMember, formerStaff, newPhone, newNidNumber]);

  const currentFormerMatchKey = matchedFormerMember
    ? `${matchedFormerMember.id}::${normalizeIdentifier(newPhone)}::${normalizeIdentifier(newNidNumber)}`
    : null;

  const showFormerRestorePrompt =
    Boolean(matchedFormerMember) &&
    dismissedFormerKey !== currentFormerMatchKey;

  const handleConfirmRestoreFormer = (former: FormerStaffMember) => {
    if (!onRestoreFormerMember) return;
    const restored = onRestoreFormerMember(former.id);
    if (!restored) return;

    setAddFormError(null);
    setDismissedFormerKey(null);
    setAddSuccessMsg(
      isEn
        ? `${restored.name} (Card No.: ${localizeDigits(restored.cardNo, lang)}) restored to Member List.`
        : `${restored.name} (কার্ড নং: ${localizeDigits(restored.cardNo, lang)}) সদস্য তালিকায় যুক্ত করা হয়েছে।`
    );
    setNewCardNo('');
    setIsCardManuallyEdited(false);
    setNewName('');
    setNewAccountNumber('');
    setNewPhone('');
    setNewNidNumber('');
    setNewJoiningDate('');
    setNewOtherNote('');
    setShowAddForm(false);
    const targetRole = getRoleForDesignation(restored.designation.trim());
    if (targetRole && selectedRole !== targetRole) {
      setSelectedRole(targetRole);
    }
  };

  const handleAddMemberSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!onAddMember) return;
    setAddFormError(null);

    if (matchedActiveMember) {
      setAddFormError(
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

    const trimmedName = newName.trim();
    const cardCheck = validateCardNumberForDesignation(
      newCardNo,
      newDesignation,
      lang
    );

    if (!cardCheck.valid) {
      setAddFormError(
        cardCheck.error ??
          (isEn ? 'Invalid Card No.' : 'কার্ড নাম্বার সঠিক নয়।')
      );
      return;
    }
    const trimmedCard = cardCheck.normalized;
    if (isDuplicateNewCard) {
      setAddFormError(
        isEn
          ? `Card No. "${localizeDigits(trimmedCard, lang)}" already exists. Use a different Card No.`
          : `কার্ড নং "${localizeDigits(trimmedCard, lang)}" ইতিমধ্যেই তালিকায় রয়েছে। ভিন্ন কার্ড নং দিন।`
      );
      return;
    }
    if (!trimmedName) {
      setAddFormError(
        isEn ? 'Please enter member name.' : 'অনুগ্রহ করে সদস্যের নাম লিখুন।'
      );
      return;
    }

    const parsedBasic = Number(newBasicSalary) || 0;
    onAddMember(
      {
        cardNo: trimmedCard,
        designation: newDesignation,
        name: trimmedName,
        defaultBasicSalary: parsedBasic,
        accountNumber: newAccountNumber.trim() || undefined,
        phone: newPhone.trim() || undefined,
        nidNumber: newNidNumber.trim() || undefined,
        joiningDate: newJoiningDate || undefined,
        otherNote: newOtherNote.trim() || undefined,
      },
      {
        basicSalary: parsedBasic,
        overtime: 0,
        allowance: 0,
        replacementDuty: 0,
        bonus: 0,
        replacementDeduction: 0,
        otherDeduction: 0,
        remarks: '',
      }
    );

    setAddSuccessMsg(
      isEn
        ? `${trimmedName} (Card No.: ${localizeDigits(trimmedCard, lang)}) added successfully.`
        : `${trimmedName} (কার্ড নং: ${localizeDigits(trimmedCard, lang)}) সফলভাবে যোগ করা হয়েছে।`
    );
    setNewCardNo('');
    setIsCardManuallyEdited(false);
    setNewName('');
    setNewAccountNumber('');
    setNewPhone('');
    setNewNidNumber('');
    setNewJoiningDate('');
    setNewOtherNote('');
    setNewBasicSalary(getDefaultBasicForDesignation(newDesignation));
    setShowAddForm(false);
    const targetRole = getRoleForDesignation(newDesignation.trim());
    if (targetRole && selectedRole !== targetRole) {
      setSelectedRole(targetRole);
    }
  };

  const handleSearchChange = (value: string) => {
    if (!selectedRole) return;
    setSearchByRole((prev) => ({ ...prev, [selectedRole]: value }));
  };

  const startEdit = (member: StaffMember) => {
    setConfirmDeleteId(null);
    setEditError(null);
    setEditingId(member.id);
    setEditDraft({
      cardNo: member.cardNo,
      designation: member.designation,
      name: member.name,
      joiningDate: member.joiningDate ?? '',
      defaultBasicSalary: member.defaultBasicSalary,
      accountNumber: member.accountNumber ?? '',
      phone: member.phone ?? '',
      nidNumber: member.nidNumber ?? '',
      otherNote: member.otherNote ?? '',
    });
  };

  const saveEdit = (id: string) => {
    if (!editDraft.name?.trim()) {
      setEditError(
        isEn ? 'Please enter member name.' : 'অনুগ্রহ করে সদস্যের নাম লিখুন।'
      );
      return;
    }
    const nextDesignation = editDraft.designation?.trim() || 'গার্ড';
    const cardCheck = validateCardNumberForDesignation(
      editDraft.cardNo ?? '',
      nextDesignation,
      lang
    );
    if (!cardCheck.valid) {
      setEditError(
        cardCheck.error ??
          (isEn ? 'Invalid Card No.' : 'কার্ড নাম্বার সঠিক নয়।')
      );
      return;
    }
    const duplicateExists = staff.some(
      (s) =>
        s.id !== id &&
        normalizeCardNumber(s.cardNo).toLowerCase() ===
          cardCheck.normalized.toLowerCase()
    );
    if (duplicateExists) {
      setEditError(
        isEn
          ? `Card No. "${localizeDigits(cardCheck.normalized, lang)}" already exists.`
          : `কার্ড নং "${localizeDigits(cardCheck.normalized, lang)}" ইতিমধ্যেই তালিকায় রয়েছে।`
      );
      return;
    }
    setEditError(null);
    onUpdateStaff(id, {
      cardNo: cardCheck.normalized,
      designation: nextDesignation,
      name: editDraft.name.trim(),
      joiningDate: editDraft.joiningDate?.trim() || undefined,
      defaultBasicSalary: Number(editDraft.defaultBasicSalary) || 0,
      accountNumber: editDraft.accountNumber?.trim() || undefined,
      phone: editDraft.phone?.trim() || undefined,
      nidNumber: editDraft.nidNumber?.trim() || undefined,
      otherNote: editDraft.otherNote?.trim() || undefined,
    });
    setEditingId(null);
    setEditDraft({});
  };

  const handleWorkNumberChange = (
    memberId: string,
    field: EditableWorkDutyField,
    rawValue: string
  ) => {
    if (!onUpdateWorkLog) return;
    const current = getWorkEntry(memberId);
    const result = applyDutyFieldUpdate(
      current,
      field,
      rawValue,
      workPeriod === 'daily'
    );
    if (result.maxExceeded) {
      setWorkDutyError(
        isEn
          ? 'No daily duty (Main Duty, Overtime, Rep. Duty (+), or Rep. Duty (-)) can exceed 12 hours.'
          : 'দৈনিক মূল ডিউটি, ওভারটাইম, বদলি ডিউটি (+) বা বদলি ডিউটি (-) কোনটিই ১২ ঘণ্টার বেশি হতে পারবে না।'
      );
      return;
    }
    if (!result.entry) return;
    setWorkDutyError(null);
    onUpdateWorkLog(workPeriod, activePeriodKey, memberId, result.entry);
  };

  const handleWorkRemarksChange = (memberId: string, remarks: string) => {
    if (!onUpdateWorkLog) return;
    const current = getWorkEntry(memberId);
    onUpdateWorkLog(workPeriod, activePeriodKey, memberId, {
      ...current,
      remarks,
    });
  };

  const computeTotals = (members: StaffMember[]) => {
    return members.reduce(
      (acc, member) => {
        const entry = getWorkEntry(member.id);
        const canEarnReplacement =
          entry.mainDuty > 0 || entry.overtime > 0;
        return {
          mainDuty: acc.mainDuty + (entry.mainDuty || 0),
          overtime: acc.overtime + (entry.overtime || 0),
          replacementDuty:
            acc.replacementDuty +
            (canEarnReplacement ? entry.replacementDuty || 0 : 0),
          replacementDeductionDuty:
            acc.replacementDeductionDuty +
            (entry.replacementDeductionDuty || 0),
        };
      },
      {
        mainDuty: 0,
        overtime: 0,
        replacementDuty: 0,
        replacementDeductionDuty: 0,
      }
    );
  };

  const allWorkTotals = isWorkSummary ? computeTotals(allStaffByDesignation) : null;
  const filteredWorkTotals = isWorkSummary ? computeTotals(filteredList) : null;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Screen Header (Hidden in Print) */}
      <div className="no-print flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          {/* Left-side Data Dropdown */}
          <div ref={dashboardMenuRef} className="relative shrink-0 pt-0.5">
            <button
              type="button"
              onClick={() => setDashboardOpen((open) => !open)}
              aria-expanded={dashboardOpen}
              aria-haspopup="menu"
              aria-label="Data"
              className={`inline-flex flex-col items-center justify-center gap-1 px-2.5 py-1.5 min-w-[48px] border rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${
                dashboardOpen
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-900 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <LayoutDashboard className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span className="text-[11px] font-semibold leading-none tracking-wide">
                Data
              </span>
            </button>

            {dashboardOpen && (
              <div
                role="menu"
                aria-label={isEn ? 'Designation Dashboard' : 'পদবী ড্যাশবোর্ড'}
                className="absolute left-0 mt-2 w-60 bg-white border border-slate-200 rounded-lg shadow-lg py-1.5 z-40"
              >
                {ROLE_OPTIONS.map((opt) => {
                  const Icon = getRoleIcon(opt.id);
                  const count = roleCounts[opt.id];
                  const isActive = selectedRole === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="menuitem"
                      onClick={() => handleSelectRole(opt.id)}
                      className={`w-full px-3.5 py-2.5 text-left text-sm flex items-center justify-between gap-2 transition-colors ${
                        isActive
                          ? 'bg-slate-900 text-white font-semibold'
                          : 'text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>
                          {getRoleOptionLabel(opt.id, lang)} (
                          {isEn ? count : `${localizeDigits(count, lang)}জন`})
                        </span>
                      </span>
                    </button>
                  );
                })}

                {selectedRole && (
                  <div className="mt-1 pt-1 border-t border-slate-100">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setSelectedRole(null);
                        setDashboardOpen(false);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    >
                      {isWorkSummary
                        ? isEn
                          ? 'All Designations Work Summary'
                          : 'সকল পদবীর কর্ম বিবরণী তালিকা'
                        : isEn
                        ? 'All Designations Nominal Roll'
                        : 'সকল পদবীর নামীয় তালিকা'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="min-w-0">
            <h1 className="text-[clamp(0.94rem,4vw,1.5rem)] font-bold text-slate-900 tracking-tight leading-tight whitespace-nowrap">
              {displaySettings.companyName}
            </h1>
            <p className="text-[13px] sm:text-base font-semibold text-slate-600 mt-1 leading-snug whitespace-nowrap">
              {selectedRole
                ? isWorkSummary
                  ? isEn
                    ? `${getRolePluralLabel(selectedRole, lang)} Work Summary List`
                    : `${selectedRole}দের কর্ম বিবরণী তালিকা`
                  : isEn
                  ? `${getRolePluralLabel(selectedRole, lang)} Nominal Roll`
                  : `${selectedRole}দের নামীয় তালিকা`
                : isWorkSummary
                ? isEn
                  ? 'Designation-wise Work Summary List'
                  : 'পদবীভিত্তিক কর্ম বিবরণী তালিকা'
                : isEn
                ? 'Designation-wise Nominal Roll'
                : 'পদবীভিত্তিক নামীয় তালিকা'}
            </p>
          </div>
        </div>

        {selectedRole && (
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setSelectedRole(null)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>
                {isEn ? 'All Designations List' : 'সকল পদবীর তালিকা'}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Single-Line Period Selector + Search Bar */}
      {isWorkSummary && (
        <div className="no-print space-y-2.5">
          <div className="flex items-center justify-between gap-2 sm:gap-3">
            <div
              role="tablist"
              aria-label={isEn ? 'Work Summary Period' : 'হিসাবের সময়কাল'}
              className="inline-flex items-center gap-0.5 sm:gap-1 p-1 bg-slate-100 border border-slate-200 rounded-md shrink-0"
            >
              {WORK_PERIOD_OPTIONS.map((opt) => {
                const isActive = workPeriod === opt.id;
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
                      setWorkPeriod(opt.id);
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
                value={workSearch}
                onChange={(e) => setWorkSearch(e.target.value)}
                placeholder={
                  isEn
                    ? 'Card No., Name or SL (1,4,5)...'
                    : 'কার্ড নং, নাম বা ক্র/নং (১,৪,৫)...'
                }
                aria-label={
                  isEn ? 'Search work summary' : 'কর্ম বিবরণী অনুসন্ধান'
                }
                className="w-full pl-8 sm:pl-9 pr-7 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
              {workSearch && (
                <button
                  type="button"
                  onClick={() => setWorkSearch('')}
                  aria-label={isEn ? 'Clear search' : 'সার্চ মুছুন'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center bg-white border border-slate-200 rounded-md overflow-hidden text-xs sm:text-sm">
              <button
                type="button"
                onClick={() => {
                  if (workPeriod === 'daily') {
                    setSelectedDate((prev) => shiftDateKey(prev, -1));
                  } else if (workPeriod === 'weekly') {
                    setSelectedDate((prev) => shiftDateKey(prev, -1));
                  } else {
                    setSelectedMonth((prev) => shiftMonthKey(prev, -1));
                  }
                }}
                aria-label={isEn ? 'Previous' : 'পূর্ববর্তী'}
                className="px-2.5 py-1.5 text-slate-700 hover:bg-slate-100 border-r border-slate-200 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>

              {workPeriod === 'daily' ? (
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
                        const nextMonth = clamped.slice(0, 7);
                        const curMonth = getCurrentMonthKey();
                        setSelectedMonth(nextMonth > curMonth ? curMonth : nextMonth);
                      }
                    }}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                </label>
              ) : workPeriod === 'monthly' ? (
                <label className="relative inline-flex items-center px-3 py-1.5 font-numeric font-medium text-slate-900 hover:bg-slate-50 cursor-pointer whitespace-nowrap">
                  <span>{activePeriodDisplay}</span>
                  <input
                    type="month"
                    aria-label={
                      isEn ? 'Select month and year' : 'মাস ও বছর নির্বাচন করুন'
                    }
                    value={selectedMonth}
                    max={getCurrentMonthKey()}
                    onChange={(e) => {
                      if (e.target.value) {
                        const curMonth = getCurrentMonthKey();
                        setSelectedMonth(
                          e.target.value > curMonth ? curMonth : e.target.value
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
                        setSelectedDate(
                          e.target.value > today ? today : e.target.value
                        );
                      }
                    }}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                </label>
              )}

              <button
                type="button"
                disabled={
                  (workPeriod === 'monthly' &&
                    selectedMonth >= getCurrentMonthKey()) ||
                  ((workPeriod === 'daily' || workPeriod === 'weekly') &&
                    selectedDate >= getTodayDateKey())
                }
                onClick={() => {
                  if (workPeriod === 'daily' || workPeriod === 'weekly') {
                    const today = getTodayDateKey();
                    setSelectedDate((prev) => {
                      const next = shiftDateKey(prev, 1);
                      return next > today ? today : next;
                    });
                  } else {
                    const currentMonthKey = getCurrentMonthKey();
                    setSelectedMonth((prev) => {
                      const next = shiftMonthKey(prev, 1);
                      return next > currentMonthKey ? currentMonthKey : next;
                    });
                  }
                }}
                aria-label={isEn ? 'Next' : 'পরবর্তী'}
                className={`px-2.5 py-1.5 border-l border-slate-200 transition-colors ${
                  (workPeriod === 'monthly' &&
                    selectedMonth >= getCurrentMonthKey()) ||
                  ((workPeriod === 'daily' || workPeriod === 'weekly') &&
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
      )}

      {/* Search Bar for Combined Nominal Roll */}
      {!isWorkSummary && !selectedRole && (
        <div className="no-print flex items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg p-2.5 sm:p-3">
          <div className="relative flex-1 sm:max-w-sm">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={allNominalSearch}
              onChange={(e) => setAllNominalSearch(e.target.value)}
              placeholder={
                isEn
                  ? 'Card No., Name or SL (1,4,5)...'
                  : 'কার্ড নং, নাম বা ক্র/নং (১,৪,৫)...'
              }
              aria-label={
                isEn ? 'Search nominal roll' : 'নামীয় তালিকা অনুসন্ধান'
              }
              className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
            {allNominalSearch && (
              <button
                type="button"
                onClick={() => setAllNominalSearch('')}
                aria-label={isEn ? 'Clear search' : 'সার্চ মুছুন'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="text-xs text-slate-500 font-medium whitespace-nowrap shrink-0">
            {isEn ? 'Total:' : 'মোট:'}{' '}
            <span className="font-numeric font-bold text-slate-900">
              {formatSerialNumber(allStaffByDesignation.length, lang)}
            </span>{' '}
            {isEn ? '' : 'জন'}
          </div>
        </div>
      )}

      {/* Step 1: Clean Combined Nominal Roll by Designation (No extra cards/clutter) */}
      {!selectedRole ? (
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
                {isWorkSummary
                  ? isEn
                    ? `Designation-wise ${activePeriodLabel} Work Summary — ${activePeriodDisplay}`
                    : `পদবীভিত্তিক ${activePeriodLabel} কর্ম বিবরণী তালিকা — ${activePeriodDisplay}`
                  : isEn
                  ? 'Designation-wise Nominal Roll (All)'
                  : 'পদবীভিত্তিক নামীয় তালিকা (সকল পদবী)'}
              </span>
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-700">
              <span>
                {isEn ? 'Order:' : 'ক্রম:'}{' '}
                {isEn
                  ? 'By Designation & Card No. Seniority'
                  : 'পদবী ও কার্ড নং সিনিয়রিটি অনুযায়ী'}
                {(isWorkSummary ? workSearch : allNominalSearch).trim()
                  ? ` · ${isEn ? 'Search:' : 'অনুসন্ধান:'} "${(isWorkSummary
                      ? workSearch
                      : allNominalSearch
                    ).trim()}"`
                  : ''}
              </span>
              <span>
                {isEn ? 'Total Staff:' : 'মোট সদস্য:'}{' '}
                <strong className="font-numeric">
                  {localizeDigits(allStaffByDesignation.length, lang)}
                </strong>{' '}
                {isEn ? '' : 'জন'}
              </span>
            </div>
          </div>

          {allStaffByDesignation.length === 0 ? (
            <div className="py-14 px-6 text-center space-y-1.5">
              <p className="text-base font-semibold text-slate-900">
                {(isWorkSummary ? workSearch : allNominalSearch).trim()
                  ? isEn
                    ? `No member found matching "${(isWorkSummary
                        ? workSearch
                        : allNominalSearch
                      ).trim()}"`
                    : `"${(isWorkSummary
                        ? workSearch
                        : allNominalSearch
                      ).trim()}" এর সাথে মিলে এমন কোনো সদস্য পাওয়া যায়নি`
                  : isEn
                  ? 'No members added to the list yet.'
                  : 'তালিকায় এখনো কোনো সদস্য যুক্ত করা হয়নি।'}
              </p>
              {(isWorkSummary ? workSearch : allNominalSearch).trim() && (
                <p className="text-sm text-slate-500">
                  {isEn
                    ? 'Please check the Card No., Name, Mobile, NID, or SL number.'
                    : 'কার্ড নং, নাম, মোবাইল, NID বা ক্রমিক নম্বর ঠিক আছে কিনা পরীক্ষা করুন।'}
                </p>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="print-table w-full border-collapse text-left text-xs sm:text-[13px] leading-tight print:text-[11px]">
                <thead>
                  {isWorkSummary ? (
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
                      <th className="py-2 px-2.5 min-w-[165px] border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap">
                        {isEn ? 'Name' : 'নাম'}
                      </th>
                      <th className="py-2 px-2.5 w-28 text-center border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap">
                        {isEn ? 'Main Duty' : 'মূল ডিউটি'}
                      </th>
                      <th className="py-2 px-2.5 w-28 text-center border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap">
                        {isEn ? 'Overtime' : 'ওভারটাইম'}
                      </th>
                      <th className="py-2 px-2.5 w-28 text-center border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap text-emerald-800 print:text-slate-950">
                        {isEn ? 'Rep. Duty (+)' : 'বদলি ডিউটি (+)'}
                      </th>
                      <th className="py-2 px-2.5 w-28 text-center border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap text-red-800 print:text-slate-950">
                        {isEn ? 'Rep. Duty (-)' : 'বদলি ডিউটি (-)'}
                      </th>
                      <th className="py-2 px-2.5 min-w-[170px] print:border print:border-slate-700 whitespace-nowrap">
                        {isEn ? 'Remarks' : 'মন্তব্য'}
                      </th>
                    </tr>
                  ) : (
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
                      <th className="py-2 px-2.5 min-w-[165px] border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap">
                        {isEn ? 'Name' : 'নাম'}
                      </th>
                      <th className="py-2 px-2.5 w-28 text-right border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap">
                        {isEn ? 'Basic Salary (৳)' : 'মূল বেতন (৳)'}
                      </th>
                      <th className="py-2 px-2.5 w-36 border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap">
                        {isEn ? 'Mobile Number' : 'মোবাইল নম্বর'}
                      </th>
                      <th className="py-2 px-2.5 w-40 border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap">
                        {isEn ? 'NID Number' : 'NID নাম্বার'}
                      </th>
                      <th className="py-2 px-2.5 w-32 text-center border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap">
                        {isEn ? 'Joining Date' : 'যোগদানের তারিখ'}
                      </th>
                      <th className="py-2 px-2.5 w-36 border-r border-slate-200 print:border print:border-slate-700 whitespace-nowrap">
                        {isEn ? 'Account Number' : 'একাউন্ট নাম্বার'}
                      </th>
                      <th className="py-2 px-2.5 min-w-[160px] print:border print:border-slate-700 whitespace-nowrap">
                        {isEn ? 'Other' : 'অন্যান্য'}
                      </th>
                    </tr>
                  )}
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {allStaffIndexed.map(({ item: m, serialNo }) => {
                    if (isWorkSummary) {
                      const entry = getWorkEntry(m.id);
                      const canShowReplacement =
                        entry.mainDuty > 0 || entry.overtime > 0;
                      return (
                        <tr key={m.id} className="hover:bg-slate-50/80 transition-colors">
                          <td
                            className={`py-1 px-2.5 text-center ${
                              isEn ? 'font-numeric' : 'tabular-nums'
                            } font-semibold text-slate-900 border-r border-slate-200 print:border print:border-slate-700`}
                          >
                            {formatSerialNumber(serialNo, lang)}
                          </td>
                          <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 font-numeric font-semibold text-slate-900 whitespace-nowrap">
                            {localizeDigits(m.cardNo, lang)}
                          </td>
                          <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 text-slate-700 print:text-slate-900 whitespace-nowrap font-medium">
                            {getDesignationLabel(m.designation, lang)}
                          </td>
                          <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 font-medium text-slate-900 whitespace-nowrap">
                            {getLocalizedSampleText(m.name, lang)}
                          </td>
                          <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 text-center font-numeric text-slate-900">
                            {entry.mainDuty > 0 ? formatAmount(entry.mainDuty, lang) : ''}
                          </td>
                          <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 text-center font-numeric text-slate-900">
                            {entry.overtime > 0 ? formatAmount(entry.overtime, lang) : ''}
                          </td>
                          <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 text-center font-numeric text-emerald-800 print:text-slate-900">
                            {canShowReplacement && entry.replacementDuty > 0
                              ? formatAmount(entry.replacementDuty, lang)
                              : ''}
                          </td>
                          <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 text-center font-numeric text-red-700 print:text-slate-900">
                            {(entry.replacementDeductionDuty ?? 0) > 0
                              ? formatAmount(entry.replacementDeductionDuty ?? 0, lang)
                              : ''}
                          </td>
                          <td className="py-1 px-2.5 print:border print:border-slate-700 text-slate-700 text-xs">
                            {getLocalizedSampleText(entry.remarks, lang)}
                          </td>
                        </tr>
                      );
                    }
                    return (
                      <tr key={m.id} className="hover:bg-slate-50/80 transition-colors">
                        <td
                          className={`py-1 px-2.5 text-center ${
                            isEn ? 'font-numeric' : 'tabular-nums'
                          } font-semibold text-slate-900 border-r border-slate-200 print:border print:border-slate-700`}
                        >
                          {formatSerialNumber(serialNo, lang)}
                        </td>
                        <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 font-numeric font-semibold text-slate-900 whitespace-nowrap">
                          {localizeDigits(m.cardNo, lang)}
                        </td>
                        <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 text-slate-700 print:text-slate-900 whitespace-nowrap font-medium">
                          {getDesignationLabel(m.designation, lang)}
                        </td>
                        <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 font-medium text-slate-900 whitespace-nowrap">
                          {getLocalizedSampleText(m.name, lang)}
                        </td>
                        <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 text-right font-numeric font-semibold text-slate-900 whitespace-nowrap">
                          {formatAmountOrEmpty(m.defaultBasicSalary, lang)}
                        </td>
                        <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 font-numeric text-slate-700 whitespace-nowrap">
                          {localizeDigits(m.phone, lang) || ''}
                        </td>
                        <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 font-numeric text-slate-700 whitespace-nowrap">
                          {localizeDigits(m.nidNumber, lang) || ''}
                        </td>
                        <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 text-center font-numeric text-slate-700 whitespace-nowrap">
                          {formatDateDisplay(m.joiningDate, lang)}
                        </td>
                        <td className="py-1 px-2.5 border-r border-slate-200 print:border print:border-slate-700 font-numeric text-slate-700 whitespace-nowrap">
                          {localizeDigits(m.accountNumber, lang) || ''}
                        </td>
                        <td className="py-1 px-2.5 print:border print:border-slate-700 text-slate-700 text-xs">
                          {getLocalizedSampleText(m.otherNote, lang)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                {isWorkSummary && allWorkTotals && (
                  <tfoot>
                    <tr className="bg-slate-100 border-t-2 border-slate-300 text-xs font-bold text-slate-900">
                      <td
                        colSpan={4}
                        className="py-1.5 px-2.5 text-right border-r border-slate-200 print:border print:border-slate-700"
                      >
                        {isEn
                          ? `Total (${activePeriodLabel}):`
                          : `মোট (${activePeriodLabel}):`}
                      </td>
                      <td className="py-1.5 px-2.5 text-center font-numeric border-r border-slate-200 print:border print:border-slate-700">
                        {allWorkTotals.mainDuty > 0
                          ? formatAmount(allWorkTotals.mainDuty, lang)
                          : ''}
                      </td>
                      <td className="py-1.5 px-2.5 text-center font-numeric border-r border-slate-200 print:border print:border-slate-700">
                        {allWorkTotals.overtime > 0
                          ? formatAmount(allWorkTotals.overtime, lang)
                          : ''}
                      </td>
                      <td className="py-1.5 px-2.5 text-center font-numeric border-r border-slate-200 print:border print:border-slate-700 text-emerald-800 print:text-slate-950">
                        {allWorkTotals.replacementDuty > 0
                          ? formatAmount(allWorkTotals.replacementDuty, lang)
                          : ''}
                      </td>
                      <td className="py-1.5 px-2.5 text-center font-numeric border-r border-slate-200 print:border print:border-slate-700 text-red-700 print:text-slate-950">
                        {allWorkTotals.replacementDeductionDuty > 0
                          ? formatAmount(allWorkTotals.replacementDeductionDuty, lang)
                          : ''}
                      </td>
                      <td className="py-1.5 px-2.5 print:border print:border-slate-700 text-slate-500 font-normal">
                        {activePeriodDisplay}
                      </td>
                    </tr>
                  </tfoot>
                )}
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
      ) : (
        /* Step 2: Selected Role Nominal Roll + Search Bar + Printable View */
        <div className="space-y-4">
          {/* 4-Option Switcher + Search Bar (No Print) */}
          <div className="no-print bg-white border border-slate-200 rounded-lg p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label={isEn ? 'Designation Options' : 'পদবী অপশন'}
              className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md"
            >
              {ROLE_OPTIONS.map((opt) => {
                const isActive = selectedRole === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => handleSelectRole(opt.id)}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-white text-slate-900 shadow-xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {getRoleOptionLabel(opt.id, lang)} (
                    {localizeDigits(roleCounts[opt.id], lang)})
                  </button>
                );
              })}
            </div>

            {!isWorkSummary && (
              <div className="flex items-center justify-between gap-2 w-full lg:w-auto">
                {/* Compact 50%-width Search Bar on Left */}
                <div className="relative w-1/2 lg:w-44 min-w-0">
                  <Search
                    className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={activeSearch}
                    onChange={(e) => handleSearchChange(e.target.value)}
                    placeholder={
                      isEn
                        ? 'Card No., Name or SL (1,4,5)...'
                        : 'কার্ড নং, নাম বা ক্র/নং (১,৪,৫)...'
                    }
                    aria-label={`${getRoleOptionLabel(selectedRole, lang)} ${
                      isEn ? 'Search' : 'অনুসন্ধান'
                    }`}
                    className="w-full pl-8 pr-7 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                  {activeSearch && (
                    <button
                      type="button"
                      onClick={() => handleSearchChange('')}
                      aria-label={isEn ? 'Clear search' : 'সার্চ মুছুন'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {/* Add Member Option on Right */}
                <button
                  type="button"
                  onClick={handleToggleAddForm}
                  aria-expanded={showAddForm}
                  className={`w-1/2 lg:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${
                    showAddForm
                      ? 'bg-slate-200 text-slate-900 hover:bg-slate-300'
                      : 'bg-slate-900 text-white hover:bg-slate-800'
                  }`}
                >
                  <UserPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{isEn ? 'Add Member' : 'সদস্য যোগ'}</span>
                </button>
              </div>
            )}
          </div>

          {!isWorkSummary && addSuccessMsg && (
            <div
              role="status"
              className="no-print bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg px-4 py-2.5 text-xs sm:text-sm flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2">
                <CheckCircle2
                  className="w-4 h-4 text-emerald-700 shrink-0"
                  aria-hidden="true"
                />
                <span>{addSuccessMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setAddSuccessMsg(null)}
                aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
                className="text-emerald-700 hover:text-emerald-950"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {!isWorkSummary && showAddForm && onAddMember && (
            <form
              onSubmit={handleAddMemberSubmit}
              onKeyDown={(e) => {
                if (
                  e.key === 'Enter' &&
                  (e.target as HTMLElement | null)?.tagName === 'INPUT'
                ) {
                  e.preventDefault();
                }
              }}
              className="no-print bg-white border border-slate-200 rounded-lg p-4 space-y-4"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <h3 className="text-sm font-bold text-slate-900">
                  {isEn ? 'Add New Member' : 'নতুন সদস্য যোগ করুন'}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddForm(false);
                    setAddFormError(null);
                    setDismissedFormerKey(null);
                    setNewCardNo('');
                    setIsCardManuallyEdited(false);
                    setNewName('');
                    setNewAccountNumber('');
                    setNewPhone('');
                    setNewNidNumber('');
                    setNewJoiningDate('');
                    setNewOtherNote('');
                    setNewBasicSalary(getDefaultBasicForDesignation(newDesignation));
                  }}
                  aria-label={isEn ? 'Close form' : 'ফর্ম বন্ধ করুন'}
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              {addFormError && (
                <div
                  role="alert"
                  className="p-2.5 text-xs sm:text-sm text-red-800 bg-red-50 border border-red-200 rounded-md"
                >
                  {addFormError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label
                    htmlFor="quick-add-card"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {isEn ? 'Card No.' : 'কার্ড নং'}{' '}
                    <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="quick-add-card"
                    type="text"
                    required
                    value={newCardNo}
                    onChange={(e) => {
                      setNewCardNo(e.target.value);
                      setIsCardManuallyEdited(true);
                      setAddFormError(null);
                    }}
                    placeholder={getCardPlaceholderForDesignation(
                      newDesignation,
                      lang
                    )}
                    className={`w-full px-3 py-2 text-sm font-numeric border rounded-md focus:outline-none focus:ring-2 ${
                      isDuplicateNewCard || (cardValidation && !cardValidation.valid)
                        ? 'border-red-400 focus:ring-red-600 bg-red-50/40'
                        : 'border-slate-300 focus:ring-slate-900'
                    }`}
                  />
                  {isDuplicateNewCard ? (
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
                      {getCardRuleHintForDesignation(newDesignation, lang)}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="quick-add-designation"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {isEn ? 'Designation' : 'পদবী'}{' '}
                    <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="quick-add-designation"
                    type="text"
                    required
                    list="duty-designation-options"
                    value={newDesignation}
                    onChange={(e) => {
                      const nextRole = e.target.value;
                      setNewDesignation(nextRole);
                      if (
                        nextRole === 'অফিসার' ||
                        nextRole === 'ইনচার্জ' ||
                        nextRole === 'সিকিউরিটি ইনচার্জ' ||
                        nextRole === 'সুপারভাইজার' ||
                        nextRole === 'গার্ড'
                      ) {
                        setNewBasicSalary(
                          getDefaultBasicForDesignation(nextRole)
                        );
                      }
                      if (!isCardManuallyEdited) {
                        setNewCardNo(
                          getNextSerialCardNoForDesignation(nextRole, staff)
                        );
                      }
                    }}
                    placeholder={isEn ? 'Enter designation' : 'পদবী লিখুন'}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                  <datalist id="duty-designation-options">
                    {DESIGNATIONS.map((role) => (
                      <option key={role} value={role} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label
                    htmlFor="quick-add-name"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {isEn ? 'Name' : 'নাম'}{' '}
                    <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="quick-add-name"
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder={isEn ? 'Enter full name' : 'পূর্ণ নাম লিখুন'}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="quick-add-basic"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {isEn ? 'Basic Salary (৳)' : 'মূল বেতন (৳)'}
                  </label>
                  <input
                    id="quick-add-basic"
                    type="number"
                    min={0}
                    value={newBasicSalary}
                    onChange={(e) => setNewBasicSalary(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-numeric border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="quick-add-phone"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {isEn ? 'Mobile Number' : 'মোবাইল নম্বর'}
                  </label>
                  <input
                    id="quick-add-phone"
                    type="text"
                    value={newPhone}
                    onChange={(e) => {
                      setNewPhone(e.target.value);
                      setAddFormError(null);
                      setDismissedFormerKey(null);
                    }}
                    placeholder={isEn ? '017XX-XXXXXX' : '০১৭XX-XXXXXX'}
                    className="w-full px-3 py-2 text-sm font-numeric border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="quick-add-nid"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {isEn ? 'NID / Birth Reg. No.' : 'NID নাম্বার'}
                  </label>
                  <input
                    id="quick-add-nid"
                    type="text"
                    value={newNidNumber}
                    onChange={(e) => {
                      setNewNidNumber(e.target.value);
                      setAddFormError(null);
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
                    htmlFor="quick-add-joining"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {isEn ? 'Joining Date' : 'যোগদানের তারিখ'}
                  </label>
                  <input
                    id="quick-add-joining"
                    type="date"
                    value={newJoiningDate}
                    onChange={(e) => setNewJoiningDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-numeric border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="quick-add-account"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {isEn ? 'Account Number' : 'একাউন্ট নাম্বার'}
                  </label>
                  <input
                    id="quick-add-account"
                    type="text"
                    value={newAccountNumber}
                    onChange={(e) => setNewAccountNumber(e.target.value)}
                    placeholder={isEn ? 'Bank / Account No.' : 'ব্যাংক/একাউন্ট নং'}
                    className="w-full px-3 py-2 text-sm font-numeric border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="quick-add-other"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {isEn ? 'Other' : 'অন্যান্য'}
                  </label>
                  <input
                    id="quick-add-other"
                    type="text"
                    value={newOtherNote}
                    onChange={(e) => setNewOtherNote(e.target.value)}
                    placeholder={isEn ? 'Post / Note' : 'পোস্ট/মন্তব্য'}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
              </div>

              {matchedActiveMember && (
                <div
                  role="alert"
                  className="p-3 text-xs sm:text-sm text-red-900 bg-red-50 border border-red-200 rounded-md space-y-0.5"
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
                  className="p-3.5 bg-amber-50 border border-amber-300 rounded-md space-y-2.5 text-amber-950"
                >
                  <div className="space-y-0.5">
                    <p className="text-xs sm:text-sm font-semibold">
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

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddForm(false);
                    setAddFormError(null);
                    setDismissedFormerKey(null);
                    setNewCardNo('');
                    setIsCardManuallyEdited(false);
                    setNewName('');
                    setNewAccountNumber('');
                    setNewPhone('');
                    setNewNidNumber('');
                    setNewJoiningDate('');
                    setNewOtherNote('');
                  }}
                  className="px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 transition-colors whitespace-nowrap"
                >
                  {isEn ? 'Cancel' : 'বাতিল'}
                </button>
                <button
                  type="submit"
                  disabled={
                    isDuplicateNewCard ||
                    Boolean(matchedActiveMember) ||
                    Boolean(cardValidation && !cardValidation.valid)
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                >
                  <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{isEn ? 'Save' : 'সংরক্ষণ করুন'}</span>
                </button>
              </div>
            </form>
          )}

          {!isWorkSummary && editError && (
            <div
              role="alert"
              className="no-print bg-red-50 border border-red-200 text-red-900 rounded-lg px-4 py-2.5 text-xs sm:text-sm flex items-center justify-between gap-3"
            >
              <span>{editError}</span>
              <button
                type="button"
                onClick={() => setEditError(null)}
                aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
                className="text-red-700 hover:text-red-950"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {isWorkSummary && workDutyError && (
            <div
              role="alert"
              className="no-print bg-red-50 border border-red-200 text-red-900 rounded-lg px-4 py-2.5 text-xs sm:text-sm flex items-center justify-between gap-3"
            >
              <span>{workDutyError}</span>
              <button
                type="button"
                onClick={() => setWorkDutyError(null)}
                aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
                className="text-red-700 hover:text-red-950"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Printable Container for Current Nominal Roll View */}
          <div className="print-only-container bg-white border border-slate-200 rounded-lg overflow-hidden print:border-none print:rounded-none">
            {/* Print-Only Official Company Letterhead */}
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
                  {isWorkSummary
                    ? isEn
                      ? `${getRolePluralLabel(selectedRole, lang)} ${activePeriodLabel} Work Summary — ${activePeriodDisplay}`
                      : `${selectedRole}দের ${activePeriodLabel} কর্ম বিবরণী তালিকা — ${activePeriodDisplay}`
                    : isEn
                    ? `${getRolePluralLabel(selectedRole, lang)} Nominal Roll`
                    : `${selectedRole}দের নামীয় তালিকা`}
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-700">
                <span>
                  {isEn ? 'Order:' : 'ক্রম:'}{' '}
                  {isEn
                    ? 'By Card No. Seniority'
                    : 'কার্ড নং সিনিয়রিটি অনুযায়ী'}
                  {effectiveRoleSearch.trim()
                    ? ` · ${isEn ? 'Search:' : 'অনুসন্ধান:'} "${effectiveRoleSearch.trim()}"`
                    : ''}
                </span>
                <span>
                  {isEn ? 'Total Staff:' : 'মোট সদস্য:'}{' '}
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
                  {effectiveRoleSearch.trim()
                    ? isEn
                      ? `No ${getRoleOptionLabel(selectedRole, lang)} found matching "${effectiveRoleSearch.trim()}"`
                      : `"${effectiveRoleSearch.trim()}" এর সাথে মিলে এমন কোনো ${selectedRole} পাওয়া যায়নি`
                    : isEn
                    ? `No members in ${getRoleOptionLabel(selectedRole, lang)} list yet`
                    : `${selectedRole} তালিকায় এখনো কোনো সদস্য নেই`}
                </p>
                <p className="text-sm text-slate-500">
                  {effectiveRoleSearch.trim()
                    ? isEn
                      ? 'Please check the Card No., Name, or Mobile number.'
                      : 'কার্ড নং, নাম বা মোবাইল নম্বর ঠিক আছে কিনা পরীক্ষা করুন।'
                    : isEn
                    ? 'No members have been added to this designation yet.'
                    : 'এই পদবীতে এখনো কোনো সদস্য যুক্ত করা হয়নি।'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="print-table w-full border-collapse text-left text-xs sm:text-[13px] leading-tight print:text-xs">
                  <thead>
                    {isWorkSummary ? (
                      <tr className="bg-slate-100 border-b border-slate-200 text-xs font-semibold text-slate-700 print:text-slate-950">
                        <th className="py-2 px-2.5 text-center w-16 border-r border-slate-200 print:border-slate-700 whitespace-nowrap">
                          {isEn ? 'SL' : 'ক্র/নং'}
                        </th>
                        <th className="py-2 px-2.5 w-28 border-r border-slate-200 print:border-slate-700 whitespace-nowrap">
                          {isEn ? 'Card No.' : 'কার্ড নং'}
                        </th>
                        <th className="py-2 px-2.5 w-36 border-r border-slate-200 print:border-slate-700 whitespace-nowrap">
                          {isEn ? 'Designation' : 'পদবী'}
                        </th>
                        <th className="py-2 px-2.5 min-w-[170px] border-r border-slate-200 print:border-slate-700 whitespace-nowrap">
                          {isEn ? 'Name' : 'নাম'}
                        </th>
                        <th className="py-2 px-2.5 w-28 text-center border-r border-slate-200 print:border-slate-700 whitespace-nowrap">
                          {isEn ? 'Main Duty' : 'মূল ডিউটি'}
                        </th>
                        <th className="py-2 px-2.5 w-28 text-center border-r border-slate-200 print:border-slate-700 whitespace-nowrap">
                          {isEn ? 'Overtime' : 'ওভারটাইম'}
                        </th>
                        <th className="py-2 px-2.5 w-28 text-center border-r border-slate-200 print:border-slate-700 whitespace-nowrap text-emerald-800 print:text-slate-950">
                          {isEn ? 'Rep. Duty (+)' : 'বদলি ডিউটি (+)'}
                        </th>
                        <th className="py-2 px-2.5 w-28 text-center border-r border-slate-200 print:border-slate-700 whitespace-nowrap text-red-800 print:text-slate-950">
                          {isEn ? 'Rep. Duty (-)' : 'বদলি ডিউটি (-)'}
                        </th>
                        <th className="py-2 px-2.5 min-w-[170px] print:border-slate-700 whitespace-nowrap">
                          {isEn ? 'Remarks' : 'মন্তব্য'}
                        </th>
                      </tr>
                    ) : (
                      <tr className="bg-slate-100 border-b border-slate-200 text-xs font-semibold text-slate-700 print:text-slate-950">
                        <th className="py-2 px-2.5 text-center w-16 border-r border-slate-200 print:border-slate-700 whitespace-nowrap">
                          {isEn ? 'SL' : 'ক্র/নং'}
                        </th>
                        <th className="py-2 px-2.5 w-28 border-r border-slate-200 print:border-slate-700 whitespace-nowrap">
                          {isEn ? 'Card No.' : 'কার্ড নং'}
                        </th>
                        <th className="py-2 px-2.5 w-36 border-r border-slate-200 print:border-slate-700 whitespace-nowrap">
                          {isEn ? 'Designation' : 'পদবী'}
                        </th>
                        <th className="py-2 px-2.5 min-w-[170px] border-r border-slate-200 print:border-slate-700 whitespace-nowrap">
                          {isEn ? 'Name' : 'নাম'}
                        </th>
                        <th className="py-2 px-2.5 w-32 text-right border-r border-slate-200 print:border-slate-700 whitespace-nowrap">
                          {isEn ? 'Basic Salary (৳)' : 'মূল বেতন (৳)'}
                        </th>
                        <th className="py-2 px-2.5 w-36 border-r border-slate-200 print:border-slate-700 whitespace-nowrap">
                          {isEn ? 'Mobile Number' : 'মোবাইল নম্বর'}
                        </th>
                        <th className="py-2 px-2.5 w-40 border-r border-slate-200 print:border-slate-700 whitespace-nowrap">
                          {isEn ? 'NID Number' : 'NID নাম্বার'}
                        </th>
                        <th className="py-2 px-2.5 w-36 text-center border-r border-slate-200 print:border-slate-700 whitespace-nowrap">
                          {isEn ? 'Joining Date' : 'যোগদানের তারিখ'}
                        </th>
                        <th className="py-2 px-2.5 w-36 border-r border-slate-200 print:border-slate-700 whitespace-nowrap">
                          {isEn ? 'Account Number' : 'একাউন্ট নাম্বার'}
                        </th>
                        <th className="py-2 px-2.5 min-w-[170px] border-r border-slate-200 print:border-r-0 print:border-slate-700 whitespace-nowrap">
                          {isEn ? 'Other' : 'অন্যান্য'}
                        </th>
                        <th className="no-print py-2 px-2.5 w-28 text-center whitespace-nowrap">
                          {isEn ? 'Edit' : 'সম্পাদনা'}
                        </th>
                      </tr>
                    )}
                  </thead>

                  <tbody className="divide-y divide-slate-200 print:divide-slate-700">
                    {filteredIndexed.map(({ item: member, serialNo }) => {
                      if (isWorkSummary) {
                        const entry = getWorkEntry(member.id);
                        const canEditReplacement =
                          entry.mainDuty > 0 || entry.overtime > 0;
                        return (
                          <tr
                            key={member.id}
                            className="hover:bg-slate-50/80 transition-colors"
                          >
                            <td
                              className={`py-1 px-2.5 text-center ${
                                isEn ? 'font-numeric' : 'tabular-nums'
                              } font-semibold text-slate-900 border-r border-slate-200 print:border-slate-700`}
                            >
                              {formatSerialNumber(serialNo, lang)}
                            </td>
                            <td className="py-1 px-2.5 border-r border-slate-200 print:border-slate-700 font-numeric font-semibold text-slate-900 whitespace-nowrap">
                              {localizeDigits(member.cardNo, lang)}
                            </td>
                            <td className="py-1 px-2.5 border-r border-slate-200 print:border-slate-700 text-slate-700 print:text-slate-900 whitespace-nowrap font-medium">
                              {getDesignationLabel(member.designation, lang)}
                            </td>
                            <td className="py-1 px-2.5 border-r border-slate-200 print:border-slate-700 font-medium text-slate-900 whitespace-nowrap">
                              {getLocalizedSampleText(member.name, lang)}
                            </td>
                            <td className="py-0.5 px-1.5 border-r border-slate-200 print:border-slate-700 text-center">
                              <input
                                type="number"
                                min={0}
                                max={
                                  workPeriod === 'daily'
                                    ? MAX_DAILY_DUTY_HOURS
                                    : undefined
                                }
                                step="any"
                                title={
                                  workPeriod === 'daily'
                                    ? isEn
                                      ? 'Max 12 hours per day'
                                      : 'দৈনিক সর্বোচ্চ ১২ ঘণ্টা'
                                    : undefined
                                }
                                aria-label={`${member.name} ${isEn ? 'Main Duty' : 'মূল ডিউটি'}`}
                                value={entry.mainDuty > 0 ? entry.mainDuty : ''}
                                onChange={(e) =>
                                  handleWorkNumberChange(
                                    member.id,
                                    'mainDuty',
                                    e.target.value
                                  )
                                }
                                className="no-print w-full px-2 py-0.5 text-center font-numeric text-xs sm:text-[13px] bg-transparent border border-transparent hover:border-slate-200 focus:bg-white focus:border-slate-900 rounded focus:outline-none"
                              />
                              <span className="hidden print:inline font-numeric">
                                {entry.mainDuty > 0
                                  ? formatAmount(entry.mainDuty, lang)
                                  : ''}
                              </span>
                            </td>
                            <td className="py-0.5 px-1.5 border-r border-slate-200 print:border-slate-700 text-center">
                              <input
                                type="number"
                                min={0}
                                max={
                                  workPeriod === 'daily'
                                    ? MAX_DAILY_DUTY_HOURS
                                    : undefined
                                }
                                step="any"
                                title={
                                  workPeriod === 'daily'
                                    ? isEn
                                      ? 'Max 12 hours · Overtime pay per hour = 2× hourly basic'
                                      : 'দৈনিক সর্বোচ্চ ১২ ঘণ্টা · প্রতি ঘণ্টা ওভারটাইম = মূল বেতনের দ্বিগুণ'
                                    : isEn
                                    ? 'Overtime pay per hour = 2× hourly basic (Basic ÷ 26 ÷ 8 × 2)'
                                    : 'প্রতি ঘণ্টা ওভারটাইম = মূল বেতনের দ্বিগুণ (মূল বেতন ÷ ২৬ ÷ ৮ × ২)'
                                }
                                aria-label={`${member.name} ${isEn ? 'Overtime' : 'ওভারটাইম'}`}
                                value={entry.overtime > 0 ? entry.overtime : ''}
                                onChange={(e) =>
                                  handleWorkNumberChange(
                                    member.id,
                                    'overtime',
                                    e.target.value
                                  )
                                }
                                className="no-print w-full px-2 py-0.5 text-center font-numeric text-xs sm:text-[13px] bg-transparent border border-transparent hover:border-slate-200 focus:bg-white focus:border-slate-900 rounded focus:outline-none"
                              />
                              <span className="hidden print:inline font-numeric">
                                {entry.overtime > 0
                                  ? formatAmount(entry.overtime, lang)
                                  : ''}
                              </span>
                            </td>
                            <td className="py-0.5 px-1.5 border-r border-slate-200 print:border-slate-700 text-center">
                              <input
                                type="number"
                                min={0}
                                max={
                                  workPeriod === 'daily'
                                    ? MAX_DAILY_DUTY_HOURS
                                    : undefined
                                }
                                step="any"
                                disabled={!canEditReplacement}
                                title={
                                  !canEditReplacement
                                    ? isEn
                                      ? 'Enter Main Duty or Overtime first'
                                      : 'প্রথমে মূল ডিউটি বা ওভারটাইম লিখুন'
                                    : workPeriod === 'daily'
                                    ? isEn
                                      ? 'Max 12 hours per day'
                                      : 'দৈনিক সর্বোচ্চ ১২ ঘণ্টা'
                                    : undefined
                                }
                                aria-label={`${member.name} ${isEn ? 'Rep. Duty (+)' : 'বদলি ডিউটি (+)'}`}
                                value={
                                  canEditReplacement && entry.replacementDuty > 0
                                    ? entry.replacementDuty
                                    : ''
                                }
                                onChange={(e) =>
                                  handleWorkNumberChange(
                                    member.id,
                                    'replacementDuty',
                                    e.target.value
                                  )
                                }
                                className="no-print w-full px-2 py-0.5 text-center font-numeric text-xs sm:text-[13px] text-emerald-800 bg-transparent border border-transparent hover:border-slate-200 focus:bg-white focus:border-slate-900 rounded focus:outline-none disabled:opacity-40 disabled:cursor-not-allowed disabled:bg-slate-100/70"
                              />
                              <span className="hidden print:inline font-numeric">
                                {canEditReplacement && entry.replacementDuty > 0
                                  ? formatAmount(entry.replacementDuty, lang)
                                  : ''}
                              </span>
                            </td>
                            <td className="py-0.5 px-1.5 border-r border-slate-200 print:border-slate-700 text-center">
                              <input
                                type="number"
                                min={0}
                                max={
                                  workPeriod === 'daily'
                                    ? MAX_DAILY_DUTY_HOURS
                                    : undefined
                                }
                                step="any"
                                title={
                                  workPeriod === 'daily'
                                    ? isEn
                                      ? 'Max 12 hours per day · Deducted in Salary Sheet'
                                      : 'দৈনিক সর্বোচ্চ ১২ ঘণ্টা · বেতন শীটে বদলি কর্তন হিসেবে বিয়োগ হবে'
                                    : isEn
                                    ? 'Deducted as Replacement Deduction in Salary Sheet'
                                    : 'বেতন শীটে বদলি কর্তন হিসেবে বিয়োগ হবে'
                                }
                                aria-label={`${member.name} ${isEn ? 'Rep. Duty (-)' : 'বদলি ডিউটি (-)'}`}
                                value={
                                  (entry.replacementDeductionDuty ?? 0) > 0
                                    ? entry.replacementDeductionDuty
                                    : ''
                                }
                                onChange={(e) =>
                                  handleWorkNumberChange(
                                    member.id,
                                    'replacementDeductionDuty',
                                    e.target.value
                                  )
                                }
                                className="no-print w-full px-2 py-0.5 text-center font-numeric text-xs sm:text-[13px] text-red-700 bg-transparent border border-transparent hover:border-slate-200 focus:bg-white focus:border-slate-900 rounded focus:outline-none"
                              />
                              <span className="hidden print:inline font-numeric">
                                {(entry.replacementDeductionDuty ?? 0) > 0
                                  ? formatAmount(entry.replacementDeductionDuty ?? 0, lang)
                                  : ''}
                              </span>
                            </td>
                            <td className="py-0.5 px-1.5 print:border-slate-700">
                              <input
                                type="text"
                                aria-label={`${member.name} ${isEn ? 'Remarks' : 'মন্তব্য'}`}
                                value={getLocalizedSampleText(entry.remarks, lang)}
                                onChange={(e) =>
                                  handleWorkRemarksChange(member.id, e.target.value)
                                }
                                placeholder={isEn ? 'Add remarks' : 'মন্তব্য লিখুন'}
                                className="no-print w-full px-2 py-0.5 text-xs bg-transparent border border-transparent hover:border-slate-200 focus:bg-white focus:border-slate-900 rounded focus:outline-none"
                              />
                              <span className="hidden print:inline text-xs">
                                {getLocalizedSampleText(entry.remarks, lang)}
                              </span>
                            </td>
                          </tr>
                        );
                      }
                      const isEditing = editingId === member.id;
                      return (
                        <tr
                          key={member.id}
                          className="hover:bg-slate-50/80 transition-colors"
                        >
                          {/* ১. ক্র/নং */}
                          <td
                            className={`py-1 px-2.5 text-center ${
                              isEn ? 'font-numeric' : 'tabular-nums'
                            } font-semibold text-slate-900 border-r border-slate-200 print:border-slate-700`}
                          >
                            {formatSerialNumber(serialNo, lang)}
                          </td>

                          {/* ২. কার্ড নং */}
                          <td className="py-1 px-2.5 border-r border-slate-200 print:border-slate-700 font-numeric font-semibold text-slate-900 whitespace-nowrap">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editDraft.cardNo ?? ''}
                                onChange={(e) => {
                                  setEditDraft((d) => ({ ...d, cardNo: e.target.value }));
                                  setEditError(null);
                                }}
                                className="w-full px-2 py-0.5 text-xs font-numeric border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-slate-900"
                              />
                            ) : (
                              localizeDigits(member.cardNo, lang)
                            )}
                          </td>

                          {/* পদবী */}
                          <td className="py-1 px-2.5 border-r border-slate-200 print:border-slate-700 text-slate-700 print:text-slate-900 whitespace-nowrap font-medium">
                            {isEditing ? (
                              <input
                                type="text"
                                list="duty-designation-options"
                                value={editDraft.designation ?? ''}
                                onChange={(e) => {
                                  setEditDraft((d) => ({
                                    ...d,
                                    designation: e.target.value,
                                  }));
                                  setEditError(null);
                                }}
                                className="w-full px-2 py-0.5 text-xs border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-slate-900"
                              />
                            ) : (
                              getDesignationLabel(member.designation, lang)
                            )}
                          </td>

                          {/* ৩. নাম */}
                          <td className="py-1 px-2.5 border-r border-slate-200 print:border-slate-700 font-medium text-slate-900">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editDraft.name ?? ''}
                                onChange={(e) =>
                                  setEditDraft((d) => ({ ...d, name: e.target.value }))
                                }
                                className="w-full px-2 py-0.5 text-xs border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-slate-900"
                              />
                            ) : (
                              getLocalizedSampleText(member.name, lang)
                            )}
                          </td>

                          {/* মূল বেতন */}
                          <td className="py-1 px-2.5 border-r border-slate-200 print:border-slate-700 text-right font-numeric font-semibold text-slate-900 whitespace-nowrap">
                            {isEditing ? (
                              <input
                                type="number"
                                min={0}
                                value={editDraft.defaultBasicSalary ?? 0}
                                onChange={(e) =>
                                  setEditDraft((d) => ({
                                    ...d,
                                    defaultBasicSalary: Number(e.target.value) || 0,
                                  }))
                                }
                                className="w-full px-2 py-0.5 text-xs font-numeric text-right border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-slate-900"
                              />
                            ) : (
                              formatAmountOrEmpty(member.defaultBasicSalary, lang)
                            )}
                          </td>

                          {/* মোবাইল নম্বর */}
                          <td className="py-1 px-2.5 border-r border-slate-200 print:border-slate-700 font-numeric text-slate-700 whitespace-nowrap">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editDraft.phone ?? ''}
                                onChange={(e) =>
                                  setEditDraft((d) => ({ ...d, phone: e.target.value }))
                                }
                                className="w-full px-2 py-0.5 text-xs font-numeric border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-slate-900"
                              />
                            ) : (
                              localizeDigits(member.phone, lang) || ''
                            )}
                          </td>

                          {/* NID নাম্বার */}
                          <td className="py-1 px-2.5 border-r border-slate-200 print:border-slate-700 font-numeric text-slate-700 whitespace-nowrap">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editDraft.nidNumber ?? ''}
                                onChange={(e) =>
                                  setEditDraft((d) => ({
                                    ...d,
                                    nidNumber: e.target.value,
                                  }))
                                }
                                placeholder={
                                  isEn ? 'NID / Birth Reg.' : 'NID / জন্ম নিবন্ধন'
                                }
                                className="w-full px-2 py-0.5 text-xs font-numeric border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-slate-900"
                              />
                            ) : (
                              localizeDigits(member.nidNumber, lang) || ''
                            )}
                          </td>

                          {/* যোগদানের তারিখ */}
                          <td className="py-1 px-2.5 border-r border-slate-200 print:border-slate-700 text-center font-numeric text-slate-700 whitespace-nowrap">
                            {isEditing ? (
                              <input
                                type="date"
                                value={editDraft.joiningDate ?? ''}
                                onChange={(e) =>
                                  setEditDraft((d) => ({
                                    ...d,
                                    joiningDate: e.target.value,
                                  }))
                                }
                                className="w-full px-2 py-0.5 text-xs font-numeric border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-slate-900"
                              />
                            ) : (
                              formatDateDisplay(member.joiningDate, lang)
                            )}
                          </td>

                          {/* একাউন্ট নাম্বার */}
                          <td className="py-1 px-2.5 border-r border-slate-200 print:border-slate-700 font-numeric text-slate-700 whitespace-nowrap">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editDraft.accountNumber ?? ''}
                                onChange={(e) =>
                                  setEditDraft((d) => ({
                                    ...d,
                                    accountNumber: e.target.value,
                                  }))
                                }
                                placeholder={isEn ? 'Account No.' : 'একাউন্ট নং'}
                                className="w-full px-2 py-0.5 text-xs font-numeric border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-slate-900"
                              />
                            ) : (
                              localizeDigits(member.accountNumber, lang) || ''
                            )}
                          </td>

                          {/* ৭. অন্যান্য */}
                          <td className="py-1 px-2.5 border-r border-slate-200 print:border-r-0 print:border-slate-700 text-slate-700 text-xs">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editDraft.otherNote ?? ''}
                                onChange={(e) =>
                                  setEditDraft((d) => ({
                                    ...d,
                                    otherNote: e.target.value,
                                  }))
                                }
                                className="w-full px-2 py-0.5 text-xs border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-slate-900"
                              />
                            ) : (
                              getLocalizedSampleText(member.otherNote, lang)
                            )}
                          </td>

                          {/* Edit & Delete Actions (Hidden in Print) */}
                          <td className="no-print py-0.5 px-2 text-center whitespace-nowrap">
                            {isEditing ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => saveEdit(member.id)}
                                  title={isEn ? 'Save' : 'সংরক্ষণ'}
                                  className="p-1 text-white bg-emerald-700 rounded hover:bg-emerald-800"
                                >
                                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingId(null);
                                    setEditError(null);
                                  }}
                                  title={isEn ? 'Cancel' : 'বাতিল'}
                                  className="p-1 text-slate-700 bg-slate-200 rounded hover:bg-slate-300"
                                >
                                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            ) : confirmDeleteId === member.id && onDeleteStaff ? (
                              <div className="inline-flex items-center justify-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmDeleteId(null);
                                    setRemovalReasonMemberId(member.id);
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
                                <button
                                  type="button"
                                  onClick={() => startEdit(member)}
                                  title={isEn ? 'Edit Info' : 'তথ্য সম্পাদনা'}
                                  aria-label={isEn ? 'Edit Info' : 'তথ্য সম্পাদনা'}
                                  className="p-1 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100 transition-colors"
                                >
                                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                                {onDeleteStaff && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingId(null);
                                      setConfirmDeleteId(member.id);
                                    }}
                                    title={isEn ? 'Delete Member' : 'সদস্য মুছুন'}
                                    aria-label={isEn ? 'Delete Member' : 'সদস্য মুছুন'}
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
                  {isWorkSummary && filteredWorkTotals && (
                    <tfoot>
                      <tr className="bg-slate-100 border-t-2 border-slate-300 text-xs font-bold text-slate-900">
                        <td
                          colSpan={4}
                          className="py-1.5 px-2.5 text-right border-r border-slate-200 print:border-slate-700"
                        >
                          {isEn
                            ? `Total (${activePeriodLabel}):`
                            : `মোট (${activePeriodLabel}):`}
                        </td>
                        <td className="py-1.5 px-2.5 text-center font-numeric border-r border-slate-200 print:border-slate-700">
                          {filteredWorkTotals.mainDuty > 0
                            ? formatAmount(filteredWorkTotals.mainDuty, lang)
                            : ''}
                        </td>
                        <td className="py-1.5 px-2.5 text-center font-numeric border-r border-slate-200 print:border-slate-700">
                          {filteredWorkTotals.overtime > 0
                            ? formatAmount(filteredWorkTotals.overtime, lang)
                            : ''}
                        </td>
                        <td className="py-1.5 px-2.5 text-center font-numeric border-r border-slate-200 print:border-slate-700 text-emerald-800 print:text-slate-950">
                          {filteredWorkTotals.replacementDuty > 0
                            ? formatAmount(filteredWorkTotals.replacementDuty, lang)
                            : ''}
                        </td>
                        <td className="py-1.5 px-2.5 text-center font-numeric border-r border-slate-200 print:border-slate-700 text-red-700 print:text-slate-950">
                          {filteredWorkTotals.replacementDeductionDuty > 0
                            ? formatAmount(
                                filteredWorkTotals.replacementDeductionDuty,
                                lang
                              )
                            : ''}
                        </td>
                        <td className="py-1.5 px-2.5 print:border-slate-700 text-slate-500 font-normal">
                          {activePeriodDisplay}
                        </td>
                      </tr>
                    </tfoot>
                  )}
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
      )}

      {removalReasonMember && onDeleteStaff && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="removal-reason-modal-title"
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          onClick={() => setRemovalReasonMemberId(null)}
        >
          <div
            className="w-full max-w-sm bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50">
              <div className="min-w-0">
                <h2
                  id="removal-reason-modal-title"
                  className="text-sm sm:text-base font-bold text-slate-900"
                >
                  {isEn ? 'Reason for Removal' : 'অপসারণের কারণ'}
                </h2>
                <p className="text-xs text-slate-600 mt-0.5 truncate">
                  {getLocalizedSampleText(removalReasonMember.name, lang)} ·{' '}
                  {getDesignationLabel(removalReasonMember.designation, lang)} (
                  {isEn ? 'Card No.' : 'কার্ড নং'}:{' '}
                  {localizeDigits(removalReasonMember.cardNo, lang)})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRemovalReasonMemberId(null)}
                aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
                className="p-1 text-slate-400 hover:text-slate-700 rounded hover:bg-slate-200/70 transition-colors"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-4 space-y-2">
              {DEPARTURE_REASON_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    onDeleteStaff(removalReasonMember.id, opt.value);
                    setRemovalReasonMemberId(null);
                  }}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 text-sm font-semibold rounded-md border transition-colors text-left ${
                    opt.value === 'dismissal' || opt.value === 'absconding'
                      ? 'border-slate-200 text-red-700 hover:bg-red-50 hover:border-red-300'
                      : 'border-slate-200 text-slate-800 hover:bg-slate-50 hover:border-slate-400'
                  }`}
                >
                  <span>{isEn ? opt.en : opt.bn}</span>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                </button>
              ))}
            </div>

            <div className="px-4 py-3 border-t border-slate-100 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setRemovalReasonMemberId(null)}
                className="px-3.5 py-1.5 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors"
              >
                {isEn ? 'Cancel' : 'বাতিল'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
