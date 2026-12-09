# Security Specification & Payload-First TDD

## 1. Data Invariants
1. Every document under `/users/{userId}` and its subcollections (`settings`, `staff`, `formerStaff`, `monthlySalaryEntries`, `workLogs`, `leaves`) belongs exclusively to the verified Firebase Auth user whose UID equals `userId` and whose `ownerId` matches `request.auth.uid`.
2. Unauthenticated users or users with `email_verified != true` have zero read, list, create, update, or delete access anywhere in Firestore.
3. Every subcollection document requires the parent `/users/{userId}` workspace document to exist (via `exists` or `existsAfter` during atomic initialization).
4. `monthlySalaryEntries`, `workLogs`, and `leaves` require `staffId` to reference an active staff member under `/users/{userId}/staff/{staffId}` (verified via `exists` or `existsAfter` during atomic creation).
5. `createdAt` and `ownerId` are immutable after creation; `createdAt == request.time` on create and `updatedAt == request.time` on create/update.
6. Every string field is strictly bounded by `.size()` and every update explicitly allowlists mutable fields via `affectedKeys().hasOnly(...)` combined with `isValid[Entity](...)`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unauthenticated Read/Write**: Read or write `/users/uid1/staff/staff-1` with `auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: Write `/users/uid1/staff/staff-1` with `auth.uid == 'uid1'` and `email_verified == false` -> `PERMISSION_DENIED`.
3. **Cross-Tenant Access**: Read or list `/users/uid1/staff` while signed in as `uid2` -> `PERMISSION_DENIED`.
4. **OwnerId Spoofing on Create**: Create `/users/uid1/staff/s1` as `uid1` with `ownerId: 'uid2'` -> `PERMISSION_DENIED`.
5. **Ghost/Shadow Field Injection**: Create `/users/uid1/staff/s1` with extra key `isAdmin: true` -> `PERMISSION_DENIED`.
6. **ID Poisoning**: Create `/users/uid1/staff/bad$id_over_128_chars...` -> `PERMISSION_DENIED`.
7. **String Resource Exhaustion (DoW)**: Create `/users/uid1/staff/s1` with 2,000-char `name` -> `PERMISSION_DENIED`.
8. **Value Poisoning on Update**: Update `/users/uid1/staff/s1` setting `defaultBasicSalary: "not-a-number"` or negative `-500` -> `PERMISSION_DENIED`.
9. **Immutable Field Tampering**: Update `/users/uid1/staff/s1` modifying `createdAt` or `ownerId` -> `PERMISSION_DENIED`.
10. **Client Timestamp Forgery**: Create `/users/uid1/leaves/l1` with client-supplied past timestamp instead of `request.time` -> `PERMISSION_DENIED`.
11. **Orphaned Record Injection**: Create `/users/uid1/leaves/l1` referencing non-existent `staffId: 'missing-staff'` -> `PERMISSION_DENIED`.
12. **Unbounded Array / Invalid Signature Option**: Update `/users/uid1/settings/company` with `signatureOptions` containing 10 elements or malformed item -> `PERMISSION_DENIED`.
