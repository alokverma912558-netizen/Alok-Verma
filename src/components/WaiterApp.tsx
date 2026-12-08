import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Check, Clock, Droplets, Flame, Minus, Plus, Receipt, Search, Send, Utensils, Volume2, VolumeX, X } from 'lucide-react';
import type {
  AuthSession,
  BranchConfig,
  DiningTable,
  KOTOrder,
  MenuItem,
  ServiceAlert,
  SpiceLevel,
} from '../types';
import { getDishPreferenceBadge, getDishPreferenceConfig, shouldShowPreferenceTag } from '../utils/dishPreferences';
import { formatCurrency } from '../utils/geo';

interface WaiterAppProps {
  branch: BranchConfig;
  tables: DiningTable[];
  menuItems: MenuItem[];
  kots: KOTOrder[];
  alerts: ServiceAlert[];
  session: AuthSession;
  apiCall: <T = unknown>(path: string, opts?: { method?: string; body?: unknown; token?: string }) => Promise<T>;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

export const WaiterApp: React.FC<WaiterAppProps> = ({
  branch,
  tables,
  menuItems,
  kots,
  alerts,
  session,
  apiCall,
  onToast,
}) => {
  const [selectedTable, setSelectedTable] = useState<DiningTable | null>(null);
  const [kotHistoryTable, setKotHistoryTable] = useState<DiningTable | null>(null);
  const [category, setCategory] = useState('All');
  const [menuSearch, setMenuSearch] = useState('');
  const [draft, setDraft] = useState<
    { item: MenuItem; qty: number; spice: SpiceLevel; note: string }[]
  >([]);
  const [busy, setBusy] = useState(false);
  const [updatingKotId, setUpdatingKotId] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [ringingAlertIds, setRingingAlertIds] = useState<string[]>([]);
  const [mutedAlertIds, setMutedAlertIds] = useState<Record<string, boolean>>({});
  const [billedRippleIds, setBilledRippleIds] = useState<Record<string, number>>({});
  const prevTableStatusRef = useRef<Record<string, DiningTable['status']> | null>(null);
  const rippleTimersRef = useRef<Record<string, number>>({});
  const seenCallAlertIdsRef = useRef<Set<string> | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const chimeIntervalRef = useRef<number | null>(null);

  useEffect(() => {
    const prev = prevTableStatusRef.current;
    const nextMap: Record<string, DiningTable['status']> = {};
    const newlyBilled: string[] = [];

    for (const t of tables) {
      nextMap[t.id] = t.status;
      if (prev && prev[t.id] === 'Occupied' && t.status === 'Billed') {
        newlyBilled.push(t.id);
      }
    }
    prevTableStatusRef.current = nextMap;

    if (newlyBilled.length === 0) return;

    const stamp = Date.now();
    setBilledRippleIds((cur) => {
      const updated = { ...cur };
      for (const id of newlyBilled) updated[id] = stamp;
      return updated;
    });

    for (const id of newlyBilled) {
      if (rippleTimersRef.current[id]) {
        window.clearTimeout(rippleTimersRef.current[id]);
      }
      rippleTimersRef.current[id] = window.setTimeout(() => {
        setBilledRippleIds((cur) => {
          if (cur[id] !== stamp) return cur;
          const copy = { ...cur };
          delete copy[id];
          return copy;
        });
        delete rippleTimersRef.current[id];
      }, 900);
    }
  }, [tables]);

  useEffect(() => {
    const timers = rippleTimersRef.current;
    return () => {
      Object.values(timers).forEach((timerId) => window.clearTimeout(timerId));
      if (chimeIntervalRef.current) {
        window.clearInterval(chimeIntervalRef.current);
        chimeIntervalRef.current = null;
      }
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const ensureAudioContext = useCallback((): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      audioCtxRef.current = new AudioCtx();
    }
    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
    return audioCtxRef.current;
  }, []);

  const playCallWaiterChime = useCallback(() => {
    const ctx = ensureAudioContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const notes = [
        { freq: 880, start: 0, dur: 0.16, gain: 0.14 },
        { freq: 1108.73, start: 0.14, dur: 0.18, gain: 0.16 },
        { freq: 1318.51, start: 0.28, dur: 0.34, gain: 0.15 },
      ];
      for (const n of notes) {
        const osc = ctx.createOscillator();
        const amp = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(n.freq, now + n.start);
        amp.gain.setValueAtTime(0.0001, now + n.start);
        amp.gain.exponentialRampToValueAtTime(n.gain, now + n.start + 0.018);
        amp.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);
        osc.connect(amp);
        amp.connect(ctx.destination);
        osc.start(now + n.start);
        osc.stop(now + n.start + n.dur + 0.02);
      }
    } catch {
      // Ignore autoplay errors until the user interacts with the page.
    }
  }, [ensureAudioContext]);

