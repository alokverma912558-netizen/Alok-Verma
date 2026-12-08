/**
 * Security Rules TDD Specification for Spicy Bite Restaurant.
 * Run against the Firebase Emulator Suite (`@firebase/rules-unit-testing`) when testing locally.
 */
export const DIRTY_DOZEN_PAYLOADS = [
  {
    name: '1. Unauthenticated branch create',
    path: '/branches/gopiganj',
    operation: 'create',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Unverified admin email spoof',
    path: '/admins/spoof',
    operation: 'create',
    auth: { uid: 'spoof', email: 'alokverma912558@gmail.com', email_verified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Self-assigned super_admin role',
    path: '/users/u1',
    operation: 'create',
    auth: { uid: 'u1', email: 'staff@example.com', email_verified: true },
    payload: { uid: 'u1', role: 'super_admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Role privilege escalation on update',
    path: '/users/u1',
    operation: 'update',
    auth: { uid: 'u1', email: 'staff@example.com', email_verified: true },
    payload: { role: 'super_admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Cross-user PII read',
    path: '/users/u2',
    operation: 'get',
    auth: { uid: 'u1', email: 'staff@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Shadow field injection on menuItem',
    path: '/branches/gopiganj/menuItems/m1',
    operation: 'create',
    payload: { isPromoted: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. ID poisoning with illegal characters',
    path: '/branches/bad$id..junk',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Orphaned table write under missing branch',
    path: '/branches/nonexistent/tables/T1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Client-forged timestamp on KOT',
    path: '/branches/gopiganj/kots/k1',
    operation: 'create',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Terminal KOT state mutation by non-admin',
    path: '/branches/gopiganj/kots/settled_kot',
    operation: 'update',
    payload: { status: 'New' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Identity spoofing on KOT createdByUid',
    path: '/branches/gopiganj/kots/k2',
    operation: 'create',
    auth: { uid: 'u1', email: 'staff@example.com', email_verified: true },
    payload: { createdByUid: 'u999' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Value poisoning negative menu price',
    path: '/branches/gopiganj/menuItems/m1',
    operation: 'update',
    payload: { price: -100 },
    expected: 'PERMISSION_DENIED',
  },
];
