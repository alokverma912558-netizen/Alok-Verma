/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  Bike,
  ChefHat,
  Globe,
  LayoutGrid,
  LogOut,
  Menu,
  Package,
  QrCode,
  Settings,
  ShoppingBag,
  X,
} from 'lucide-react';
import { AdminSettingsView } from './components/AdminSettingsView';
import { AIAssistantDrawer } from './components/AIAssistantDrawer';
import { AnalyticsView } from './components/AnalyticsView';
import { BrandLoader } from './components/BrandLoader';
import { BranchAddress, BrandLogo } from './components/BrandMark';
import { CustomerStorefront } from './components/CustomerStorefront';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InventoryView } from './components/InventoryView';
import { KDSView } from './components/KDSView';
import { LoginScreen } from './components/LoginScreen';
import { MasterAdminPortal } from './components/MasterAdminPortal';
import { OnlineOrdersView } from './components/OnlineOrdersView';
import { POSDashboard } from './components/POSDashboard';
import { OfflineIndicator, PWAInstallButton } from './components/PWAControls';
import { QRStudio } from './components/QRStudio';
import { TableQRPortal } from './components/TableQRPortal';
import { WaiterApp } from './components/WaiterApp';
import { useRestaurantSync } from './hooks/useRestaurantSync';
import { signOutFirebase } from './lib/firebase';
import {
  DEFAULT_TENANT_FEATURES,
  ROLE_DEFINITIONS,
  type AppView,
  type AuthSession,
  type UserRole,
} from './types';

interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'error';
}

const NAV_ITEMS: { id: AppView; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'pos', label: 'Billing POS', icon: LayoutGrid },
  { id: 'kds', label: 'Kitchen Display', icon: ChefHat },
  { id: 'waiter', label: 'Waiter App', icon: Bell },
  { id: 'online', label: 'Online Orders', icon: Globe },
  { id: 'delivery', label: 'Delivery Queue', icon: Bike },
  { id: 'qr_studio', label: 'Table QR Studio', icon: QrCode },
  { id: 'inventory', label: 'Inventory', icon: Package },
  { id: 'analytics', label: 'Reports & GST', icon: BarChart3 },
  { id: 'settings', label: 'Admin Settings', icon: Settings },
];

function parseRoute() {
  if (typeof window === 'undefined') {
    return { path: '/', table: null as string | null, tenant: null as string | null };
  }
  const url = new URL(window.location.href);
  const table = url.searchParams.get('table');
  const tenant = url.searchParams.get('tenant');
  return { path: url.pathname, table, tenant };
}

