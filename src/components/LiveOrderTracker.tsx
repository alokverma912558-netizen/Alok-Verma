import React, { useCallback, useEffect, useState } from 'react';
import {
  Bike,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Copy,
  KeyRound,
  MapPin,
  PackageCheck,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { PublicTrackedOrder } from '../types';
import { formatCurrency } from '../utils/geo';
import { isValidKotNumber } from '../utils/validation';
import { LiveDeliveryMap } from './LiveDeliveryMap';

interface LiveOrderTrackerProps {
  initialOrderNumber?: string;
  initialPhone?: string;
  onClose: () => void;
}

const STEPS = [
  { id: 'New', label: 'Order Placed', icon: Clock },
  { id: 'Preparing', label: 'Preparing', icon: ChefHat },
  { id: 'Dispatched', label: 'On the Way', icon: Bike },
  { id: 'Settled', label: 'Delivered', icon: PackageCheck },
] as const;

function getStepIndex(status: PublicTrackedOrder['status']): number {
  if (status === 'New') return 0;
  if (status === 'Preparing' || status === 'Ready') return 1;
  if (status === 'Dispatched') return 2;
  if (status === 'Settled') return 3;
  return -1;
}

export const LiveOrderTracker: React.FC<LiveOrderTrackerProps> = ({
  initialOrderNumber = '',
  initialPhone = '',
  onClose,
}) => {
  const [orderInput, setOrderInput] = useState(initialOrderNumber);
  const [phoneInput, setPhoneInput] = useState(
    initialPhone.replace(/[^0-9]/g, '').slice(-4)
  );
  const [tracked, setTracked] = useState<PublicTrackedOrder | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<number | null>(null);
  const [otpCopied, setOtpCopied] = useState(false);
  const [regenBusy, setRegenBusy] = useState(false);
  const [otpNotice, setOtpNotice] = useState<string | null>(null);

  const handleCopyOtp = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setOtpCopied(true);
      window.setTimeout(() => setOtpCopied(false), 2000);
    } catch {
      // ignore clipboard errors in restricted frames
    }
  };

  const handleRegenerateOtp = async () => {
    if (!tracked) return;
    setRegenBusy(true);
    setOtpNotice(null);
    setError(null);
    try {
      const cleanPhone = phoneInput.replace(/[^0-9]/g, '');
      const res = await fetch(
        `/api/public/track/${encodeURIComponent(tracked.kotNumber)}/regenerate-otp`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: cleanPhone }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate new OTP.');
      setTracked((prev) =>
        prev
          ? {
              ...prev,
              deliveryOtp: data.deliveryOtp,
              deliveryOtpLocked: false,
              deliveryOtpGeneratedAt: data.deliveryOtpGeneratedAt,
            }
          : prev
      );
      setOtpNotice('Naya 6-digit Delivery OTP generate ho gaya hai!');
      window.setTimeout(() => setOtpNotice(null), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP regenerate failed.');
    } finally {
      setRegenBusy(false);
    }
  };

  const fetchOrder = useCallback(
    async (num: string, phone: string, silent = false) => {
      const cleanNum = num.trim().toUpperCase();
      if (!cleanNum || !isValidKotNumber(cleanNum)) {
        if (!silent) {
          setTracked(null);
          setError('Sahi Order / KOT number dalein (e.g. KOT-105 ya 105).');
        }
        return;
      }
      const cleanPhone = phone.replace(/[^0-9]/g, '');
      if (!silent && cleanPhone && cleanPhone.length < 4) {
        setTracked(null);
        setError('Mobile number ke kam se kam last 4 digits dalein.');
        return;
      }
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const qs = cleanPhone ? `?phone=${encodeURIComponent(cleanPhone)}` : '';
        const res = await fetch(`/api/public/track/${encodeURIComponent(cleanNum)}${qs}`);
        const data = await res.json();
        if (!res.ok) {
          if (!silent) setError(data.error || 'Could not find order.');
          return;
        }
        setTracked(data.order as PublicTrackedOrder);
        setLastRefreshed(Date.now());
        setError(null);
      } catch {
        if (!silent) setError('Network error while checking order status.');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    []
  );

  // Auto-load when opened right after placing an order
  useEffect(() => {
    if (initialOrderNumber) {
      void fetchOrder(initialOrderNumber, initialPhone);
    }
  }, [initialOrderNumber, initialPhone, fetchOrder]);

  // Live poll every 4s while order is active
  useEffect(() => {
    if (!tracked) return;
    if (tracked.status === 'Settled' || tracked.status === 'Cancelled') return;
    const timer = window.setInterval(() => {
      void fetchOrder(tracked.kotNumber, phoneInput, true);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [tracked, phoneInput, fetchOrder]);

  const activeStep = tracked ? getStepIndex(tracked.status) : 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Live Order Tracking"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <MapPin className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-display font-extrabold text-slate-900 truncate">
                Live Order Tracking
              </h3>
              <p className="text-xs text-slate-500 truncate">
                Real-time kitchen status &amp; live delivery rider location
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100"
            aria-label="Close tracker"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Lookup Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void fetchOrder(orderInput, phoneInput);
            }}
            className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3"
          >
            <input
              type="text"
              value={orderInput}
              onChange={(e) => setOrderInput(e.target.value.toUpperCase())}
              placeholder="Order # (e.g. KOT-105)"
              className="sm:col-span-5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono font-bold uppercase focus:border-blue-600 focus:outline-none"
            />
            <input
              type="text"
              inputMode="numeric"
              maxLength={10}
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder="Last 4 digits of mobile"
              className="sm:col-span-4 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono focus:border-blue-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading}
              className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold py-2 px-3 disabled:opacity-60"
            >
              <Search className="w-3.5 h-3.5" />
              {loading ? 'Checking...' : 'Track Order'}
            </button>
          </form>

          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
              {error}
            </div>
          )}

          {!tracked && !error && (
            <div className="text-center py-10 text-xs text-slate-500">
              Enter your order number (like <span className="font-mono font-bold text-slate-800">KOT-105</span>) and the last 4 digits of your mobile number to track your food live.
            </div>
          )}

          {tracked && (
            <>
              {/* Status Banner & Refresh */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 text-white rounded-xl p-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-extrabold">{tracked.kotNumber}</span>
                    <span className="px-2 py-0.5 rounded bg-blue-600 text-[10px] font-bold uppercase tracking-wide">
                      {tracked.status === 'Settled'
                        ? 'Delivered'
                        : tracked.status === 'Ready'
                          ? 'Ready for Pickup'
                          : tracked.status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-300 mt-1">
                    {tracked.status === 'New' && 'Your order has been received by Spicy Bite kitchen.'}
                    {tracked.status === 'Preparing' && 'Our chefs are freshly preparing your food.'}
                    {tracked.status === 'Ready' &&
                      (tracked.orderType === 'Online'
                        ? 'Food is packed! Waiting for delivery partner pickup.'
                        : 'Your pickup order is ready at the counter!')}
                    {tracked.status === 'Dispatched' &&
                      `${tracked.deliveryRider || 'Delivery partner'} is on the way to your location.${
                        tracked.riderEtaMins ? ` Est. ${tracked.riderEtaMins} min away.` : ''
                      }`}
                    {tracked.status === 'Settled' && 'Order delivered & completed. Enjoy your meal!'}
                    {tracked.status === 'Cancelled' && 'This order was cancelled.'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void fetchOrder(tracked.kotNumber, phoneInput)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-medium text-slate-200"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Refresh
                  </button>
                  <a
                    href={`tel:${tracked.branch.phone.replace(/\s+/g, '')}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[11px] font-semibold text-white"
                  >
                    <Phone className="w-3 h-3" />
                    Call
                  </a>
                </div>
              </div>

              {/* 4-Step Progress Timeline */}
              {tracked.status !== 'Cancelled' && (
                <div className="grid grid-cols-4 gap-2">
                  {STEPS.map((st, idx) => {
                    const Icon = st.icon;
                    const done = idx <= activeStep;
                    const current = idx === activeStep;
                    return (
                      <div
                        key={st.id}
                        className={`rounded-xl border p-2.5 text-center transition-colors ${
                          current
                            ? 'border-blue-600 bg-blue-50 text-blue-800'
                            : done
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-slate-200 bg-slate-50 text-slate-400'
                        }`}
                      >
                        <div className="flex justify-center mb-1">
                          {done && !current ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          ) : (
                            <Icon className="w-4 h-4" />
                          )}
                        </div>
                        <div className="text-[11px] font-semibold leading-tight">{st.label}</div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Unique Guest Delivery Handover OTP Card (Online Delivery Orders) */}
              {tracked.orderType === 'Online' && tracked.status !== 'Cancelled' && (
                tracked.deliveryOtpVerified || tracked.status === 'Settled' ? (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                        <ShieldCheck className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-xs font-extrabold text-emerald-900">
                          Delivery OTP Verified · Order Delivered &amp; Accepted
                        </div>
                        <p className="text-[11px] text-emerald-700 mt-0.5">
                          Handover confirmed securely with your one-time delivery code
                          {tracked.deliveryOtpVerifiedAt
                            ? ` at ${new Date(tracked.deliveryOtpVerifiedAt).toLocaleTimeString()}`
                            : ''}.
                        </p>
                      </div>
                    </div>
                  </div>
                ) : tracked.deliveryOtpLocked ? (
                  <div className="rounded-xl bg-red-50 border border-red-200 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="text-xs font-extrabold text-red-900 flex items-center gap-1.5">
                        <KeyRound className="w-4 h-4 text-red-600" />
                        Delivery OTP Locked (Too many wrong attempts)
                      </div>
                      <p className="text-[11px] text-red-700">
                        Security ke liye purana OTP lock ho gaya hai. Naya OTP banakar delivery partner ko batayein.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={regenBusy}
                      onClick={() => void handleRegenerateOtp()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-60"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${regenBusy ? 'animate-spin' : ''}`} />
                      {regenBusy ? 'Generating...' : 'Generate New OTP'}
                    </button>
                  </div>
                ) : tracked.deliveryOtp ? (
                  <div className="rounded-xl bg-amber-50 border-2 border-amber-300 p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0">
                          <KeyRound className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-xs font-extrabold text-amber-950">
                            Your Delivery Handover OTP
                          </div>
                          <div className="text-[11px] text-amber-800">
                            Har online order ke liye naya unique code
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleCopyOtp(tracked.deliveryOtp || '')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-[11px] font-semibold text-amber-950"
                        >
                          {otpCopied ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copy
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={regenBusy}
                          onClick={() => void handleRegenerateOtp()}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-[11px] font-semibold text-amber-950 disabled:opacity-60"
                          title="Generate a fresh new OTP"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${regenBusy ? 'animate-spin' : ''}`} />
                          New OTP
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-center gap-1.5 sm:gap-2 py-1">
                      {tracked.deliveryOtp.split('').map((digit, i) => (
                        <span
                          key={i}
                          className="w-10 h-12 sm:w-11 sm:h-13 rounded-lg bg-white border border-amber-300 shadow-xs flex items-center justify-center font-mono text-2xl font-extrabold text-slate-900"
                        >
                          {digit}
                        </span>
                      ))}
                    </div>

                    {otpNotice && (
                      <div className="text-center text-[11px] font-semibold text-emerald-700">
                        {otpNotice}
                      </div>
                    )}

                    <p className="text-[11px] text-amber-900 text-center">
                      Yeh OTP delivery partner ko <strong>tabhi batayein jab aapka order aapke haath me aa jaye</strong>. Rider ke page par OTP verify hone ke baad hi order delivered &amp; accepted hoga.
                    </p>
                  </div>
                ) : null
              )}

              {/* Interactive Live Google Map for Delivery Orders */}
              {tracked.orderType === 'Online' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          tracked.status === 'Dispatched'
                            ? 'bg-emerald-500 animate-pulse'
                            : 'bg-blue-500'
                        }`}
                      />
                      Live Delivery Map
                    </span>
                    {tracked.riderUpdatedAt && (
                      <span className="text-[11px] text-slate-400 font-mono">
                        GPS updated {new Date(tracked.riderUpdatedAt).toLocaleTimeString()}
                      </span>
                    )}
                  </div>
                  <LiveDeliveryMap
                    orderKey={tracked.kotNumber}
                    heightClass="h-[290px] sm:h-[340px]"
                    restaurant={{
                      lat: tracked.branch.lat,
                      lng: tracked.branch.lng,
                      label: tracked.branch.name,
                    }}
                    customer={
                      typeof tracked.deliveryLat === 'number' &&
                      typeof tracked.deliveryLng === 'number'
                        ? {
                            lat: tracked.deliveryLat,
                            lng: tracked.deliveryLng,
                            label: tracked.deliveryAddressPreview || 'Your Delivery Pin',
                            isApproximate: !tracked.deliveryPinExact,
                          }
                        : null
                    }
                    rider={
                      typeof tracked.riderLat === 'number' &&
                      typeof tracked.riderLng === 'number' &&
                      tracked.status !== 'Settled'
                        ? {
                            lat: tracked.riderLat,
                            lng: tracked.riderLng,
                            label: tracked.deliveryRider || 'Rider',
                            updatedAt: tracked.riderUpdatedAt,
                          }
                        : null
                    }
                  />
                </div>
              )}

              {/* Order Summary */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between font-semibold text-slate-900">
                  <span>Order Summary ({tracked.items.length} items)</span>
                  <span className="font-mono">{formatCurrency(tracked.totalAmount)}</span>
                </div>
                <div className="space-y-1 text-slate-700 border-t border-slate-200 pt-2">
                  {tracked.items.map((item, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-2">
                      <span>
                        <strong className="font-mono">{item.quantity}x</strong> {item.name}{' '}
                        <span className="text-slate-400">({item.spiceLevel})</span>
                      </span>
                      <span className="text-[11px] font-medium text-emerald-700">
                        {item.ready ? 'Ready' : 'In Kitchen'}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2 text-[11px] text-slate-500">
                  <span>
                    Payment: <strong className="text-slate-700">{tracked.paymentMode}</strong> ({tracked.paymentStatus})
                  </span>
                  {lastRefreshed && (
                    <span>Auto-updates every 4s · {new Date(lastRefreshed).toLocaleTimeString()}</span>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
