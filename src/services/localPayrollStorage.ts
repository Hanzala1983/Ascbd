import { DEFAULT_COMPANY_SETTINGS } from '../data/defaultData';
import {
  CompanySettings,
  FormerStaffMember,
  LeaveRecord,
  MonthlyEntriesMap,
  StaffMember,
  WorkLogsStore,
  normalizeDepartureReason,
} from '../types/payroll';

export const LOCAL_PAYROLL_KEYS = {
  staff: 'security_payroll_staff_v1',
  formerStaff: 'security_payroll_former_v1',
  monthlyEntries: 'security_payroll_entries_v1',
  workLogs: 'security_payroll_worklogs_v1',
  leaveRecords: 'security_payroll_leaves_v1',
  companySettings: 'security_payroll_settings_v1',
  seeded: 'security_payroll_local_seeded_v1',
} as const;

export interface LocalPayrollSnapshot {
  staff: StaffMember[];
  formerStaff: FormerStaffMember[];
  monthlyEntries: MonthlyEntriesMap;
  workLogs: WorkLogsStore;
  leaveRecords: LeaveRecord[];
  companySettings: CompanySettings;
  seededDefaults: boolean;
}

function safeJsonParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

export function loadLocalPayrollSnapshot(): LocalPayrollSnapshot {
  try {
    const rawStaff = localStorage.getItem(LOCAL_PAYROLL_KEYS.staff);
    const rawFormer = localStorage.getItem(LOCAL_PAYROLL_KEYS.formerStaff);
    const rawEntries = localStorage.getItem(LOCAL_PAYROLL_KEYS.monthlyEntries);
    const rawWorkLogs = localStorage.getItem(LOCAL_PAYROLL_KEYS.workLogs);
    const rawLeaves = localStorage.getItem(LOCAL_PAYROLL_KEYS.leaveRecords);
    const rawSettings = localStorage.getItem(LOCAL_PAYROLL_KEYS.companySettings);
    const rawSeeded = localStorage.getItem(LOCAL_PAYROLL_KEYS.seeded);

    const parsedStaff = safeJsonParse<StaffMember[]>(rawStaff, []);
    const parsedFormer = safeJsonParse<FormerStaffMember[]>(rawFormer, []).map(
      (item) => ({
        ...item,
        departureReason: normalizeDepartureReason(item.departureReason),
      })
    );
    const parsedEntries = safeJsonParse<MonthlyEntriesMap>(rawEntries, {});
    const parsedWorkLogs = safeJsonParse<WorkLogsStore>(rawWorkLogs, {
      daily: {},
      weekly: {},
      monthly: {},
    });
    const parsedLeaves = safeJsonParse<LeaveRecord[]>(rawLeaves, []);
    const parsedSettings = safeJsonParse<CompanySettings>(
      rawSettings,
      DEFAULT_COMPANY_SETTINGS
    );

    const staff = Array.isArray(parsedStaff) ? parsedStaff : [];
    const formerStaff = Array.isArray(parsedFormer) ? parsedFormer : [];
    const leaveRecords = Array.isArray(parsedLeaves) ? parsedLeaves : [];
    const workLogs: WorkLogsStore = {
      daily: parsedWorkLogs?.daily ?? {},
      weekly: parsedWorkLogs?.weekly ?? {},
      monthly: parsedWorkLogs?.monthly ?? {},
    };
    const hasAnyData =
      staff.length > 0 || formerStaff.length > 0 || leaveRecords.length > 0;

    return {
      staff,
      formerStaff,
      monthlyEntries: parsedEntries && typeof parsedEntries === 'object' ? parsedEntries : {},
      workLogs,
      leaveRecords,
      companySettings: {
        ...DEFAULT_COMPANY_SETTINGS,
        ...(parsedSettings && typeof parsedSettings === 'object' ? parsedSettings : {}),
      },
      seededDefaults: rawSeeded === 'true' || hasAnyData,
    };
  } catch {
    return {
      staff: [],
      formerStaff: [],
      monthlyEntries: {},
      workLogs: { daily: {}, weekly: {}, monthly: {} },
      leaveRecords: [],
      companySettings: DEFAULT_COMPANY_SETTINGS,
      seededDefaults: false,
    };
  }
}

export function saveLocalItem(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function saveLocalSeededFlag(seeded: boolean): void {
  try {
    localStorage.setItem(LOCAL_PAYROLL_KEYS.seeded, seeded ? 'true' : 'false');
  } catch {
    // Ignore storage quota errors
  }
}
