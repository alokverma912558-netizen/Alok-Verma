import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Check, Copy, ExternalLink, MapPin, Printer, Wifi } from 'lucide-react';
import type { BranchConfig, DiningTable } from '../types';
import { BrandLogo } from './BrandMark';

interface QRStudioProps {
  branch: BranchConfig;
  tables: DiningTable[];
  onNavigate: (path: string) => void;
}

export const QRStudio: React.FC<QRStudioProps> = ({ branch, tables, onNavigate }) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const copyLink = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-start justify-between gap-4 no-print">
        <div className="max-w-2xl">
          <h2 className="text-base font-display font-bold text-slate-900">
            Dynamic Table QR Studio (Zero Re-Printing)
          </h2>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
            Every table has a permanent URL (e.g., <code className="font-mono bg-slate-100 px-1 py-0.5 rounded">/menu?table=T1</code>).
            Any menu item, price, availability, offer, or Wi-Fi password updated in Admin Settings reflects immediately on already-printed table tents.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-red-600" />
              Geofence: {branch.geofenceLat.toFixed(4)}, {branch.geofenceLng.toFixed(4)} ({branch.geofenceRadiusMeters}m radius)
            </span>
            <span className="inline-flex items-center gap-1">
              <Wifi className="w-3.5 h-3.5 text-blue-600" />
              Wi-Fi: <strong className="text-slate-700 font-mono">{branch.wifiSsid}</strong>
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors shrink-0"
        >
          <Printer className="w-4 h-4" />
          Print All Table Tents
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {tables.map((tbl) => {
          const relPath =
            branch.id === 'gopiganj_hq'
              ? `/menu?table=${encodeURIComponent(tbl.number)}`
              : `/menu?tenant=${encodeURIComponent(branch.slug || branch.id)}&table=${encodeURIComponent(tbl.number)}`;
          const fullUrl = `${origin}${relPath}`;
          return (
            <div
              key={tbl.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col items-center text-center break-inside-avoid"
            >
              <h3 className="text-base font-display font-extrabold text-slate-900 tracking-tight">
                {branch.name}
              </h3>
              <div className="mt-1 text-sm font-mono font-extrabold text-red-600 tracking-wide">
                TABLE {tbl.number}
              </div>

              <div className="mt-4 relative p-3 bg-white border border-slate-200 rounded-xl inline-flex items-center justify-center">
                <QRCodeSVG
                  value={fullUrl}
                  size={172}
                  level="H"
                  bgColor="#FFFFFF"
                  fgColor="#0F172A"
                />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="w-11 h-11 rounded-full bg-white p-0.5 shadow-xs ring-2 ring-white flex items-center justify-center">
                    <BrandLogo
                      logoUrl={branch.logoUrl}
                      size="sm"
                      tone="light"
                      className="w-10 h-10 border-slate-200"
                    />
                  </div>
                </div>
              </div>

              <p className="mt-4 text-lg font-display font-extrabold text-slate-900 tracking-tight">
                Scan to order
              </p>

              <div className="mt-4 pt-3 border-t border-slate-100 w-full flex items-center gap-2 no-print">
                <button
                  type="button"
                  onClick={() => copyLink(tbl.id, fullUrl)}
                  className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {copiedId === tbl.id ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> Copy
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate(relPath)}
                  className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
                >
                  Open <ExternalLink className="w-3 h-3" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
