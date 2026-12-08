import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bike,
  CheckCircle2,
  KeyRound,
  LocateFixed,
  MapPin,
  Phone,
  Play,
  Plus,
  Printer,
  ShieldCheck,
  Square,
} from 'lucide-react';
import type { AuthSession, BranchConfig, KOTOrder, MenuItem, OrderSource } from '../types';
import { formatCurrency } from '../utils/geo';
import { LiveDeliveryMap } from './LiveDeliveryMap';
import { ReceiptModal } from './ReceiptModal';

interface OnlineOrdersViewProps {
  mode: 'aggregator' | 'delivery';
  branch: BranchConfig;
  kots: KOTOrder[];
  menuItems: MenuItem[];
  session: AuthSession;
  apiCall: <T = unknown>(path: string, opts?: { method?: string; body?: unknown; token?: string }) => Promise<T>;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

export const OnlineOrdersView: React.FC<OnlineOrdersViewProps> = ({
  mode,
  branch,
  kots,
  menuItems,
  session,
  apiCall,
  onToast,
}) => {
  const [sourceFilter, setSourceFilter] = useState<'All' | OrderSource>('All');
  const [receiptKot, setReceiptKot] = useState<KOTOrder | null>(null);
  const [busy, setBusy] = useState(false);

  // Per-order Delivery Handover OTP verification state (Delivery Partner never sees OTP)
  const [otpInputs, setOtpInputs] = useState<Record<string, string>>({});
  const [otpErrors, setOtpErrors] = useState<Record<string, string>>({});
  const [verifyingKotId, setVerifyingKotId] = useState<string | null>(null);

  // Delivery Live Map state
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [sharingGps, setSharingGps] = useState(false);
  const [simulatingTrip, setSimulatingTrip] = useState(false);
  const gpsWatchIdRef = useRef<number | null>(null);
  const lastGpsPostRef = useRef<number>(0);
  const simTimerRef = useRef<number | null>(null);
  const latestMetricsRef = useRef<{ distanceKm: number; durationMins: number } | null>(null);

  const orders = useMemo(() => {
    return kots.filter((k) => {
      if (mode === 'delivery') {
        return k.orderType === 'Online' && k.status !== 'Cancelled';
      }
      if (k.orderType === 'Dine-in') return false;
      if (sourceFilter !== 'All' && k.source !== sourceFilter) return false;
      return k.status !== 'Cancelled';
    });
  }, [kots, mode, sourceFilter]);

  const activeDeliveryOrder = useMemo(() => {
    if (mode !== 'delivery' || orders.length === 0) return null;
    if (selectedOrderId) {
      const found = orders.find((o) => o.id === selectedOrderId);
      if (found) return found;
    }
    return (
      orders.find((o) => o.status === 'Dispatched') ||
      orders.find((o) => o.status !== 'Settled') ||
      orders[0]
    );
  }, [mode, orders, selectedOrderId]);

  const stopGpsSharing = useCallback(() => {
    if (gpsWatchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(gpsWatchIdRef.current);
    }
    gpsWatchIdRef.current = null;
    setSharingGps(false);
  }, []);

  const stopSimulation = useCallback(() => {
    if (simTimerRef.current !== null) {
      window.clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
    setSimulatingTrip(false);
  }, []);

  useEffect(() => {
    return () => {
      stopGpsSharing();
      stopSimulation();
    };
  }, [stopGpsSharing, stopSimulation]);

  const pushRiderLocation = useCallback(
    async (kotId: string, lat: number, lng: number) => {
      try {
        await apiCall(`/api/kots/${kotId}/location`, {
          method: 'POST',
          token: session.token,
          body: {
            lat,
            lng,
            riderName: session.name,
            etaMins: latestMetricsRef.current?.durationMins,
            distanceKm: latestMetricsRef.current?.distanceKm,
          },
        });
      } catch {
        // silent retry on next tick
      }
    },
    [apiCall, session.name, session.token]
  );

  const startLiveGps = () => {
    if (!activeDeliveryOrder) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      onToast('GPS geolocation is not supported on this device.', 'error');
      return;
    }
    stopSimulation();
    setSharingGps(true);
    const targetId = activeDeliveryOrder.id;
    onToast(`Live GPS sharing started for ${activeDeliveryOrder.kotNumber}.`, 'success');
    gpsWatchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        if (now - lastGpsPostRef.current < 3000) return;
        lastGpsPostRef.current = now;
        void pushRiderLocation(targetId, pos.coords.latitude, pos.coords.longitude);
      },
      (err) => {
        onToast(`GPS error: ${err.message || 'Permission denied.'}`, 'error');
        stopGpsSharing();
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
    );
  };