  // Unlock AudioContext on first user interaction so incoming call alerts chime smoothly.
  useEffect(() => {
    const unlock = () => {
      ensureAudioContext();
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [ensureAudioContext]);

  const openAlerts = useMemo(() => alerts.filter((a) => !a.resolved), [alerts]);

  // Detect newly arrived 'call_waiter' alerts and prune resolved ones from ringing state.
  useEffect(() => {
    const openCallIds = openAlerts
      .filter((a) => a.type === 'call_waiter')
      .map((a) => a.id);
    const openCallSet = new Set(openCallIds);

    if (seenCallAlertIdsRef.current === null) {
      seenCallAlertIdsRef.current = new Set(openCallIds);
      return;
    }

    const newlyArrived = openCallIds.filter((id) => !seenCallAlertIdsRef.current!.has(id));
    for (const id of openCallIds) {
      seenCallAlertIdsRef.current.add(id);
    }

    setRingingAlertIds((prev) => {
      const stillOpen = prev.filter((id) => openCallSet.has(id));
      if (newlyArrived.length === 0 && stillOpen.length === prev.length) return prev;
      return Array.from(new Set([...stillOpen, ...newlyArrived]));
    });

    setMutedAlertIds((prev) => {
      const keys = Object.keys(prev);
      if (keys.every((id) => openCallSet.has(id))) return prev;
      const next: Record<string, boolean> = {};
      for (const id of keys) {
        if (openCallSet.has(id)) next[id] = true;
      }
      return next;
    });
  }, [openAlerts]);

  // Play an immediate chime and repeat every 4s while any new call_waiter alert is unacknowledged.
  useEffect(() => {
    if (chimeIntervalRef.current) {
      window.clearInterval(chimeIntervalRef.current);
      chimeIntervalRef.current = null;
    }
    if (!soundEnabled || ringingAlertIds.length === 0) return;

    playCallWaiterChime();
    chimeIntervalRef.current = window.setInterval(() => {
      playCallWaiterChime();
    }, 4000);

    return () => {
      if (chimeIntervalRef.current) {
        window.clearInterval(chimeIntervalRef.current);
        chimeIntervalRef.current = null;
      }
    };
  }, [soundEnabled, ringingAlertIds.length, playCallWaiterChime]);

  const acknowledgeCallAlert = useCallback((alertId: string) => {
    setRingingAlertIds((prev) => prev.filter((id) => id !== alertId));
    setMutedAlertIds((prev) => (prev[alertId] ? prev : { ...prev, [alertId]: true }));
  }, []);
  const activeKotsByTable = useMemo(() => {
    const map: Record<string, KOTOrder[]> = {};
    for (const k of kots) {
      if (!k.tableNumber || k.status === 'Settled' || k.status === 'Cancelled') continue;
      const key = k.tableNumber.toUpperCase();
      if (!map[key]) map[key] = [];
      map[key].push(k);
    }
    Object.values(map).forEach((list) => list.sort((a, b) => b.createdAt - a.createdAt));
    return map;
  }, [kots]);
  const historyKots = useMemo(() => {
    if (!kotHistoryTable) return [];
    return activeKotsByTable[kotHistoryTable.number.toUpperCase()] || [];
  }, [activeKotsByTable, kotHistoryTable]);
  const categories = useMemo(
    () => ['All', ...Array.from(new Set(menuItems.map((m) => m.category)))],
    [menuItems]
  );
  const filteredMenu = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    return menuItems.filter((m) => {
      if (!m.available) return false;
      if (category !== 'All' && m.category !== category) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        (m.description || '').toLowerCase().includes(q)
      );
    });
  }, [menuItems, category, menuSearch]);

  const resolveAlert = async (alertId: string) => {
    setRingingAlertIds((prev) => prev.filter((id) => id !== alertId));
    try {
      await apiCall(`/api/alerts/${alertId}/resolve`, {
        method: 'PATCH',
        token: session.token,
      });
      onToast('Alert marked resolved.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to resolve alert.', 'error');
    }
  };

  const markKotReady = async (kot: KOTOrder) => {
    if (kot.status === 'Ready' || updatingKotId === kot.id) return;
    setUpdatingKotId(kot.id);
    try {
      await apiCall(`/api/kots/${encodeURIComponent(kot.id)}`, {
        method: 'PATCH',
        token: session.token,
        body: { status: 'Ready' },
      });
      onToast(`${kot.kotNumber} marked Ready!`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to update KOT status.', 'error');
    } finally {
      setUpdatingKotId(null);
    }
  };

  const addDraft = (item: MenuItem) => {
    const pref = getDishPreferenceConfig(item);
    setDraft((prev) => {
      const idx = prev.findIndex((d) => d.item.id === item.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], qty: copy[idx].qty + 1 };
        return copy;
      }
      return [...prev, { item, qty: 1, spice: pref.defaultValue, note: '' }];
    });
  };

  const fireWaiterKot = async () => {
    if (!selectedTable || draft.length === 0) return;
    setBusy(true);
    try {
      const res = await apiCall<{ kot: KOTOrder }>('/api/public/orders', {
        method: 'POST',
        token: session.token,
        body: {
          branchId: branch.id,
          tableNumber: selectedTable.number,
          orderType: 'Dine-in',
          source: 'Waiter',
          items: draft.map((d) => ({
            menuItemId: d.item.id,
            quantity: d.qty,
            spiceLevel: d.spice,
            notes: d.note.trim() || undefined,
          })),
          createdBy: `Captain ${session.name}`,
        },
      });
      setDraft([]);
      setSelectedTable(null);
      onToast(`${res.kot.kotNumber} sent to Kitchen & POS for Table ${selectedTable.number}!`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not send order.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const draftTotal = draft.reduce((s, d) => s + d.item.price * d.qty, 0);

  return (
    <div className="space-y-5">
      {/* Live Guest & Kitchen Alerts */}
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-display font-bold text-slate-900">
              Live Alerts &amp; Ready Orders ({openAlerts.length})
            </h2>
            {ringingAlertIds.length > 0 && soundEnabled && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700">
                <Volume2 className="w-3.5 h-3.5 animate-pulse" />
                Ringing
              </span>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setSoundEnabled((prev) => {
                  const next = !prev;
                  if (next) ensureAudioContext();
                  return next;
                });
              }}
              aria-label={soundEnabled ? 'Mute call waiter alert sound' : 'Unmute call waiter alert sound'}
              title={soundEnabled ? 'Mute alert sound' : 'Unmute alert sound'}
              className={`min-h-[30px] px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                soundEnabled
                  ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  : 'bg-slate-100 border-slate-300 text-slate-500 hover:bg-slate-200/70'
              }`}
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{soundEnabled ? 'Sound On' : 'Muted'}</span>
            </button>
            <span className="text-xs text-slate-500">Captain: {session.name}</span>
          </div>
        </div>

        {openAlerts.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">
            No pending guest calls or kitchen pickups right now.
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {openAlerts.map((a) => {
              const Icon =
                a.type === 'request_water'
                  ? Droplets
                  : a.type === 'request_bill'
                    ? Receipt
                    : a.type === 'order_ready'
                      ? Utensils
                      : Bell;
              const isCallWaiter = a.type === 'call_waiter';
              const isRinging = isCallWaiter && ringingAlertIds.includes(a.id);
              const isMuted = isCallWaiter && Boolean(mutedAlertIds[a.id]);
              const tone =
                a.type === 'order_ready'
                  ? 'border-emerald-300 bg-emerald-50/70'
                  : isCallWaiter
                    ? `border-red-300 bg-red-50/80 ${isMuted ? '' : 'sb-alert-call-waiter'}`
                    : 'border-amber-300 bg-amber-50/70';

              return (
                <div
                  key={a.id}
                  onClick={isRinging ? () => acknowledgeCallAlert(a.id) : undefined}
                  onKeyDown={
                    isRinging
                      ? (e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            acknowledgeCallAlert(a.id);
                          }
                        }
                      : undefined
                  }
                  role={isRinging ? 'button' : undefined}
                  tabIndex={isRinging ? 0 : undefined}
                  title={isRinging ? 'Click to acknowledge and mute alert sound' : undefined}
                  className={`rounded-lg border p-3 flex items-center justify-between gap-3 transition-colors ${tone} ${
                    isRinging ? 'cursor-pointer hover:bg-red-100/70 focus:outline-none focus:ring-2 focus:ring-red-400' : ''
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 mt-0.5 shrink-0 ${
                        isCallWaiter ? 'text-red-600' : 'text-slate-800'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                        <span>
                          {a.tableNumber} ·{' '}
                          {a.type === 'order_ready'
                            ? 'Pickup Ready'
                            : a.type === 'request_water'
                              ? 'Water Request'
                              : a.type === 'request_bill'
                                ? 'Bill Request'
                                : 'Call Waiter'}
                        </span>
                        {isRinging && soundEnabled && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-red-700">
                            <Volume2 className="w-3 h-3" />
                            Tap to mute
                          </span>
                        )}
                        {isMuted && !isRinging && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500">
                            <VolumeX className="w-3 h-3" />
                            Muted
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-700 truncate">{a.message}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      resolveAlert(a.id);
                    }}
                    className="min-h-[40px] px-3 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-1 shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Done
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Table Selector OR Tableside Order Builder */}
      {!selectedTable ? (
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <h3 className="text-sm font-display font-bold text-slate-900 mb-3">
            Tap a Table to Take Order
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {tables.map((t) => {
              const tableActiveKots = activeKotsByTable[t.number.toUpperCase()] || [];
              const isOccupied = t.status === 'Occupied';
              const rippleKey = billedRippleIds[t.id];
              return (
                <div
                  key={t.id}
                  className={`relative overflow-hidden min-h-[88px] rounded-xl border flex flex-col justify-between transition-colors duration-300 ${
                    isOccupied
                      ? 'bg-blue-50 border-blue-300'
                      : t.status === 'Reserved'
                        ? 'bg-amber-50 border-amber-300'
                        : t.status === 'Billed'
                          ? 'bg-emerald-50 border-emerald-300'
                          : 'bg-white border-slate-200 hover:border-blue-400'
                  } ${rippleKey ? 'sb-table-billed-halo' : ''}`}
                >
                  {rippleKey && (
                    <span
                      key={rippleKey}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 flex items-center justify-center"
                    >
                      <span className="w-24 h-24 rounded-full bg-emerald-400/35 sb-table-billed-ripple" />
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedTable(t)}
                    className="relative z-10 w-full p-4 text-left active:scale-[0.99] flex-1"
                  >
                    <div className="text-lg font-display font-extrabold font-mono text-slate-900">
                      {t.number}
                    </div>
                    <div className="text-xs font-semibold text-slate-700 mt-0.5">{t.status}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {t.zone} · {t.seats} seats
                    </div>
                  </button>
                  {isOccupied && (
                    <div className="px-3 pb-3">
                      <button
                        type="button"
                        onClick={() => setKotHistoryTable(t)}
                        className="w-full min-h-[36px] px-2.5 rounded-lg bg-white border border-blue-200 hover:bg-blue-100/60 text-xs font-semibold text-blue-800 inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Receipt className="w-3.5 h-3.5 shrink-0" />
                        <span>View KOTs ({tableActiveKots.length})</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-display font-bold text-slate-900">
                  Ordering for Table {selectedTable.number}
                </h3>
                <p className="text-xs text-slate-500">{selectedTable.zone}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedTable(null);
                  setDraft([]);
                }}
                className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700"
              >
                Change Table
              </button>
            </div>

            {/* Live Menu Search Input */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={menuSearch}
                onChange={(e) => setMenuSearch(e.target.value)}
                placeholder="Search dish name or category..."
                aria-label="Search menu items"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-9 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-500 focus:outline-none"
              />
              {menuSearch && (
                <button
                  type="button"
                  onClick={() => setMenuSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {categories.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategory(c)}
                  className={`min-h-[40px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
                    category === c ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>

            <div className="space-y-2 max-h-[460px] overflow-y-auto">
              {filteredMenu.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8">
                  No dishes found for &ldquo;{menuSearch}&rdquo;.
                </p>
              ) : (
                filteredMenu.map((item) => {
                  const inDraft = draft.find((d) => d.item.id === item.id);
                  const badge = getDishPreferenceBadge(item);
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-200 p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {item.name}
                        </div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                          {formatCurrency(item.price)} · {item.isVeg ? 'Veg' : 'Non-Veg'}
                          {badge ? ` · ${badge}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => addDraft(item)}
                        className="min-h-[44px] min-w-[76px] px-3 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 shrink-0"
                      >
                        {inDraft ? `Add (${inDraft.qty})` : '+ Add'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 flex flex-col">
            <h4 className="text-sm font-display font-bold text-slate-900 pb-3 border-b border-slate-200">
              KOT Draft · Table {selectedTable.number}
            </h4>
            <div className="flex-1 py-3 space-y-3 max-h-[380px] overflow-y-auto">
              {draft.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8">
                  Tap dishes on the left to build the tableside KOT.
                </p>
              ) : (
                draft.map((d, idx) => (
                  <div key={d.item.id} className="space-y-2 pb-3 border-b border-slate-100 last:border-b-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900">{d.item.name}</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((prev) =>
                              prev
                                .map((x, i) => (i === idx ? { ...x, qty: x.qty - 1 } : x))
                                .filter((x) => x.qty > 0)
                            )
                          }
                          className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="font-mono font-bold text-sm tabular-nums w-5 text-center">
                          {d.qty}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, qty: x.qty + 1 } : x))
                            )
                          }
                          className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    {(() => {
                      const pref = getDishPreferenceConfig(d.item);
                      if (pref.options.length === 0) return null;
                      return (
                        <div className="flex flex-wrap items-center gap-1">
                          {pref.kind === 'spice' ? (
                            <Flame className="w-3 h-3 text-red-500 mr-0.5" />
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
                                setDraft((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, spice: sp } : x))
                                )
                              }
                              className={`px-2 py-1 rounded text-[11px] font-medium ${
                                d.spice === sp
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
                      value={d.note}
                      onChange={(e) =>
                        setDraft((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, note: e.target.value } : x))
                        )
                      }
                      placeholder="Custom guest note..."
                      className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                ))
              )}
            </div>
            <div className="pt-3 border-t border-slate-200 space-y-2.5">
              <div className="flex justify-between text-sm font-bold text-slate-900">
                <span>Subtotal (excl. GST)</span>
                <span className="font-mono tabular-nums">{formatCurrency(draftTotal)}</span>
              </div>
              <button
                type="button"
                disabled={busy || draft.length === 0}
                onClick={fireWaiterKot}
                className="w-full min-h-[48px] rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-40 inline-flex items-center justify-center gap-2"
              >
                <Send className="w-4 h-4" />
                {busy ? 'Firing KOT...' : 'Fire KOT to Kitchen & POS'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active KOT History Dialog for Occupied Table */}
      {kotHistoryTable && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="kot-history-title"
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-t-2xl sm:rounded-2xl max-h-[85vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3
                  id="kot-history-title"
                  className="text-base font-display font-bold text-slate-900"
                >
                  Active KOTs · Table {kotHistoryTable.number}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {kotHistoryTable.zone} ·{' '}
                  {kotHistoryTable.guestCount > 0
                    ? `${kotHistoryTable.guestCount} guests`
                    : `${kotHistoryTable.seats} seats`}{' '}
                  · {historyKots.length} active {historyKots.length === 1 ? 'ticket' : 'tickets'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setKotHistoryTable(null)}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100"
                aria-label="Close dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-slate-50">
              {historyKots.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl py-10 px-4 text-center">
                  <Receipt className="w-7 h-7 text-slate-300 mx-auto" />
                  <p className="mt-2 text-xs text-slate-500">
                    No active KOTs recorded for Table {kotHistoryTable.number} yet.
                  </p>
                </div>
              ) : (
                historyKots.map((kot) => (
                  <div
                    key={kot.id}
                    className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
                      <div>
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono font-extrabold text-slate-900">
                            {kot.kotNumber}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span
                            className={`font-semibold ${
                              kot.status === 'Ready'
                                ? 'text-emerald-700'
                                : kot.status === 'Preparing'
                                  ? 'text-amber-700'
                                  : 'text-blue-700'
                            }`}
                          >
                            {kot.status}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-500">{kot.source}</span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500 inline-flex items-center gap-1 font-mono tabular-nums">
                          <Clock className="w-3 h-3" />
                          {new Date(kot.createdAt).toLocaleTimeString('en-IN', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                          <span className="font-sans">· {kot.createdBy}</span>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-mono font-bold tabular-nums text-slate-900">
                          {formatCurrency(kot.totalAmount)}
                        </div>
                        <div className="text-[11px] text-slate-500">{kot.paymentStatus}</div>
                      </div>
                    </div>

                    <div className="divide-y divide-slate-100 text-xs">
                      {kot.items.map((item) => (
                        <div key={item.id} className="py-1.5 flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div
                              className={`font-medium ${
                                item.ready ? 'text-emerald-800' : 'text-slate-900'
                              }`}
                            >
                              <span className="font-mono font-bold mr-1 tabular-nums">
                                {item.quantity}x
                              </span>
                              {item.name}
                              {item.ready && (
                                <span className="ml-1.5 text-[11px] font-semibold text-emerald-700">
                                  · Ready
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {shouldShowPreferenceTag(item.spiceLevel) ? item.spiceLevel : 'Standard'}
                              {item.notes ? ` · Note: ${item.notes}` : ''}
                            </div>
                          </div>
                          <span className="font-mono tabular-nums text-slate-700 shrink-0">
                            {formatCurrency(item.price * item.quantity)}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-end">
                      {kot.status === 'Ready' ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700">
                          <Check className="w-3.5 h-3.5" />
                          Ready for Pickup
                        </span>
                      ) : kot.status === 'Dispatched' ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 text-xs font-semibold text-slate-600">
                          Dispatched
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={updatingKotId === kot.id}
                          onClick={() => markKotReady(kot)}
                          className="min-h-[36px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                        >
                          <Check className="w-3.5 h-3.5" />
                          {updatingKotId === kot.id ? 'Updating...' : 'Mark Ready'}
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] text-slate-500">Running Total (incl. GST)</div>
                <div className="text-base font-display font-extrabold font-mono tabular-nums text-slate-900">
                  {formatCurrency(historyKots.reduce((sum, k) => sum + k.totalAmount, 0))}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setKotHistoryTable(null)}
                  className="min-h-[40px] px-3.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = kotHistoryTable;
                    setKotHistoryTable(null);
                    setSelectedTable(target);
                  }}
                  className="min-h-[40px] px-4 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 whitespace-nowrap"
                >
                  + Add Order
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
