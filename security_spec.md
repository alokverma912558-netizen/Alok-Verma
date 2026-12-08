# Spicy Bite Restaurant — Firestore Security Specification

## 1. Data Invariants
1. Default-deny catch-all blocks any unmatched path.
2. Staff user profiles (`/users/{userId}`) isolate PII (`email`) to owner or verified Admin only; users cannot self-assign elevated roles on creation or mutate their own `role`.
3. Every branch subcollection (`menuItems`, `tables`, `kots`, `inventory`) verifies parent `/branches/{branchId}` existence (Master Gate) and validates `branchId` matches the parent path variable.
4. All document IDs are validated with `isValidId()` (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars) on single-document operations (`get`, `create`, `update`, `delete`).
5. All writes require verified authentication (`request.auth.token.email_verified == true`), strict field validation (`isValid[Entity]`), `hasAll`/`hasOnly` key checks on create, `affectedKeys().hasOnly(...)` on update, immutable `createdAt`/`ownerId`/`createdByUid`, and server timestamp checks (`request.time`).
6. Terminal KOT statuses (`Settled`, `Cancelled`) are locked against modification by non-admins.
7. Admin email bootstrap (`alokverma912558@gmail.com`) strictly requires `request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated branch write**: Creating `/branches/gopiganj` with `auth == null`.
2. **Unverified email admin spoof**: Accessing `/admins/fake` with `email == 'alokverma912558@gmail.com'` and `email_verified == false`.
3. **Self-assigned admin role on signup**: Creating `/users/u1` with `role: 'super_admin'`.
4. **Role privilege escalation on update**: Updating `/users/u1` changing `role` from `waiter_captain` to `super_admin`.
5. **Cross-user PII read**: `u1` calling `get` on `/users/u2`.
6. **Shadow/ghost field injection**: Creating `/branches/gopiganj/menuItems/m1` with extra `isPromoted: true`.
7. **ID poisoning**: Creating `/branches/bad$id..with..junk` violating regex or `> 128` chars.
8. **Orphaned subcollection write**: Creating `/branches/nonexistent/tables/T1` where parent branch does not exist.
9. **Client-forged timestamp**: Creating `/branches/gopiganj/kots/k1` with `createdAt` != `request.time`.
10. **Terminal state mutation**: Non-admin updating a KOT whose `status` is already `Settled`.
11. **Identity spoofing on KOT**: Creating a KOT with `createdByUid: 'someone_else'` != `request.auth.uid`.
12. **Value poisoning on update**: Updating `price` on a `menuItem` to a negative number (`-50`) or string (`"free"`).