  const startSimulatedTrip = () => {
    if (!activeDeliveryOrder) return;
    stopGpsSharing();
    stopSimulation();
    const targetId = activeDeliveryOrder.id;
    const startLat = activeDeliveryOrder.riderLat ?? branch.geofenceLat;
    const startLng = activeDeliveryOrder.riderLng ?? branch.geofenceLng;
    const endLat = activeDeliveryOrder.deliveryLat ?? branch.geofenceLat + 0.0055;
    const endLng = activeDeliveryOrder.deliveryLng ?? branch.geofenceLng + 0.0062;

    const totalSteps = 10;
    let step = 0;
    setSimulatingTrip(true);
    onToast(`Simulating live rider movement for ${activeDeliveryOrder.kotNumber}...`, 'success');

    void pushRiderLocation(targetId, startLat, startLng);
    simTimerRef.current = window.setInterval(() => {
      step += 1;
      const t = Math.min(1, step / totalSteps);
      const lat = startLat + (endLat - startLat) * t;
      const lng = startLng + (endLng - startLng) * t;
      void pushRiderLocation(targetId, lat, lng);
      if (step >= totalSteps) {
        stopSimulation();
        onToast(`${activeDeliveryOrder.kotNumber}: Rider arrived near customer pin!`, 'success');
      }
    }, 2200);
  };

