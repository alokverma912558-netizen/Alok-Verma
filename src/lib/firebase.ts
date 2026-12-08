import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { BranchConfig, KOTOrder, UserRole } from '../types';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'alokverma912558@gmail.com';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

function createFirestoreClient(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
        ignoreUndefinedProperties: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreClient();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore connection delayed; operating with local POS sync until reachable.');
    }
  }
}

if (typeof window !== 'undefined' && typeof navigator !== 'undefined' && navigator.onLine === false) {
  window.addEventListener('online', () => {
    void testFirestoreConnection();
  }, { once: true });
} else {
  void testFirestoreConnection();
}

export async function signInWithGoogleFirebase() {
  const result = await signInWithPopup(auth, googleProvider);
  const user = result.user;
  const uid = user.uid;
  const isAdminEmail = user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL && user.emailVerified;
  const assignedRole: UserRole = isAdminEmail ? 'super_admin' : 'waiter_captain';

  const userPath = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists() && user.emailVerified && user.email) {
      await setDoc(doc(db, 'users', uid), {
        uid,
        displayName: (user.displayName || user.email.split('@')[0] || 'Staff').slice(0, 100),
        email: user.email.slice(0, 160),
        role: assignedRole,
        branchId: 'gopiganj_hq',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (snap.exists()) {
      const existingRole = snap.data().role as UserRole | undefined;
      return {
        user,
        role: isAdminEmail ? 'super_admin' : existingRole || 'waiter_captain',
      };
    }
  } catch (err) {
    // Non-blocking profile sync fallback if rule rejects; still report structured error
    console.warn('Profile sync skipped:', err instanceof Error ? err.message : String(err));
  }

  return { user, role: assignedRole };
}

export async function signOutFirebase() {
  await signOut(auth);
}

/**
 * Mirrors key branch config & KOT ledger checkpoints into Firestore when a verified Firebase user is signed in.
 */
export async function syncBranchToFirestore(branch: BranchConfig): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  if (user.email?.toLowerCase() !== BOOTSTRAPPED_ADMIN_EMAIL) return;
  const path = `branches/${branch.id}`;
  try {
    const ref = doc(db, 'branches', branch.id);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: branch.id.slice(0, 64),
        code: branch.code.slice(0, 32),
        name: branch.name.slice(0, 120),
        phone: branch.phone.slice(0, 24),
        whatsapp: branch.whatsapp.slice(0, 24),
        addressPrefix: branch.addressPrefix.slice(0, 200),
        addressHighlight: branch.addressHighlight.slice(0, 64),
        addressSuffix: branch.addressSuffix.slice(0, 200),
        gstRatePercent: branch.gstRatePercent,
        geofenceLat: branch.geofenceLat,
        geofenceLng: branch.geofenceLng,
        geofenceRadiusMeters: branch.geofenceRadiusMeters,
        wifiSsid: branch.wifiSsid.slice(0, 80),
        wifiPassword: branch.wifiPassword.slice(0, 80),
        activeOffer: branch.activeOffer.slice(0, 200),
        ownerId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        code: branch.code.slice(0, 32),
        name: branch.name.slice(0, 120),
        phone: branch.phone.slice(0, 24),
        whatsapp: branch.whatsapp.slice(0, 24),
        addressPrefix: branch.addressPrefix.slice(0, 200),
        addressHighlight: branch.addressHighlight.slice(0, 64),
        addressSuffix: branch.addressSuffix.slice(0, 200),
        gstRatePercent: branch.gstRatePercent,
        geofenceLat: branch.geofenceLat,
        geofenceLng: branch.geofenceLng,
        geofenceRadiusMeters: branch.geofenceRadiusMeters,
        wifiSsid: branch.wifiSsid.slice(0, 80),
        wifiPassword: branch.wifiPassword.slice(0, 80),
        activeOffer: branch.activeOffer.slice(0, 200),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncKotSummaryToFirestore(kot: KOTOrder): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const path = `branches/${kot.branchId}/kots/${kot.id}`;
  try {
    const branchSnap = await getDoc(doc(db, 'branches', kot.branchId));
    if (!branchSnap.exists()) return;
    const ref = doc(db, 'branches', kot.branchId, 'kots', kot.id);
    const snap = await getDoc(ref);
    const totalItemCount = Math.max(
      1,
      Math.min(200, kot.items.reduce((sum, i) => sum + i.quantity, 0))
    );
    if (!snap.exists()) {
      await setDoc(ref, {
        id: kot.id.slice(0, 64),
        branchId: kot.branchId.slice(0, 64),
        kotNumber: kot.kotNumber.slice(0, 24),
        ...(kot.tableNumber ? { tableNumber: kot.tableNumber.slice(0, 16) } : {}),
        orderType: kot.orderType,
        source: kot.source,
        status: kot.status,
        kdsVisible: kot.kdsVisible,
        totalAmount: Math.max(0, Math.min(500000, Number(kot.totalAmount.toFixed(2)))),
        paymentMode: kot.paymentMode,
        paymentStatus: kot.paymentStatus,
        itemCount: totalItemCount,
        createdByUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        status: kot.status,
        kdsVisible: kot.kdsVisible,
        paymentMode: kot.paymentMode,
        paymentStatus: kot.paymentStatus,
        totalAmount: Math.max(0, Math.min(500000, Number(kot.totalAmount.toFixed(2)))),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Keep live POS flow resilient if cloud audit copy fails on staff role constraints
  }
}
