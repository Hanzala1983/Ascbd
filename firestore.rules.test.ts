import assert from 'node:assert/strict';

interface MockAuth {
  uid: string;
  emailVerified: boolean;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]+$/;

function simulateStaffCreate(
  auth: MockAuth | null,
  targetUserId: string,
  staffId: string,
  payload: Record<string, unknown>,
  hasWorkspace: boolean
): 'ALLOW' | 'PERMISSION_DENIED' {
  if (!auth || !auth.emailVerified || auth.uid !== targetUserId) {
    return 'PERMISSION_DENIED';
  }
  if (!VALID_ID_RE.test(targetUserId) || targetUserId.length > 128) {
    return 'PERMISSION_DENIED';
  }
  if (!VALID_ID_RE.test(staffId) || staffId.length > 128) {
    return 'PERMISSION_DENIED';
  }
  if (!hasWorkspace) return 'PERMISSION_DENIED';

  const required = [
    'ownerId',
    'cardNo',
    'designation',
    'name',
    'defaultBasicSalary',
    'createdAt',
    'updatedAt',
  ];
  const allowed = new Set([
    ...required,
    'accountNumber',
    'phone',
    'nidNumber',
    'joiningDate',
    'otherNote',
  ]);
  for (const req of required) {
    if (!(req in payload)) return 'PERMISSION_DENIED';
  }
  for (const key of Object.keys(payload)) {
    if (!allowed.has(key)) return 'PERMISSION_DENIED';
  }
  if (payload.ownerId !== targetUserId) return 'PERMISSION_DENIED';
  if (
    typeof payload.cardNo !== 'string' ||
    payload.cardNo.length < 1 ||
    payload.cardNo.length > 32
  ) {
    return 'PERMISSION_DENIED';
  }
  if (
    typeof payload.name !== 'string' ||
    payload.name.length < 1 ||
    payload.name.length > 120
  ) {
    return 'PERMISSION_DENIED';
  }
  if (
    typeof payload.defaultBasicSalary !== 'number' ||
    payload.defaultBasicSalary < 0 ||
    payload.defaultBasicSalary > 10000000
  ) {
    return 'PERMISSION_DENIED';
  }
  if (payload.createdAt !== 'SERVER_TIME' || payload.updatedAt !== 'SERVER_TIME') {
    return 'PERMISSION_DENIED';
  }
  return 'ALLOW';
}

const validPayload: Record<string, unknown> = {
  ownerId: 'uid1',
  cardNo: '401',
  designation: 'গার্ড',
  name: 'মোঃ সোহেল রানা',
  defaultBasicSalary: 12000,
  createdAt: 'SERVER_TIME',
  updatedAt: 'SERVER_TIME',
};

// Dirty Dozen Verification
assert.equal(simulateStaffCreate(null, 'uid1', 's1', validPayload, true), 'PERMISSION_DENIED');
assert.equal(
  simulateStaffCreate({ uid: 'uid1', emailVerified: false }, 'uid1', 's1', validPayload, true),
  'PERMISSION_DENIED'
);
assert.equal(
  simulateStaffCreate({ uid: 'uid2', emailVerified: true }, 'uid1', 's1', validPayload, true),
  'PERMISSION_DENIED'
);
assert.equal(
  simulateStaffCreate(
    { uid: 'uid1', emailVerified: true },
    'uid1',
    's1',
    { ...validPayload, ownerId: 'uid2' },
    true
  ),
  'PERMISSION_DENIED'
);
assert.equal(
  simulateStaffCreate(
    { uid: 'uid1', emailVerified: true },
    'uid1',
    's1',
    { ...validPayload, isAdmin: true },
    true
  ),
  'PERMISSION_DENIED'
);
assert.equal(
  simulateStaffCreate({ uid: 'uid1', emailVerified: true }, 'uid1', 'bad$id', validPayload, true),
  'PERMISSION_DENIED'
);
assert.equal(
  simulateStaffCreate(
    { uid: 'uid1', emailVerified: true },
    'uid1',
    's1',
    { ...validPayload, name: 'x'.repeat(2000) },
    true
  ),
  'PERMISSION_DENIED'
);
assert.equal(
  simulateStaffCreate(
    { uid: 'uid1', emailVerified: true },
    'uid1',
    's1',
    { ...validPayload, defaultBasicSalary: -500 },
    true
  ),
  'PERMISSION_DENIED'
);
assert.equal(
  simulateStaffCreate(
    { uid: 'uid1', emailVerified: true },
    'uid1',
    's1',
    { ...validPayload, createdAt: '2025-01-01' },
    true
  ),
  'PERMISSION_DENIED'
);
assert.equal(
  simulateStaffCreate({ uid: 'uid1', emailVerified: true }, 'uid1', 's1', validPayload, false),
  'PERMISSION_DENIED'
);
assert.equal(
  simulateStaffCreate({ uid: 'uid1', emailVerified: true }, 'uid1', 's1', validPayload, true),
  'ALLOW'
);

console.log('All security invariant checks passed.');
