import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Flame,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { BranchConfig, KOTOrder } from '../types';
import { formatElapsed } from '../utils/geo';

interface KDSViewProps {
  branch?: BranchConfig;
  kots: KOTOrder[];
  lastDismissedKot: string | null;
}

const KITCHEN_TZ = 'Asia/Kolkata';

function parseHHMMToSeconds(hhmm: string | undefined, fallbackHHMM: string): number {
  const raw = hhmm && /^([01]\d|2[0-3]):[0-5]\d$/.test(hhmm) ? hhmm : fallbackHHMM;
  const [h, m] = raw.split(':').map(Number);
  return h * 3600 + m * 60;
}

function getIstSecondsOfDay(nowMs: number): number {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: KITCHEN_TZ,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(new Date(nowMs));
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
    const s = Number(parts.find((p) => p.type === 'second')?.value ?? 0);
    return h * 3600 + m * 60 + s;
  } catch {
    const d = new Date(nowMs);
    return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();
  }
}

/**
 * Minimal read-only Kitchen Display Screen (KDS).
 * Shows compact live time, numeric date, KOT count, auto ONLINE/OFFLINE state, and active orders.
 */
export const KDSView: React.FC<KDSViewProps> = ({ branch, kots, lastDismissedKot }) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [soundOn, setSoundOn] = useState(true);
  const prevIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const openTimeStr =
    branch?.kitchenOpenTime && /^([01]\d|2[0-3]):[0-5]\d$/.test(branch.kitchenOpenTime)
      ? branch.kitchenOpenTime
      : '10:00';
  const closeTimeStr =
    branch?.kitchenCloseTime && /^([01]\d|2[0-3]):[0-5]\d$/.test(branch.kitchenCloseTime)
      ? branch.kitchenCloseTime
      : '23:00';
  const autoSchedule = branch?.kitchenAutoSchedule ?? true;

  const isOnline = useMemo(() => {
    const openSec = parseHHMMToSeconds(openTimeStr, '10:00');
    const closeSec = parseHHMMToSeconds(closeTimeStr, '23:00');
    if (!autoSchedule || openSec === closeSec) return true;
    const nowSec = getIstSecondsOfDay(nowMs);
    return openSec < closeSec
      ? nowSec >= openSec && nowSec < closeSec
      : nowSec >= openSec || nowSec < closeSec;
  }, [nowMs, openTimeStr, closeTimeStr, autoSchedule]);

  const visibleKots = useMemo(() => {
    return kots
      .filter((k) => k.kdsVisible && k.status !== 'Settled' && k.status !== 'Cancelled')
      .sort((a, b) => a.createdAt - b.createdAt);
  }, [kots]);

  useEffect(() => {
    const currentIds = new Set(visibleKots.map((k) => k.id));
    if (prevIdsRef.current.size > 0 && soundOn) {
      let hasNew = false;
      currentIds.forEach((id) => {
        if (!prevIdsRef.current.has(id)) hasNew = true;
      });
      if (hasNew) {
        try {
          const ctx = new AudioContext();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = 880;
          gain.gain.value = 0.06;
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.stop(ctx.currentTime + 0.16);
        } catch {
          // autoplay policy
        }
      }
    }
    prevIdsRef.current = currentIds;
  }, [visibleKots, soundOn]);

  const liveClock = new Date(nowMs)
    .toLocaleTimeString('en-US', {
      timeZone: KITCHEN_TZ,
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    })
    .toUpperCase();

  const liveDate = new Date(nowMs).toLocaleDateString('en-US', {
    timeZone: KITCHEN_TZ,
    month: 'numeric',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <div className="space-y-4 w-full">
      {/* Compact Header Bar */}
      <div className="rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 bg-slate-900 border border-slate-800 text-white">
        <div className="flex items-center gap-2.5">
          <ChefHat className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="text-sm font-display font-bold tracking-tight text-white">
            Kitchen Display
          </span>
          <span
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wide ${
              isOnline
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                : 'bg-red-500/20 text-red-300 border border-red-500/40'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-red-400'
              }`}
            />
            {isOnline ? 'ONLINE' : 'OFFLINE'}
          </span>
        </div>

        <div className="flex items-center gap-2.5 ml-auto text-xs font-mono tabular-nums">
          <span className="text-white font-semibold">{liveClock}</span>
          <span className="text-slate-600">·</span>
          <span className="text-slate-300">{liveDate}</span>
          <span className="text-slate-600">·</span>
          <span className="text-amber-300 font-bold">{visibleKots.length} KOT</span>

          <button
            type="button"
            onClick={() => setSoundOn((v) => !v)}
            className="ml-1 p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 transition-colors"
            title={soundOn ? 'Mute chime' : 'Enable chime'}
            aria-label="Toggle order chime"
          >
            {soundOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {lastDismissedKot && (
        <div
          role="status"
          className="rounded-lg bg-emerald-950/90 border border-emerald-700 px-3.5 py-2 text-xs font-medium text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
          <span>{lastDismissedKot} cleared</span>
        </div>
      )}

      {visibleKots.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl min-h-[60vh] flex items-center justify-center">
          <span
            className={`inline-flex items-center gap-2.5 px-5 py-2.5 rounded-lg text-sm font-bold uppercase tracking-widest border ${
              isOnline
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-red-500/15 border-red-500/40 text-red-300'
            }`}
          >
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-red-400'
              }`}
            />
            {isOnline ? 'ONLINE' : 'OFFLINE'}
          </span>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
          {visibleKots.map((kot) => {
            const elapsed = formatElapsed(kot.createdAt, nowMs);
            const isUrgent = elapsed.minutes >= 20 && kot.status !== 'Ready';
            const isWatch = elapsed.minutes >= 10 && elapsed.minutes < 20 && kot.status !== 'Ready';
            const headerTone =
              kot.status === 'Ready'
                ? 'bg-emerald-700 text-white'
                : isUrgent
                  ? 'bg-red-600 text-white'
                  : isWatch
                    ? 'bg-amber-600 text-white'
                    : 'bg-slate-800 text-white';

            const urgencyLabel =
              kot.status === 'Ready'
                ? 'READY'
                : isUrgent
                  ? 'URGENT'
                  : isWatch
                    ? 'WATCH'
                    : 'ON TIME';

            return (
              <article
                key={kot.id}
                className="bg-white border-2 border-slate-200 rounded-xl overflow-hidden flex flex-col shadow-sm select-none"
              >
                <div className={`px-4 py-3 flex items-center justify-between gap-2 ${headerTone}`}>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-lg font-mono font-extrabold tracking-tight">
                        {kot.kotNumber}
                      </span>
                      <span className="text-sm font-bold opacity-95">
                        · {kot.tableNumber ? `Table ${kot.tableNumber}` : kot.orderType}
                      </span>
                    </div>
                    <div className="text-[11px] opacity-85 mt-0.5 uppercase tracking-wide font-medium">
                      {kot.source} · {kot.status}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="inline-flex items-center gap-1 font-mono font-extrabold text-base tabular-nums">
                      <Clock className="w-4 h-4" />
                      {elapsed.text}
                    </div>
                    <div className="text-[10px] font-bold tracking-wider opacity-90">
                      {urgencyLabel}
                    </div>
                  </div>
                </div>

                <ul className="p-4 flex-1 divide-y divide-slate-100">
                  {kot.items.map((item) => (
                    <li
                      key={item.id}
                      className="py-2.5 first:pt-0 last:pb-0 flex items-start gap-2.5"
                    >
                      <span
                        className={`mt-1 w-4 h-4 rounded-sm border-2 flex items-center justify-center shrink-0 ${
                          item.ready
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : item.isVeg
                              ? 'border-emerald-600'
                              : 'border-red-600'
                        }`}
                        aria-hidden="true"
                      >
                        {item.ready ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              item.isVeg ? 'bg-emerald-600' : 'bg-red-600'
                            }`}
                          />
                        )}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div
                          className={`text-base font-bold leading-snug ${
                            item.ready ? 'line-through text-slate-400' : 'text-slate-900'
                          }`}
                        >
                          <span className="font-mono font-extrabold mr-1.5 tabular-nums text-slate-900">
                            {item.quantity}×
                          </span>
                          {item.name}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                          {item.spiceLevel && item.spiceLevel !== 'Regular' && (
                            <>
                              <span
                                className={`inline-flex items-center gap-0.5 font-semibold ${
                                  item.spiceLevel === 'Extra Spicy' || item.spiceLevel === 'Spicy'
                                    ? 'text-red-600'
                                    : item.spiceLevel === 'Crispy' ||
                                        item.spiceLevel === 'Soft' ||
                                        item.spiceLevel === 'Normal'
                                      ? 'text-amber-700'
                                      : 'text-slate-600'
                                }`}
                              >
                                {item.spiceLevel !== 'Crispy' &&
                                  item.spiceLevel !== 'Soft' &&
                                  item.spiceLevel !== 'Normal' && (
                                    <Flame className="w-3.5 h-3.5" />
                                  )}
                                {item.spiceLevel}
                              </span>
                              <span>·</span>
                            </>
                          )}
                          <span>{item.isVeg ? 'Veg' : 'Non-Veg'}</span>
                        </div>
                        {item.notes && (
                          <div className="mt-1.5 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-300 rounded px-2.5 py-1">
                            Note: {item.notes}
                          </div>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
