import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Check,
  Copy,
  Droplets,
  Flame,
  Gamepad2,
  Lock,
  MapPin,
  Minus,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Utensils,
  Wifi,
  X,
} from 'lucide-react';
import type {
  BranchConfig,
  KOTOrder,
  MenuItem,
  SpiceLevel,
  TicTacToeRoom,
} from '../types';
import { getDishPreferenceBadge, getDishPreferenceConfig, shouldShowPreferenceTag } from '../utils/dishPreferences';
import { computeBillTotals, formatCurrency, haversineDistanceMeters, isSafeHttpUrl } from '../utils/geo';
import { AIAssistantDrawer } from './AIAssistantDrawer';
import { BranchAddress, BrandLogo } from './BrandMark';
import { RazorpayModal } from './RazorpayModal';
import { WhatsAppButton } from './WhatsAppButton';

interface TableQRPortalProps {
  tableNumber: string;
  branch: BranchConfig;
  menuItems: MenuItem[];
  kots: KOTOrder[];
  gameRoom: TicTacToeRoom;
  onNavigate: (path: string) => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

const SPICE_LEVELS: SpiceLevel[] = ['Mild', 'Medium', 'Spicy', 'Extra Spicy'];

const TRIVIA_QUESTIONS = [
  {
    q: 'Which aromatic spice gives Hyderabadi Dum Biryani its signature golden hue?',
    options: ['Turmeric only', 'Saffron (Kesar)', 'Star Anise', 'Fennel'],
    answer: 1,
  },
  {
    q: 'What does "Tandoor" traditionally refer to in North Indian cooking?',
    options: ['Brass frying pan', 'Cylindrical clay oven', 'Copper steamer', 'Cast iron skillet'],
    answer: 1,
  },
  {
    q: 'Which dried herb finishes authentic Butter Chicken (Murgh Makhani)?',
    options: ['Oregano', 'Kasuri Methi (Fenugreek)', 'Basil', 'Rosemary'],
    answer: 1,
  },
  {
    q: 'Dal Makhani is traditionally slow-simmered using which lentil?',
    options: ['Yellow Moong', 'Masoor Dal', 'Whole Black Urad Dal', 'Chana Dal'],
    answer: 2,
  },
];

interface DraftItem {
  key: string;
  item: MenuItem;
  qty: number;
  spice: SpiceLevel;
  note: string;
}

export const TableQRPortal: React.FC<TableQRPortalProps> = ({
  tableNumber,
  branch,
  menuItems,
  kots,
  gameRoom,
  onNavigate,
  onToast,
}) => {
  const [tab, setTab] = useState<'menu' | 'bill' | 'games'>('menu');
  const [category, setCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [dietFilter, setDietFilter] = useState<'all' | 'veg' | 'nonveg'>('all');
  const [spiceFilter, setSpiceFilter] = useState<'All' | SpiceLevel>('All');
  const [sortBy, setSortBy] = useState<'default' | 'under250' | 'price_asc' | 'price_desc' | 'fast'>('default');
  const [cart, setCart] = useState<DraftItem[]>([]);
  const [showCartSheet, setShowCartSheet] = useState(false);
  const [showWifiModal, setShowWifiModal] = useState(false);
  const [copiedWifi, setCopiedWifi] = useState(false);
  const [showRazorpay, setShowRazorpay] = useState(false);
  const [busy, setBusy] = useState(false);

  // Geofence state
  const [geoState, setGeoState] = useState<'checking' | 'verified' | 'outside' | 'unavailable'>('checking');
  const [geoCoords, setGeoCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [distanceMeters, setDistanceMeters] = useState<number | null>(null);
  const [wifiVerified, setWifiVerified] = useState(false);
  const [wifiInput, setWifiInput] = useState('');
  const [previewCheckedIn, setPreviewCheckedIn] = useState(false);

  // Mini-game state
  const [gameMode, setGameMode] = useState<'multiplayer' | 'trivia'>('multiplayer');
  const [triviaIdx, setTriviaIdx] = useState(0);
  const [triviaScore, setTriviaScore] = useState(0);
  const [triviaPick, setTriviaPick] = useState<number | null>(null);

  const checkGeofence = () => {
    setGeoState('checking');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoState('unavailable');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setGeoCoords({ lat, lng });
        const dist = haversineDistanceMeters(lat, lng, branch.geofenceLat, branch.geofenceLng);
        setDistanceMeters(dist);
        setGeoState(dist <= branch.geofenceRadiusMeters ? 'verified' : 'outside');
      },
      () => {
        setGeoState('unavailable');
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  };

  useEffect(() => {
    checkGeofence();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branch.geofenceLat, branch.geofenceLng, branch.geofenceRadiusMeters]);

  const canPlaceOrder = geoState === 'verified' || wifiVerified || (previewCheckedIn && branch.allowRemoteQrPreview);

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(menuItems.map((m) => m.category)))],
    [menuItems]
  );