  const updateOrder = async (kotId: string, patch: Record<string, unknown>, msg: string) => {
    setBusy(true);
    try {
      await apiCall(`/api/kots/${kotId}`, {
        method: 'PATCH',
        token: session.token,
        body: patch,
      });
      onToast(msg, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyDeliveryOtp = async (ord: KOTOrder) => {
    const code = (otpInputs[ord.id] || '').trim();
    if (!/^\d{6}$/.test(code)) {
      const msg = 'Guest se 6-digit Delivery OTP lekar sahi se dalein.';
      setOtpErrors((prev) => ({ ...prev, [ord.id]: msg }));
      onToast(msg, 'error');
      return;
    }
    setVerifyingKotId(ord.id);
    setOtpErrors((prev) => ({ ...prev, [ord.id]: '' }));
    try {
      const res = await apiCall<{ ok: boolean; message: string }>(
        `/api/kots/${ord.id}/verify-delivery-otp`,
        {
          method: 'POST',
          token: session.token,
          body: { otp: code },
        }
      );
      if (activeDeliveryOrder?.id === ord.id) {
        stopGpsSharing();
        stopSimulation();
      }
      setOtpInputs((prev) => ({ ...prev, [ord.id]: '' }));
      setOtpErrors((prev) => ({ ...prev, [ord.id]: '' }));
      onToast(res.message || `${ord.kotNumber} OTP verified & delivered!`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Galat OTP! Dubara check karein.';
      setOtpErrors((prev) => ({ ...prev, [ord.id]: msg }));
      onToast(msg, 'error');
    } finally {
      setVerifyingKotId(null);
    }
  };

  const logIncomingAggregator = async (source: 'Zomato' | 'Swiggy' | 'WhatsApp') => {
    const sampleItem = menuItems.find((m) => m.available) || menuItems[0];
    if (!sampleItem) return;
    setBusy(true);
    try {
      const res = await apiCall<{ kot: KOTOrder }>('/api/public/orders', {
        method: 'POST',
        token: session.token,
        body: {
          branchId: branch.id,
          orderType: 'Online',
          source,
          items: [{ menuItemId: sampleItem.id, quantity: 2, spiceLevel: 'Medium' }],
          paymentMode: source === 'WhatsApp' ? 'COD' : 'Online Prepaid',
          paymentStatus: source === 'WhatsApp' ? 'Unpaid' : 'Paid',
          customerName: source === 'Zomato' ? 'Rohan Verma' : source === 'Swiggy' ? 'Priya Pandey' : 'Vikas Dubey',
          customerPhone: '+91 9839445566',
          deliveryAddress: 'Station Road, near Bus Stand, Gopiganj 221303',
          createdBy: `${source} Aggregator Sync`,
        },
      });
      onToast(`Synced ${source} order ${res.kot.kotNumber} straight to KDS & POS!`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Sync failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-display font-bold text-slate-900">
            {mode === 'delivery' ? 'Delivery Partner Live Map & Dispatch' : 'Online Order Aggregator & Takeaway Sync'}
          </h2>
          <p className="text-xs text-slate-500">
            {mode === 'delivery'
              ? 'Active home delivery orders across Gopiganj & Kathauta with live Google Maps routing & GPS tracking.'
              : 'Unified queue for Zomato, Swiggy, Direct Web Storefront, and WhatsApp orders synced with KDS.'}
          </p>
        </div>

        {mode === 'aggregator' && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void logIncomingAggregator('Zomato')}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Plus className="w-3.5 h-3.5" /> Test Zomato Order
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void logIncomingAggregator('Swiggy')}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Plus className="w-3.5 h-3.5" /> Test Swiggy Order
            </button>
          </div>
        )}
      </div>

      {/* Live Interactive Google Maps Panel for Delivery Partner */}
      {mode === 'delivery' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 flex items-center gap-2">
                <Bike className="w-4 h-4 text-blue-600" />
                {activeDeliveryOrder ? (
                  <span>
                    Tracking <span className="font-mono">{activeDeliveryOrder.kotNumber}</span> ·{' '}
                    {activeDeliveryOrder.customerName || 'Guest'} ({activeDeliveryOrder.status})
                  </span>
                ) : (
                  <span>Spicy Bite Restaurant HQ · Gopiganj Map</span>
                )}
              </div>
              {activeDeliveryOrder?.deliveryAddress && (
                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                  Drop: {activeDeliveryOrder.deliveryAddress}
                </p>
              )}
            </div>

            {activeDeliveryOrder && activeDeliveryOrder.status !== 'Settled' && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={sharingGps ? stopGpsSharing : startLiveGps}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    sharingGps
                      ? 'bg-red-600 text-white hover:bg-red-700'
                      : 'bg-blue-600 text-white hover:bg-blue-700'
                  }`}
                >
                  {sharingGps ? (
                    <>
                      <Square className="w-3.5 h-3.5" />
                      Stop Live GPS
                    </>
                  ) : (
                    <>
                      <LocateFixed className="w-3.5 h-3.5" />
                      Start Live GPS
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={simulatingTrip ? stopSimulation : startSimulatedTrip}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                    simulatingTrip
                      ? 'bg-amber-50 border-amber-400 text-amber-800'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {simulatingTrip ? (
                    <>
                      <Square className="w-3.5 h-3.5" />
                      Stop Demo Move
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      Simulate Ride
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          <LiveDeliveryMap
            orderKey={activeDeliveryOrder?.id || branch.id}
            heightClass="h-[340px] sm:h-[400px]"
            showNavigationLink={Boolean(activeDeliveryOrder)}
            onRouteMetrics={(m) => {
              latestMetricsRef.current = m;
            }}
            restaurant={{
              lat: branch.geofenceLat,
              lng: branch.geofenceLng,
              label: branch.name,
            }}
            customer={
              activeDeliveryOrder
                ? {
                    lat: activeDeliveryOrder.deliveryLat ?? branch.geofenceLat + 0.0055,
                    lng: activeDeliveryOrder.deliveryLng ?? branch.geofenceLng + 0.0062,
                    label: activeDeliveryOrder.customerName || 'Customer Drop',
                    isApproximate: !activeDeliveryOrder.deliveryPinExact,
                  }
                : null
            }
            rider={
              activeDeliveryOrder &&
              typeof activeDeliveryOrder.riderLat === 'number' &&
              typeof activeDeliveryOrder.riderLng === 'number'
                ? {
                    lat: activeDeliveryOrder.riderLat,
                    lng: activeDeliveryOrder.riderLng,
                    label: activeDeliveryOrder.deliveryRider || session.name,
                    updatedAt: activeDeliveryOrder.riderUpdatedAt,
                  }
                : null
            }
          />
          <p className="text-[11px] text-slate-400">
            Location sharing starts only when you click Start Live GPS and stops immediately when you click Stop Live GPS. Guests see your live bike marker on their Order Tracking map.
          </p>
        </div>
      )}

      {mode === 'aggregator' && (
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit overflow-x-auto">
          {(['All', 'Zomato', 'Swiggy', 'Web Storefront', 'WhatsApp', 'POS'] as const).map((src) => (
            <button
              key={src}
              type="button"
              onClick={() => setSourceFilter(src)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                sourceFilter === src ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {src}
            </button>
          ))}
        </div>
      )}

      {orders.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl py-14 text-center text-sm text-slate-500">
          No orders matching this filter yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {orders.map((ord) => {
            const isSelected = mode === 'delivery' && activeDeliveryOrder?.id === ord.id;
            return (
              <div
                key={ord.id}
                onClick={mode === 'delivery' ? () => setSelectedOrderId(ord.id) : undefined}
                className={`bg-white border rounded-xl p-4 flex flex-col justify-between gap-3 transition-colors ${
                  mode === 'delivery' ? 'cursor-pointer' : ''
                } ${
                  isSelected
                    ? 'border-blue-600 ring-2 ring-blue-100'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-mono font-extrabold text-slate-900">
                          {ord.kotNumber}
                        </span>
                        {isSelected && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                            On Map
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {ord.source} · {ord.orderType} ·{' '}
                        <span className="font-semibold text-slate-800">{ord.status}</span>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-mono font-bold tabular-nums text-slate-900">
                        {formatCurrency(ord.totalAmount)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {ord.paymentMode} · {ord.paymentStatus}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-1 text-xs text-slate-700">
                    {ord.items.map((i) => (
                      <div key={i.id} className="flex justify-between gap-2">
                        <span className="truncate">
                          <strong className="font-mono">{i.quantity}x</strong> {i.name} ({i.spiceLevel})
                        </span>
                        <span className="font-mono tabular-nums text-slate-500 shrink-0">
                          {formatCurrency(i.price * i.quantity)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {(ord.customerName || ord.deliveryAddress) && (
                    <div className="mt-3 pt-2.5 border-t border-slate-100 text-xs text-slate-600 space-y-1">
                      {ord.customerName && (
                        <div className="font-semibold text-slate-800">{ord.customerName}</div>
                      )}
                      {ord.customerPhone && (
                        <div className="flex items-center gap-1.5 font-mono text-[11px]">
                          <Phone className="w-3 h-3 text-slate-400" />
                          <a
                            href={`tel:${ord.customerPhone.replace(/\s+/g, '')}`}
                            onClick={(e) => e.stopPropagation()}
                            className="hover:text-blue-600 underline-offset-2 hover:underline"
                          >
                            {ord.customerPhone}
                          </a>
                        </div>
                      )}
                      {ord.deliveryAddress && (
                        <div className="flex items-start gap-1.5 text-[11px]">
                          <MapPin className="w-3 h-3 text-slate-400 mt-0.5 shrink-0" />
                          <span>{ord.deliveryAddress}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div
                  className="pt-2.5 border-t border-slate-100 space-y-2.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  {ord.status === 'Dispatched' && ord.orderType === 'Online' && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleVerifyDeliveryOtp(ord);
                      }}
                      noValidate
                      className="rounded-lg bg-amber-50 border border-amber-200 p-2.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-bold text-amber-950 inline-flex items-center gap-1">
                          <KeyRound className="w-3.5 h-3.5 text-amber-700" />
                          Guest Delivery OTP Required
                        </span>
                        <span className="text-amber-700 font-medium">6 digits</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={otpInputs[ord.id] || ''}
                          onChange={(e) => {
                            const val = e.target.value.replace(/\D/g, '').slice(0, 6);
                            setOtpInputs((prev) => ({ ...prev, [ord.id]: val }));
                            if (otpErrors[ord.id]) {
                              setOtpErrors((prev) => ({ ...prev, [ord.id]: '' }));
                            }
                          }}
                          placeholder="Enter 6-digit OTP"
                          aria-label={`Delivery OTP for ${ord.kotNumber}`}
                          aria-invalid={Boolean(otpErrors[ord.id])}
                          className={`flex-1 min-w-0 rounded-lg border bg-white px-2.5 py-2 text-center font-mono text-sm font-bold tracking-[0.25em] focus:outline-none ${
                            otpErrors[ord.id]
                              ? 'border-red-400 bg-red-50/40 focus:border-red-500'
                              : 'border-amber-300 focus:border-emerald-600'
                          }`}
                        />
                        <button
                          type="submit"
                          disabled={verifyingKotId === ord.id}
                          className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-60"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {verifyingKotId === ord.id ? 'Checking...' : 'Verify & Deliver'}
                        </button>
                      </div>
                      {ord.deliveryOtpLocked && !otpErrors[ord.id] && (
                        <div className="text-[11px] text-red-700 font-medium">
                          OTP locked (5 wrong tries). Guest se tracking page par &ldquo;Generate New OTP&rdquo; dabane ko kahein.
                        </div>
                      )}
                      {otpErrors[ord.id] && (
                        <div role="alert" className="text-[11px] text-red-700 font-medium">
                          {otpErrors[ord.id]}
                        </div>
                      )}
                    </form>
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setReceiptKot(ord)}
                      className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                      title="Print GST Invoice"
                    >
                      <Printer className="w-3.5 h-3.5" />
                    </button>
                    {ord.status === 'New' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void updateOrder(ord.id, { status: 'Preparing' }, `${ord.kotNumber} accepted & preparing.`)
                        }
                        className="flex-1 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                      >
                        Accept &amp; Prep
                      </button>
                    )}
                    {(ord.status === 'Preparing' || ord.status === 'Ready') && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void updateOrder(
                            ord.id,
                            { status: 'Dispatched', kdsVisible: false, deliveryRider: session.name },
                            `${ord.kotNumber} dispatched — guest OTP required at handover!`
                          )
                        }
                        className="flex-1 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 inline-flex items-center justify-center gap-1.5"
                      >
                        <Bike className="w-3.5 h-3.5" />
                        Dispatch Rider
                      </button>
                    )}
                    {ord.status === 'Dispatched' && ord.orderType !== 'Online' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void updateOrder(
                            ord.id,
                            { status: 'Settled', paymentStatus: 'Paid', kdsVisible: false },
                            `${ord.kotNumber} handed over & settled.`
                          )
                        }
                        className="flex-1 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 inline-flex items-center justify-center gap-1.5"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Mark Picked Up
                      </button>
                    )}
                    {ord.status === 'Dispatched' && ord.orderType === 'Online' && (
                      <span className="flex-1 text-center text-[11px] font-medium text-amber-800">
                        Out for delivery · Waiting for guest OTP
                      </span>
                    )}
                    {ord.status === 'Settled' && (
                      <span className="flex-1 text-center text-xs font-semibold text-emerald-700 inline-flex items-center justify-center gap-1">
                        {ord.deliveryOtpVerified ? (
                          <>
                            <ShieldCheck className="w-3.5 h-3.5" />
                            OTP Verified · Delivered
                          </>
                        ) : (
                          'Completed & Settled'
                        )}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {receiptKot && (
        <ReceiptModal branch={branch} kot={receiptKot} mode="invoice" onClose={() => setReceiptKot(null)} />
      )}
    </div>
  );
};
