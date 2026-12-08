import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  LogOut,
  MapPin,
  Plus,
  Power,
  QrCode,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Sliders,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { BranchAddress, BrandLogo } from './BrandMark';
import {
  DEFAULT_TENANT_FEATURES,
  type BranchConfig,
  type DiningTable,
  type MasterAdminSession,
  type SubscriptionTier,
  type TenantFeatureFlags,
} from '../types';

interface MasterAdminPortalProps {
  onNavigate: (to: string) => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
}

interface TenantRecord {
  branch: BranchConfig;
  tables: DiningTable[];
  metrics: {
    tableCount: number;
    menuCount: number;
    activeKots: number;
    totalOrders: number;
    settledRevenue: number;
  };
}

interface PlatformSummary {
  totalTenants: number;
  activeTenants: number;
  inactiveTenants: number;
  demoTenants: number;
  totalTables: number;
  totalOrders: number;
  totalRevenue: number;
}

type EditorTab = 'brand' | 'location' | 'tables' | 'subscription';

const TIER_META: Record<
  SubscriptionTier,
  { label: string; badge: string; hint: string; features: TenantFeatureFlags }
> = {
  demo: {
    label: 'Demo Trial',
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    hint: 'Time-limited sandbox with core POS, KDS & QR ordering',
    features: { ...DEFAULT_TENANT_FEATURES, analytics: false, inventory: false },
  },
  starter: {
    label: 'Starter',
    badge: 'bg-slate-100 text-slate-700 border-slate-200',
    hint: 'Billing POS, KDS, Table QR & Online Storefront',
    features: {
      ...DEFAULT_TENANT_FEATURES,
      aiAssistant: false,
      miniGames: false,
      analytics: false,
    },
  },
  pro: {
    label: 'Pro',
    badge: 'bg-blue-50 text-blue-700 border-blue-200',
    hint: 'Full omnichannel suite + AI Assistant & GST reports',
    features: { ...DEFAULT_TENANT_FEATURES },
  },
  enterprise: {
    label: 'Enterprise',
    badge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    hint: 'All modules unlocked with priority multi-branch access',
    features: { ...DEFAULT_TENANT_FEATURES },
  },
};

const FEATURE_LIST: { key: keyof TenantFeatureFlags; label: string; desc: string }[] = [
  { key: 'pos', label: 'Billing POS & Tables', desc: 'Real-time billing, GST invoice & table grid' },
  { key: 'kds', label: 'Kitchen Display (KDS)', desc: 'Two-way live KOT sync & auto-dismissal' },
  { key: 'tableQr', label: 'Geofenced Table QR', desc: 'Scan-to-order menu with itemized guest bill' },
  { key: 'onlineOrdering', label: 'Online Storefront', desc: 'Direct web delivery & pickup with OTP' },
  { key: 'whatsappOrdering', label: 'WhatsApp Ordering', desc: 'One-tap WhatsApp order checkout link' },
  { key: 'aiAssistant', label: 'AI Assistant & Voice', desc: 'Role-aware chat and voice copilot' },
  { key: 'miniGames', label: 'Table Mini-Games', desc: 'Live Tic-Tac-Toe lobby while guests wait' },
  { key: 'wifiSharing', label: 'Guest Wi-Fi Card', desc: 'One-tap in-house Wi-Fi credential sharing' },
  { key: 'inventory', label: 'Inventory & Recipes', desc: 'Stock levels, low-stock alerts & BOM' },
  { key: 'analytics', label: 'Reports & GST Ledger', desc: 'Revenue trends, tax summaries & exports' },
];