function SpicyBiteApp() {
  const [route, setRoute] = useState(parseRoute);
  // Session token lives strictly in React memory (never localStorage)
  const [session, setSession] = useState<AuthSession | null>(null);
  const { state, loading: syncLoading, wsConnected, lastDismissedKot, apiCall } = useRestaurantSync(
    session?.token,
    route.path === '/menu' || route.table ? (route.table || 'T1').toUpperCase() : null
  );
  const [bootHolding, setBootHolding] = useState(true);
  const [reloading, setReloading] = useState(false);
  const [activeBranchId, setActiveBranchId] = useState<string>('gopiganj_hq');
  const [activeView, setActiveView] = useState<AppView>('pos');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setBootHolding(false), 600);
    const onBeforeUnload = () => setReloading(true);
    const onPageShow = () => setReloading(false);
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, []);

  const showBrandLoader = bootHolding || syncLoading || reloading;

  const navigate = useCallback((to: string) => {
    window.history.pushState({}, '', to);
    setRoute(parseRoute());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(parseRoute());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const showToast = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    const id = Date.now();
    setToast({ id, message, tone });
    window.setTimeout(() => {
      setToast((cur) => (cur?.id === id ? null : cur));
    }, 3600);
  }, []);

  // Resolve ?tenant=<slug|id|code> dynamically for multi-tenant deployments
  useEffect(() => {
    if (!route.tenant) return;
    const key = route.tenant.trim().toLowerCase();
    const matched = state.branches.find(
      (b) =>
        b.id.toLowerCase() === key ||
        (b.slug || '').toLowerCase() === key ||
        b.code.toLowerCase() === key
    );
    if (matched && matched.id !== activeBranchId) {
      setActiveBranchId(matched.id);
    }
  }, [route.tenant, state.branches, activeBranchId]);

  const activeBranch = useMemo(
    () => state.branches.find((b) => b.id === activeBranchId) || state.branches[0],
    [state.branches, activeBranchId]
  );

  const tenantFeatures = useMemo(
    () => ({ ...DEFAULT_TENANT_FEATURES, ...(activeBranch.features || {}) }),
    [activeBranch.features]
  );
  const isTenantInactive = activeBranch.tenantStatus === 'inactive';

  const branchMenu = useMemo(
    () => state.menuItems.filter((m) => m.branchId === activeBranch.id),
    [state.menuItems, activeBranch.id]
  );
  const branchTables = useMemo(
    () => state.tables.filter((t) => t.branchId === activeBranch.id),
    [state.tables, activeBranch.id]
  );
  const branchKots = useMemo(
    () => state.kots.filter((k) => k.branchId === activeBranch.id),
    [state.kots, activeBranch.id]
  );
  const branchAlerts = useMemo(
    () => state.alerts.filter((a) => a.branchId === activeBranch.id),
    [state.alerts, activeBranch.id]
  );
  const branchInventory = useMemo(
    () => state.inventory.filter((i) => i.branchId === activeBranch.id),
    [state.inventory, activeBranch.id]
  );

  const openAlertCount = useMemo(
    () => branchAlerts.filter((a) => !a.resolved).length,
    [branchAlerts]
  );
  const kdsCount = useMemo(
    () => branchKots.filter((k) => k.kdsVisible && k.status !== 'Settled' && k.status !== 'Cancelled').length,
    [branchKots]
  );

  const handleAuthenticated = (newSession: AuthSession) => {
    setSession(newSession);
    const def = ROLE_DEFINITIONS[newSession.role];
    setActiveView(def.defaultView);
    showToast(`Signed in as ${newSession.name} (${def.label}).`, 'success');
  };

  const handleRoleSwitch = async (nextRole: UserRole) => {
    if (!session) return;
    try {
      const res = await apiCall<{ session: AuthSession }>('/api/auth/switch-role', {
        method: 'POST',
        token: session.token,
        body: { role: nextRole },
      });
      setSession(res.session);
      const allowed = ROLE_DEFINITIONS[nextRole].allowedViews;
      if (!allowed.includes(activeView)) {
        setActiveView(ROLE_DEFINITIONS[nextRole].defaultView);
      }
      showToast(`Switched view to ${ROLE_DEFINITIONS[nextRole].label}.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Role switch not allowed.', 'error');
    }
  };

  const handleLogout = async () => {
    if (session?.token) {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.token}` },
      }).catch(() => {});
    }
    if (session?.provider === 'google') {
      await signOutFirebase().catch(() => {});
    }
    setSession(null);
    showToast('Signed out cleanly.', 'success');
  };

  // Separate Decoupled Centralized Super Admin Master Builder Panel: /master-admin
  if (route.path === '/master-admin' || route.path.startsWith('/master-admin/')) {
    return (
      <>
        <MasterAdminPortal onNavigate={navigate} onToast={showToast} />
        <BrandLoader visible={showBrandLoader} logoUrl={activeBranch.logoUrl} />
        {toast && <ToastBanner toast={toast} />}
      </>
    );
  }

  // Enforce Master Builder Active/Inactive status on tenant portals
  if (isTenantInactive) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 text-center shadow-sm space-y-4">
          <div className="flex justify-center">
            <BrandLogo logoUrl={activeBranch.logoUrl} size="lg" />
          </div>
          <div>
            <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded bg-red-50 text-red-700 border border-red-200">
              Service Paused
            </span>
            <h1 className="mt-2 font-display text-lg font-extrabold text-slate-900">
              {activeBranch.name}
            </h1>
            <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
              {activeBranch.suspendedReason ||
                'This restaurant instance is currently inactive. Please contact the platform administrator to reactivate access.'}
            </p>
          </div>
          {activeBranch.phone && (
            <div className="text-xs text-slate-500">
              Contact: <span className="font-mono font-semibold text-slate-700">{activeBranch.phone}</span>
            </div>
          )}
        </div>
        <BrandLoader visible={showBrandLoader} logoUrl={activeBranch.logoUrl} />
        {toast && <ToastBanner toast={toast} />}
      </div>
    );
  }

  // Public Dynamic Geofenced Table QR Portal: /menu?table=T1
  if (route.path === '/menu' || route.table) {
    if (!tenantFeatures.tableQr) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-sm w-full bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-3">
            <div className="flex justify-center">
              <BrandLogo logoUrl={activeBranch.logoUrl} size="md" />
            </div>
            <h2 className="font-display text-base font-bold text-slate-900">{activeBranch.name}</h2>
            <p className="text-xs text-slate-600">
              Table QR ordering is not enabled on this restaurant&apos;s current plan.
            </p>
          </div>
        </div>
      );
    }
    const tbl = (route.table || 'T1').toUpperCase();
    const room = state.games['lobby_main'] || {
      roomId: 'lobby_main',
      board: Array(9).fill(null),
      turn: 'X' as const,
      playerXTable: tbl,
      playerOTable: null,
      winner: null,
      updatedAt: Date.now(),
    };
    return (
      <>
        <TableQRPortal
          tableNumber={tbl}
          branch={activeBranch}
          menuItems={branchMenu}
          kots={branchKots}
          gameRoom={room}
          onNavigate={navigate}
          onToast={showToast}
        />
        <BrandLoader visible={showBrandLoader} logoUrl={activeBranch.logoUrl} />
        <OfflineIndicator />
        {toast && <ToastBanner toast={toast} />}
      </>
    );
  }

  // Public Customer Online Delivery & Pickup Storefront: /order
  if (route.path === '/order') {
    if (!tenantFeatures.onlineOrdering) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-sm w-full bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-3">
            <div className="flex justify-center">
              <BrandLogo logoUrl={activeBranch.logoUrl} size="md" />
            </div>
            <h2 className="font-display text-base font-bold text-slate-900">{activeBranch.name}</h2>
            <p className="text-xs text-slate-600">
              Online storefront ordering is not enabled on this restaurant&apos;s current plan.
            </p>
          </div>
        </div>
      );
    }
    return (
      <>
        <CustomerStorefront
          branch={activeBranch}
          menuItems={branchMenu}
          onNavigate={navigate}
          onToast={showToast}
        />
        <BrandLoader visible={showBrandLoader} logoUrl={activeBranch.logoUrl} />
        <OfflineIndicator />
        {toast && <ToastBanner toast={toast} />}
      </>
    );
  }

  // Unauthenticated -> Clean Visual Login Screen
  if (!session) {
    return (
      <>
        <LoginScreen
          branch={activeBranch}
          onAuthenticated={handleAuthenticated}
          onNavigate={navigate}
        />
        {tenantFeatures.aiAssistant && (
          <AIAssistantDrawer
            branchId={activeBranch.id}
            branchName={activeBranch.name}
            activePage="login"
            logoUrl={activeBranch.logoUrl}
          />
        )}
        <BrandLoader visible={showBrandLoader} logoUrl={activeBranch.logoUrl} />
        <OfflineIndicator />
        {toast && <ToastBanner toast={toast} />}
      </>
    );
  }

  // Authenticated Role-Gated Workspace (also respects Master Builder feature toggles)
  const isViewEnabledByPlan = (viewId: AppView): boolean => {
    if (viewId === 'kds') return tenantFeatures.kds;
    if (viewId === 'qr_studio') return tenantFeatures.tableQr;
    if (viewId === 'online' || viewId === 'delivery') return tenantFeatures.onlineOrdering;
    if (viewId === 'inventory') return tenantFeatures.inventory;
    if (viewId === 'analytics') return tenantFeatures.analytics;
    return true;
  };
  const roleDef = ROLE_DEFINITIONS[session.role];
  const visibleNav = NAV_ITEMS.filter(
    (item) => roleDef.allowedViews.includes(item.id) && isViewEnabledByPlan(item.id)
  );
  const safeView: AppView =
    visibleNav.some((n) => n.id === activeView)
      ? activeView
      : visibleNav[0]?.id || roleDef.defaultView;

  const currentNavLabel = NAV_ITEMS.find((n) => n.id === safeView)?.label || 'Workspace';

  // Dedicated distraction-free Read-Only Kitchen Display Screen
  if (session.role === 'kitchen_kds') {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col">
        <header className="bg-slate-900 border-b border-slate-800 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo logoUrl={activeBranch.logoUrl} size="xs" />
            <div className="min-w-0">
              <div className="text-sm font-display font-bold text-white truncate">
                {activeBranch.name} · Kitchen Display
              </div>
              <div className="text-[11px] font-mono text-slate-400 truncate">
                {activeBranch.code} · {activeBranch.addressHighlight} · Read-Only Screen
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-300">
              <span
                className={`w-2 h-2 rounded-full ${
                  wsConnected ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              {wsConnected ? 'Live' : 'Reconnecting'}
            </span>
            {session.canSwitchRoles && (
              <select
                value={session.role}
                onChange={(e) => handleRoleSwitch(e.target.value as UserRole)}
                className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-white"
                aria-label="Switch active role view"
              >
                {(Object.keys(ROLE_DEFINITIONS) as UserRole[]).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_DEFINITIONS[r].label}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-5 w-full">
          <KDSView branch={activeBranch} kots={branchKots} lastDismissedKot={lastDismissedKot} />
        </main>
        <OfflineIndicator />
        {toast && <ToastBanner toast={toast} />}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar (248px) */}
      <aside className="hidden lg:flex w-[252px] shrink-0 bg-white border-r border-slate-200 flex-col no-print">
        <div className="p-4 border-b border-slate-200 flex items-center gap-3">
          <BrandLogo logoUrl={activeBranch.logoUrl} size="sm" />
          <div className="min-w-0">
            <div className="text-sm font-display font-extrabold text-slate-900 truncate">
              {activeBranch.name}
            </div>
            <div className="text-[11px] font-mono text-slate-500 truncate">
              {activeBranch.code} · {activeBranch.addressHighlight}
            </div>
          </div>
        </div>

        {/* Multi-Branch Selector when >1 branch */}
        {state.branches.length > 1 && (
          <div className="px-3 pt-3">
            <select
              value={activeBranch.id}
              onChange={(e) => setActiveBranchId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800"
            >
              {state.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.addressHighlight})
                </option>
              ))}
            </select>
          </div>
        )}

        <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
          {visibleNav.map(({ id, label, icon: Icon }) => {
            const active = safeView === id;
            const count = id === 'kds' ? kdsCount : id === 'waiter' ? openAlertCount : 0;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveView(id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 text-blue-700 font-semibold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{label}</span>
                </span>
                {count > 0 && (
                  <span className="font-mono text-[11px] font-bold tabular-nums text-slate-700">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 space-y-2.5">
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => navigate('/menu?table=T1')}
              className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg border border-slate-200 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            >
              <QrCode className="w-3 h-3" /> QR Portal
            </button>
            <button
              type="button"
              onClick={() => navigate('/order')}
              className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg border border-slate-200 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            >
              <ShoppingBag className="w-3 h-3" /> Storefront
            </button>
          </div>

          <div className="px-1">
            <BranchAddress branch={activeBranch} size="xs" />
          </div>

          {session.canSwitchRoles && (
            <div>
              <label className="block text-[10px] font-medium text-slate-400 mb-1">
                Active RBAC View
              </label>
              <select
                value={session.role}
                onChange={(e) => handleRoleSwitch(e.target.value as UserRole)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800"
              >
                {(Object.keys(ROLE_DEFINITIONS) as UserRole[]).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_DEFINITIONS[r].label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
            <div className="min-w-0">
              <div className="font-semibold text-slate-900 truncate">{session.name}</div>
              <div className="text-[11px] text-slate-500 truncate">{roleDef.shortLabel}</div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors"
              title="Sign Out"
              aria-label="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 lg:hidden flex no-print">
          <div className="w-72 bg-white h-full flex flex-col p-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <BrandLogo logoUrl={activeBranch.logoUrl} size="xs" />
                <span className="font-display font-bold text-sm text-slate-900">
                  {activeBranch.name}
                </span>
              </div>
              <button type="button" onClick={() => setMobileMenuOpen(false)} className="p-1">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <nav className="flex-1 py-3 space-y-1 overflow-y-auto">
              {visibleNav.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setActiveView(id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium ${
                    safeView === id ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-slate-700'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {label}
                </button>
              ))}
            </nav>
            {session.canSwitchRoles && (
              <select
                value={session.role}
                onChange={(e) => handleRoleSwitch(e.target.value as UserRole)}
                className="mb-3 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs"
              >
                {(Object.keys(ROLE_DEFINITIONS) as UserRole[]).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_DEFINITIONS[r].label}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="w-full py-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-red-600"
            >
              Sign Out
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-display font-bold text-slate-900 truncate">
              <span className="text-slate-400 font-normal hidden sm:inline">
                {activeBranch.addressHighlight} /{' '}
              </span>
              {currentNavLabel}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-slate-500">
              <span
                className={`w-2 h-2 rounded-full ${
                  wsConnected ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              {wsConnected ? 'Live Sync' : 'Reconnecting'}
            </span>
            <PWAInstallButton compact />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {safeView === 'pos' && (
            <POSDashboard
              branch={activeBranch}
              tables={branchTables}
              menuItems={branchMenu}
              kots={branchKots}
              session={session}
              apiCall={apiCall}
              onToast={showToast}
            />
          )}
          {safeView === 'kds' && (
            <KDSView branch={activeBranch} kots={branchKots} lastDismissedKot={lastDismissedKot} />
          )}
          {safeView === 'waiter' && (
            <WaiterApp
              branch={activeBranch}
              tables={branchTables}
              menuItems={branchMenu}
              kots={branchKots}
              alerts={branchAlerts}
              session={session}
              apiCall={apiCall}
              onToast={showToast}
            />
          )}
          {safeView === 'online' && (
            <OnlineOrdersView
              mode="aggregator"
              branch={activeBranch}
              kots={branchKots}
              menuItems={branchMenu}
              session={session}
              apiCall={apiCall}
              onToast={showToast}
            />
          )}
          {safeView === 'delivery' && (
            <OnlineOrdersView
              mode="delivery"
              branch={activeBranch}
              kots={branchKots}
              menuItems={branchMenu}
              session={session}
              apiCall={apiCall}
              onToast={showToast}
            />
          )}
          {safeView === 'qr_studio' && (
            <QRStudio branch={activeBranch} tables={branchTables} onNavigate={navigate} />
          )}
          {safeView === 'inventory' && (
            <InventoryView
              branch={activeBranch}
              inventory={branchInventory}
              session={session}
              apiCall={apiCall}
              onToast={showToast}
            />
          )}
          {safeView === 'analytics' && <AnalyticsView branch={activeBranch} kots={branchKots} />}
          {safeView === 'settings' && (
            <AdminSettingsView
              branch={activeBranch}
              branches={state.branches}
              menuItems={branchMenu}
              tables={branchTables}
              session={session}
              onSelectBranch={setActiveBranchId}
              apiCall={apiCall}
              onToast={showToast}
            />
          )}
        </main>
      </div>

      {tenantFeatures.aiAssistant && (
        <AIAssistantDrawer
          branchId={activeBranch.id}
          branchName={activeBranch.name}
          activePage={safeView}
          authToken={session.token}
          userRole={session.role}
          userName={session.name}
          logoUrl={activeBranch.logoUrl}
        />
      )}
      <BrandLoader visible={showBrandLoader} logoUrl={activeBranch.logoUrl} />
      <OfflineIndicator />
      {toast && <ToastBanner toast={toast} />}
    </div>
  );
}

const ToastBanner: React.FC<{ toast: ToastState }> = ({ toast }) => (
  <div
    role="status"
    className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl text-xs font-semibold shadow-lg no-print ${
      toast.tone === 'error'
        ? 'bg-red-600 text-white'
        : 'bg-slate-900 text-white'
    }`}
  >
    {toast.message}
  </div>
);

export default function App() {
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  return (
    <ErrorBoundary>
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm no-print">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      <SpicyBiteApp />
    </ErrorBoundary>
  );
}
