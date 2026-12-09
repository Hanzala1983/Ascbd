import {
  User,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
} from '../firebase';
import {
  CompanySettings,
  DepartureReason,
  FormerStaffMember,
  LeaveRecord,
  LeaveRecordType,
  MonthlyEntriesMap,
  MonthlySalaryData,
  SignatureOption,
  StaffMember,
  WorkDutyEntry,
  WorkLogsStore,
  WorkPeriod,
  normalizeDepartureReason,
} from '../types/payroll';
import {
  DEFAULT_COMPANY_SETTINGS,
  INITIAL_STAFF_MEMBERS,
} from '../data/defaultData';

export function toValidFirestoreId(raw: string, fallbackPrefix = 'id'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  if (cleaned.length >= 1) return cleaned;
  return `${fallbackPrefix}-${Date.now()}`.slice(0, 128);
}

function clampString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.slice(0, maxLen);
}

function clampRequiredString(
  value: unknown,
  maxLen: number,
  fallback: string
): string {
  const s = typeof value === 'string' ? value.trim().slice(0, maxLen) : '';
  return s.length > 0 ? s : fallback.slice(0, maxLen);
}

function clampNumber(value: unknown, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function sanitizeSignatureOptions(
  options?: SignatureOption[]
): SignatureOption[] | undefined {
  if (!Array.isArray(options)) return undefined;
  return options.slice(0, 6).map((opt, idx) => ({
    id: clampRequiredString(opt?.id, 40, `sig_${idx + 1}`),
    label: clampString(opt?.label ?? '', 80),
    enabled: Boolean(opt?.enabled),
  }));
}

function buildCompanySettingsPayload(
  uid: string,
  settings: CompanySettings,
  isCreate: boolean
): Record<string, unknown> {
  const sigOpts = sanitizeSignatureOptions(settings.signatureOptions);
  const payload: Record<string, unknown> = {
    ownerId: uid,
    companyName: clampRequiredString(
      settings.companyName,
      150,
      DEFAULT_COMPANY_SETTINGS.companyName
    ),
    companyAddress: clampString(settings.companyAddress ?? '', 250),
    companyPhone: clampString(settings.companyPhone ?? '', 50),
    sheetTitle: clampString(settings.sheetTitle ?? '', 150),
    col7Label: clampString(settings.col7Label ?? '', 60),
    preparedByLabel: clampString(settings.preparedByLabel ?? '', 80),
    supervisorLabel: clampString(settings.supervisorLabel ?? '', 80),
    verifiedByLabel: clampString(settings.verifiedByLabel ?? '', 80),
    approvedByLabel: clampString(settings.approvedByLabel ?? '', 80),
    showPreparedBy: Boolean(settings.showPreparedBy ?? true),
    showSupervisor: Boolean(settings.showSupervisor ?? false),
    showIncharge: Boolean(settings.showIncharge ?? true),
    showManagingDirector: Boolean(settings.showManagingDirector ?? true),
    updatedAt: serverTimestamp(),
  };
  if (sigOpts !== undefined) {
    payload.signatureOptions = sigOpts;
  }
  if (isCreate) {
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

function buildStaffPayload(
  uid: string,
  member: Omit<StaffMember, 'id'>,
  isCreate: boolean
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    ownerId: uid,
    cardNo: clampRequiredString(member.cardNo, 32, '401'),
    designation: clampRequiredString(member.designation, 64, 'গার্ড'),
    name: clampRequiredString(member.name, 120, 'সদস্য'),
    defaultBasicSalary: clampNumber(member.defaultBasicSalary, 0, 10000000),
    accountNumber: clampString(member.accountNumber ?? '', 64),
    phone: clampString(member.phone ?? '', 32),
    nidNumber: clampString(member.nidNumber ?? '', 40),
    joiningDate: clampString(member.joiningDate ?? '', 20),
    otherNote: clampString(member.otherNote ?? '', 200),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) {
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

function buildFormerStaffPayload(
  uid: string,
  member: Omit<FormerStaffMember, 'id'>,
  isCreate: boolean
): Record<string, unknown> {
  const reason: DepartureReason = normalizeDepartureReason(member.departureReason);
  const validArchivedDate = /^\d{4}-\d{2}-\d{2}$/.test(member.archivedDate || '')
    ? member.archivedDate
    : new Date().toISOString().slice(0, 10);

  const payload: Record<string, unknown> = {
    ownerId: uid,
    cardNo: clampRequiredString(member.cardNo, 32, '401'),
    designation: clampRequiredString(member.designation, 64, 'গার্ড'),
    name: clampRequiredString(member.name, 120, 'সদস্য'),
    defaultBasicSalary: clampNumber(member.defaultBasicSalary, 0, 10000000),
    accountNumber: clampString(member.accountNumber ?? '', 64),
    phone: clampString(member.phone ?? '', 32),
    nidNumber: clampString(member.nidNumber ?? '', 40),
    joiningDate: clampString(member.joiningDate ?? '', 20),
    otherNote: clampString(member.otherNote ?? '', 200),
    archivedDate: validArchivedDate,
    departureReason: reason,
    updatedAt: serverTimestamp(),
  };
  if (isCreate) {
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

function buildMonthlySalaryPayload(
  uid: string,
  monthKey: string,
  staffId: string,
  entry: MonthlySalaryData,
  isCreate: boolean
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    ownerId: uid,
    monthKey: clampRequiredString(monthKey, 10, '2026-01'),
    staffId: toValidFirestoreId(staffId, 'staff'),
    basicSalary: clampNumber(entry.basicSalary, 0, 10000000),
    overtime: clampNumber(entry.overtime, 0, 10000000),
    allowance: clampNumber(entry.allowance, 0, 10000000),
    replacementDuty: clampNumber(entry.replacementDuty, 0, 10000000),
    bonus: clampNumber(entry.bonus, 0, 10000000),
    replacementDeduction: clampNumber(entry.replacementDeduction, 0, 10000000),
    otherDeduction: clampNumber(entry.otherDeduction, 0, 10000000),
    remarks: clampString(entry.remarks ?? '', 250),
    signatureText: clampString(entry.signatureText ?? '', 120),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) {
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

function buildWorkLogPayload(
  uid: string,
  period: WorkPeriod,
  periodKey: string,
  staffId: string,
  entry: WorkDutyEntry,
  isCreate: boolean
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    ownerId: uid,
    period,
    periodKey: clampRequiredString(periodKey, 16, '2026-01'),
    staffId: toValidFirestoreId(staffId, 'staff'),
    mainDuty: clampNumber(entry.mainDuty, 0, 10000),
    overtime: clampNumber(entry.overtime, 0, 10000),
    replacementDuty: clampNumber(entry.replacementDuty, 0, 10000),
    replacementDeductionDuty: clampNumber(
      entry.replacementDeductionDuty ?? 0,
      0,
      10000
    ),
    remarks: clampString(entry.remarks ?? '', 250),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) {
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

function buildLeavePayload(
  uid: string,
  record: Omit<LeaveRecord, 'id'>,
  isCreate: boolean
): Record<string, unknown> {
  const recordType: LeaveRecordType =
    record.recordType === 'absent' ? 'absent' : 'leave';
  const startDate = /^\d{4}-\d{2}-\d{2}$/.test(record.startDate || '')
    ? record.startDate
    : new Date().toISOString().slice(0, 10);
  const endDate =
    record.endDate && /^\d{4}-\d{2}-\d{2}$/.test(record.endDate)
      ? record.endDate
      : '';

  const payload: Record<string, unknown> = {
    ownerId: uid,
    staffId: toValidFirestoreId(record.staffId, 'staff'),
    startDate,
    endDate,
    recordType,
    updatedAt: serverTimestamp(),
  };
  if (isCreate) {
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

export async function signInWithGooglePopup(): Promise<User> {
  const credential = await signInWithPopup(auth, googleProvider);
  return credential.user;
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

interface LegacyLocalData {
  staff: StaffMember[];
  formerStaff: FormerStaffMember[];
  monthlyEntries: MonthlyEntriesMap;
  workLogs: WorkLogsStore;
  leaveRecords: LeaveRecord[];
  companySettings: CompanySettings;
}

function readLegacyLocalDataIfPresent(): LegacyLocalData | null {
  try {
    const rawStaff = localStorage.getItem('security_payroll_staff_v1');
    const rawFormer = localStorage.getItem('security_payroll_former_v1');
    const rawEntries = localStorage.getItem('security_payroll_entries_v1');
    const rawWorkLogs = localStorage.getItem('security_payroll_worklogs_v1');
    const rawLeaves = localStorage.getItem('security_payroll_leaves_v1');
    const rawSettings = localStorage.getItem('security_payroll_settings_v1');

    if (
      !rawStaff &&
      !rawFormer &&
      !rawEntries &&
      !rawWorkLogs &&
      !rawLeaves &&
      !rawSettings
    ) {
      return null;
    }

    const parsedStaff = rawStaff ? (JSON.parse(rawStaff) as StaffMember[]) : [];
    const parsedFormer = rawFormer
      ? (JSON.parse(rawFormer) as FormerStaffMember[])
      : [];
    const parsedEntries = rawEntries
      ? (JSON.parse(rawEntries) as MonthlyEntriesMap)
      : {};
    const parsedWorkLogs = rawWorkLogs
      ? (JSON.parse(rawWorkLogs) as WorkLogsStore)
      : { daily: {}, weekly: {}, monthly: {} };
    const parsedLeaves = rawLeaves
      ? (JSON.parse(rawLeaves) as LeaveRecord[])
      : [];
    const parsedSettings = rawSettings
      ? (JSON.parse(rawSettings) as CompanySettings)
      : DEFAULT_COMPANY_SETTINGS;

    return {
      staff: Array.isArray(parsedStaff) ? parsedStaff : [],
      formerStaff: Array.isArray(parsedFormer) ? parsedFormer : [],
      monthlyEntries: parsedEntries || {},
      workLogs: parsedWorkLogs || { daily: {}, weekly: {}, monthly: {} },
      leaveRecords: Array.isArray(parsedLeaves) ? parsedLeaves : [],
      companySettings: parsedSettings || DEFAULT_COMPANY_SETTINGS,
    };
  } catch {
    return null;
  }
}

async function commitBatchOps(
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>,
  path: string
): Promise<void> {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    const slice = ops.slice(i, i + CHUNK_SIZE);
    for (const op of slice) {
      op(batch);
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }
}

export async function ensureUserWorkspace(user: User): Promise<{
  seededDefaults: boolean;
}> {
  const uid = user.uid;
  const userDocRef = doc(db, 'users', uid);

  let snap;
  try {
    snap = await getDoc(userDocRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }

  if (snap.exists()) {
    const data = snap.data();
    return { seededDefaults: Boolean(data?.seededDefaults) };
  }

  const legacy = readLegacyLocalDataIfPresent();
  const hasLegacyRecords = Boolean(
    legacy &&
      (legacy.staff.length > 0 ||
        legacy.formerStaff.length > 0 ||
        legacy.leaveRecords.length > 0)
  );

  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  ops.push((batch) =>
    batch.set(userDocRef, {
      ownerId: uid,
      email: clampString(user.email ?? '', 256),
      displayName: clampString(user.displayName ?? '', 128),
      seededDefaults: hasLegacyRecords,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  ops.push((batch) =>
    batch.set(
      doc(db, 'users', uid, 'settings', 'company'),
      buildCompanySettingsPayload(
        uid,
        legacy?.companySettings ?? DEFAULT_COMPANY_SETTINGS,
        true
      )
    )
  );

  if (legacy && hasLegacyRecords) {
    const activeIds = new Set<string>();
    for (const member of legacy.staff) {
      const safeId = toValidFirestoreId(member.id, 'staff');
      activeIds.add(safeId);
      ops.push((batch) =>
        batch.set(
          doc(db, 'users', uid, 'staff', safeId),
          buildStaffPayload(uid, member, true)
        )
      );
    }

    for (const former of legacy.formerStaff) {
      const safeId = toValidFirestoreId(former.id, 'former');
      ops.push((batch) =>
        batch.set(
          doc(db, 'users', uid, 'formerStaff', safeId),
          buildFormerStaffPayload(uid, former, true)
        )
      );
    }

    for (const [mKey, monthMap] of Object.entries(legacy.monthlyEntries)) {
      if (!/^\d{4}-\d{2}$/.test(mKey)) continue;
      for (const [staffId, entry] of Object.entries(monthMap ?? {})) {
        const safeStaffId = toValidFirestoreId(staffId, 'staff');
        if (!activeIds.has(safeStaffId)) continue;
        const entryId = `${mKey}__${safeStaffId}`;
        ops.push((batch) =>
          batch.set(
            doc(db, 'users', uid, 'monthlySalaryEntries', entryId),
            buildMonthlySalaryPayload(uid, mKey, safeStaffId, entry, true)
          )
        );
      }
    }

    const periods: WorkPeriod[] = ['daily', 'weekly', 'monthly'];
    for (const period of periods) {
      const bucket = legacy.workLogs?.[period] ?? {};
      for (const [periodKey, map] of Object.entries(bucket)) {
        if (!/^\d{4}-\d{2}(-\d{2})?$/.test(periodKey)) continue;
        for (const [staffId, entry] of Object.entries(map ?? {})) {
          const safeStaffId = toValidFirestoreId(staffId, 'staff');
          if (!activeIds.has(safeStaffId)) continue;
          const logId = `${period}__${periodKey}__${safeStaffId}`;
          ops.push((batch) =>
            batch.set(
              doc(db, 'users', uid, 'workLogs', logId),
              buildWorkLogPayload(uid, period, periodKey, safeStaffId, entry, true)
            )
          );
        }
      }
    }

    for (const leave of legacy.leaveRecords) {
      const safeStaffId = toValidFirestoreId(leave.staffId, 'staff');
      if (!activeIds.has(safeStaffId)) continue;
      const safeLeaveId = toValidFirestoreId(leave.id, 'leave');
      ops.push((batch) =>
        batch.set(
          doc(db, 'users', uid, 'leaves', safeLeaveId),
          buildLeavePayload(uid, { ...leave, staffId: safeStaffId }, true)
        )
      );
    }
  }

  await commitBatchOps(ops, `users/${uid}`);
  return { seededDefaults: hasLegacyRecords };
}

export async function seedSampleMembersExplicit(uid: string): Promise<void> {
  const sampleStaff = INITIAL_STAFF_MEMBERS.slice(0, 8);
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  for (const member of sampleStaff) {
    const safeId = toValidFirestoreId(member.id, 'staff');
    ops.push((batch) =>
      batch.set(
        doc(db, 'users', uid, 'staff', safeId),
        buildStaffPayload(uid, member, true)
      )
    );
  }

  ops.push((batch) =>
    batch.update(doc(db, 'users', uid), {
      seededDefaults: true,
      updatedAt: serverTimestamp(),
    })
  );

  await commitBatchOps(ops, `users/${uid}/staff`);
}

export interface WorkspaceListenersCallbacks {
  onWorkspaceMeta: (meta: { seededDefaults: boolean }) => void;
  onSettings: (settings: CompanySettings, existsInDb: boolean) => void;
  onStaff: (staff: StaffMember[]) => void;
  onFormerStaff: (formerStaff: FormerStaffMember[]) => void;
  onMonthlyEntries: (entries: MonthlyEntriesMap, docIds: Set<string>) => void;
  onWorkLogs: (logs: WorkLogsStore, docIds: Set<string>) => void;
  onLeaves: (leaves: LeaveRecord[]) => void;
}

export function subscribeToWorkspace(
  uid: string,
  callbacks: WorkspaceListenersCallbacks
): () => void {
  const unsubscribers: Array<() => void> = [];

  // 1. User workspace meta
  unsubscribers.push(
    onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          callbacks.onWorkspaceMeta({
            seededDefaults: Boolean(snap.data()?.seededDefaults),
          });
        }
      },
      (error) => handleFirestoreError(error, OperationType.GET, `users/${uid}`)
    )
  );

  // 2. Company settings
  unsubscribers.push(
    onSnapshot(
      doc(db, 'users', uid, 'settings', 'company'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as CompanySettings;
          callbacks.onSettings(
            {
              companyName: data.companyName ?? DEFAULT_COMPANY_SETTINGS.companyName,
              companyAddress:
                data.companyAddress ?? DEFAULT_COMPANY_SETTINGS.companyAddress,
              companyPhone:
                data.companyPhone ?? DEFAULT_COMPANY_SETTINGS.companyPhone,
              sheetTitle: data.sheetTitle ?? DEFAULT_COMPANY_SETTINGS.sheetTitle,
              col7Label: data.col7Label ?? DEFAULT_COMPANY_SETTINGS.col7Label,
              preparedByLabel:
                data.preparedByLabel ?? DEFAULT_COMPANY_SETTINGS.preparedByLabel,
              supervisorLabel:
                data.supervisorLabel ?? DEFAULT_COMPANY_SETTINGS.supervisorLabel,
              verifiedByLabel:
                data.verifiedByLabel ?? DEFAULT_COMPANY_SETTINGS.verifiedByLabel,
              approvedByLabel:
                data.approvedByLabel ?? DEFAULT_COMPANY_SETTINGS.approvedByLabel,
              showPreparedBy: data.showPreparedBy ?? true,
              showSupervisor: data.showSupervisor ?? false,
              showIncharge: data.showIncharge ?? true,
              showManagingDirector: data.showManagingDirector ?? true,
              signatureOptions: Array.isArray(data.signatureOptions)
                ? data.signatureOptions
                : DEFAULT_COMPANY_SETTINGS.signatureOptions,
            },
            true
          );
        } else {
          callbacks.onSettings(DEFAULT_COMPANY_SETTINGS, false);
        }
      },
      (error) =>
        handleFirestoreError(
          error,
          OperationType.GET,
          `users/${uid}/settings/company`
        )
    )
  );

  // 3. Active staff
  const staffQuery = query(
    collection(db, 'users', uid, 'staff'),
    where('ownerId', '==', uid),
    limit(500)
  );
  unsubscribers.push(
    onSnapshot(
      staffQuery,
      (snapshot) => {
        const list: StaffMember[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            cardNo: String(data.cardNo ?? ''),
            designation: String(data.designation ?? 'গার্ড'),
            name: String(data.name ?? ''),
            defaultBasicSalary: Number(data.defaultBasicSalary ?? 0),
            accountNumber: data.accountNumber ? String(data.accountNumber) : undefined,
            phone: data.phone ? String(data.phone) : undefined,
            nidNumber: data.nidNumber ? String(data.nidNumber) : undefined,
            joiningDate: data.joiningDate ? String(data.joiningDate) : undefined,
            otherNote: data.otherNote ? String(data.otherNote) : undefined,
          };
        });
        callbacks.onStaff(list);
      },
      (error) =>
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/staff`)
    )
  );

  // 4. Former staff
  const formerQuery = query(
    collection(db, 'users', uid, 'formerStaff'),
    where('ownerId', '==', uid),
    limit(500)
  );
  unsubscribers.push(
    onSnapshot(
      formerQuery,
      (snapshot) => {
        const list: FormerStaffMember[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            cardNo: String(data.cardNo ?? ''),
            designation: String(data.designation ?? 'গার্ড'),
            name: String(data.name ?? ''),
            defaultBasicSalary: Number(data.defaultBasicSalary ?? 0),
            accountNumber: data.accountNumber ? String(data.accountNumber) : undefined,
            phone: data.phone ? String(data.phone) : undefined,
            nidNumber: data.nidNumber ? String(data.nidNumber) : undefined,
            joiningDate: data.joiningDate ? String(data.joiningDate) : undefined,
            otherNote: data.otherNote ? String(data.otherNote) : undefined,
            archivedDate: String(data.archivedDate ?? ''),
            departureReason: normalizeDepartureReason(
              data.departureReason ? String(data.departureReason) : undefined
            ),
          };
        });
        callbacks.onFormerStaff(list);
      },
      (error) =>
        handleFirestoreError(
          error,
          OperationType.LIST,
          `users/${uid}/formerStaff`
        )
    )
  );

  // 5. Monthly salary entries
  const entriesQuery = query(
    collection(db, 'users', uid, 'monthlySalaryEntries'),
    where('ownerId', '==', uid),
    limit(2000)
  );
  unsubscribers.push(
    onSnapshot(
      entriesQuery,
      (snapshot) => {
        const map: MonthlyEntriesMap = {};
        const docIds = new Set<string>();
        snapshot.docs.forEach((d) => {
          docIds.add(d.id);
          const data = d.data();
          const mKey = String(data.monthKey ?? '');
          const staffId = String(data.staffId ?? '');
          if (!mKey || !staffId) return;
          if (!map[mKey]) map[mKey] = {};
          map[mKey][staffId] = {
            basicSalary: Number(data.basicSalary ?? 0),
            overtime: Number(data.overtime ?? 0),
            allowance: Number(data.allowance ?? 0),
            replacementDuty: Number(data.replacementDuty ?? 0),
            bonus: Number(data.bonus ?? 0),
            replacementDeduction: Number(data.replacementDeduction ?? 0),
            otherDeduction: Number(data.otherDeduction ?? 0),
            remarks: String(data.remarks ?? ''),
            signatureText: data.signatureText ? String(data.signatureText) : '',
          };
        });
        callbacks.onMonthlyEntries(map, docIds);
      },
      (error) =>
        handleFirestoreError(
          error,
          OperationType.LIST,
          `users/${uid}/monthlySalaryEntries`
        )
    )
  );

  // 6. Work logs
  const workLogsQuery = query(
    collection(db, 'users', uid, 'workLogs'),
    where('ownerId', '==', uid),
    limit(2000)
  );
  unsubscribers.push(
    onSnapshot(
      workLogsQuery,
      (snapshot) => {
        const store: WorkLogsStore = { daily: {}, weekly: {}, monthly: {} };
        const docIds = new Set<string>();
        snapshot.docs.forEach((d) => {
          docIds.add(d.id);
          const data = d.data();
          const period = data.period as WorkPeriod;
          const periodKey = String(data.periodKey ?? '');
          const staffId = String(data.staffId ?? '');
          if (!store[period] || !periodKey || !staffId) return;
          if (!store[period][periodKey]) store[period][periodKey] = {};
          store[period][periodKey][staffId] = {
            mainDuty: Number(data.mainDuty ?? 0),
            overtime: Number(data.overtime ?? 0),
            replacementDuty: Number(data.replacementDuty ?? 0),
            replacementDeductionDuty: Number(data.replacementDeductionDuty ?? 0),
            remarks: String(data.remarks ?? ''),
          };
        });
        callbacks.onWorkLogs(store, docIds);
      },
      (error) =>
        handleFirestoreError(
          error,
          OperationType.LIST,
          `users/${uid}/workLogs`
        )
    )
  );

  // 7. Leave records
  const leavesQuery = query(
    collection(db, 'users', uid, 'leaves'),
    where('ownerId', '==', uid),
    limit(500)
  );
  unsubscribers.push(
    onSnapshot(
      leavesQuery,
      (snapshot) => {
        const list: LeaveRecord[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            staffId: String(data.staffId ?? ''),
            startDate: String(data.startDate ?? ''),
            endDate: String(data.endDate ?? ''),
            recordType: (data.recordType as LeaveRecordType) ?? 'leave',
          };
        });
        callbacks.onLeaves(list);
      },
      (error) =>
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/leaves`)
    )
  );

  return () => {
    unsubscribers.forEach((unsub) => unsub());
  };
}

export async function addStaffMemberToFirestore(
  uid: string,
  member: StaffMember,
  monthKey: string,
  initialMonthEntry: MonthlySalaryData
): Promise<void> {
  const safeId = toValidFirestoreId(member.id, 'staff');
  const entryId = `${monthKey}__${safeId}`;
  const batch = writeBatch(db);

  batch.set(
    doc(db, 'users', uid, 'staff', safeId),
    buildStaffPayload(uid, member, true)
  );
  batch.set(
    doc(db, 'users', uid, 'monthlySalaryEntries', entryId),
    buildMonthlySalaryPayload(uid, monthKey, safeId, initialMonthEntry, true)
  );
  batch.update(doc(db, 'users', uid), {
    seededDefaults: true,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/staff/${safeId}`);
  }
}

export async function updateStaffMemberInFirestore(
  uid: string,
  staffId: string,
  nextMember: StaffMember
): Promise<void> {
  const path = `users/${uid}/staff/${staffId}`;
  try {
    await updateDoc(
      doc(db, 'users', uid, 'staff', staffId),
      buildStaffPayload(uid, nextMember, false)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function archiveAndDeleteStaffInFirestore(
  uid: string,
  member: StaffMember,
  archiveRecord: FormerStaffMember,
  leaveIdsToDelete: string[],
  monthlyEntryIdsToDelete: string[],
  workLogIdsToDelete: string[]
): Promise<void> {
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  ops.push((batch) =>
    batch.set(
      doc(db, 'users', uid, 'formerStaff', archiveRecord.id),
      buildFormerStaffPayload(uid, archiveRecord, true)
    )
  );

  ops.push((batch) =>
    batch.delete(doc(db, 'users', uid, 'staff', member.id))
  );

  for (const leaveId of leaveIdsToDelete) {
    ops.push((batch) =>
      batch.delete(doc(db, 'users', uid, 'leaves', leaveId))
    );
  }
  for (const entryId of monthlyEntryIdsToDelete) {
    ops.push((batch) =>
      batch.delete(doc(db, 'users', uid, 'monthlySalaryEntries', entryId))
    );
  }
  for (const logId of workLogIdsToDelete) {
    ops.push((batch) =>
      batch.delete(doc(db, 'users', uid, 'workLogs', logId))
    );
  }

  await commitBatchOps(ops, `users/${uid}/staff/${member.id}`);
}

export async function updateFormerStaffInFirestore(
  uid: string,
  formerId: string,
  patch: Partial<Pick<FormerStaffMember, 'departureReason' | 'otherNote'>>
): Promise<void> {
  const updateData: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.departureReason !== undefined) {
    updateData.departureReason = normalizeDepartureReason(patch.departureReason);
  }
  if (patch.otherNote !== undefined) {
    updateData.otherNote = clampString(patch.otherNote, 200);
  }
  const path = `users/${uid}/formerStaff/${formerId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'formerStaff', formerId), updateData);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function permanentDeleteFormerStaffInFirestore(
  uid: string,
  formerId: string
): Promise<void> {
  const path = `users/${uid}/formerStaff/${formerId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'formerStaff', formerId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function restoreFormerMemberInFirestore(
  uid: string,
  formerId: string,
  restoredMember: StaffMember,
  monthKey: string,
  initialSalary: MonthlySalaryData
): Promise<void> {
  const entryId = `${monthKey}__${restoredMember.id}`;
  const batch = writeBatch(db);

  batch.set(
    doc(db, 'users', uid, 'staff', restoredMember.id),
    buildStaffPayload(uid, restoredMember, true)
  );
  batch.set(
    doc(db, 'users', uid, 'monthlySalaryEntries', entryId),
    buildMonthlySalaryPayload(uid, monthKey, restoredMember.id, initialSalary, true)
  );
  batch.delete(doc(db, 'users', uid, 'formerStaff', formerId));

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `users/${uid}/formerStaff/${formerId}`
    );
  }
}

export async function upsertMonthlySalaryEntryInFirestore(
  uid: string,
  monthKey: string,
  staffId: string,
  entry: MonthlySalaryData,
  existsInDb: boolean
): Promise<void> {
  const entryId = `${monthKey}__${staffId}`;
  const ref = doc(db, 'users', uid, 'monthlySalaryEntries', entryId);
  const path = `users/${uid}/monthlySalaryEntries/${entryId}`;

  if (existsInDb) {
    try {
      await updateDoc(
        ref,
        buildMonthlySalaryPayload(uid, monthKey, staffId, entry, false)
      );
      return;
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code !== 'not-found') {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }
  }

  try {
    await setDoc(ref, buildMonthlySalaryPayload(uid, monthKey, staffId, entry, true));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function batchUpsertMonthlyEntriesInFirestore(
  uid: string,
  monthKey: string,
  entriesByStaffId: Record<string, MonthlySalaryData>,
  existingDocIds: Set<string>
): Promise<void> {
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  for (const [staffId, entry] of Object.entries(entriesByStaffId)) {
    const entryId = `${monthKey}__${staffId}`;
    const ref = doc(db, 'users', uid, 'monthlySalaryEntries', entryId);
    if (existingDocIds.has(entryId)) {
      ops.push((batch) =>
        batch.update(
          ref,
          buildMonthlySalaryPayload(uid, monthKey, staffId, entry, false)
        )
      );
    } else {
      ops.push((batch) =>
        batch.set(
          ref,
          buildMonthlySalaryPayload(uid, monthKey, staffId, entry, true)
        )
      );
    }
  }

  await commitBatchOps(ops, `users/${uid}/monthlySalaryEntries`);
}

export async function saveWorkLogUpdateInFirestore(
  uid: string,
  period: WorkPeriod,
  periodKey: string,
  staffId: string,
  entry: WorkDutyEntry,
  existingWorkLogIds: Set<string>,
  deleteLogIds: string[],
  salaryUpdates: Array<{ monthKey: string; entry: MonthlySalaryData }>,
  existingSalaryIds: Set<string>
): Promise<void> {
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  const logId = `${period}__${periodKey}__${staffId}`;
  const logRef = doc(db, 'users', uid, 'workLogs', logId);

  if (existingWorkLogIds.has(logId)) {
    ops.push((batch) =>
      batch.update(
        logRef,
        buildWorkLogPayload(uid, period, periodKey, staffId, entry, false)
      )
    );
  } else {
    ops.push((batch) =>
      batch.set(
        logRef,
        buildWorkLogPayload(uid, period, periodKey, staffId, entry, true)
      )
    );
  }

  for (const delId of deleteLogIds) {
    if (existingWorkLogIds.has(delId)) {
      ops.push((batch) =>
        batch.delete(doc(db, 'users', uid, 'workLogs', delId))
      );
    }
  }

  for (const { monthKey, entry: salaryEntry } of salaryUpdates) {
    const entryId = `${monthKey}__${staffId}`;
    const salaryRef = doc(db, 'users', uid, 'monthlySalaryEntries', entryId);
    if (existingSalaryIds.has(entryId)) {
      ops.push((batch) =>
        batch.update(
          salaryRef,
          buildMonthlySalaryPayload(uid, monthKey, staffId, salaryEntry, false)
        )
      );
    } else {
      ops.push((batch) =>
        batch.set(
          salaryRef,
          buildMonthlySalaryPayload(uid, monthKey, staffId, salaryEntry, true)
        )
      );
    }
  }

  await commitBatchOps(ops, `users/${uid}/workLogs/${logId}`);
}

export async function addLeaveInFirestore(
  uid: string,
  record: LeaveRecord
): Promise<void> {
  const path = `users/${uid}/leaves/${record.id}`;
  try {
    await setDoc(
      doc(db, 'users', uid, 'leaves', record.id),
      buildLeavePayload(uid, record, true)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateLeaveInFirestore(
  uid: string,
  leaveId: string,
  record: LeaveRecord
): Promise<void> {
  const path = `users/${uid}/leaves/${leaveId}`;
  try {
    await updateDoc(
      doc(db, 'users', uid, 'leaves', leaveId),
      buildLeavePayload(uid, record, false)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteLeaveInFirestore(
  uid: string,
  leaveId: string
): Promise<void> {
  const path = `users/${uid}/leaves/${leaveId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'leaves', leaveId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function upsertCompanySettingsInFirestore(
  uid: string,
  settings: CompanySettings,
  existsInDb: boolean
): Promise<void> {
  const ref = doc(db, 'users', uid, 'settings', 'company');
  const path = `users/${uid}/settings/company`;

  if (existsInDb) {
    try {
      await updateDoc(ref, buildCompanySettingsPayload(uid, settings, false));
      return;
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code !== 'not-found') {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }
  }

  try {
    await setDoc(ref, buildCompanySettingsPayload(uid, settings, true));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
