import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Flame,
  LocateFixed,
  MapPin,
  Minus,
  Phone,
  Plus,
  Search,
  ShoppingBag,
  X,
} from 'lucide-react';
import { BRAND_ASSETS } from '../constants/assets';
import type { BranchConfig, KOTOrder, MenuItem, SpiceLevel } from '../types';
import { getDishPreferenceBadge, getDishPreferenceConfig } from '../utils/dishPreferences';
import { computeBillTotals, formatCurrency, isSafeHttpUrl } from '../utils/geo';
import { isValidMobile, isValidPersonName } from '../utils/validation';
import { AIAssistantDrawer } from './AIAssistantDrawer';
import { BranchAddress, BrandLogo } from './BrandMark';
import { LiveOrderTracker } from './LiveOrderTracker';
import { PWAInstallButton } from './PWAControls';
import { RazorpayModal } from './RazorpayModal';
import { WhatsAppButton } from './WhatsAppButton';

interface CustomerStorefrontProps {
  branch: BranchConfig;
  menuItems: MenuItem[];
  onNavigate: (path: string) => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

const SPICE_LEVELS: SpiceLevel[] = ['Mild', 'Medium', 'Spicy', 'Extra Spicy'];

export const CustomerStorefront: React.FC<CustomerStorefrontProps> = ({
  branch,
  menuItems,
  onNavigate,
  onToast,
}) => {
  const [fulfillment, setFulfillment] = useState<'Online' | 'Takeaway'>('Online');
  const [category, setCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [dietFilter, setDietFilter] = useState<'all' | 'veg' | 'nonveg'>('all');
  const [spiceFilter, setSpiceFilter] = useState<'All' | SpiceLevel>('All');
  const [sortBy, setSortBy] = useState<'default' | 'under250' | 'price_asc' | 'price_desc' | 'fast'>('default');
  const [cart, setCart] = useState<{ item: MenuItem; qty: number; spice: SpiceLevel; note: string }[]>([]);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryCoords, setDeliveryCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locatingGps, setLocatingGps] = useState(false);
  const [payChoice, setPayChoice] = useState<'razorpay' | 'cod'>('razorpay');
  const [showRazorpay, setShowRazorpay] = useState(false);
  const [confirmedKot, setConfirmedKot] = useState<KOTOrder | null>(null);
  const [lastOrderPhone, setLastOrderPhone] = useState('');
  const [trackerOpen, setTrackerOpen] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const captureDeliveryPin = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      onToast('GPS location is unavailable on this browser.', 'error');
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setDeliveryCoords({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
        setLocatingGps(false);
        onToast('Delivery GPS pin attached for live rider tracking!', 'success');
      },
      (err) => {
        setLocatingGps(false);
        onToast(`Could not capture GPS pin: ${err.message || 'Permission denied.'}`, 'error');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const signatures = useMemo(() => menuItems.filter((m) => m.isSignature && m.imageUrl), [menuItems]);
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

  const subtotal = cart.reduce((s, c) => s + c.item.price * c.qty, 0);
  const totals = computeBillTotals(subtotal, subtotal >= 699 ? 10 : 0, branch.gstRatePercent);
  const totalQty = cart.reduce((s, c) => s + c.qty, 0);

  const addItem = (item: MenuItem) => {
    if (!item.available) return;
    const pref = getDishPreferenceConfig(item);
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.item.id === item.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], qty: copy[idx].qty + 1 };
        return copy;
      }
      return [...prev, { item, qty: 1, spice: pref.defaultValue, note: '' }];
    });
  };

  const submitOrder = async (razorpayInfo?: { orderId: string; paymentId: string; methodLabel: string }) => {
    setBusy(true);
    try {
      const res = await fetch('/api/public/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          branchId: branch.id,
          orderType: fulfillment,
          source: 'Web Storefront',
          items: cart.map((c) => ({
            menuItemId: c.item.id,
            quantity: c.qty,
            spiceLevel: c.spice,
            notes: c.note.trim() || undefined,
          })),
          discountPercent: subtotal >= 699 ? 10 : 0,
          paymentMode: razorpayInfo ? 'UPI / Razorpay' : 'COD',
          paymentStatus: razorpayInfo ? 'Paid' : 'Unpaid',
          razorpayOrderId: razorpayInfo?.orderId,
          razorpayPaymentId: razorpayInfo?.paymentId,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          deliveryAddress: fulfillment === 'Online' ? deliveryAddress.trim() : 'Self Pickup at Gopiganj Counter',
          ...(fulfillment === 'Online' && deliveryCoords
            ? { deliveryLat: deliveryCoords.lat, deliveryLng: deliveryCoords.lng }
            : {}),
          createdBy: 'Online Storefront',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not place order.');
      setConfirmedKot(data.kot as KOTOrder);
      setLastOrderPhone(customerPhone.trim());
      setCart([]);
      setCheckoutOpen(false);
      setTrackerOpen(true);
      onToast(`Order ${data.kot.kotNumber} confirmed — live tracking opened!`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Order failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCheckoutSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError(null);
    if (cart.length === 0) {
      const msg = 'Cart khali hai. Pehle menu se items add karein.';
      setCheckoutError(msg);
      onToast(msg, 'error');
      return;
    }
    if (!isValidPersonName(customerName)) {
      const msg = 'Sahi Full Name dalein (kam se kam 2 letters).';
      setCheckoutError(msg);
      onToast(msg, 'error');
      return;
    }
    if (!isValidMobile(customerPhone)) {
      const msg = 'Sahi 10-digit Mobile Number dalein (e.g. 9876543210).';
      setCheckoutError(msg);
      onToast(msg, 'error');
      return;
    }
    if (fulfillment === 'Online' && deliveryAddress.trim().length < 8) {
      const msg = 'Poora delivery address dalein (landmark / area ke saath, min 8 characters).';
      setCheckoutError(msg);
      onToast(msg, 'error');
      return;
    }
    if (payChoice === 'razorpay') {
      setShowRazorpay(true);
    } else {
      submitOrder();
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-900 pb-24">
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-6 py-3.5">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 shrink-0">
            <BrandLogo logoUrl={branch.logoUrl} size="sm" />
            <span className="text-base font-display font-bold tracking-tight text-slate-900 whitespace-nowrap">
              {branch.name}
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#signatures" className="hover:text-slate-900 whitespace-nowrap shrink-0">
              Signatures
            </a>
            <a href="#full-menu" className="hover:text-slate-900 whitespace-nowrap shrink-0">
              Full Menu
            </a>
            <button
              type="button"
              onClick={() => onNavigate('/menu?table=T1')}
              className="hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              Table QR
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              Staff Login
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTrackerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <MapPin className="w-3.5 h-3.5 text-blue-600" />
              Track Order
            </button>
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => setCheckoutOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              Cart ({totalQty})
            </button>
          </div>
        </div>
      </header>

      {/* Editorial Hero */}
      <section className="relative overflow-hidden bg-slate-950">
        <img
          src={BRAND_ASSETS.heroFeast}
          alt="Spicy Bite Restaurant North Indian feast spread"
          referrerPolicy="no-referrer"
          className="w-full h-[380px] sm:h-[440px] object-cover opacity-80"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/20" />
        <div className="absolute inset-0 max-w-6xl mx-auto px-6 flex flex-col justify-end pb-10 sm:pb-12">
          <div className="max-w-2xl">
            <h1 className="text-3xl sm:text-5xl font-display font-extrabold text-white tracking-tight [text-wrap:balance]">
              Fresh Tandoor, Rich Curries &amp; Dum Biryani in Gopiganj
            </h1>
            <BranchAddress branch={branch} size="md" tone="dark" className="mt-3" />
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <a
                href="#full-menu"
                className="px-5 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors"
              >
                Order Delivery or Pickup
              </a>
              <a
                href={`tel:${branch.phone.replace(/\s+/g, '')}`}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/15 backdrop-blur text-white border border-white/25 text-sm font-medium hover:bg-white/25 transition-colors"
              >
                <Phone className="w-4 h-4" />
                {branch.phone}
              </a>
            </div>
          </div>
        </div>
      </section>

      {confirmedKot && (
        <div className="max-w-6xl mx-auto px-6 pt-6">
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
              <div>
                <div className="text-sm font-display font-bold text-emerald-950">
                  Order Confirmed · {confirmedKot.kotNumber}
                </div>
                <div className="text-xs text-emerald-800">
                  Sent live to Spicy Bite Kitchen · Total {formatCurrency(confirmedKot.totalAmount)} ({confirmedKot.paymentMode})
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setTrackerOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
              >
                <MapPin className="w-3.5 h-3.5" />
                Track Live on Map
              </button>
              <button
                type="button"
                onClick={() => setConfirmedKot(null)}
                className="text-xs font-semibold text-emerald-800 hover:underline"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Signature Featured Collection */}
      <section id="signatures" className="max-w-6xl mx-auto px-6 py-12">
        <div className="flex items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="text-2xl font-display font-extrabold tracking-tight text-slate-900">
              House Signatures
            </h2>
            <p className="text-sm text-slate-500 mt-1">{branch.activeOffer}</p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setFulfillment('Online')}
              className={`px-3 py-1.5 rounded-md font-medium ${
                fulfillment === 'Online' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Home Delivery
            </button>
            <button
              type="button"
              onClick={() => setFulfillment('Takeaway')}
              className={`px-3 py-1.5 rounded-md font-medium ${
                fulfillment === 'Takeaway' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Self Pickup
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {signatures.map((item) => (
            <div
              key={item.id}
              className="border border-slate-200 rounded-xl overflow-hidden bg-white flex flex-col"
            >
              {item.imageUrl && isSafeHttpUrl(item.imageUrl) && (
                <img
                  src={item.imageUrl}
                  alt={item.name}
                  referrerPolicy="no-referrer"
                  className="w-full aspect-[4/3] object-cover bg-slate-100"
                />
              )}
              <div className="p-4 flex-1 flex flex-col justify-between">
                <div>
                  <div className="text-xs text-slate-500">
                    {item.isVeg ? 'Veg' : 'Non-Veg'} · {item.defaultSpice} · {item.prepTimeMins} min
                  </div>
                  <h3 className="mt-1 text-base font-display font-bold text-slate-900">
                    {item.name}
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">{item.description}</p>
                </div>
                <div className="mt-4 flex items-center justify-between">
                  <span className="text-base font-mono font-bold tabular-nums text-slate-900">
                    {formatCurrency(item.price)}
                  </span>
                  <button
                    type="button"
                    onClick={() => addItem(item)}
                    className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
                  >
                    + Add to Order
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Full Menu Section */}
      <section id="full-menu" className="max-w-6xl mx-auto px-6 py-8 border-t border-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <h2 className="text-2xl font-display font-extrabold tracking-tight text-slate-900">
            Complete Menu
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search dishes or ingredients..."
                className="rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>
            <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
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
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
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
            <select
              value={spiceFilter}
              onChange={(e) => setSpiceFilter(e.target.value as 'All' | SpiceLevel)}
              aria-label="Filter by spice level"
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 focus:border-slate-900 focus:outline-none"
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
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 focus:border-slate-900 focus:outline-none"
            >
              <option value="default">Sort: Featured</option>
              <option value="under250">Under ₹250</option>
              <option value="price_asc">Price: Low → High</option>
              <option value="price_desc">Price: High → Low</option>
              <option value="fast">Fastest Prep</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-4">
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                category === c ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {c}
            </button>
          ))}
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
              className="ml-2 text-xs font-medium text-slate-500 hover:text-slate-900 underline underline-offset-2 whitespace-nowrap shrink-0"
            >
              Clear
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredMenu.map((item) => (
            <div
              key={item.id}
              className={`border border-slate-200 rounded-xl p-4 flex items-start justify-between gap-4 ${
                !item.available ? 'opacity-50' : ''
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs text-slate-500">
                  {item.category} · {item.isVeg ? 'Veg' : 'Non-Veg'}
                  {getDishPreferenceBadge(item) ? ` · ${getDishPreferenceBadge(item)}` : ''}
                </div>
                <h3 className="mt-0.5 text-sm font-display font-bold text-slate-900">
                  {item.name}
                </h3>
                <p className="mt-1 text-xs text-slate-600">{item.description}</p>
              </div>
              <div className="text-right shrink-0">
                <div className="text-sm font-mono font-bold tabular-nums text-slate-900">
                  {formatCurrency(item.price)}
                </div>
                <button
                  type="button"
                  disabled={!item.available}
                  onClick={() => addItem(item)}
                  className="mt-2 px-3 py-1.5 rounded-lg border border-blue-600 text-blue-600 hover:bg-blue-600 hover:text-white text-xs font-semibold transition-colors disabled:opacity-40"
                >
                  {item.available ? '+ Add' : 'Sold Out'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Clean Footer */}
      <footer className="max-w-6xl mx-auto px-6 pt-10 mt-8 border-t border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
        <div className="flex items-center gap-3">
          <BrandLogo logoUrl={branch.logoUrl} size="sm" />
          <div>
            <div className="font-display font-bold text-slate-900">{branch.name}</div>
            <BranchAddress branch={branch} size="xs" />
          </div>
        </div>
        <div className="font-mono">
          Contact &amp; WhatsApp: {branch.phone} · GSTIN: {branch.gstin}
        </div>
      </footer>

      {/* Checkout Drawer */}
      {checkoutOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex justify-end">
          <div className="w-full max-w-md bg-white h-full flex flex-col shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-display font-bold text-slate-900">
                {fulfillment === 'Online' ? 'Home Delivery Checkout' : 'Self Pickup Checkout'}
              </h3>
              <button type="button" onClick={() => setCheckoutOpen(false)} className="p-1 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCheckoutSubmit} noValidate className="flex-1 flex flex-col overflow-hidden">
              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {cart.length === 0 ? (
                  <p className="text-sm text-slate-500 text-center py-10">
                    Your cart is empty. Add your favorite dishes from the menu!
                  </p>
                ) : (
                  <>
                    <div className="space-y-3">
                      {cart.map((c, idx) => (
                        <div key={c.item.id} className="pb-3 border-b border-slate-100 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900">{c.item.name}</span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setCart((p) =>
                                    p.map((x, i) => (i === idx ? { ...x, qty: x.qty - 1 } : x)).filter((x) => x.qty > 0)
                                  )
                                }
                                className="w-6 h-6 rounded border border-slate-200 flex items-center justify-center"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="font-mono text-xs font-bold w-4 text-center">{c.qty}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setCart((p) => p.map((x, i) => (i === idx ? { ...x, qty: x.qty + 1 } : x)))
                                }
                                className="w-6 h-6 rounded border border-slate-200 flex items-center justify-center"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                              <span className="font-mono text-xs font-bold w-14 text-right">
                                {formatCurrency(c.item.price * c.qty)}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            {(() => {
                              const pref = getDishPreferenceConfig(c.item);
                              if (pref.options.length === 0) return null;
                              return (
                                <>
                                  {pref.kind === 'spice' ? (
                                    <Flame className="w-3 h-3 text-red-500" />
                                  ) : (
                                    <span className="text-[10px] font-semibold text-amber-700">
                                      {pref.label}:
                                    </span>
                                  )}
                                  <select
                                    value={c.spice}
                                    onChange={(e) =>
                                      setCart((p) =>
                                        p.map((x, i) =>
                                          i === idx ? { ...x, spice: e.target.value as SpiceLevel } : x
                                        )
                                      )
                                    }
                                    className="text-[11px] border border-slate-200 rounded px-1.5 py-0.5 bg-white"
                                  >
                                    {pref.options.map((sp) => (
                                      <option key={sp} value={sp}>{sp}</option>
                                    ))}
                                  </select>
                                </>
                              );
                            })()}
                            <input
                              type="text"
                              value={c.note}
                              onChange={(e) =>
                                setCart((p) =>
                                  p.map((x, i) => (i === idx ? { ...x, note: e.target.value } : x))
                                )
                              }
                              placeholder="Note..."
                              className="flex-1 text-[11px] border border-slate-200 rounded px-2 py-0.5"
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="space-y-2.5 pt-2">
                      {checkoutError && (
                        <div
                          role="alert"
                          className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 font-medium"
                        >
                          {checkoutError}
                        </div>
                      )}
                      <input
                        type="text"
                        required
                        value={customerName}
                        onChange={(e) => {
                          setCustomerName(e.target.value);
                          setCheckoutError(null);
                        }}
                        placeholder="Full Name"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                      />
                      <input
                        type="tel"
                        required
                        value={customerPhone}
                        onChange={(e) => {
                          setCustomerPhone(e.target.value);
                          setCheckoutError(null);
                        }}
                        placeholder="10-digit Mobile Number (+91...)"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                      />
                      {fulfillment === 'Online' && (
                        <div className="space-y-1.5">
                          <textarea
                            required
                            rows={2}
                            value={deliveryAddress}
                            onChange={(e) => {
                              setDeliveryAddress(e.target.value);
                              setCheckoutError(null);
                            }}
                            placeholder="Delivery address (landmark, Gopiganj / Kathauta 221303)"
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                          />
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={captureDeliveryPin}
                              disabled={locatingGps}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 disabled:opacity-60"
                            >
                              <LocateFixed className="w-3.5 h-3.5 text-blue-600" />
                              {locatingGps
                                ? 'Capturing GPS...'
                                : deliveryCoords
                                  ? 'Update GPS Pin'
                                  : 'Pin My Current GPS Location'}
                            </button>
                            {deliveryCoords && (
                              <span className="text-[11px] font-mono text-emerald-700 font-semibold">
                                Pin locked ✓
                              </span>
                            )}
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                        <button
                          type="button"
                          onClick={() => setPayChoice('razorpay')}
                          className={`py-2.5 rounded-lg border font-semibold ${
                            payChoice === 'razorpay'
                              ? 'border-blue-600 bg-blue-50 text-blue-800'
                              : 'border-slate-200 text-slate-600'
                          }`}
                        >
                          Razorpay / UPI / Card
                        </button>
                        <button
                          type="button"
                          onClick={() => setPayChoice('cod')}
                          className={`py-2.5 rounded-lg border font-semibold ${
                            payChoice === 'cod'
                              ? 'border-blue-600 bg-blue-50 text-blue-800'
                              : 'border-slate-200 text-slate-600'
                          }`}
                        >
                          Cash on Delivery
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {cart.length > 0 && (
                <div className="p-5 border-t border-slate-200 bg-slate-50 space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal</span>
                    <span className="font-mono">{formatCurrency(totals.subtotal)}</span>
                  </div>
                  {totals.discountAmount > 0 && (
                    <div className="flex justify-between text-emerald-700 font-medium">
                      <span>SPICY10 Offer (10%)</span>
                      <span className="font-mono">-{formatCurrency(totals.discountAmount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-600">
                    <span>GST ({branch.gstRatePercent}%)</span>
                    <span className="font-mono">{formatCurrency(totals.cgstAmount + totals.sgstAmount)}</span>
                  </div>
                  <div className="flex justify-between text-base font-display font-extrabold text-slate-900 pt-2 border-t border-slate-200">
                    <span>Total Payable</span>
                    <span className="font-mono">{formatCurrency(totals.totalAmount)}</span>
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="mt-2 w-full py-3 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
                  >
                    {busy
                      ? 'Placing Order...'
                      : payChoice === 'razorpay'
                        ? `Pay ${formatCurrency(totals.totalAmount)} & Order`
                        : `Place COD Order (${formatCurrency(totals.totalAmount)})`}
                  </button>
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {showRazorpay && (
        <RazorpayModal
          amountInr={totals.totalAmount}
          receiptLabel={`${fulfillment} Web Order`}
          customerLabel={customerName}
          onClose={() => setShowRazorpay(false)}
          onSuccess={(info) => {
            setShowRazorpay(false);
            submitOrder(info);
          }}
        />
      )}

      {trackerOpen && (
        <LiveOrderTracker
          initialOrderNumber={confirmedKot?.kotNumber || ''}
          initialPhone={lastOrderPhone || customerPhone}
          onClose={() => setTrackerOpen(false)}
        />
      )}

      <WhatsAppButton whatsapp={branch.whatsapp} />
      <AIAssistantDrawer
        branchId={branch.id}
        branchName={branch.name}
        activePage="storefront"
        logoUrl={branch.logoUrl}
      />
    </div>
  );
};