  const filteredMenu = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = menuItems.filter((m) => {
      if (category !== 'All' && m.category !== category) return false;
      if (dietFilter === 'veg' && !m.isVeg) return false;
      if (dietFilter === 'nonveg' && m.isVeg) return false;
      if (spiceFilter !== 'All' && m.defaultSpice !== spiceFilter) return false;
      if (sortBy === 'under250' && m.price > 250) return false;
      if (
        q &&
        !m.name.toLowerCase().includes(q) &&
        !m.description.toLowerCase().includes(q) &&
        !m.ingredients.some((ing) => ing.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
    if (sortBy === 'price_asc') return [...list].sort((a, b) => a.price - b.price);
    if (sortBy === 'price_desc') return [...list].sort((a, b) => b.price - a.price);
    if (sortBy === 'fast') return [...list].sort((a, b) => a.prepTimeMins - b.prepTimeMins);
    return list;
  }, [menuItems, category, dietFilter, spiceFilter, sortBy, search]);

  const tableKots = useMemo(
    () =>
      kots.filter(
        (k) =>
          k.tableNumber?.toUpperCase() === tableNumber.toUpperCase() &&
          k.status !== 'Settled' &&
          k.status !== 'Cancelled'
      ),
    [kots, tableNumber]
  );

  const unpaidTotal = tableKots
    .filter((k) => k.paymentStatus === 'Unpaid')
    .reduce((s, k) => s + k.totalAmount, 0);

  const cartCount = cart.reduce((s, c) => s + c.qty, 0);
  const cartSubtotal = cart.reduce((s, c) => s + c.item.price * c.qty, 0);
  const cartTotals = computeBillTotals(cartSubtotal, cartSubtotal >= 699 ? 10 : 0, branch.gstRatePercent);

  const addItem = (item: MenuItem) => {
    if (!item.available) return;
    const pref = getDishPreferenceConfig(item);
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.item.id === item.id && c.spice === pref.defaultValue && !c.note);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], qty: copy[idx].qty + 1 };
        return copy;
      }
      return [
        ...prev,
        { key: `${item.id}_${Date.now()}`, item, qty: 1, spice: pref.defaultValue, note: '' },
      ];
    });
  };

  const triggerAlert = async (type: 'call_waiter' | 'request_water' | 'request_bill') => {
    try {
      const res = await fetch('/api/public/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ branchId: branch.id, tableNumber, type }),
      });
      if (!res.ok) throw new Error('Could not send request');
      onToast(
        type === 'call_waiter'
          ? 'Waiter notified! Someone will be at your table shortly.'
          : type === 'request_water'
            ? 'Water request sent to your table captain.'
            : 'Cash bill request sent to cashier & captain.',
        'success'
      );
    } catch {
      onToast('Network error sending alert.', 'error');
    }
  };

  const placeQrOrder = async () => {
    if (cart.length === 0) return;
    setBusy(true);
    try {
      const res = await fetch('/api/public/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          branchId: branch.id,
          tableNumber,
          orderType: 'Dine-in',
          source: 'Table QR',
          items: cart.map((c) => ({
            menuItemId: c.item.id,
            quantity: c.qty,
            spiceLevel: c.spice,
            notes: c.note.trim() || undefined,
          })),
          discountPercent: cartSubtotal >= 699 ? 10 : 0,
          geoLat: geoCoords?.lat,
          geoLng: geoCoords?.lng,
          wifiVerified,
          previewCheckIn: previewCheckedIn,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not place order.');
      setCart([]);
      setShowCartSheet(false);
      setTab('bill');
      onToast(`Order ${data.kot.kotNumber} sent straight to the kitchen!`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Order blocked.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleBoardMove = async (index: number) => {
    await fetch('/api/public/game/move', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomId: 'lobby_main', tableNumber, index }),
    });
  };

  const handleBoardReset = async () => {
    await fetch('/api/public/game/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomId: 'lobby_main', tableNumber }),
    });
  };

  const handleVerifyWifi = (e: React.FormEvent) => {
    e.preventDefault();
    const entered = wifiInput.trim();
    if (!entered) {
      onToast('Pehle restaurant Wi-Fi password dalein.', 'error');
      return;
    }
    if (entered === branch.wifiPassword) {
      setWifiVerified(true);
      onToast('Restaurant Wi-Fi verified! Table ordering unlocked.', 'success');
    } else {
      onToast('Galat Wi-Fi password. Apne waiter ya table tent se sahi code check karein.', 'error');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      {/* Compact Sticky Header (strictly under 15% mobile height) */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 py-2.5">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 shrink-0"
              title="Back to Staff Login / Home"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <BrandLogo logoUrl={branch.logoUrl} size="xs" />
            <div className="min-w-0">
              <div className="text-sm font-display font-bold text-slate-900 truncate">
                {branch.name}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-mono font-bold text-slate-800 whitespace-nowrap">
              Table {tableNumber}
            </span>
            {cartCount > 0 && (
              <button
                type="button"
                onClick={() => setShowCartSheet(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                {cartCount} · {formatCurrency(cartTotals.totalAmount)}
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 pt-4 space-y-4">
        {/* Branch Identity + Prominent GOPIGANJ Address + Offer */}
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-slate-500">
                Dynamic Table Portal · Table <strong className="font-mono text-slate-900">{tableNumber}</strong>
              </div>
              <BranchAddress branch={branch} size="sm" className="mt-1" />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => triggerAlert('call_waiter')}
                className="min-h-[40px] px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5"
              >
                <Bell className="w-3.5 h-3.5 text-red-600" />
                Call Waiter
              </button>
              <button
                type="button"
                onClick={() => triggerAlert('request_water')}
                className="min-h-[40px] px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5"
              >
                <Droplets className="w-3.5 h-3.5 text-blue-600" />
                Water
              </button>
              <button
                type="button"
                onClick={() => setShowWifiModal(true)}
                className="min-h-[40px] px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5"
              >
                <Wifi className="w-3.5 h-3.5 text-emerald-600" />
                Wi-Fi
              </button>
            </div>
          </div>

          {branch.activeOffer && (
            <div className="mt-3 pt-2.5 border-t border-slate-100 text-xs font-medium text-blue-700">
              {branch.activeOffer}
            </div>
          )}
        </div>

        {/* GPS Geofencing Perimeter Gate */}
        <div
          className={`rounded-xl border p-3.5 text-xs ${
            canPlaceOrder
              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {canPlaceOrder ? (
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <Lock className="w-4 h-4 text-amber-700 shrink-0" />
              )}
              <span>
                {geoState === 'verified'
                  ? `Inside Spicy Bite GOPIGANJ perimeter (${distanceMeters}m away) — Ordering unlocked.`
                  : wifiVerified
                    ? 'Verified via restaurant Wi-Fi — Ordering unlocked.'
                    : previewCheckedIn
                      ? 'Preview in-premises check-in active — Ordering unlocked for testing.'
                      : geoState === 'outside'
                        ? `Ordering locked: You appear ${distanceMeters?.toLocaleString()}m away from GOPIGANJ (limit ${branch.geofenceRadiusMeters}m).`
                        : geoState === 'checking'
                          ? 'Checking Gopiganj GPS perimeter...'
                          : 'Enable location to verify you are seated inside Spicy Bite, GOPIGANJ.'}
              </span>
            </div>

            {!canPlaceOrder && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={checkGeofence}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-amber-300 text-amber-900 font-medium hover:bg-amber-100"
                >
                  <MapPin className="w-3 h-3" /> Retry GPS
                </button>
                {branch.allowRemoteQrPreview && (
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewCheckedIn(true);
                      onToast('In-premises preview check-in enabled.', 'success');
                    }}
                    className="px-2.5 py-1 rounded-md bg-slate-900 text-white font-medium hover:bg-slate-800"
                  >
                    Simulate In-Premises
                  </button>
                )}
              </div>
            )}
          </div>

          {!canPlaceOrder && (
            <form onSubmit={handleVerifyWifi} className="mt-2.5 flex items-center gap-2 max-w-sm">
              <input
                type="password"
                value={wifiInput}
                onChange={(e) => setWifiInput(e.target.value)}
                placeholder="Or enter restaurant Wi-Fi password"
                className="flex-1 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-xs text-slate-900 focus:outline-none"
              />
              <button
                type="submit"
                className="px-2.5 py-1 rounded-md bg-amber-700 text-white font-medium hover:bg-amber-800"
              >
                Unlock
              </button>
            </form>
          )}
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-200/70 rounded-xl">
          {[
            { id: 'menu' as const, label: 'Digital Menu', icon: Utensils },
            { id: 'bill' as const, label: `My Bill (${tableKots.length})`, icon: Receipt },
            { id: 'games' as const, label: 'Table Games', icon: Gamepad2 },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`min-h-[42px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                tab === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        {/* TAB 1: DIGITAL MENU */}
        {tab === 'menu' && (
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search biryani, paneer, ingredients..."
                  className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2.5 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>
              <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shrink-0">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'veg', label: 'Veg' },
                    { id: 'nonveg', label: 'Non-Veg' },
                  ] as const
                ).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setDietFilter(d.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      dietFilter === d.id
                        ? d.id === 'veg'
                          ? 'bg-emerald-600 text-white'
                          : d.id === 'nonveg'
                            ? 'bg-red-600 text-white'
                            : 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={spiceFilter}
                onChange={(e) => setSpiceFilter(e.target.value as 'All' | SpiceLevel)}
                aria-label="Filter by spice level"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-slate-900 focus:outline-none"
              >
                <option value="All">Spice: All</option>
                <option value="Mild">Mild</option>
                <option value="Medium">Medium</option>
                <option value="Spicy">Spicy</option>
                <option value="Extra Spicy">Extra Spicy</option>
              </select>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                aria-label="Sort menu"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-slate-900 focus:outline-none"
              >
                <option value="default">Sort: Featured</option>
                <option value="under250">Budget: Under ₹250</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="fast">Fastest Prep</option>
              </select>
              {(dietFilter !== 'all' || spiceFilter !== 'All' || sortBy !== 'default' || category !== 'All' || search.trim()) && (
                <button
                  type="button"
                  onClick={() => {
                    setDietFilter('all');
                    setSpiceFilter('All');
                    setSortBy('default');
                    setCategory('All');
                    setSearch('');
                  }}
                  className="text-xs font-medium text-slate-500 hover:text-slate-900 underline underline-offset-2 px-1"
                >
                  Clear filters
                </button>
              )}
              <span className="ml-auto text-[11px] font-mono text-slate-500 tabular-nums">
                {filteredMenu.length} dishes
              </span>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {categories.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategory(c)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    category === c
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-600'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredMenu.map((item) => {
                const count = cart
                  .filter((c) => c.item.id === item.id)
                  .reduce((s, c) => s + c.qty, 0);
                return (
                  <div
                    key={item.id}
                    className={`bg-white border border-slate-200 rounded-xl p-3.5 flex gap-3 ${
                      !item.available ? 'opacity-55' : ''
                    }`}
                  >
                    {item.imageUrl && isSafeHttpUrl(item.imageUrl) && (
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        referrerPolicy="no-referrer"
                        className="w-24 h-24 rounded-lg object-cover shrink-0 bg-slate-100"
                      />
                    )}
                    <div className="flex-1 min-w-0 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                          <span
                            className={`w-2.5 h-2.5 rounded-sm border flex items-center justify-center ${
                              item.isVeg ? 'border-emerald-600' : 'border-red-600'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                item.isVeg ? 'bg-emerald-600' : 'bg-red-600'
                              }`}
                            />
                          </span>
                          <span>{item.isVeg ? 'Veg' : 'Non-Veg'}</span>
                          {getDishPreferenceBadge(item) && (
                            <>
                              <span>·</span>
                              <span>{getDishPreferenceBadge(item)}</span>
                            </>
                          )}
                          <span>·</span>
                          <span>{item.prepTimeMins}m</span>
                        </div>
                        <h3 className="mt-1 text-sm font-display font-bold text-slate-900">
                          {item.name}
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500 line-clamp-2">
                          {item.description}
                        </p>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <span className="text-sm font-mono font-bold tabular-nums text-slate-900">
                          {formatCurrency(item.price)}
                        </span>
                        <button
                          type="button"
                          disabled={!item.available}
                          onClick={() => addItem(item)}
                          className="min-h-[36px] px-3.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:bg-slate-300"
                        >
                          {!item.available ? 'Sold Out' : count > 0 ? `Add (${count})` : '+ Add'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2: LIVE TABLE BILL & RAZORPAY PAYMENT */}
        {tab === 'bill' && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-display font-bold text-slate-900">
                  Live Table {tableNumber} Bill
                </h3>
                <p className="text-xs text-slate-500">
                  Synced directly with Kitchen &amp; Billing POS
                </p>
              </div>
              <span className="text-lg font-mono font-extrabold tabular-nums text-slate-900">
                {formatCurrency(unpaidTotal)}
              </span>
            </div>

            {tableKots.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                No active orders for Table {tableNumber} yet. Add dishes from the Digital Menu!
              </div>
            ) : (
              <div className="space-y-3">
                {tableKots.map((k) => (
                  <div key={k.id} className="border border-slate-200 rounded-lg p-3.5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-bold text-slate-900">{k.kotNumber}</span>
                      <span className="font-semibold text-blue-700">
                        {k.status} · {k.paymentStatus}
                      </span>
                    </div>
                    <div className="divide-y divide-slate-100 text-xs">
                      {k.items.map((i) => (
                        <div key={i.id} className="py-1.5 flex justify-between gap-2">
                          <div>
                            <span className="font-mono font-semibold mr-1">{i.quantity}x</span>
                            <span className="text-slate-800">{i.name}</span>
                            {shouldShowPreferenceTag(i.spiceLevel) && (
                              <span className="text-slate-400 ml-1.5">({i.spiceLevel})</span>
                            )}
                          </div>
                          <span className="font-mono tabular-nums text-slate-700">
                            {formatCurrency(i.price * i.quantity)}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="pt-2 border-t border-slate-100 flex justify-between text-xs text-slate-600">
                      <span>Incl. CGST + SGST ({branch.gstRatePercent}%)</span>
                      <span className="font-mono font-bold text-slate-900">
                        {formatCurrency(k.totalAmount)}
                      </span>
                    </div>
                  </div>
                ))}

                {unpaidTotal > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowRazorpay(true)}
                      className="min-h-[46px] rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700"
                    >
                      Pay {formatCurrency(unpaidTotal)} via Razorpay
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerAlert('request_bill')}
                      className="min-h-[46px] rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50"
                    >
                      Request Cash Settlement
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: TABLE ENTERTAINMENT MINI-GAMES */}
        {tab === 'games' && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-display font-bold text-slate-900">
                  Play While Your Food Cooks
                </h3>
                <p className="text-xs text-slate-500">
                  Real-time Table-vs-Table Tic-Tac-Toe synced live across restaurant tables, or Food Trivia.
                </p>
              </div>
              <div className="flex gap-1 p-1 bg-slate-100 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setGameMode('multiplayer')}
                  className={`px-3 py-1 rounded-md font-medium ${
                    gameMode === 'multiplayer' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Tic-Tac-Toe Live
                </button>
                <button
                  type="button"
                  onClick={() => setGameMode('trivia')}
                  className={`px-3 py-1 rounded-md font-medium ${
                    gameMode === 'trivia' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Spice Trivia
                </button>
              </div>
            </div>

            {gameMode === 'multiplayer' ? (
              <div className="max-w-xs mx-auto text-center space-y-3 py-2">
                <div className="text-xs text-slate-600">
                  X: <strong className="font-mono">{gameRoom.playerXTable}</strong> vs O:{' '}
                  <strong className="font-mono">{gameRoom.playerOTable || 'Open Table'}</strong>
                </div>
                <div className="text-sm font-display font-bold text-slate-900">
                  {gameRoom.winner
                    ? gameRoom.winner === 'Draw'
                      ? 'It is a Draw!'
                      : `Winner: ${gameRoom.winner}!`
                    : `Next Turn: ${gameRoom.turn}`}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {gameRoom.board.map((cell, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => handleBoardMove(i)}
                      className="aspect-square rounded-xl border border-slate-300 bg-slate-50 hover:bg-blue-50 text-3xl font-display font-extrabold text-slate-900 flex items-center justify-center transition-colors"
                    >
                      <span className={cell === 'X' ? 'text-blue-600' : 'text-red-600'}>
                        {cell}
                      </span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleBoardReset}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> New Game
                </button>
              </div>
            ) : (
              <div className="max-w-md mx-auto space-y-3 py-2">
                <div className="flex justify-between text-xs text-slate-500">
                  <span>
                    Question {triviaIdx + 1} of {TRIVIA_QUESTIONS.length}
                  </span>
                  <span className="font-mono font-bold text-slate-800">
                    Score: {triviaScore}
                  </span>
                </div>
                <h4 className="text-sm font-display font-bold text-slate-900">
                  {TRIVIA_QUESTIONS[triviaIdx].q}
                </h4>
                <div className="space-y-2">
                  {TRIVIA_QUESTIONS[triviaIdx].options.map((opt, idx) => {
                    const isPicked = triviaPick === idx;
                    const isRight = idx === TRIVIA_QUESTIONS[triviaIdx].answer;
                    let cls = 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800';
                    if (triviaPick !== null) {
                      if (isRight) cls = 'border-emerald-500 bg-emerald-50 text-emerald-900 font-semibold';
                      else if (isPicked) cls = 'border-red-400 bg-red-50 text-red-800';
                    }
                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={triviaPick !== null}
                        onClick={() => {
                          setTriviaPick(idx);
                          if (isRight) setTriviaScore((s) => s + 1);
                        }}
                        className={`w-full text-left px-3.5 py-2.5 rounded-lg border text-xs transition-colors ${cls}`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
                {triviaPick !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      if (triviaIdx + 1 < TRIVIA_QUESTIONS.length) {
                        setTriviaIdx((i) => i + 1);
                      } else {
                        setTriviaIdx(0);
                        setTriviaScore(0);
                      }
                      setTriviaPick(null);
                    }}
                    className="w-full py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                  >
                    {triviaIdx + 1 < TRIVIA_QUESTIONS.length ? 'Next Question' : 'Play Again'}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Cart & Spice Customization Modal */}
      {showCartSheet && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-lg bg-white rounded-t-2xl sm:rounded-2xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-display font-bold text-slate-900">
                Your Order · Table {tableNumber}
              </h3>
              <button
                type="button"
                onClick={() => setShowCartSheet(false)}
                className="p-1 text-slate-400 hover:text-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {cart.map((c, idx) => (
                <div key={c.key} className="pb-3.5 border-b border-slate-100 last:border-b-0 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{c.item.name}</div>
                      <div className="text-xs text-slate-500 font-mono">
                        {formatCurrency(c.item.price)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setCart((prev) =>
                            prev
                              .map((x, i) => (i === idx ? { ...x, qty: x.qty - 1 } : x))
                              .filter((x) => x.qty > 0)
                          )
                        }
                        className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="font-mono font-bold text-sm w-5 text-center">{c.qty}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setCart((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, qty: x.qty + 1 } : x))
                          )
                        }
                        className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  {(() => {
                    const pref = getDishPreferenceConfig(c.item);
                    if (pref.options.length === 0) return null;
                    return (
                      <div className="flex flex-wrap items-center gap-1">
                        {pref.kind === 'spice' ? (
                          <Flame className="w-3.5 h-3.5 text-red-500 mr-0.5" />
                        ) : (
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-700 mr-1">
                            {pref.label}:
                          </span>
                        )}
                        {pref.options.map((sp) => (
                          <button
                            key={sp}
                            type="button"
                            onClick={() =>
                              setCart((prev) =>
                                prev.map((x, i) => (i === idx ? { ...x, spice: sp } : x))
                              )
                            }
                            className={`px-2 py-1 rounded text-[11px] font-medium ${
                              c.spice === sp
                                ? pref.kind === 'bread'
                                  ? 'bg-amber-600 text-white'
                                  : 'bg-red-600 text-white'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {sp}
                          </button>
                        ))}
                      </div>
                    );
                  })()}
                  <input
                    type="text"
                    value={c.note}
                    onChange={(e) =>
                      setCart((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, note: e.target.value } : x))
                      )
                    }
                    placeholder="Add cooking instructions (optional)"
                    className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                  />
                </div>
              ))}
            </div>
            <div className="p-5 border-t border-slate-200 bg-slate-50 space-y-2 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono">{formatCurrency(cartTotals.subtotal)}</span>
              </div>
              {cartTotals.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700 font-medium">
                  <span>Auto Offer (SPICY10 · 10% OFF)</span>
                  <span className="font-mono">-{formatCurrency(cartTotals.discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>GST ({branch.gstRatePercent}%)</span>
                <span className="font-mono">
                  {formatCurrency(cartTotals.cgstAmount + cartTotals.sgstAmount)}
                </span>
              </div>
              <div className="flex justify-between text-base font-display font-extrabold text-slate-900 pt-2 border-t border-slate-200">
                <span>Total</span>
                <span className="font-mono">{formatCurrency(cartTotals.totalAmount)}</span>
              </div>
              <button
                type="button"
                disabled={busy || !canPlaceOrder}
                onClick={placeQrOrder}
                className="mt-2 w-full min-h-[46px] rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
              >
                {!canPlaceOrder
                  ? 'Verify Gopiganj Location to Order'
                  : busy
                    ? 'Sending to Kitchen...'
                    : 'Place Order Directly to Kitchen'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Wi-Fi Password Modal */}
      {showWifiModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-6 text-center shadow-xl">
            <Wifi className="w-9 h-9 text-blue-600 mx-auto" />
            <h3 className="mt-3 text-base font-display font-bold text-slate-900">
              Complimentary Guest Wi-Fi
            </h3>
            <p className="mt-1 text-xs text-slate-500">Spicy Bite Restaurant · GOPIGANJ</p>
            <div className="mt-4 bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2 text-left text-xs">
              <div>
                <span className="text-slate-500">Network Name (SSID)</span>
                <div className="font-mono font-bold text-slate-900 text-sm mt-0.5">
                  {branch.wifiSsid}
                </div>
              </div>
              <div>
                <span className="text-slate-500">Password</span>
                <div className="flex items-center justify-between mt-0.5">
                  <span className="font-mono font-bold text-blue-700 text-sm">
                    {branch.wifiPassword}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(branch.wifiPassword).catch(() => {});
                      setCopiedWifi(true);
                      window.setTimeout(() => setCopiedWifi(false), 1600);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white text-[11px] font-medium"
                  >
                    {copiedWifi ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    {copiedWifi ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowWifiModal(false)}
              className="mt-5 w-full py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {showRazorpay && (
        <RazorpayModal
          amountInr={unpaidTotal}
          receiptLabel={`Table ${tableNumber} Bill`}
          onClose={() => setShowRazorpay(false)}
          onSuccess={async (info) => {
            setShowRazorpay(false);
            await fetch('/api/public/table-pay', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                branchId: branch.id,
                tableNumber,
                paymentMode: info.methodLabel === 'Card' ? 'Card' : 'UPI / Razorpay',
                razorpayPaymentId: info.paymentId,
              }),
            });
            onToast(`Thank you! Payment ${info.paymentId} confirmed for Table ${tableNumber}.`, 'success');
          }}
        />
      )}

      <WhatsAppButton
        whatsapp={branch.whatsapp}
        message={`Hello Spicy Bite Restaurant (Gopiganj), I am at Table ${tableNumber}.`}
      />
      <AIAssistantDrawer
        branchId={branch.id}
        tableNumber={tableNumber}
        branchName={branch.name}
        activePage="table_qr"
        logoUrl={branch.logoUrl}
      />
    </div>
  );
};