export const MasterAdminPortal: React.FC<MasterAdminPortalProps> = ({ onNavigate, onToast }) => {
  // Decoupled Master Admin session strictly held in React memory (never localStorage)
  const [session, setSession] = useState<MasterAdminSession | null>(null);
  const [authStatus, setAuthStatus] = useState<{
    loaded: boolean;
    needsFirstRunClaim: boolean;
    hasEnvPasscode: boolean;
  }>({ loaded: false, needsFirstRunClaim: false, hasEnvPasscode: false });

  // Login / First-run setup form
  const [setupName, setSetupName] = useState('Master Super Admin');
  const [setupEmail, setSetupEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  // Dashboard state
  const [tenants, setTenants] = useState<TenantRecord[]>([]);
  const [summary, setSummary] = useState<PlatformSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string>('');
  const [editorTab, setEditorTab] = useState<EditorTab>('brand');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive' | 'demo'>('all');

  // Edit draft for selected tenant
  const [draft, setDraft] = useState<BranchConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  // Add permanent table form
  const [newTableNum, setNewTableNum] = useState('');
  const [newTableZone, setNewTableZone] = useState<DiningTable['zone']>('Main Hall');
  const [newTableSeats, setNewTableSeats] = useState(4);
  const [tableBusy, setTableBusy] = useState(false);

  // Provision new tenant modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createBusy, setCreateBusy] = useState(false);
  const [createUploadingLogo, setCreateUploadingLogo] = useState(false);
  const createLogoInputRef = useRef<HTMLInputElement>(null);
  const [createForm, setCreateForm] = useState({
    name: '',
    code: '',
    slug: '',
    tagline: 'Fresh & Authentic Dining',
    logoUrl: '',
    phone: '',
    whatsapp: '',
    email: '',
    gstin: '',
    addressPrefix: '',
    addressHighlight: '',
    addressSuffix: '',
    geofenceLat: '25.2869',
    geofenceLng: '82.4326',
    geofenceRadiusMeters: '250',
    initialTableCount: '6',
    subscriptionTier: 'demo' as SubscriptionTier,
    subscriptionExpiresAt: '',
    cloneStarterMenu: true,
  });

  // Master password change modal
  const [showPwModal, setShowPwModal] = useState(false);
  const [curMasterPw, setCurMasterPw] = useState('');
  const [newMasterPw, setNewMasterPw] = useState('');
  const [pwBusy, setPwBusy] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const masterFetch = useCallback(
    async <T,>(url: string, opts?: { method?: string; body?: unknown }): Promise<T> => {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (session?.token) headers.Authorization = `Bearer ${session.token}`;
      const res = await fetch(url, {
        method: opts?.method || 'GET',
        headers,
        body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401 && session) {
          setSession(null);
        }
        throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
      }
      return data as T;
    },
    [session]
  );

  // Check Master Admin auth status on load
  useEffect(() => {
    let active = true;
    fetch('/api/master/status')
      .then((r) => r.json())
      .then((d: { needsFirstRunClaim?: boolean; hasEnvPasscode?: boolean }) => {
        if (!active) return;
        setAuthStatus({
          loaded: true,
          needsFirstRunClaim: Boolean(d.needsFirstRunClaim),
          hasEnvPasscode: Boolean(d.hasEnvPasscode),
        });
      })
      .catch(() => {
        if (active) setAuthStatus({ loaded: true, needsFirstRunClaim: false, hasEnvPasscode: false });
      });
    return () => {
      active = false;
    };
  }, []);

  const loadTenants = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    try {
      const data = await masterFetch<{ tenants: TenantRecord[]; summary: PlatformSummary }>(
        '/api/master/tenants'
      );
      setTenants(data.tenants);
      setSummary(data.summary);
      setSelectedId((prev) => {
        if (prev && data.tenants.some((t) => t.branch.id === prev)) return prev;
        return data.tenants[0]?.branch.id || '';
      });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load tenants.', 'error');
    } finally {
      setLoading(false);
    }
  }, [masterFetch, onToast, session]);

  useEffect(() => {
    if (session) void loadTenants();
  }, [session, loadTenants]);

  const selectedTenant = useMemo(
    () => tenants.find((t) => t.branch.id === selectedId) || null,
    [tenants, selectedId]
  );

  useEffect(() => {
    if (selectedTenant) {
      setDraft({
        ...selectedTenant.branch,
        features: { ...DEFAULT_TENANT_FEATURES, ...(selectedTenant.branch.features || {}) },
      });
      setConfirmDeleteId(null);
    } else {
      setDraft(null);
    }
  }, [selectedTenant]);

  const filteredTenants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tenants.filter(({ branch }) => {
      if (statusFilter === 'active' && branch.tenantStatus === 'inactive') return false;
      if (statusFilter === 'inactive' && branch.tenantStatus !== 'inactive') return false;
      if (statusFilter === 'demo' && branch.subscriptionTier !== 'demo') return false;
      if (!q) return true;
      return (
        branch.name.toLowerCase().includes(q) ||
        branch.code.toLowerCase().includes(q) ||
        (branch.slug || '').toLowerCase().includes(q) ||
        branch.addressHighlight.toLowerCase().includes(q) ||
        branch.email.toLowerCase().includes(q)
      );
    });
  }, [tenants, searchQuery, statusFilter]);

  const copyText = (value: string, key: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(key);
    onToast('Link copied to clipboard.', 'success');
    window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (authStatus.needsFirstRunClaim) {
      if (setupName.trim().length < 2) {
        setAuthError('Please enter an administrator name.');
        return;
      }
      if (password.length < 8) {
        setAuthError('Master password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setAuthError('Passwords do not match.');
        return;
      }
    } else if (!password) {
      setAuthError('Please enter your Master Admin password.');
      return;
    }

    setAuthBusy(true);
    try {
      const endpoint = authStatus.needsFirstRunClaim ? '/api/master/bootstrap' : '/api/master/login';
      const body = authStatus.needsFirstRunClaim
        ? { name: setupName.trim(), email: setupEmail.trim() || undefined, password }
        : { password };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as {
        session?: MasterAdminSession;
        error?: string;
      };
      if (!res.ok || !data.session) {
        setAuthError(data.error || 'Authentication failed.');
        return;
      }
      setSession(data.session);
      setPassword('');
      setConfirmPassword('');
      setAuthStatus((s) => ({ ...s, needsFirstRunClaim: false }));
      onToast('Signed in to Master Builder Console.', 'success');
    } catch {
      setAuthError('Could not reach server. Please retry.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    if (session?.token) {
      await fetch('/api/master/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.token}` },
      }).catch(() => {});
    }
    setSession(null);
    setTenants([]);
    setDraft(null);
    onToast('Master session signed out.', 'success');
  };

  const uploadLogoFile = async (file: File): Promise<string | null> => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      onToast('Only PNG, JPEG, or WebP logo images are allowed.', 'error');
      return null;
    }
    if (file.size > 2 * 1024 * 1024) {
      onToast('Logo file must be under 2 MB.', 'error');
      return null;
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.readAsDataURL(file);
    });
    const res = await masterFetch<{ logoUrl: string }>('/api/master/upload-logo', {
      method: 'POST',
      body: { dataUrl },
    });
    return res.logoUrl;
  };

  const handleDraftLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !draft) return;
    setUploadingLogo(true);
    try {
      const uploadedUrl = await uploadLogoFile(file);
      if (uploadedUrl) {
        setDraft({ ...draft, logoUrl: uploadedUrl });
        onToast('Logo uploaded. Click Save Changes to publish live.', 'success');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Logo upload failed.', 'error');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleCreateLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCreateUploadingLogo(true);
    try {
      const uploadedUrl = await uploadLogoFile(file);
      if (uploadedUrl) {
        setCreateForm((prev) => ({ ...prev, logoUrl: uploadedUrl }));
        onToast('Logo uploaded and attached to new tenant.', 'success');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Logo upload failed.', 'error');
    } finally {
      setCreateUploadingLogo(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!draft) return;
    if (draft.name.trim().length < 2) {
      onToast('Restaurant name must be at least 2 characters.', 'error');
      return;
    }
    if (!draft.addressHighlight.trim()) {
      onToast('Highlighted address keyword (e.g. city/landmark) is required.', 'error');
      return;
    }
    setSaving(true);
    try {
      await masterFetch(`/api/master/tenants/${draft.id}`, {
        method: 'PATCH',
        body: {
          name: draft.name.trim(),
          slug: draft.slug?.trim().toLowerCase() || undefined,
          code: draft.code.trim().toUpperCase(),
          tagline: draft.tagline.trim(),
          logoUrl: draft.logoUrl.trim(),
          phone: draft.phone.trim(),
          whatsapp: draft.whatsapp.trim(),
          email: draft.email.trim(),
          gstin: draft.gstin.trim(),
          addressPrefix: draft.addressPrefix,
          addressHighlight: draft.addressHighlight.trim().toUpperCase(),
          addressSuffix: draft.addressSuffix,
          googleMapsUrl: draft.googleMapsUrl?.trim() || '',
          geofenceLat: Number(draft.geofenceLat),
          geofenceLng: Number(draft.geofenceLng),
          geofenceRadiusMeters: Number(draft.geofenceRadiusMeters),
          wifiSsid: draft.wifiSsid,
          wifiPassword: draft.wifiPassword,
          gstRatePercent: Number(draft.gstRatePercent),
          activeOffer: draft.activeOffer,
          allowRemoteQrPreview: Boolean(draft.allowRemoteQrPreview),
          kitchenOpenTime: draft.kitchenOpenTime || '10:00',
          kitchenCloseTime: draft.kitchenCloseTime || '23:00',
          kitchenAutoSchedule: draft.kitchenAutoSchedule ?? true,
          tenantStatus: draft.tenantStatus || 'active',
          subscriptionTier: draft.subscriptionTier || 'pro',
          subscriptionExpiresAt: draft.subscriptionExpiresAt || '',
          suspendedReason: draft.suspendedReason || '',
          features: draft.features || DEFAULT_TENANT_FEATURES,
        },
      });
      await loadTenants();
      onToast(`${draft.name} updated live across POS, KDS & QR portals.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save tenant changes.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickToggleStatus = async (branch: BranchConfig) => {
    const nextStatus = branch.tenantStatus === 'inactive' ? 'active' : 'inactive';
    try {
      await masterFetch(`/api/master/tenants/${branch.id}/status`, {
        method: 'PATCH',
        body: {
          tenantStatus: nextStatus,
          suspendedReason:
            nextStatus === 'inactive'
              ? branch.suspendedReason || 'Subscription paused by platform administrator.'
              : undefined,
        },
      });
      await loadTenants();
      onToast(
        `${branch.name} is now ${nextStatus === 'active' ? 'ACTIVE' : 'INACTIVE (Paused)'}.`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Status toggle failed.', 'error');
    }
  };

  const handleDeleteTenant = async (tenantId: string, name: string) => {
    try {
      await masterFetch(`/api/master/tenants/${tenantId}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      await loadTenants();
      onToast(`Tenant "${name}" removed.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  };

  const handleAddTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTenant || !newTableNum.trim()) return;
    setTableBusy(true);
    try {
      await masterFetch(`/api/master/tenants/${selectedTenant.branch.id}/tables`, {
        method: 'POST',
        body: {
          number: newTableNum.trim().toUpperCase(),
          zone: newTableZone,
          seats: Number(newTableSeats) || 4,
        },
      });
      setNewTableNum('');
      await loadTenants();
      onToast(`Permanent table ${newTableNum.trim().toUpperCase()} mapped.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not add table.', 'error');
    } finally {
      setTableBusy(false);
    }
  };

  const handleRemoveTable = async (tableId: string, tableNumber: string) => {
    if (!selectedTenant) return;
    setTableBusy(true);
    try {
      await masterFetch(`/api/master/tenants/${selectedTenant.branch.id}/tables/${tableId}`, {
        method: 'DELETE',
      });
      await loadTenants();
      onToast(`Table ${tableNumber} removed.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not remove table.', 'error');
    } finally {
      setTableBusy(false);
    }
  };

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createForm.name.trim().length < 2) {
      onToast('Enter a restaurant name.', 'error');
      return;
    }
    if (!createForm.code.trim()) {
      onToast('Enter a short branch code (e.g. RB-VNS-01).', 'error');
      return;
    }
    if (!createForm.email.trim() || !createForm.email.includes('@')) {
      onToast('Enter a valid contact email.', 'error');
      return;
    }
    if (!createForm.phone.trim() || createForm.phone.trim().length < 6) {
      onToast('Enter a valid contact/WhatsApp number.', 'error');
      return;
    }
    if (!createForm.addressHighlight.trim()) {
      onToast('Enter the highlighted city/landmark keyword.', 'error');
      return;
    }

    setCreateBusy(true);
    try {
      const res = await masterFetch<{ tenant: BranchConfig }>('/api/master/tenants', {
        method: 'POST',
        body: {
          name: createForm.name.trim(),
          code: createForm.code.trim().toUpperCase(),
          slug: createForm.slug.trim().toLowerCase() || undefined,
          tagline: createForm.tagline.trim() || 'Fresh & Authentic Dining',
          logoUrl: createForm.logoUrl.trim() || undefined,
          phone: createForm.phone.trim(),
          whatsapp: createForm.whatsapp.trim() || createForm.phone.trim(),
          email: createForm.email.trim(),
          gstin: createForm.gstin.trim(),
          addressPrefix: createForm.addressPrefix.trim(),
          addressHighlight: createForm.addressHighlight.trim().toUpperCase(),
          addressSuffix: createForm.addressSuffix.trim(),
          geofenceLat: Number(createForm.geofenceLat) || 25.2869,
          geofenceLng: Number(createForm.geofenceLng) || 82.4326,
          geofenceRadiusMeters: Number(createForm.geofenceRadiusMeters) || 250,
          initialTableCount: Math.max(1, Math.min(40, Number(createForm.initialTableCount) || 6)),
          subscriptionTier: createForm.subscriptionTier,
          subscriptionExpiresAt: createForm.subscriptionExpiresAt || '',
          cloneStarterMenu: createForm.cloneStarterMenu,
        },
      });
      setShowCreateModal(false);
      setCreateForm({
        name: '',
        code: '',
        slug: '',
        tagline: 'Fresh & Authentic Dining',
        logoUrl: '',
        phone: '',
        whatsapp: '',
        email: '',
        gstin: '',
        addressPrefix: '',
        addressHighlight: '',
        addressSuffix: '',
        geofenceLat: '25.2869',
        geofenceLng: '82.4326',
        geofenceRadiusMeters: '250',
        initialTableCount: '6',
        subscriptionTier: 'demo',
        subscriptionExpiresAt: '',
        cloneStarterMenu: true,
      });
      await loadTenants();
      setSelectedId(res.tenant.id);
      setEditorTab('brand');
      onToast(`Tenant "${res.tenant.name}" provisioned and live!`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to provision tenant.', 'error');
    } finally {
      setCreateBusy(false);
    }
  };

  const handleChangeMasterPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newMasterPw.length < 8) {
      onToast('New password must be at least 8 characters.', 'error');
      return;
    }
    setPwBusy(true);
    try {
      await masterFetch('/api/master/change-password', {
        method: 'POST',
        body: { currentPassword: curMasterPw, newPassword: newMasterPw },
      });
      setShowPwModal(false);
      setCurMasterPw('');
      setNewMasterPw('');
      onToast('Master Admin password rotated. Other sessions signed out.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Password update failed.', 'error');
    } finally {
      setPwBusy(false);
    }
  };

  // ------------------------------------------------------------------
  // 1. Decoupled Master Admin Auth Gate
  // ------------------------------------------------------------------
  if (!session) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center px-4 py-10">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-2xl">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-blue-400">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h1 className="font-display text-base font-extrabold tracking-tight text-white">
                  Master Builder Console
                </h1>
                <p className="text-[11px] text-slate-400">
                  Centralized Multi-Tenant Platform Control
                </p>
              </div>
            </div>
            <span className="font-mono text-[10px] uppercase tracking-wider px-2 py-1 rounded bg-slate-800 text-slate-300 border border-slate-700">
              /master-admin
            </span>
          </div>

          {!authStatus.loaded ? (
            <div className="py-10 text-center text-xs text-slate-400">Checking vault status...</div>
          ) : (
            <form onSubmit={handleAuthSubmit} className="space-y-4" noValidate>
              {authStatus.needsFirstRunClaim && (
                <div className="rounded-xl bg-blue-950/50 border border-blue-800/70 px-3.5 py-2.5 text-xs text-blue-200 leading-relaxed">
                  <strong>First-Run Setup:</strong> Create a dedicated Master Super Admin password.
                  This vault is completely separate from individual restaurant logins.
                </div>
              )}

              {authStatus.needsFirstRunClaim && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      Platform Admin Name
                    </label>
                    <input
                      type="text"
                      value={setupName}
                      onChange={(e) => setSetupName(e.target.value)}
                      required
                      className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                      placeholder="Master Super Admin"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      Admin Email (Optional)
                    </label>
                    <input
                      type="email"
                      value={setupEmail}
                      onChange={(e) => setSetupEmail(e.target.value)}
                      className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                      placeholder="admin@yourdomain.com"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  {authStatus.needsFirstRunClaim ? 'Create Master Password' : 'Master Admin Password'}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={authStatus.needsFirstRunClaim ? 'new-password' : 'current-password'}
                    required
                    className="w-full rounded-xl bg-slate-950 border border-slate-700 pl-10 pr-10 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                    placeholder={
                      authStatus.needsFirstRunClaim ? 'Minimum 8 characters' : 'Enter master password'
                    }
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {authStatus.needsFirstRunClaim && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Confirm Master Password
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    required
                    className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                    placeholder="Re-enter master password"
                  />
                </div>
              )}

              {authError && (
                <div className="rounded-xl bg-red-950/60 border border-red-800 px-3.5 py-2 text-xs text-red-200">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={authBusy}
                className="w-full rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-display font-bold text-sm py-2.5 transition-colors cursor-pointer"
              >
                {authBusy
                  ? 'Verifying...'
                  : authStatus.needsFirstRunClaim
                    ? 'Claim & Unlock Master Console'
                    : 'Unlock Master Console'}
              </button>
            </form>
          )}

          <div className="mt-6 pt-4 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
            <span>Isolated from tenant staff accounts</span>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="text-slate-300 hover:text-white underline underline-offset-2 cursor-pointer"
            >
              Tenant Login
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------------
  // 2. Authenticated Master Builder Dashboard
  // ------------------------------------------------------------------
  const tenantSlug = draft?.slug || draft?.id || 'gopiganj_hq';
  const tenantPosUrl = `${origin}/?tenant=${encodeURIComponent(tenantSlug)}`;
  const tenantOrderUrl = `${origin}/order?tenant=${encodeURIComponent(tenantSlug)}`;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Executive Header */}
      <header className="sticky top-0 z-30 bg-slate-950 text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-sm font-extrabold tracking-tight truncate">
                Super Admin Master Builder
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                Multi-Tenant Provisioning &amp; SaaS Control
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold px-3 py-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Deploy Tenant</span>
              <span className="sm:hidden">New</span>
            </button>
            <button
              type="button"
              onClick={() => void loadTenants()}
              disabled={loading}
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
              title="Refresh Tenants"
              aria-label="Refresh Tenants"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            {!authStatus.hasEnvPasscode && (
              <button
                type="button"
                onClick={() => setShowPwModal(true)}
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
                title="Change Master Password"
                aria-label="Change Master Password"
              >
                <KeyRound className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-red-600 text-slate-200 hover:text-white text-xs font-medium px-2.5 py-1.5 transition-colors cursor-pointer"
              title="Sign Out"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 space-y-5 flex-1">
        {/* Platform KPI Strip */}
        {summary && (
          <section className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-[11px] text-slate-500 font-medium">Total Tenants</div>
              <div className="mt-1 font-display text-xl font-extrabold tabular-nums text-slate-900">
                {summary.totalTenants}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-[11px] text-slate-500 font-medium">Active Live</div>
              <div className="mt-1 font-display text-xl font-extrabold tabular-nums text-emerald-600">
                {summary.activeTenants}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-[11px] text-slate-500 font-medium">Paused / Inactive</div>
              <div className="mt-1 font-display text-xl font-extrabold tabular-nums text-red-600">
                {summary.inactiveTenants}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-[11px] text-slate-500 font-medium">Demo Trials</div>
              <div className="mt-1 font-display text-xl font-extrabold tabular-nums text-amber-600">
                {summary.demoTenants}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-[11px] text-slate-500 font-medium">Mapped QR Tables</div>
              <div className="mt-1 font-display text-xl font-extrabold tabular-nums text-slate-900">
                {summary.totalTables}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-[11px] text-slate-500 font-medium">Settled Revenue</div>
              <div className="mt-1 font-display text-xl font-extrabold tabular-nums text-slate-900">
                ₹{summary.totalRevenue.toLocaleString('en-IN')}
              </div>
            </div>
          </section>
        )}

        {/* Split Workspace: Tenant Directory (Left) + Live Customizer Studio (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Rail: Tenant Instances */}
          <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-3.5 border-b border-slate-200 space-y-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search tenants, code, city..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:bg-white focus:border-blue-500"
                />
              </div>
              <div className="flex items-center gap-1">
                {(['all', 'active', 'inactive', 'demo'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setStatusFilter(f)}
                    className={`flex-1 text-[11px] font-semibold capitalize py-1 rounded-md transition-colors cursor-pointer ${
                      statusFilter === f
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-100 max-h-[68vh] overflow-y-auto">
              {filteredTenants.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No tenants match this filter.
                </div>
              ) : (
                filteredTenants.map(({ branch, metrics }) => {
                  const isSelected = branch.id === selectedId;
                  const isActive = branch.tenantStatus !== 'inactive';
                  const tier = TIER_META[branch.subscriptionTier || 'pro'];
                  return (
                    <div
                      key={branch.id}
                      onClick={() => setSelectedId(branch.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') setSelectedId(branch.id);
                      }}
                      className={`p-3.5 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-blue-50/70 border-l-[3px] border-l-blue-600'
                          : 'hover:bg-slate-50 border-l-[3px] border-l-transparent'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <BrandLogo logoUrl={branch.logoUrl} size="sm" />
                          <div className="min-w-0">
                            <div className="font-display text-xs font-bold text-slate-900 truncate">
                              {branch.name}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono truncate">
                              {branch.code} · {branch.addressHighlight}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleQuickToggleStatus(branch);
                          }}
                          title={isActive ? 'Click to Pause Tenant' : 'Click to Activate Tenant'}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors cursor-pointer shrink-0 ${
                            isActive
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                              : 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                          }`}
                        >
                          <Power className="w-2.5 h-2.5" />
                          {isActive ? 'Active' : 'Paused'}
                        </button>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between gap-2 text-[10px]">
                        <span className={`px-1.5 py-0.5 rounded border font-semibold ${tier.badge}`}>
                          {tier.label}
                        </span>
                        <span className="text-slate-500 tabular-nums">
                          {metrics.tableCount} tables · {metrics.menuCount} items ·{' '}
                          {metrics.activeKots} live KOT
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right Studio: Selected Tenant Editor */}
          <section className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl overflow-hidden">
            {!draft || !selectedTenant ? (
              <div className="p-12 text-center text-sm text-slate-500">
                Select a restaurant tenant to customize or deploy a new one.
              </div>
            ) : (
              <>
                {/* Selected Tenant Banner */}
                <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
                  <div className="flex items-center gap-3 min-w-0">
                    <BrandLogo logoUrl={draft.logoUrl} size="md" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="font-display text-base font-extrabold text-slate-900 truncate">
                          {draft.name}
                        </h2>
                        <span
                          className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${
                            draft.tenantStatus === 'inactive'
                              ? 'bg-red-50 text-red-700 border-red-200'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          }`}
                        >
                          {draft.tenantStatus === 'inactive' ? 'Inactive' : 'Active'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono truncate">
                        /?tenant={tenantSlug}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => onNavigate(`/?tenant=${encodeURIComponent(tenantSlug)}`)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                    >
                      <ExternalLink className="w-3 h-3" />
                      Open POS
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate(`/menu?tenant=${encodeURIComponent(tenantSlug)}&table=T1`)
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                    >
                      <QrCode className="w-3 h-3" />
                      Table QR
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate(`/order?tenant=${encodeURIComponent(tenantSlug)}`)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                    >
                      <Globe className="w-3 h-3" />
                      Storefront
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSaveDraft()}
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 text-xs font-bold px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {saving ? 'Saving...' : 'Save Live'}
                    </button>
                  </div>
                </div>

                {/* Editor Navigation Tabs */}
                <div className="border-b border-slate-200 px-4 sm:px-5 flex items-center gap-1 overflow-x-auto">
                  {(
                    [
                      { id: 'brand', label: 'Brand & Identity', icon: Building2 },
                      { id: 'location', label: 'Address & Geofence', icon: MapPin },
                      {
                        id: 'tables',
                        label: `Table QR (${selectedTenant.tables.length})`,
                        icon: QrCode,
                      },
                      { id: 'subscription', label: 'Subscription & Access', icon: CreditCard },
                    ] as const
                  ).map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setEditorTab(id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-3 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
                        editorTab === id
                          ? 'border-blue-600 text-blue-700'
                          : 'border-transparent text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {label}
                    </button>
                  ))}
                </div>

                {/* Tab Content */}
                <div className="p-4 sm:p-5 space-y-5">
                  {editorTab === 'brand' && (
                    <>
                      {/* Logo Uploader */}
                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col sm:flex-row items-start sm:items-center gap-4">
                        <BrandLogo logoUrl={draft.logoUrl} size="lg" />
                        <div className="flex-1 min-w-0 space-y-2 w-full">
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              ref={logoInputRef}
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              onChange={handleDraftLogoUpload}
                              className="hidden"
                            />
                            <button
                              type="button"
                              onClick={() => logoInputRef.current?.click()}
                              disabled={uploadingLogo}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 cursor-pointer"
                            >
                              <Upload className="w-3.5 h-3.5" />
                              {uploadingLogo ? 'Uploading...' : 'Upload Custom Logo'}
                            </button>
                            <span className="text-[11px] text-slate-500">
                              PNG, JPG, or WebP · max 2 MB
                            </span>
                          </div>
                          <input
                            type="text"
                            value={draft.logoUrl}
                            onChange={(e) => setDraft({ ...draft, logoUrl: e.target.value })}
                            placeholder="Or paste safe HTTPS logo URL..."
                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-mono text-slate-700 focus:outline-none focus:border-blue-500"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Restaurant Name *
                          </label>
                          <input
                            type="text"
                            value={draft.name}
                            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Branch Code *
                            </label>
                            <input
                              type="text"
                              value={draft.code}
                              onChange={(e) =>
                                setDraft({ ...draft, code: e.target.value.toUpperCase() })
                              }
                              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono uppercase focus:outline-none focus:border-blue-500"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              URL Slug *
                            </label>
                            <input
                              type="text"
                              value={draft.slug || ''}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''),
                                })
                              }
                              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono lowercase focus:outline-none focus:border-blue-500"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Contact Phone *
                          </label>
                          <input
                            type="text"
                            value={draft.phone}
                            onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            WhatsApp Ordering Number *
                          </label>
                          <input
                            type="text"
                            value={draft.whatsapp}
                            onChange={(e) => setDraft({ ...draft, whatsapp: e.target.value })}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Contact / Owner Email *
                          </label>
                          <input
                            type="email"
                            value={draft.email}
                            onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              GSTIN
                            </label>
                            <input
                              type="text"
                              value={draft.gstin}
                              onChange={(e) =>
                                setDraft({ ...draft, gstin: e.target.value.toUpperCase() })
                              }
                              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono uppercase focus:outline-none focus:border-blue-500"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              GST Rate (%)
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={28}
                              step={0.5}
                              value={draft.gstRatePercent}
                              onChange={(e) =>
                                setDraft({ ...draft, gstRatePercent: Number(e.target.value) || 0 })
                              }
                              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:outline-none focus:border-blue-500"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Guest Wi-Fi SSID
                          </label>
                          <input
                            type="text"
                            value={draft.wifiSsid}
                            onChange={(e) => setDraft({ ...draft, wifiSsid: e.target.value })}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Guest Wi-Fi Password
                          </label>
                          <input
                            type="text"
                            value={draft.wifiPassword}
                            onChange={(e) => setDraft({ ...draft, wifiPassword: e.target.value })}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:outline-none focus:border-blue-500"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Tagline
                          </label>
                          <input
                            type="text"
                            value={draft.tagline}
                            onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Active Promotional Offer Banner
                          </label>
                          <input
                            type="text"
                            value={draft.activeOffer}
                            onChange={(e) => setDraft({ ...draft, activeOffer: e.target.value })}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
                          />
                        </div>
                      </div>

                      {/* Shareable Tenant URLs */}
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Live Tenant Endpoints
                        </div>
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-mono text-slate-700 truncate">{tenantPosUrl}</span>
                          <button
                            type="button"
                            onClick={() => copyText(tenantPosUrl, 'pos-url')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 shrink-0 cursor-pointer"
                          >
                            {copiedKey === 'pos-url' ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            POS URL
                          </button>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-mono text-slate-700 truncate">{tenantOrderUrl}</span>
                          <button
                            type="button"
                            onClick={() => copyText(tenantOrderUrl, 'order-url')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 shrink-0 cursor-pointer"
                          >
                            {copiedKey === 'order-url' ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            Storefront
                          </button>
                        </div>
                      </div>
                    </>
                  )}

                  {editorTab === 'location' && (
                    <>
                      {/* Dynamic Emphasis Address Builder + Live Preview */}
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Live Formatted Address Preview (Receipts, QR Tents &amp; Storefront)
                        </div>
                        <div className="bg-white rounded-lg border border-slate-200 p-3">
                          <BranchAddress branch={draft} size="md" />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="sm:col-span-3">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Address Prefix (before emphasized word)
                          </label>
                          <input
                            type="text"
                            value={draft.addressPrefix}
                            onChange={(e) => setDraft({ ...draft, addressPrefix: e.target.value })}
                            placeholder="Bus Stand, Grand Trunk Rd, in front of pillar No 21,"
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Emphasized Highlight *
                          </label>
                          <input
                            type="text"
                            value={draft.addressHighlight}
                            onChange={(e) =>
                              setDraft({ ...draft, addressHighlight: e.target.value.toUpperCase() })
                            }
                            placeholder="GOPIGANJ"
                            className="w-full rounded-lg border border-amber-400 bg-amber-50/40 px-3 py-2 text-sm font-display font-bold uppercase focus:outline-none focus:border-red-500"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Address Suffix (after emphasized word)
                          </label>
                          <input
                            type="text"
                            value={draft.addressSuffix}
                            onChange={(e) => setDraft({ ...draft, addressSuffix: e.target.value })}
                            placeholder="Kathauta, Uttar Pradesh 221303"
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
                          />
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="sm:col-span-3">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Google Maps Location URL
                          </label>
                          <input
                            type="url"
                            value={draft.googleMapsUrl || ''}
                            onChange={(e) => setDraft({ ...draft, googleMapsUrl: e.target.value })}
                            placeholder={`https://maps.google.com/?q=${draft.geofenceLat},${draft.geofenceLng}`}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            GPS Latitude
                          </label>
                          <input
                            type="number"
                            step="0.000001"
                            value={draft.geofenceLat}
                            onChange={(e) =>
                              setDraft({ ...draft, geofenceLat: Number(e.target.value) })
                            }
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            GPS Longitude
                          </label>
                          <input
                            type="number"
                            step="0.000001"
                            value={draft.geofenceLng}
                            onChange={(e) =>
                              setDraft({ ...draft, geofenceLng: Number(e.target.value) })
                            }
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Geofence Radius (m)
                          </label>
                          <input
                            type="number"
                            min={20}
                            max={10000}
                            step={10}
                            value={draft.geofenceRadiusMeters}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                geofenceRadiusMeters: Math.max(20, Number(e.target.value) || 200),
                              })
                            }
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:border-blue-500"
                          />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <input
                          type="range"
                          min={20}
                          max={2000}
                          step={10}
                          value={Math.min(2000, draft.geofenceRadiusMeters)}
                          onChange={(e) =>
                            setDraft({ ...draft, geofenceRadiusMeters: Number(e.target.value) })
                          }
                          className="w-full accent-blue-600"
                        />
                        <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(draft.allowRemoteQrPreview)}
                            onChange={(e) =>
                              setDraft({ ...draft, allowRemoteQrPreview: e.target.checked })
                            }
                            className="rounded border-slate-300 text-blue-600"
                          />
                          <span>
                            Allow Remote Table QR Demo Check-in (useful for client demos outside GPS
                            radius)
                          </span>
                        </label>
                      </div>
                    </>
                  )}

                  {editorTab === 'tables' && (
                    <>
                      <form
                        onSubmit={handleAddTable}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-2.5 items-end"
                      >
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Permanent Table ID
                          </label>
                          <input
                            type="text"
                            value={newTableNum}
                            onChange={(e) =>
                              setNewTableNum(
                                e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '')
                              )
                            }
                            placeholder="e.g. T9, VIP-1"
                            required
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono uppercase focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Zone
                          </label>
                          <select
                            value={newTableZone}
                            onChange={(e) =>
                              setNewTableZone(e.target.value as DiningTable['zone'])
                            }
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:border-blue-500"
                          >
                            <option value="Main Hall">Main Hall</option>
                            <option value="Family AC">Family AC</option>
                            <option value="Terrace">Terrace</option>
                            <option value="Booth">Booth</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Seats
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={24}
                            value={newTableSeats}
                            onChange={(e) => setNewTableSeats(Number(e.target.value) || 4)}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs tabular-nums focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={tableBusy}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold py-1.5 px-3 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Map Table
                        </button>
                      </form>

                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                        {selectedTenant.tables.map((tbl) => {
                          const qrUrl = `${origin}/menu?tenant=${encodeURIComponent(
                            tenantSlug
                          )}&table=${encodeURIComponent(tbl.number)}`;
                          return (
                            <div
                              key={tbl.id}
                              className="rounded-xl border border-slate-200 bg-white p-3 flex flex-col items-center text-center gap-2"
                            >
                              <div className="w-full flex items-center justify-between text-xs">
                                <span className="font-display font-extrabold text-slate-900">
                                  {tbl.number}
                                </span>
                                <span className="text-[10px] text-slate-500">
                                  {tbl.zone} · {tbl.seats}s
                                </span>
                              </div>
                              <div className="p-2 rounded-lg bg-white border border-slate-100">
                                <QRCodeSVG value={qrUrl} size={96} level="M" />
                              </div>
                              <div className="w-full flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => copyText(qrUrl, tbl.id)}
                                  className="flex-1 inline-flex items-center justify-center gap-1 text-[11px] font-semibold py-1 rounded-md border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
                                >
                                  {copiedKey === tbl.id ? (
                                    <Check className="w-3 h-3 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                  Copy
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onNavigate(
                                      `/menu?tenant=${encodeURIComponent(
                                        tenantSlug
                                      )}&table=${encodeURIComponent(tbl.number)}`
                                    )
                                  }
                                  className="inline-flex items-center justify-center px-2 py-1 rounded-md border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
                                  title="Open Table QR Portal"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={tableBusy}
                                  onClick={() => void handleRemoveTable(tbl.id, tbl.number)}
                                  className="inline-flex items-center justify-center px-2 py-1 rounded-md border border-red-200 hover:bg-red-50 text-red-600 cursor-pointer"
                                  title="Remove Table"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}

                  {editorTab === 'subscription' && (
                    <>
                      {/* Active / Inactive Instance Toggle */}
                      <div
                        className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          draft.tenantStatus === 'inactive'
                            ? 'bg-red-50/70 border-red-200'
                            : 'bg-emerald-50/60 border-emerald-200'
                        }`}
                      >
                        <div>
                          <div className="font-display text-sm font-bold text-slate-900">
                            Tenant Instance Status:{' '}
                            <span
                              className={
                                draft.tenantStatus === 'inactive'
                                  ? 'text-red-700'
                                  : 'text-emerald-700'
                              }
                            >
                              {draft.tenantStatus === 'inactive' ? 'INACTIVE (Paused)' : 'ACTIVE'}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 mt-0.5">
                            When paused, public Table QR ordering, online storefront, and new order
                            APIs are immediately disabled for this tenant.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              tenantStatus:
                                draft.tenantStatus === 'inactive' ? 'active' : 'inactive',
                            })
                          }
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold shrink-0 cursor-pointer ${
                            draft.tenantStatus === 'inactive'
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                              : 'bg-red-600 hover:bg-red-700 text-white'
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" />
                          {draft.tenantStatus === 'inactive' ? 'Activate Tenant' : 'Pause Tenant'}
                        </button>
                      </div>

                      {draft.tenantStatus === 'inactive' && (
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Pause / Suspension Message shown to tenant &amp; guests
                          </label>
                          <input
                            type="text"
                            value={draft.suspendedReason || ''}
                            onChange={(e) =>
                              setDraft({ ...draft, suspendedReason: e.target.value })
                            }
                            placeholder="Demo period expired. Contact support to reactivate."
                            className="w-full rounded-lg border border-red-300 px-3 py-2 text-sm focus:outline-none focus:border-red-500"
                          />
                        </div>
                      )}

                      {/* Subscription Tier Selection */}
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-xs font-bold text-slate-800">
                            Subscription Tier
                          </label>
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] text-slate-500">Demo / Plan Expiry:</span>
                            <input
                              type="date"
                              value={draft.subscriptionExpiresAt || ''}
                              onChange={(e) =>
                                setDraft({ ...draft, subscriptionExpiresAt: e.target.value })
                              }
                              className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs focus:outline-none focus:border-blue-500"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                          {(Object.keys(TIER_META) as SubscriptionTier[]).map((tierKey) => {
                            const meta = TIER_META[tierKey];
                            const active = (draft.subscriptionTier || 'pro') === tierKey;
                            return (
                              <button
                                key={tierKey}
                                type="button"
                                onClick={() =>
                                  setDraft({
                                    ...draft,
                                    subscriptionTier: tierKey,
                                    features: { ...meta.features },
                                  })
                                }
                                className={`text-left rounded-xl border p-3 transition-all cursor-pointer ${
                                  active
                                    ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600'
                                    : 'border-slate-200 hover:bg-slate-50'
                                }`}
                              >
                                <div className="font-display text-xs font-extrabold text-slate-900">
                                  {meta.label}
                                </div>
                                <div className="mt-1 text-[11px] text-slate-500 leading-snug">
                                  {meta.hint}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Granular Feature Access Matrix */}
                      <div className="space-y-2.5">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                          <Sliders className="w-3.5 h-3.5 text-blue-600" />
                          Module &amp; Feature Access Controls
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {FEATURE_LIST.map(({ key, label, desc }) => {
                            const enabled = Boolean(
                              (draft.features || DEFAULT_TENANT_FEATURES)[key]
                            );
                            return (
                              <label
                                key={key}
                                className={`flex items-start justify-between gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
                                  enabled
                                    ? 'border-slate-200 bg-white'
                                    : 'border-slate-200 bg-slate-50 opacity-70'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-slate-900">
                                    {label}
                                  </div>
                                  <div className="text-[11px] text-slate-500">{desc}</div>
                                </div>
                                <input
                                  type="checkbox"
                                  checked={enabled}
                                  onChange={(e) =>
                                    setDraft({
                                      ...draft,
                                      features: {
                                        ...DEFAULT_TENANT_FEATURES,
                                        ...(draft.features || {}),
                                        [key]: e.target.checked,
                                      },
                                    })
                                  }
                                  className="mt-0.5 rounded border-slate-300 text-blue-600 shrink-0"
                                />
                              </label>
                            );
                          })}
                        </div>
                      </div>

                      {/* Danger Zone: Delete non-HQ Tenant */}
                      {draft.id !== 'gopiganj_hq' && (
                        <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div className="text-xs font-bold text-red-700">
                              Decommission Tenant
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Permanently removes this tenant, its menu, tables, and KOT history.
                            </div>
                          </div>
                          {confirmDeleteId === draft.id ? (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteTenant(draft.id, draft.name)}
                                className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                              >
                                Confirm Delete
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(draft.id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete Tenant
                            </button>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      </main>

      {/* Provision New Tenant Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Deploy New Restaurant Tenant"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-extrabold text-slate-900">
                  Deploy New Restaurant Tenant
                </h3>
                <p className="text-xs text-slate-500">
                  Instantiates an independent POS, KDS, QR portal &amp; storefront immediately.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateTenant} className="p-5 overflow-y-auto space-y-4">
              {/* Custom Logo Upload */}
              <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <BrandLogo logoUrl={createForm.logoUrl || undefined} size="md" />
                <div className="flex-1 flex flex-wrap items-center gap-2">
                  <input
                    ref={createLogoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleCreateLogoUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => createLogoInputRef.current?.click()}
                    disabled={createUploadingLogo}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {createUploadingLogo ? 'Uploading...' : 'Upload Logo'}
                  </button>
                  <span className="text-[11px] text-slate-500">
                    Optional · PNG/JPG/WebP (max 2MB)
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Restaurant Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={createForm.name}
                    onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                    placeholder="Royal Biryani House"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Branch Code *
                    </label>
                    <input
                      type="text"
                      required
                      value={createForm.code}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, code: e.target.value.toUpperCase() })
                      }
                      placeholder="RB-VNS-01"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono uppercase focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      URL Slug
                    </label>
                    <input
                      type="text"
                      value={createForm.slug}
                      onChange={(e) =>
                        setCreateForm({
                          ...createForm,
                          slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''),
                        })
                      }
                      placeholder="auto"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono lowercase focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Contact / WhatsApp Phone *
                  </label>
                  <input
                    type="text"
                    required
                    value={createForm.phone}
                    onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
                    placeholder="+91 9876543210"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Owner Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={createForm.email}
                    onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                    placeholder="owner@restaurant.com"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Address Prefix
                    </label>
                    <input
                      type="text"
                      value={createForm.addressPrefix}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, addressPrefix: e.target.value })
                      }
                      placeholder="Near Station Rd,"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Highlight City *
                    </label>
                    <input
                      type="text"
                      required
                      value={createForm.addressHighlight}
                      onChange={(e) =>
                        setCreateForm({
                          ...createForm,
                          addressHighlight: e.target.value.toUpperCase(),
                        })
                      }
                      placeholder="VARANASI"
                      className="w-full rounded-lg border border-amber-400 bg-amber-50/40 px-3 py-2 text-xs font-bold uppercase focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Address Suffix
                    </label>
                    <input
                      type="text"
                      value={createForm.addressSuffix}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, addressSuffix: e.target.value })
                      }
                      placeholder="Uttar Pradesh 221001"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      GPS Lat
                    </label>
                    <input
                      type="number"
                      step="0.0001"
                      value={createForm.geofenceLat}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, geofenceLat: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      GPS Lng
                    </label>
                    <input
                      type="number"
                      step="0.0001"
                      value={createForm.geofenceLng}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, geofenceLng: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Radius (m)
                    </label>
                    <input
                      type="number"
                      min={20}
                      max={10000}
                      value={createForm.geofenceRadiusMeters}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, geofenceRadiusMeters: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Starter Tables
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={40}
                      value={createForm.initialTableCount}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, initialTableCount: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Subscription Tier
                    </label>
                    <select
                      value={createForm.subscriptionTier}
                      onChange={(e) =>
                        setCreateForm({
                          ...createForm,
                          subscriptionTier: e.target.value as SubscriptionTier,
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                    >
                      <option value="demo">Demo Trial</option>
                      <option value="starter">Starter</option>
                      <option value="pro">Pro</option>
                      <option value="enterprise">Enterprise</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Demo Expiry
                    </label>
                    <input
                      type="date"
                      value={createForm.subscriptionExpiresAt}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, subscriptionExpiresAt: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                    />
                  </div>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={createForm.cloneStarterMenu}
                  onChange={(e) =>
                    setCreateForm({ ...createForm, cloneStarterMenu: e.target.checked })
                  }
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>Clone starter menu &amp; inventory catalog so POS is ready immediately</span>
              </label>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createBusy}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                >
                  {createBusy ? 'Provisioning...' : 'Instantiate & Deploy'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Rotate Master Password Modal */}
      {showPwModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Change Master Admin Password"
        >
          <form
            onSubmit={handleChangeMasterPassword}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-extrabold text-slate-900">
                Rotate Master Password
              </h3>
              <button
                type="button"
                onClick={() => setShowPwModal(false)}
                className="p-1 rounded hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Current Password
              </label>
              <input
                type="password"
                required
                value={curMasterPw}
                onChange={(e) => setCurMasterPw(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                New Password (min 8 chars)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={newMasterPw}
                onChange={(e) => setNewMasterPw(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPwModal(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={pwBusy}
                className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
              >
                {pwBusy ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
