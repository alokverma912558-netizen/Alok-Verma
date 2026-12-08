import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Flame,
  Minus,
  Plus,
  Printer,
  Receipt,
  Search,
  Split,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  AuthSession,
  BranchConfig,
  DiningTable,
  KOTOrder,
  MenuItem,
  PaymentMode,
  SpiceLevel,
  TableStatus,
} from '../types';
import { getDishPreferenceBadge, getDishPreferenceConfig } from '../utils/dishPreferences';
import { computeBillTotals, formatCurrency } from '../utils/geo';
import { isValidKotNumber, isValidMobile, isValidPersonName } from '../utils/validation';
import { syncKotSummaryToFirestore } from '../lib/firebase';
import { ReceiptModal } from './ReceiptModal';
import { RazorpayModal } from './RazorpayModal';

interface POSDashboardProps {
  branch: BranchConfig;
  tables: DiningTable[];
  menuItems: MenuItem[];
  kots: KOTOrder[];
  session: AuthSession;
  apiCall: <T = unknown>(path: string, opts?: { method?: string; body?: unknown; token?: string }) => Promise<T>;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

interface CartLine {
  key: string;
  menuItem: MenuItem;
  quantity: number;
  spiceLevel: SpiceLevel;
  notes: string;
}

const SPICE_LEVELS: SpiceLevel[] = ['Mild', 'Medium', 'Spicy', 'Extra Spicy'];
const ZONES = ['All', 'Main Hall', 'Family AC', 'Booth', 'Terrace'] as const;

const TABLE_STATUS_STYLE: Record<TableStatus, string> = {
  Available: 'bg-white border-slate-200 hover:border-emerald-400',
  Occupied: 'bg-blue-50/70 border-blue-300',
  Reserved: 'bg-amber-50/70 border-amber-300',
  Billed: 'bg-emerald-50/70 border-emerald-300',
  Cleaning: 'bg-slate-100 border-slate-300',
};

const TABLE_STATUS_TEXT: Record<TableStatus, string> = {
  Available: 'text-emerald-700',
  Occupied: 'text-blue-700',
  Reserved: 'text-amber-700',
  Billed: 'text-emerald-800',
  Cleaning: 'text-slate-600',
};

export const POSDashboard: React.FC<POSDashboardProps> = ({
  branch,
  tables,
  menuItems,
  kots,
  session,
  apiCall,
  onToast,
}) => {
  const [zone, setZone] = useState<(typeof ZONES)[number]>('All');
  const [leftTab, setLeftTab] = useState<'floor' | 'menu' | 'kots'>('floor');
  const [selectedTableId, setSelectedTableId] = useState<string | null>(tables[0]?.id ?? null);
  const [orderType, setOrderType] = useState<'Dine-in' | 'Takeaway'>('Dine-in');
  const [category, setCategory] = useState<string>('All');
  const [vegOnly, setVegOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discountPercent, setDiscountPercent] = useState(0);
  const [splitCount, setSplitCount] = useState(1);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [busy, setBusy] = useState(false);

  // Dedicated KOT-to-KDS removal input state
  const [kotDismissInput, setKotDismissInput] = useState('');
  const [kotDismissPayMode, setKotDismissPayMode] = useState<'UPI / Razorpay' | 'Cash' | 'Card'>('UPI / Razorpay');
  const [kotDismissSettle, setKotDismissSettle] = useState(true);

  // Modals
  const [receiptState, setReceiptState] = useState<{ kot: KOTOrder; mode: 'invoice' | 'kot' } | null>(null);
  const [razorpayTarget, setRazorpayTarget] = useState<{ kot?: KOTOrder; amount: number; label: string } | null>(null);
  const [reserveModalTable, setReserveModalTable] = useState<DiningTable | null>(null);
  const [resName, setResName] = useState('');
  const [resTime, setResTime] = useState('8:30 PM');
  const [resGuests, setResGuests] = useState(4);
  const [resPhone, setResPhone] = useState('');

  const selectedTable = useMemo(
    () => tables.find((t) => t.id === selectedTableId) || null,
    [tables, selectedTableId]
  );

  const activeKdsKots = useMemo(
    () => kots.filter((k) => k.kdsVisible && k.status !== 'Cancelled'),
    [kots]
  );

  const selectedTableActiveKots = useMemo(() => {
    if (!selectedTable || orderType !== 'Dine-in') return [];
    return kots.filter(
      (k) =>
        k.tableNumber === selectedTable.number &&
        k.status !== 'Settled' &&
        k.status !== 'Cancelled'
    );
  }, [kots, selectedTable, orderType]);

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(menuItems.map((m) => m.category)))],
    [menuItems]
  );

  const filteredMenu = useMemo(() => {
    return menuItems.filter((m) => {
      if (category !== 'All' && m.category !== category) return false;
      if (vegOnly && !m.isVeg) return false;
      if (search.trim() && !m.name.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [menuItems, category, vegOnly, search]);

  const filteredTables = useMemo(
    () => (zone === 'All' ? tables : tables.filter((t) => t.zone === zone)),
    [tables, zone]
  );

  const tableStats = useMemo(() => {
    const map: Record<string, { total: number; kotCount: number; ready: boolean }> = {};
    for (const k of kots) {
      if (!k.tableNumber || k.status === 'Settled' || k.status === 'Cancelled') continue;
      if (!map[k.tableNumber]) map[k.tableNumber] = { total: 0, kotCount: 0, ready: false };
      map[k.tableNumber].total += k.totalAmount;
      map[k.tableNumber].kotCount += 1;
      if (k.status === 'Ready') map[k.tableNumber].ready = true;
    }
    return map;
  }, [kots]);

  const cartSubtotal = cart.reduce((sum, l) => sum + l.menuItem.price * l.quantity, 0);
  const cartTotals = computeBillTotals(cartSubtotal, discountPercent, branch.gstRatePercent);

  const addToCart = (item: MenuItem) => {
    if (!item.available) return;
    const pref = getDishPreferenceConfig(item);
    setCart((prev) => {
      const idx = prev.findIndex((l) => l.menuItem.id === item.id && l.spiceLevel === pref.defaultValue && !l.notes);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + 1 };
        return copy;
      }
      return [
        ...prev,
        {
          key: `${item.id}_${Date.now()}_${Math.random()}`,
          menuItem: item,
          quantity: 1,
          spiceLevel: pref.defaultValue,
          notes: '',
        },
      ];
    });
  };

  const updateCartQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((l) => (l.key === key ? { ...l, quantity: l.quantity + delta } : l))
        .filter((l) => l.quantity > 0)
    );
  };

  const updateCartSpice = (key: string, spiceLevel: SpiceLevel) => {
    setCart((prev) => prev.map((l) => (l.key === key ? { ...l, spiceLevel } : l)));
  };

  const updateCartNote = (key: string, notes: string) => {
    setCart((prev) => prev.map((l) => (l.key === key ? { ...l, notes } : l)));
  };

  const handleDismissKotByNumber = async (kotOverride?: string, settleOverride?: boolean) => {
    const raw = (kotOverride ?? kotDismissInput).trim();
    if (!raw || !isValidKotNumber(raw)) {
      onToast('Sahi KOT number dalein (e.g. KOT-101 ya 101).', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await apiCall<{ kot: KOTOrder; message: string }>('/api/kots/dismiss-by-number', {
        method: 'POST',
        token: session.token,
        body: {
          branchId: branch.id,
          kotNumber: raw,
          settlePayment: settleOverride ?? kotDismissSettle,
          paymentMode: kotDismissPayMode,
        },
      });
      setKotDismissInput('');
      onToast(res.message, 'success');
      syncKotSummaryToFirestore(res.kot);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not remove KOT.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleFireOrder = async (
    paymentMode: PaymentMode = 'Pending',
    paymentStatus: 'Unpaid' | 'Paid' = 'Unpaid',
    printAfter: 'kot' | 'invoice' | null = 'kot',
    razorpayMeta?: { orderId: string; paymentId: string }
  ) => {
    if (cart.length === 0) {
      onToast('Pehle menu se kam se kam 1 item add karein.', 'error');
      return;
    }
    if (orderType === 'Dine-in' && !selectedTable) {
      onToast('Pehle koi dining table select karein ya Takeaway choose karein.', 'error');
      return;
    }
    if (customerName.trim() && !isValidPersonName(customerName)) {
      onToast('Customer ka sahi naam dalein (min 2 letters) ya khali chhod dein.', 'error');
      return;
    }
    if (customerPhone.trim() && !isValidMobile(customerPhone)) {
      onToast('Customer ka sahi 10-digit mobile number dalein ya khali chhod dein.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await apiCall<{ kot: KOTOrder }>('/api/public/orders', {
        method: 'POST',
        token: session.token,
        body: {
          branchId: branch.id,
          tableNumber: orderType === 'Dine-in' ? selectedTable?.number : undefined,
          orderType,
          source: 'POS',
          items: cart.map((l) => ({
            menuItemId: l.menuItem.id,
            quantity: l.quantity,
            spiceLevel: l.spiceLevel,
            notes: l.notes || undefined,
          })),
          discountPercent,
          paymentMode,
          paymentStatus,
          razorpayOrderId: razorpayMeta?.orderId,
          razorpayPaymentId: razorpayMeta?.paymentId,
          customerName: customerName || undefined,
          customerPhone: customerPhone || undefined,
          createdBy: `${session.name} (POS)`,
        },
      });
      setCart([]);
      setDiscountPercent(0);
      setCustomerName('');
      setCustomerPhone('');
      onToast(`${res.kot.kotNumber} fired to Kitchen Display System!`, 'success');
      syncKotSummaryToFirestore(res.kot);
      if (printAfter) {
        setReceiptState({ kot: res.kot, mode: printAfter });
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to create order.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleTableStatusChange = async (table: DiningTable, status: TableStatus) => {
    try {
      await apiCall(`/api/tables/${table.id}`, {
        method: 'PATCH',
        token: session.token,
        body: { status },
      });
      onToast(`Table ${table.number} marked ${status}.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Table update failed.', 'error');
    }
  };

  const handleSaveReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reserveModalTable) return;
    if (!isValidPersonName(resName)) {
      onToast('Guest ka sahi naam dalein (min 2 letters).', 'error');
      return;
    }
    if (resPhone.trim() && !isValidMobile(resPhone)) {
      onToast('Sahi 10-digit mobile number dalein (e.g. 9876543210).', 'error');
      return;
    }
    if (!resTime.trim()) {
      onToast('Reservation time dalein (e.g. 8:30 PM).', 'error');
      return;
    }
    if (!Number.isFinite(resGuests) || resGuests < 1 || resGuests > 30) {
      onToast('Guests ki sankhya 1 se 30 ke beech dalein.', 'error');
      return;
    }
    try {
      await apiCall(`/api/tables/${reserveModalTable.id}`, {
        method: 'PATCH',
        token: session.token,
        body: {
          status: 'Reserved',
          guestCount: resGuests,
          reservedBy: resName.trim(),
          reservedTime: resTime.trim(),
          reservedPhone: resPhone.trim() || undefined,
        },
      });
      onToast(`Table ${reserveModalTable.number} reserved for ${resName.trim()}.`, 'success');
      setReserveModalTable(null);
      setResName('');
      setResPhone('');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Reservation failed.', 'error');
    }
  };

  const todaySettledTotal = kots
    .filter((k) => k.status === 'Settled')
    .reduce((s, k) => s + k.totalAmount, 0);
  const occupiedCount = tables.filter((t) => t.status === 'Occupied' || t.status === 'Billed').length;

  return (
    <div className="space-y-5">
      {/* Compact KPI Row — clean single elevation, tabular numerals */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5">
          <div className="text-xs text-slate-500">Settled Sales Today</div>
          <div className="mt-1 text-xl font-display font-bold font-mono tabular-nums text-slate-900">
            {formatCurrency(todaySettledTotal)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5">
          <div className="text-xs text-slate-500">Active KDS Tickets</div>
          <div className="mt-1 text-xl font-display font-bold font-mono tabular-nums text-slate-900">
            {activeKdsKots.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5">
          <div className="text-xs text-slate-500">Tables Occupied</div>
          <div className="mt-1 text-xl font-display font-bold font-mono tabular-nums text-slate-900">
            {occupiedCount} / {tables.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5">
          <div className="text-xs text-slate-500">Online Queue</div>
          <div className="mt-1 text-xl font-display font-bold font-mono tabular-nums text-slate-900">
            {kots.filter((k) => k.orderType === 'Online' && k.status !== 'Settled' && k.status !== 'Cancelled').length}
          </div>
        </div>
      </div>

      {/* Dedicated KOT-to-KDS Instant Removal Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3 justify-between">
          <div>
            <h2 className="text-sm font-display font-bold text-slate-900">
              Instant KOT-to-KDS Removal &amp; Settlement
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Enter a KOT number to immediately dismiss it from the live Kitchen Display System across all devices.
            </p>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleDismissKotByNumber();
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <input
              type="text"
              value={kotDismissInput}
              onChange={(e) => setKotDismissInput(e.target.value)}
              placeholder="KOT-101 or 101"
              className="w-40 rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono focus:border-blue-600 focus:outline-none"
            />
            <select
              value={kotDismissPayMode}
              onChange={(e) => setKotDismissPayMode(e.target.value as 'UPI / Razorpay' | 'Cash' | 'Card')}
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white focus:border-blue-600 focus:outline-none"
            >
              <option value="UPI / Razorpay">UPI / Razorpay</option>
              <option value="Cash">Cash</option>
              <option value="Card">Card</option>
            </select>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 px-2 select-none">
              <input
                type="checkbox"
                checked={kotDismissSettle}
                onChange={(e) => setKotDismissSettle(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              Settle bill
            </label>
            <button
              type="submit"
              disabled={busy}
              className="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              Remove from KDS
            </button>
          </form>
        </div>

        {activeKdsKots.length > 0 && (
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center gap-2 overflow-x-auto">
            <span className="text-xs text-slate-500 shrink-0">On KDS now:</span>
            {activeKdsKots.map((k) => (
              <button
                key={k.id}
                type="button"
                onClick={() => handleDismissKotByNumber(k.kotNumber, true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-red-50 hover:border-red-300 hover:text-red-700 text-xs font-mono font-medium text-slate-700 transition-colors whitespace-nowrap shrink-0"
                title={`Click to settle and immediately remove ${k.kotNumber} from KDS`}
              >
                <span>{k.kotNumber}</span>
                <span className="text-slate-400">·</span>
                <span className="font-sans">{k.tableNumber || k.source}</span>
                <X className="w-3 h-3" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Main 2-Column POS Split: Left (Floor Plan / Menu / KOTs) + Right (Billing Cart) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Workspace */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {[
                { id: 'floor' as const, label: 'Floor Plan' },
                { id: 'menu' as const, label: 'Quick Menu' },
                { id: 'kots' as const, label: `Active KOTs (${kots.filter((k) => k.status !== 'Settled' && k.status !== 'Cancelled').length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setLeftTab(t.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    leftTab === t.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {leftTab === 'floor' && (
              <div className="flex items-center gap-1 overflow-x-auto">
                {ZONES.map((z) => (
                  <button
                    key={z}
                    type="button"
                    onClick={() => setZone(z)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                      zone === z
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {z}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Floor Plan Grid */}
          {leftTab === 'floor' && (
            <div className="p-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {filteredTables.map((tbl) => {
                  const stat = tableStats[tbl.number];
                  const isSelected = selectedTableId === tbl.id && orderType === 'Dine-in';
                  return (
                    <div
                      key={tbl.id}
                      onClick={() => {
                        setOrderType('Dine-in');
                        setSelectedTableId(tbl.id);
                      }}
                      className={`cursor-pointer rounded-xl border p-3.5 transition-all ${
                        TABLE_STATUS_STYLE[tbl.status]
                      } ${isSelected ? 'ring-2 ring-blue-600 border-blue-600' : ''}`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-base font-display font-extrabold text-slate-900 font-mono">
                          {tbl.number}
                        </span>
                        <span className="text-[11px] text-slate-500 inline-flex items-center gap-1 font-mono tabular-nums">
                          <Users className="w-3 h-3" />
                          {tbl.guestCount > 0 ? `${tbl.guestCount}/${tbl.seats}` : tbl.seats}
                        </span>
                      </div>

                      <div className={`mt-1.5 text-xs font-semibold ${TABLE_STATUS_TEXT[tbl.status]}`}>
                        {tbl.status}
                        {stat?.ready ? ' · Food Ready' : ''}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                        {tbl.status === 'Reserved' && tbl.reservedBy
                          ? `${tbl.reservedBy} · ${tbl.reservedTime || ''}`
                          : tbl.zone}
                      </div>

                      {stat ? (
                        <div className="mt-2.5 pt-2 border-t border-slate-200/70 flex items-center justify-between text-xs">
                          <span className="text-slate-500">{stat.kotCount} KOT</span>
                          <span className="font-mono font-bold tabular-nums text-slate-900">
                            {formatCurrency(stat.total)}
                          </span>
                        </div>
                      ) : (
                        <div className="mt-2.5 pt-2 border-t border-slate-200/70 flex items-center justify-between gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedTableId(tbl.id);
                              setOrderType('Dine-in');
                              setLeftTab('menu');
                            }}
                            className="text-[11px] font-medium text-blue-600 hover:underline"
                          >
                            + Order
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (tbl.status === 'Cleaning') {
                                handleTableStatusChange(tbl, 'Available');
                              } else {
                                setReserveModalTable(tbl);
                                setResGuests(tbl.seats);
                              }
                            }}
                            className="text-[11px] text-slate-500 hover:text-slate-900"
                          >
                            {tbl.status === 'Cleaning' ? 'Mark Free' : 'Reserve'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {selectedTable && (
                <div className="mt-4 pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="text-slate-600">
                    Selected: <strong className="text-slate-900 font-mono">{selectedTable.number}</strong> ·{' '}
                    {selectedTable.zone} · {selectedTable.seats} seats
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['Available', 'Occupied', 'Billed', 'Cleaning'] as TableStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => handleTableStatusChange(selectedTable, st)}
                        className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors ${
                          selectedTable.status === st
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setLeftTab('menu')}
                      className="px-3 py-1 rounded-md bg-blue-600 text-white text-[11px] font-semibold hover:bg-blue-700"
                    >
                      Add Items
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Quick Menu Picker */}
          {leftTab === 'menu' && (
            <div className="p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search dishes..."
                    className="w-full rounded-lg border border-slate-300 pl-8 pr-3 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setVegOnly((v) => !v)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                    vegOnly
                      ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Veg Only
                </button>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {categories.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCategory(c)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      category === c
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[470px] overflow-y-auto pr-1">
                {filteredMenu.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={!item.available}
                    onClick={() => addToCart(item)}
                    className={`text-left rounded-lg border p-3 transition-colors flex items-start justify-between gap-2 ${
                      item.available
                        ? 'border-slate-200 hover:border-blue-400 hover:bg-blue-50/30 bg-white'
                        : 'border-slate-100 bg-slate-50 opacity-50 cursor-not-allowed'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`w-2.5 h-2.5 rounded-sm border shrink-0 flex items-center justify-center ${
                            item.isVeg ? 'border-emerald-600' : 'border-red-600'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              item.isVeg ? 'bg-emerald-600' : 'bg-red-600'
                            }`}
                          />
                        </span>
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {item.name}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1">
                        {getDishPreferenceBadge(item) ? `${getDishPreferenceBadge(item)} · ` : ''}
                        {item.prepTimeMins}m
                        {!item.available ? ' · Sold Out' : ''}
                      </div>
                    </div>
                    <div className="text-xs font-mono font-bold tabular-nums text-slate-900 shrink-0">
                      {formatCurrency(item.price)}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Active KOTs Table */}
          {leftTab === 'kots' && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-4 text-left font-medium">KOT</th>
                    <th className="py-2.5 px-3 text-left font-medium">Table / Source</th>
                    <th className="py-2.5 px-3 text-left font-medium">Status</th>
                    <th className="py-2.5 px-3 text-right font-medium">Total</th>
                    <th className="py-2.5 px-4 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {kots
                    .filter((k) => k.status !== 'Settled' && k.status !== 'Cancelled')
                    .map((k) => (
                      <tr key={k.id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-4 font-mono font-bold text-slate-900">
                          {k.kotNumber}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">
                          {k.tableNumber ? `Table ${k.tableNumber}` : k.orderType} · {k.source}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-800">
                          {k.status} {k.kdsVisible ? '· On KDS' : '· Cleared'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums">
                          {formatCurrency(k.totalAmount)}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1.5">
                          <button
                            type="button"
                            onClick={() => setReceiptState({ kot: k, mode: 'invoice' })}
                            className="px-2 py-1 rounded border border-slate-200 text-slate-600 hover:bg-white"
                          >
                            Bill
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDismissKotByNumber(k.kotNumber, true)}
                            className="px-2 py-1 rounded bg-emerald-600 text-white hover:bg-emerald-700 font-medium"
                          >
                            Settle &amp; Remove
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right Panel: Fast Billing & Active Table Settlement */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-display font-bold text-slate-900">
                {orderType === 'Dine-in' && selectedTable
                  ? `Table ${selectedTable.number} Billing`
                  : 'Takeaway Order'}
              </h3>
              <p className="text-[11px] text-slate-500">
                GST {branch.gstRatePercent}% ({branch.gstRatePercent / 2}% CGST + {branch.gstRatePercent / 2}% SGST)
              </p>
            </div>
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg text-xs">
              {(['Dine-in', 'Takeaway'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setOrderType(t)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    orderType === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* Existing running KOTs on selected table */}
          {selectedTableActiveKots.length > 0 && (
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 space-y-2">
              <div className="text-xs font-semibold text-slate-700">
                Running KOTs on {selectedTable?.number}
              </div>
              {selectedTableActiveKots.map((k) => (
                <div
                  key={k.id}
                  className="bg-white border border-slate-200 rounded-lg p-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-mono font-bold text-slate-900">
                      {k.kotNumber}{' '}
                      <span className="font-sans font-medium text-slate-500">
                        · {k.status} · {k.paymentStatus}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {k.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono font-bold tabular-nums">
                      {formatCurrency(k.totalAmount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setReceiptState({ kot: k, mode: 'invoice' })}
                      className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-50"
                      title="Print GST Invoice"
                    >
                      <Printer className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setRazorpayTarget({
                          kot: k,
                          amount: k.totalAmount,
                          label: `${k.kotNumber} · Table ${k.tableNumber}`,
                        })
                      }
                      className="px-2 py-1 rounded bg-blue-600 text-white text-[11px] font-medium hover:bg-blue-700"
                    >
                      Pay
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDismissKotByNumber(k.kotNumber, true)}
                      className="px-2 py-1 rounded bg-emerald-600 text-white text-[11px] font-medium hover:bg-emerald-700"
                      title="Settle Cash & Remove from KDS"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* New KOT Cart Lines */}
          <div className="p-4 space-y-2.5 max-h-[300px] overflow-y-auto">
            {cart.length === 0 ? (
              <div className="py-8 text-center">
                <Receipt className="w-7 h-7 text-slate-300 mx-auto" />
                <p className="mt-2 text-xs text-slate-500">
                  No new items in cart. Switch to <strong>Quick Menu</strong> to add dishes.
                </p>
                <button
                  type="button"
                  onClick={() => setLeftTab('menu')}
                  className="mt-3 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-blue-600 hover:bg-blue-50"
                >
                  Browse Menu
                </button>
              </div>
            ) : (
              cart.map((line) => (
                <div
                  key={line.key}
                  className="border-b border-slate-100 pb-2.5 last:border-b-0 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {line.menuItem.name}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {formatCurrency(line.menuItem.price)} each
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateCartQty(line.key, -1)}
                        className="w-6 h-6 rounded border border-slate-200 flex items-center justify-center hover:bg-slate-100"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-5 text-center text-xs font-mono font-bold tabular-nums">
                        {line.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(line.key, 1)}
                        className="w-6 h-6 rounded border border-slate-200 flex items-center justify-center hover:bg-slate-100"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <span className="w-16 text-right text-xs font-mono font-bold tabular-nums">
                        {formatCurrency(line.menuItem.price * line.quantity)}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(line.key, -line.quantity)}
                        className="p-1 text-slate-400 hover:text-red-600"
                        aria-label="Remove item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {(() => {
                      const pref = getDishPreferenceConfig(line.menuItem);
                      if (pref.options.length === 0) return null;
                      return (
                        <>
                          {pref.kind === 'spice' ? (
                            <Flame className="w-3 h-3 text-red-500 shrink-0" />
                          ) : (
                            <span className="text-[10px] font-semibold text-amber-700 shrink-0">
                              {pref.label}:
                            </span>
                          )}
                          <select
                            value={line.spiceLevel}
                            onChange={(e) => updateCartSpice(line.key, e.target.value as SpiceLevel)}
                            className="rounded border border-slate-200 px-1.5 py-0.5 text-[11px] bg-white text-slate-700"
                          >
                            {pref.options.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </>
                      );
                    })()}
                    <input
                      type="text"
                      value={line.notes}
                      onChange={(e) => updateCartNote(line.key, e.target.value)}
                      placeholder="Kitchen note (less oil, no onion...)"
                      className="flex-1 rounded border border-slate-200 px-2 py-0.5 text-[11px] focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Discount, Split Bill & Totals */}
          <div className="p-4 border-t border-slate-200 bg-slate-50/70 space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Guest name (optional)"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
              />
              <input
                type="text"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="Mobile (optional)"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="flex items-center justify-between bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
                <span className="text-slate-500">Discount %</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={discountPercent}
                  onChange={(e) => setDiscountPercent(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                  className="w-12 text-right font-mono font-semibold focus:outline-none"
                />
              </label>
              <label className="flex items-center justify-between bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
                <span className="text-slate-500 inline-flex items-center gap-1">
                  <Split className="w-3 h-3" /> Split
                </span>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={splitCount}
                  onChange={(e) => setSplitCount(Math.max(1, Math.min(12, Number(e.target.value) || 1)))}
                  className="w-10 text-right font-mono font-semibold focus:outline-none"
                />
              </label>
            </div>

            <div className="space-y-1 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatCurrency(cartTotals.subtotal)}</span>
              </div>
              {cartTotals.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount ({cartTotals.discountPercent}%)</span>
                  <span className="font-mono tabular-nums">-{formatCurrency(cartTotals.discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>CGST + SGST ({branch.gstRatePercent}%)</span>
                <span className="font-mono tabular-nums">
                  {formatCurrency(cartTotals.cgstAmount + cartTotals.sgstAmount)}
                </span>
              </div>
              <div className="flex justify-between text-base font-display font-extrabold text-slate-900 pt-1.5 border-t border-slate-200">
                <span>Total Payable</span>
                <span className="font-mono tabular-nums">{formatCurrency(cartTotals.totalAmount)}</span>
              </div>
              {splitCount > 1 && cartTotals.totalAmount > 0 && (
                <div className="text-right text-[11px] font-medium text-blue-700 font-mono tabular-nums">
                  {formatCurrency(cartTotals.totalAmount / splitCount)} / person ({splitCount} ways)
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy || cart.length === 0}
                onClick={() => handleFireOrder('Pending', 'Unpaid', 'kot')}
                className="py-2.5 px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-40 transition-colors"
              >
                Fire KOT to Kitchen
              </button>
              <button
                type="button"
                disabled={busy || cart.length === 0}
                onClick={() => handleFireOrder('Cash', 'Paid', 'invoice')}
                className="py-2.5 px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-40 transition-colors"
              >
                Cash Bill &amp; Print
              </button>
            </div>
            <button
              type="button"
              disabled={busy || cart.length === 0}
              onClick={() =>
                setRazorpayTarget({
                  amount: cartTotals.totalAmount,
                  label: orderType === 'Dine-in' && selectedTable ? `Table ${selectedTable.number}` : 'Takeaway Bill',
                })
              }
              className="w-full py-2.5 px-3 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-40 transition-colors"
            >
              Collect via Razorpay / UPI
            </button>
          </div>
        </div>
      </div>

      {/* Reservation Modal */}
      {reserveModalTable && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveReservation}
            className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-5 space-y-3.5 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-display font-bold text-slate-900">
                Reserve Table {reserveModalTable.number}
              </h3>
              <button
                type="button"
                onClick={() => setReserveModalTable(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Guest Name</label>
              <input
                type="text"
                required
                value={resName}
                onChange={(e) => setResName(e.target.value)}
                placeholder="e.g., Verma Family"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Time</label>
                <input
                  type="text"
                  required
                  value={resTime}
                  onChange={(e) => setResTime(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Guests</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={resGuests}
                  onChange={(e) => setResGuests(Number(e.target.value) || 2)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Phone (optional)</label>
              <input
                type="text"
                value={resPhone}
                onChange={(e) => setResPhone(e.target.value)}
                placeholder="+91 98..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReserveModalTable(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
              >
                Confirm Reservation
              </button>
            </div>
          </form>
        </div>
      )}

      {receiptState && (
        <ReceiptModal
          branch={branch}
          kot={receiptState.kot}
          mode={receiptState.mode}
          splitCount={splitCount}
          onClose={() => setReceiptState(null)}
        />
      )}

      {razorpayTarget && (
        <RazorpayModal
          amountInr={razorpayTarget.amount}
          receiptLabel={razorpayTarget.label}
          customerLabel={customerName || undefined}
          onClose={() => setRazorpayTarget(null)}
          onSuccess={async (info) => {
            const target = razorpayTarget;
            setRazorpayTarget(null);
            if (target.kot) {
              await handleDismissKotByNumber(target.kot.kotNumber, true);
              setReceiptState({
                kot: { ...target.kot, paymentMode: info.methodLabel as PaymentMode, paymentStatus: 'Paid', razorpayPaymentId: info.paymentId },
                mode: 'invoice',
              });
            } else {
              await handleFireOrder(info.methodLabel as PaymentMode, 'Paid', 'invoice', info);
            }
          }}
        />
      )}
    </div>
  );
};
