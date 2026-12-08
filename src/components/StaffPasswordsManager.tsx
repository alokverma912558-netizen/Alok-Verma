import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  HeartHandshake,
  IdCard,
  KeyRound,
  Landmark,
  Mail,
  RefreshCw,
  Save,
  ShieldCheck,
  Smartphone,
  Sparkles,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  NOMINEE_RELATIONS,
  ROLE_DEFINITIONS,
  type AuthSession,
  type NomineeRelation,
  type StaffAccountPublic,
  type UserRole,
} from '../types';
import {
  isValidAadhaar,
  isValidBankAccount,
  isValidEmail,
  isValidIfsc,
  isValidMobile,
  isValidPan,
  isValidPersonName,
} from '../utils/validation';

interface StaffPasswordsManagerProps {
  session: AuthSession;
  apiCall: <T = unknown>(
    path: string,
    opts?: { method?: string; body?: unknown; token?: string }
  ) => Promise<T>;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

interface StaffDraft {
  displayName: string;
  email: string;
  phone: string;
  active: boolean;
  requireOtpOnLogin: boolean;
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
  aadhaarNumber: string;
  panNumber: string;
  bankName: string;
  bankAccountNumber: string;
  bankIfsc: string;
  nomineeName: string;
  nomineeRelation: NomineeRelation;
  nomineePhone: string;
  joiningDate: string;
  address: string;
}

interface OtpNotice {
  channel: 'email';
  maskedDestination: string;
  deliveryMode: 'live' | 'sandbox';
  sandboxOtp?: string;
}

const ASSIGNABLE_ROLES: UserRole[] = [
  'branch_manager',
  'cashier_pos',
  'waiter_captain',
  'kitchen_kds',
  'delivery_staff',
];

function buildQuickTempPassword(): string {
  const words = ['Spice', 'Bite', 'Tadka', 'Curry', 'Naan', 'Flame'];
  const w = words[Math.floor(Math.random() * words.length)];
  const n = Math.floor(1000 + Math.random() * 9000);
  return `${w}@${n}`;
}

function maskAadhaar(num?: string): string {
  const digits = (num || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length < 4) return 'XXXX';
  return `XXXX-XXXX-${digits.slice(-4)}`;
}

function maskAccount(num?: string): string {
  const digits = (num || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length <= 4) return '••••';
  return `${'•'.repeat(Math.min(8, digits.length - 4))}${digits.slice(-4)}`;
}

export const StaffPasswordsManager: React.FC<StaffPasswordsManagerProps> = ({
  session,
  apiCall,
  onToast,
}) => {
  const [accounts, setAccounts] = useState<StaffAccountPublic[]>([]);
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [resettingId, setResettingId] = useState<string | null>(null);
  const [firingId, setFiringId] = useState<string | null>(null);
  const [confirmFireId, setConfirmFireId] = useState<string | null>(null);

  const [drafts, setDrafts] = useState<Record<string, StaffDraft>>({});
  const [showInputPw, setShowInputPw] = useState<Record<string, boolean>>({});
  const [expandedKyc, setExpandedKyc] = useState<Record<string, boolean>>({});
  const [unblurredKyc, setUnblurredKyc] = useState<Record<string, boolean>>({});
  // Revealed staff passwords (kept only in React memory while Owner explicitly unveils)
  const [revealedPw, setRevealedPw] = useState<Record<string, string>>({});
  const [unblurredIds, setUnblurredIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [otpNotices, setOtpNotices] = useState<Record<string, OtpNotice>>({});

  // Add New Staff onboarding form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [addFormError, setAddFormError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [newRole, setNewRole] = useState<UserRole>('delivery_staff');
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newJoiningDate, setNewJoiningDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newAddress, setNewAddress] = useState('');
  const [newAadhaar, setNewAadhaar] = useState('');
  const [newPan, setNewPan] = useState('');
  const [newBankName, setNewBankName] = useState('');
  const [newBankAcc, setNewBankAcc] = useState('');
  const [newBankIfsc, setNewBankIfsc] = useState('');
  const [newNomineeName, setNewNomineeName] = useState('');
  const [newNomineeRelation, setNewNomineeRelation] = useState<NomineeRelation>('Mata (Mother)');
  const [newNomineePhone, setNewNomineePhone] = useState('');

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiCall<{ accounts: StaffAccountPublic[] }>('/api/admin/staff-accounts', {
        token: session.token,
      });
      const list = res.accounts || [];
      setAccounts(list);
      const next: Record<string, StaffDraft> = {};
      for (const acc of list) {
        next[acc.id] = {
          displayName: acc.displayName || '',
          email: acc.email || '',
          phone: acc.phone || '',
          active: acc.active,
          requireOtpOnLogin: Boolean(acc.requireOtpOnLogin),
          currentPassword: '',
          newPassword: '',
          confirmPassword: '',
          aadhaarNumber: acc.aadhaarNumber || '',
          panNumber: acc.panNumber || '',
          bankName: acc.bankName || '',
          bankAccountNumber: acc.bankAccountNumber || '',
          bankIfsc: acc.bankIfsc || '',
          nomineeName: acc.nomineeName || '',
          nomineeRelation: acc.nomineeRelation || '',
          nomineePhone: acc.nomineePhone || '',
          joiningDate: acc.joiningDate || '',
          address: acc.address || '',
        };
      }
      setDrafts(next);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not load staff accounts.', 'error');
    } finally {
      setLoading(false);
    }
  }, [apiCall, onToast, session.token]);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  const validateKycFields = (fields: {
    aadhaarNumber: string;
    panNumber: string;
    bankAccountNumber: string;
    bankIfsc: string;
    nomineeName?: string;
    nomineePhone?: string;
  }): string | null => {
    const aadhaar = fields.aadhaarNumber.replace(/\D/g, '');
    if (fields.aadhaarNumber.trim() && !isValidAadhaar(aadhaar)) {
      return 'Sahi 12-digit Aadhaar Card number dalein.';
    }
    const pan = fields.panNumber.trim().toUpperCase().replace(/\s/g, '');
    if (pan && !isValidPan(pan)) {
      return 'PAN Card format galat hai (e.g. ABCDE1234F).';
    }
    const accNo = fields.bankAccountNumber.replace(/\D/g, '');
    if (fields.bankAccountNumber.trim() && !isValidBankAccount(accNo)) {
      return 'Sahi Bank Account number dalein (8 se 20 digits).';
    }
    const ifsc = fields.bankIfsc.trim().toUpperCase().replace(/\s/g, '');
    if (ifsc && !isValidIfsc(ifsc)) {
      return 'IFSC Code format galat hai (e.g. SBIN0001234).';
    }
    if (fields.nomineeName?.trim() && !isValidPersonName(fields.nomineeName)) {
      return 'Nominee ka sahi naam dalein (min 2 letters).';
    }
    if (fields.nomineePhone?.trim() && !isValidMobile(fields.nomineePhone)) {
      return 'Nominee ka sahi 10-digit mobile number dalein.';
    }
    return null;
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddFormError(null);
    const fail = (msg: string) => {
      setAddFormError(msg);
      onToast(msg, 'error');
    };
    if (!isValidPersonName(newName)) {
      fail('Staff ka sahi full name dalein (kam se kam 2 letters).');
      return;
    }
    if (newEmail.trim() && !isValidEmail(newEmail)) {
      fail('Sahi Gmail / email address dalein (e.g. staff@gmail.com).');
      return;
    }
    if (newPhone.trim() && !isValidMobile(newPhone)) {
      fail('Sahi 10-digit mobile number dalein (e.g. 9876543210).');
      return;
    }
    if (!newEmail.trim() && !newPhone.trim()) {
      fail('Kam se kam 1 valid Gmail address ya 10-digit mobile number dalein.');
      return;
    }
    if (newPassword.length < 6) {
      fail('Password kam se kam 6 characters ka hona chahiye.');
      return;
    }
    const kycErr = validateKycFields({
      aadhaarNumber: newAadhaar,
      panNumber: newPan,
      bankAccountNumber: newBankAcc,
      bankIfsc: newBankIfsc,
      nomineeName: newNomineeName,
      nomineePhone: newNomineePhone,
    });
    if (kycErr) {
      fail(kycErr);
      return;
    }

    setAdding(true);
    try {
      const res = await apiCall<{ account: StaffAccountPublic; message: string }>(
        '/api/admin/staff-accounts',
        {
          method: 'POST',
          token: session.token,
          body: {
            role: newRole,
            displayName: newName.trim(),
            email: newEmail.trim(),
            phone: newPhone.trim(),
            password: newPassword,
            joiningDate: newJoiningDate,
            address: newAddress.trim(),
            aadhaarNumber: newAadhaar.replace(/\D/g, ''),
            panNumber: newPan.trim().toUpperCase(),
            bankName: newBankName.trim(),
            bankAccountNumber: newBankAcc.replace(/\D/g, ''),
            bankIfsc: newBankIfsc.trim().toUpperCase(),
            nomineeName: newNomineeName.trim(),
            nomineeRelation: newNomineeName.trim() ? newNomineeRelation : '',
            nomineePhone: newNomineePhone.trim(),
          },
        }
      );
      setRevealedPw((prev) => ({ ...prev, [res.account.id]: newPassword }));
      setUnblurredIds((prev) => ({ ...prev, [res.account.id]: false }));
      setNewName('');
      setNewEmail('');
      setNewPhone('');
      setNewPassword('');
      setNewAddress('');
      setNewAadhaar('');
      setNewPan('');
      setNewBankName('');
      setNewBankAcc('');
      setNewBankIfsc('');
      setNewNomineeName('');
      setNewNomineePhone('');
      setShowAddForm(false);
      onToast(res.message || 'Staff member added with KYC & Bank details!', 'success');
      await loadAccounts();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not add staff.', 'error');
    } finally {
      setAdding(false);
    }
  };

  const handleSaveAccount = async (acc: StaffAccountPublic) => {
    const draft = drafts[acc.id];
    if (!draft) return;
    if (!isValidPersonName(draft.displayName)) {
      onToast('Sahi Display Name dalein (kam se kam 2 letters).', 'error');
      return;
    }
    if (draft.email.trim() && !isValidEmail(draft.email)) {
      onToast('Sahi Gmail / email address dalein (e.g. name@gmail.com).', 'error');
      return;
    }
    if (draft.phone.trim() && !isValidMobile(draft.phone)) {
      onToast('Sahi 10-digit mobile number dalein (e.g. 9876543210).', 'error');
      return;
    }
    const changingPw = draft.newPassword.trim().length > 0;
    if (changingPw) {
      if (draft.newPassword.length < 6) {
        onToast('New password kam se kam 6 characters ka hona chahiye.', 'error');
        return;
      }
      if (draft.newPassword !== draft.confirmPassword) {
        onToast('New password aur confirm password match nahi kar rahe.', 'error');
        return;
      }
      if (acc.role === 'super_admin' && !draft.currentPassword) {
        onToast('Password change karne ke liye apna current Owner password dalein.', 'error');
        return;
      }
    }
    const kycErr = validateKycFields({
      aadhaarNumber: draft.aadhaarNumber,
      panNumber: draft.panNumber,
      bankAccountNumber: draft.bankAccountNumber,
      bankIfsc: draft.bankIfsc,
      nomineeName: draft.nomineeName,
      nomineePhone: draft.nomineePhone,
    });
    if (kycErr) {
      onToast(kycErr, 'error');
      return;
    }

    setSavingId(acc.id);
    try {
      const body: Record<string, unknown> = {
        displayName: draft.displayName.trim(),
        email: draft.email.trim(),
        phone: draft.phone.trim(),
        active: acc.role === 'super_admin' ? true : draft.active,
        aadhaarNumber: draft.aadhaarNumber.replace(/\D/g, ''),
        panNumber: draft.panNumber.trim().toUpperCase(),
        bankName: draft.bankName.trim(),
        bankAccountNumber: draft.bankAccountNumber.replace(/\D/g, ''),
        bankIfsc: draft.bankIfsc.trim().toUpperCase(),
        nomineeName: draft.nomineeName.trim(),
        nomineeRelation: draft.nomineeRelation,
        nomineePhone: draft.nomineePhone.trim(),
        joiningDate: draft.joiningDate,
        address: draft.address.trim(),
      };
      if (acc.role === 'super_admin') {
        body.requireOtpOnLogin = draft.requireOtpOnLogin;
      }
      if (changingPw) {
        body.newPassword = draft.newPassword;
        if (acc.role === 'super_admin') {
          body.currentPassword = draft.currentPassword;
        }
      }
      await apiCall(`/api/admin/staff-accounts/${encodeURIComponent(acc.id)}`, {
        method: 'PATCH',
        token: session.token,
        body,
      });
      if (changingPw) {
        setRevealedPw((prev) => ({ ...prev, [acc.id]: draft.newPassword }));
        setUnblurredIds((prev) => ({ ...prev, [acc.id]: false }));
      }
      onToast(
        changingPw
          ? `${draft.displayName} password & details updated (old sessions signed out).`
          : `${draft.displayName} details saved.`,
        'success'
      );
      await loadAccounts();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setSavingId(null);
    }
  };

  const handleFireStaff = async (acc: StaffAccountPublic) => {
    setFiringId(acc.id);
    try {
      const res = await apiCall<{ message: string }>(
        `/api/admin/staff-accounts/${encodeURIComponent(acc.id)}`,
        {
          method: 'DELETE',
          token: session.token,
        }
      );
      setConfirmFireId(null);
      setRevealedPw((prev) => {
        const copy = { ...prev };
        delete copy[acc.id];
        return copy;
      });
      onToast(res.message || `${acc.displayName} fired & access revoked.`, 'success');
      await loadAccounts();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not fire staff.', 'error');
    } finally {
      setFiringId(null);
    }
  };

  const handleToggleReveal = async (acc: StaffAccountPublic) => {
    const currentlyOpen = Boolean(unblurredIds[acc.id]);
    if (currentlyOpen) {
      setUnblurredIds((prev) => ({ ...prev, [acc.id]: false }));
      return;
    }
    if (revealedPw[acc.id]) {
      setUnblurredIds((prev) => ({ ...prev, [acc.id]: true }));
      return;
    }
    try {
      const res = await apiCall<{ password: string }>(
        `/api/admin/staff-accounts/${encodeURIComponent(acc.id)}/reveal-password`,
        {
          method: 'POST',
          token: session.token,
        }
      );
      setRevealedPw((prev) => ({ ...prev, [acc.id]: res.password }));
      setUnblurredIds((prev) => ({ ...prev, [acc.id]: true }));
    } catch (err) {
      onToast(
        err instanceof Error
          ? err.message
          : 'Password is protected with a one-way hash. Use Reset Temp Password to issue a new visible password.',
        'error'
      );
    }
  };

  const handleResetTempPassword = async (acc: StaffAccountPublic) => {
    setResettingId(acc.id);
    try {
      const res = await apiCall<{ temporaryPassword: string; message: string }>(
        `/api/admin/staff-accounts/${encodeURIComponent(acc.id)}/reset-password`,
        {
          method: 'POST',
          token: session.token,
          body: { mode: 'generate' },
        }
      );
      setRevealedPw((prev) => ({ ...prev, [acc.id]: res.temporaryPassword }));
      setUnblurredIds((prev) => ({ ...prev, [acc.id]: true }));
      onToast(res.message || 'New temporary password generated!', 'success');
      await loadAccounts();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not reset password.', 'error');
    } finally {
      setResettingId(null);
    }
  };

  const handleSendResetOtp = async (acc: StaffAccountPublic) => {
    setResettingId(acc.id);
    try {
      const res = await apiCall<{
        channel: 'email';
        maskedDestination: string;
        deliveryMode: 'live' | 'sandbox';
        sandboxOtp?: string;
        message: string;
      }>(`/api/admin/staff-accounts/${encodeURIComponent(acc.id)}/reset-password`, {
        method: 'POST',
        token: session.token,
        body: { mode: 'otp', channel: 'email' },
      });
      setOtpNotices((prev) => ({
        ...prev,
        [acc.id]: {
          channel: 'email',
          maskedDestination: res.maskedDestination,
          deliveryMode: res.deliveryMode,
          sandboxOtp: res.sandboxOtp,
        },
      }));
      onToast(res.message, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not send reset OTP.', 'error');
    } finally {
      setResettingId(null);
    }
  };

  const handleCopyPassword = async (accId: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(accId);
      window.setTimeout(() => setCopiedId((cur) => (cur === accId ? null : cur)), 2000);
      onToast('Password copied to clipboard.', 'success');
    } catch {
      onToast('Copy failed — please select and copy manually.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Header Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="p-2 rounded-lg bg-blue-50 text-blue-700">
            <Users className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-display font-bold text-slate-900">
              Owner Security &amp; Staff Onboarding ({accounts.length})
            </h3>
            <p className="text-xs text-slate-500">
              Add staff with Aadhaar, PAN, Bank &amp; Nominee details, fire/remove instantly, reset passwords, and view blurred passwords.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
          >
            <UserPlus className="w-3.5 h-3.5" />
            {showAddForm ? 'Close Form' : '+ Add New Staff'}
          </button>
          <button
            type="button"
            onClick={() => void loadAccounts()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Add New Staff Onboarding Form (Basic + KYC + Bank + Nominee) */}
      {showAddForm && (
        <form
          onSubmit={handleAddStaff}
          noValidate
          className="bg-blue-50/40 border border-blue-200 rounded-xl p-5 space-y-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-blue-200/70">
            <h4 className="text-sm font-display font-bold text-slate-900 flex items-center gap-1.5">
              <UserPlus className="w-4 h-4 text-blue-600" />
              New Staff Onboarding Form (Owner Only)
            </h4>
            <button
              type="button"
              onClick={() => setNewPassword(buildQuickTempPassword())}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
            >
              <Sparkles className="w-3 h-3" />
              Auto-generate password
            </button>
          </div>

          {addFormError && (
            <div
              role="alert"
              className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 font-medium"
            >
              {addFormError}
            </div>
          )}

          {/* Section 1: Basic & Login Info */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              1. Basic &amp; Login Details
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Role *</span>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  {ASSIGNABLE_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_DEFINITIONS[r].label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Staff Full Name *</span>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Rahul Yadav"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Mobile Number *</span>
                <input
                  type="tel"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="+91 98xxxxxxxx"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Gmail Address</span>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="rahul@gmail.com"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Login Password (min 6) *</span>
                <input
                  type="text"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="e.g. Spice@1234"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Joining Date</span>
                <input
                  type="date"
                  value={newJoiningDate}
                  onChange={(e) => setNewJoiningDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="font-medium text-slate-700">Home Address</span>
                <input
                  type="text"
                  value={newAddress}
                  onChange={(e) => setNewAddress(e.target.value)}
                  placeholder="Village / Mohalla, Gopiganj, Bhadohi 221303"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
              </label>
            </div>
          </div>

          {/* Section 2: Identity (Aadhaar & PAN) */}
          <div className="space-y-2 pt-2 border-t border-blue-200/60">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <IdCard className="w-3.5 h-3.5 text-blue-600" />
              2. Identity / KYC Documents
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Aadhaar Card Number (12 digits)</span>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={14}
                  value={newAadhaar}
                  onChange={(e) => setNewAadhaar(e.target.value.replace(/[^\d\s-]/g, ''))}
                  placeholder="XXXX XXXX XXXX"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700">PAN Card Number</span>
                <input
                  type="text"
                  maxLength={10}
                  value={newPan}
                  onChange={(e) => setNewPan(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  placeholder="ABCDE1234F"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono uppercase"
                />
              </label>
            </div>
          </div>

          {/* Section 3: Bank Account Details */}
          <div className="space-y-2 pt-2 border-t border-blue-200/60">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Landmark className="w-3.5 h-3.5 text-blue-600" />
              3. Bank Details (Salary / Payout)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Bank Name</span>
                <input
                  type="text"
                  value={newBankName}
                  onChange={(e) => setNewBankName(e.target.value)}
                  placeholder="e.g. State Bank of India"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Bank Account Number</span>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={20}
                  value={newBankAcc}
                  onChange={(e) => setNewBankAcc(e.target.value.replace(/\D/g, ''))}
                  placeholder="Enter account number"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700">IFSC Code</span>
                <input
                  type="text"
                  maxLength={11}
                  value={newBankIfsc}
                  onChange={(e) =>
                    setNewBankIfsc(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                  }
                  placeholder="e.g. SBIN0001234"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono uppercase"
                />
              </label>
            </div>
          </div>

          {/* Section 4: Nominee Details */}
          <div className="space-y-2 pt-2 border-t border-blue-200/60">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <HeartHandshake className="w-3.5 h-3.5 text-blue-600" />
              4. Nominee / Family Emergency Details
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Nominee Name</span>
                <input
                  type="text"
                  value={newNomineeName}
                  onChange={(e) => setNewNomineeName(e.target.value)}
                  placeholder="e.g. Sunita Devi"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Relation (Rishta)</span>
                <select
                  value={newNomineeRelation}
                  onChange={(e) => setNewNomineeRelation(e.target.value as NomineeRelation)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  {NOMINEE_RELATIONS.map((rel) => (
                    <option key={rel} value={rel}>
                      {rel}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Nominee Mobile (Optional)</span>
                <input
                  type="tel"
                  value={newNomineePhone}
                  onChange={(e) => setNewNomineePhone(e.target.value)}
                  placeholder="+91 98xxxxxxxx"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
                />
              </label>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-blue-200/70">
            <span className="text-[11px] text-slate-500">
              All Aadhaar, PAN &amp; Bank details remain private and accessible to the verified Owner only.
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={adding}
                className="px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-60"
              >
                {adding ? 'Saving Staff...' : 'Save & Create Staff'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Account Cards */}
      {loading && accounts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
          Loading accounts...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {accounts.map((acc) => {
            const d = drafts[acc.id];
            if (!d) return null;
            const isOwnerCard = acc.role === 'super_admin';
            const showPwInputs = Boolean(showInputPw[acc.id]);
            const isUnblurred = Boolean(unblurredIds[acc.id] && revealedPw[acc.id]);
            const kycOpen = Boolean(expandedKyc[acc.id]);
            const kycClear = Boolean(unblurredKyc[acc.id]);
            const hasKycSaved = Boolean(
              acc.aadhaarNumber || acc.panNumber || acc.bankAccountNumber || acc.nomineeName
            );
            const shownPasswordText = isUnblurred
              ? revealedPw[acc.id]
              : revealedPw[acc.id] || acc.passwordMask || 'Not set';
            const otpNotice = otpNotices[acc.id];

            const updateDraft = (patch: Partial<StaffDraft>) =>
              setDrafts((prev) => ({
                ...prev,
                [acc.id]: { ...prev[acc.id], ...patch },
              }));

            return (
              <div
                key={acc.id}
                className={`bg-white rounded-xl border p-5 space-y-3.5 text-xs ${
                  isOwnerCard
                    ? 'lg:col-span-2 border-blue-200 ring-1 ring-blue-100'
                    : !acc.active
                      ? 'border-red-200 bg-red-50/20'
                      : 'border-slate-200'
                }`}
              >
                {/* Card Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2 min-w-0">
                    {isOwnerCard ? (
                      <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
                    ) : (
                      <KeyRound className="w-4 h-4 text-slate-500 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-display font-bold text-sm text-slate-900 truncate">
                          {acc.displayName}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                          {ROLE_DEFINITIONS[acc.role].shortLabel}
                        </span>
                        {!acc.isCoreRole && (
                          <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-semibold">
                            Added Staff
                          </span>
                        )}
                        {hasKycSaved && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                            KYC Added
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {ROLE_DEFINITIONS[acc.role].description}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!isOwnerCard && (
                      <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={d.active}
                          onChange={(e) => updateDraft({ active: e.target.checked })}
                          className="rounded border-slate-300"
                        />
                        <span
                          className={`text-[11px] font-semibold ${
                            d.active ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          {d.active ? 'Active' : 'Suspended'}
                        </span>
                      </label>
                    )}
                  </div>
                </div>

                {/* Blurred Password Preview Bar */}
                <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[11px] font-semibold text-slate-600 shrink-0">
                      Current Password:
                    </span>
                    {acc.hasPassword ? (
                      <span
                        className={`font-mono text-xs font-bold px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-900 transition-all ${
                          isUnblurred ? '' : 'blur-[3.5px] select-none hover:blur-[2px]'
                        }`}
                        title={isUnblurred ? 'Visible password' : 'Blurred — click Reveal'}
                      >
                        {shownPasswordText}
                      </span>
                    ) : (
                      <span className="text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                        Not set yet
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {acc.hasPassword && (
                      <button
                        type="button"
                        onClick={() => void handleToggleReveal(acc)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {isUnblurred ? (
                          <>
                            <EyeOff className="w-3 h-3" />
                            Blur
                          </>
                        ) : (
                          <>
                            <Eye className="w-3 h-3" />
                            Reveal
                          </>
                        )}
                      </button>
                    )}
                    {isUnblurred && revealedPw[acc.id] && (
                      <button
                        type="button"
                        onClick={() => void handleCopyPassword(acc.id, revealedPw[acc.id])}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {copiedId === acc.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            Copy
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {/* Staff Basic Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="space-y-1">
                    <span className="font-medium text-slate-600">Display Name</span>
                    <input
                      type="text"
                      value={d.displayName}
                      onChange={(e) => updateDraft({ displayName: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-medium text-slate-600">Gmail (Login &amp; OTP)</span>
                    <input
                      type="email"
                      value={d.email}
                      onChange={(e) => updateDraft({ email: e.target.value })}
                      placeholder="name@gmail.com"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-medium text-slate-600">Mobile (OTP)</span>
                    <input
                      type="text"
                      value={d.phone}
                      onChange={(e) => updateDraft({ phone: e.target.value })}
                      placeholder="+91 98xxxxxxxx"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                    />
                  </label>
                </div>

                {/* Collapsible KYC, Bank & Nominee Details Drawer */}
                {!isOwnerCard && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50/60 overflow-hidden">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedKyc((prev) => ({ ...prev, [acc.id]: !kycOpen }))
                      }
                      className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-100/80 transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-wrap">
                        <CreditCard className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <span className="font-semibold text-slate-800">
                          KYC, Bank &amp; Nominee Details
                        </span>
                        {!kycOpen && hasKycSaved && (
                          <span className="text-[11px] text-slate-500 font-mono truncate">
                            {[
                              acc.aadhaarNumber ? `Aadhaar: ${maskAadhaar(acc.aadhaarNumber)}` : '',
                              acc.bankAccountNumber ? `A/c: ${maskAccount(acc.bankAccountNumber)}` : '',
                              acc.nomineeName
                                ? `Nominee: ${acc.nomineeName}${acc.nomineeRelation ? ` (${acc.nomineeRelation.split(' ')[0]})` : ''}`
                                : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        )}
                      </div>
                      {kycOpen ? (
                        <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                      )}
                    </button>

                    {kycOpen && (
                      <div className="p-3.5 border-t border-slate-200 bg-white space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-slate-500">
                            Identity, Bank &amp; Nominee (Owner Private Record)
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setUnblurredKyc((prev) => ({ ...prev, [acc.id]: !kycClear }))
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:underline"
                          >
                            {kycClear ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                            {kycClear ? 'Blur numbers' : 'Show full numbers'}
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <label className="space-y-1">
                            <span className="text-[11px] font-medium text-slate-600">
                              Aadhaar Card Number
                            </span>
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={14}
                              value={d.aadhaarNumber}
                              onChange={(e) =>
                                updateDraft({
                                  aadhaarNumber: e.target.value.replace(/[^\d\s-]/g, ''),
                                })
                              }
                              placeholder="12-digit Aadhaar"
                              className={`w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono ${
                                d.aadhaarNumber && !kycClear ? 'blur-[2.5px] focus:blur-none' : ''
                              }`}
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="text-[11px] font-medium text-slate-600">
                              PAN Card Number
                            </span>
                            <input
                              type="text"
                              maxLength={10}
                              value={d.panNumber}
                              onChange={(e) =>
                                updateDraft({
                                  panNumber: e.target.value
                                    .toUpperCase()
                                    .replace(/[^A-Z0-9]/g, ''),
                                })
                              }
                              placeholder="ABCDE1234F"
                              className={`w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono uppercase ${
                                d.panNumber && !kycClear ? 'blur-[2.5px] focus:blur-none' : ''
                              }`}
                            />
                          </label>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <label className="space-y-1">
                            <span className="text-[11px] font-medium text-slate-600">
                              Bank Name
                            </span>
                            <input
                              type="text"
                              value={d.bankName}
                              onChange={(e) => updateDraft({ bankName: e.target.value })}
                              placeholder="e.g. SBI / HDFC"
                              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="text-[11px] font-medium text-slate-600">
                              Account Number
                            </span>
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={20}
                              value={d.bankAccountNumber}
                              onChange={(e) =>
                                updateDraft({
                                  bankAccountNumber: e.target.value.replace(/\D/g, ''),
                                })
                              }
                              placeholder="Account no."
                              className={`w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono ${
                                d.bankAccountNumber && !kycClear
                                  ? 'blur-[2.5px] focus:blur-none'
                                  : ''
                              }`}
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="text-[11px] font-medium text-slate-600">
                              IFSC Code
                            </span>
                            <input
                              type="text"
                              maxLength={11}
                              value={d.bankIfsc}
                              onChange={(e) =>
                                updateDraft({
                                  bankIfsc: e.target.value
                                    .toUpperCase()
                                    .replace(/[^A-Z0-9]/g, ''),
                                })
                              }
                              placeholder="SBIN0001234"
                              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono uppercase"
                            />
                          </label>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <label className="space-y-1">
                            <span className="text-[11px] font-medium text-slate-600">
                              Nominee Name
                            </span>
                            <input
                              type="text"
                              value={d.nomineeName}
                              onChange={(e) => updateDraft({ nomineeName: e.target.value })}
                              placeholder="Family member name"
                              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="text-[11px] font-medium text-slate-600">
                              Relation (Rishta)
                            </span>
                            <select
                              value={d.nomineeRelation}
                              onChange={(e) =>
                                updateDraft({
                                  nomineeRelation: e.target.value as NomineeRelation,
                                })
                              }
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                            >
                              <option value="">Select relation</option>
                              {NOMINEE_RELATIONS.map((rel) => (
                                <option key={rel} value={rel}>
                                  {rel}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="space-y-1">
                            <span className="text-[11px] font-medium text-slate-600">
                              Nominee Mobile
                            </span>
                            <input
                              type="tel"
                              value={d.nomineePhone}
                              onChange={(e) => updateDraft({ nomineePhone: e.target.value })}
                              placeholder="+91 98xxxxxxxx"
                              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                            />
                          </label>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <label className="space-y-1">
                            <span className="text-[11px] font-medium text-slate-600">
                              Joining Date
                            </span>
                            <input
                              type="date"
                              value={d.joiningDate}
                              onChange={(e) => updateDraft({ joiningDate: e.target.value })}
                              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                            />
                          </label>
                          <label className="space-y-1 sm:col-span-2">
                            <span className="text-[11px] font-medium text-slate-600">
                              Home Address
                            </span>
                            <input
                              type="text"
                              value={d.address}
                              onChange={(e) => updateDraft({ address: e.target.value })}
                              placeholder="Village / Mohalla, Gopiganj"
                              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                            />
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {isOwnerCard && (
                  <label className="flex items-center justify-between gap-3 rounded-lg bg-blue-50/70 border border-blue-200 px-3.5 py-2.5 cursor-pointer select-none">
                    <div>
                      <div className="font-semibold text-slate-900">
                        Require 2-Step OTP on Owner Login
                      </div>
                      <div className="text-[11px] text-slate-600">
                        Sends a 6-digit verification code to your registered Gmail or Mobile before opening the Owner panel.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={d.requireOtpOnLogin}
                      onChange={(e) => updateDraft({ requireOtpOnLogin: e.target.checked })}
                      className="w-4 h-4 rounded border-slate-300 shrink-0"
                    />
                  </label>
                )}

                {/* Forgot / Reset Staff Password Quick Actions */}
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-700">
                      {isOwnerCard ? 'Change Owner Password' : 'Change / Forgot Staff Password'}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!isOwnerCard && (
                        <button
                          type="button"
                          disabled={resettingId === acc.id}
                          onClick={() => void handleResetTempPassword(acc)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-800 disabled:opacity-50"
                        >
                          <Sparkles className="w-3 h-3 text-blue-600" />
                          Instant Temp Password
                        </button>
                      )}
                      {acc.email && (
                        <button
                          type="button"
                          disabled={resettingId === acc.id}
                          onClick={() => void handleSendResetOtp(acc)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 hover:bg-slate-50 text-[11px] font-medium text-slate-700 disabled:opacity-50"
                        >
                          <Mail className="w-3 h-3 text-blue-600" />
                          Email OTP
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setShowInputPw((prev) => ({ ...prev, [acc.id]: !showPwInputs }))
                        }
                        className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800 px-1"
                      >
                        {showPwInputs ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  {otpNotice && (
                    <div className="rounded-lg bg-amber-50 border border-amber-300 px-3 py-2 text-[11px] text-amber-950 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Email security code sent to{' '}
                        <strong className="font-mono">{otpNotice.maskedDestination}</strong> (valid 5 min).
                      </span>
                      {otpNotice.deliveryMode === 'sandbox' && otpNotice.sandboxOtp && (
                        <span className="font-mono font-extrabold bg-white px-2 py-0.5 rounded border border-amber-300">
                          Preview OTP: {otpNotice.sandboxOtp}
                        </span>
                      )}
                    </div>
                  )}

                  <div
                    className={`grid grid-cols-1 gap-2.5 ${
                      isOwnerCard ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
                    }`}
                  >
                    {isOwnerCard && (
                      <input
                        type={showPwInputs ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={d.currentPassword}
                        onChange={(e) => updateDraft({ currentPassword: e.target.value })}
                        placeholder="Current owner password"
                        className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    )}
                    <input
                      type={showPwInputs ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={d.newPassword}
                      onChange={(e) => updateDraft({ newPassword: e.target.value })}
                      placeholder="New password (min 6 chars)"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                    <input
                      type={showPwInputs ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={d.confirmPassword}
                      onChange={(e) => updateDraft({ confirmPassword: e.target.value })}
                      placeholder="Confirm new password"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                {/* Footer Actions: Fire Staff + Save */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  {!isOwnerCard ? (
                    confirmFireId === acc.id ? (
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-red-700">
                          Confirm fire?
                        </span>
                        <button
                          type="button"
                          disabled={firingId === acc.id}
                          onClick={() => void handleFireStaff(acc)}
                          className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-[11px] font-semibold hover:bg-red-700 disabled:opacity-50"
                        >
                          {firingId === acc.id ? 'Removing...' : 'Yes, Fire Staff'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmFireId(null)}
                          className="px-2 py-1.5 rounded-lg border border-slate-200 text-[11px] text-slate-600"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmFireId(acc.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                        {acc.isCoreRole ? 'Fire & Wipe Data' : 'Fire Staff'}
                      </button>
                    )
                  ) : (
                    <span className="text-[11px] text-slate-400">
                      Passwords are always saved using salted one-way server hashing (never plaintext on disk).
                    </span>
                  )}

                  <button
                    type="button"
                    disabled={savingId === acc.id}
                    onClick={() => void handleSaveAccount(acc)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingId === acc.id
                      ? 'Saving...'
                      : isOwnerCard
                        ? 'Save Owner Security'
                        : 'Save Staff'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
