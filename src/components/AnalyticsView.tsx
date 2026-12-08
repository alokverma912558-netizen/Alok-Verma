import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download } from 'lucide-react';
import type { BranchConfig, KOTOrder } from '../types';
import { formatCurrency } from '../utils/geo';

interface AnalyticsViewProps {
  branch: BranchConfig;
  kots: KOTOrder[];
}

const PIE_COLORS = ['#2563EB', '#16A34A', '#0F172A', '#D97706', '#DC2626'];

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ branch, kots }) => {
  const validKots = useMemo(() => kots.filter((k) => k.status !== 'Cancelled'), [kots]);
  const settledKots = useMemo(() => validKots.filter((k) => k.status === 'Settled'), [validKots]);

  const metrics = useMemo(() => {
    const gross = validKots.reduce((s, k) => s + k.totalAmount, 0);
    const settled = settledKots.reduce((s, k) => s + k.totalAmount, 0);
    const cgst = validKots.reduce((s, k) => s + k.cgstAmount, 0);
    const sgst = validKots.reduce((s, k) => s + k.sgstAmount, 0);
    const avgTicket = validKots.length ? gross / validKots.length : 0;
    return { gross, settled, cgst, sgst, avgTicket };
  }, [validKots, settledKots]);

  const itemSales = useMemo(() => {
    const map = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const k of validKots) {
      for (const i of k.items) {
        const cur = map.get(i.name) || { name: i.name, qty: 0, revenue: 0 };
        cur.qty += i.quantity;
        cur.revenue += i.price * i.quantity;
        map.set(i.name, cur);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 7);
  }, [validKots]);

  const paymentBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const k of validKots) {
      const key = k.paymentMode === 'Pending' ? 'Unpaid / Running' : k.paymentMode;
      map.set(key, (map.get(key) || 0) + k.totalAmount);
    }
    return Array.from(map.entries()).map(([name, value]) => ({
      name,
      value: Number(value.toFixed(2)),
    }));
  }, [validKots]);

  const downloadCsvReport = () => {
    const headers = [
      'KOT Number',
      'Date Time',
      'Order Type',
      'Source',
      'Table',
      'Status',
      'Subtotal (INR)',
      'Discount (INR)',
      'CGST (INR)',
      'SGST (INR)',
      'Grand Total (INR)',
      'Payment Mode',
      'Payment Status',
    ];
    const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = validKots.map((k) => [
      k.kotNumber,
      new Date(k.createdAt).toISOString(),
      k.orderType,
      k.source,
      k.tableNumber || '-',
      k.status,
      k.subtotal.toFixed(2),
      k.discountAmount.toFixed(2),
      k.cgstAmount.toFixed(2),
      k.sgstAmount.toFixed(2),
      k.totalAmount.toFixed(2),
      k.paymentMode,
      k.paymentStatus,
    ]);
    const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `spicy-bite-gst-sales-${branch.code}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-display font-bold text-slate-900">
            Sales Analytics &amp; GST Reports
          </h2>
          <p className="text-xs text-slate-500">
            GSTIN: <span className="font-mono">{branch.gstin}</span> · Branch: {branch.code} ({branch.addressHighlight})
          </p>
        </div>
        <button
          type="button"
          onClick={downloadCsvReport}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
        >
          <Download className="w-3.5 h-3.5" />
          Download GST Sales CSV
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Gross Order Value</div>
          <div className="mt-1 text-xl font-display font-bold font-mono tabular-nums text-slate-900">
            {formatCurrency(metrics.gross)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Settled Revenue</div>
          <div className="mt-1 text-xl font-display font-bold font-mono tabular-nums text-emerald-700">
            {formatCurrency(metrics.settled)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Total GST (CGST + SGST)</div>
          <div className="mt-1 text-xl font-display font-bold font-mono tabular-nums text-slate-900">
            {formatCurrency(metrics.cgst + metrics.sgst)}
          </div>
          <div className="text-[11px] text-slate-400 font-mono mt-0.5">
            {formatCurrency(metrics.cgst)} + {formatCurrency(metrics.sgst)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Average Order Value</div>
          <div className="mt-1 text-xl font-display font-bold font-mono tabular-nums text-slate-900">
            {formatCurrency(metrics.avgTicket)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-display font-bold text-slate-900 mb-4">
            Top Selling Items (Revenue ₹)
          </h3>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={itemSales} layout="vertical" margin={{ left: 20, right: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis
                  dataKey="name"
                  type="category"
                  width={145}
                  tick={{ fontSize: 11 }}
                />
                <Tooltip formatter={(val: unknown) => formatCurrency(Number(val))} />
                <Bar dataKey="revenue" fill="#2563EB" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-display font-bold text-slate-900 mb-4">
            Payment Mode Breakdown
          </h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={paymentBreakdown}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={52}
                  outerRadius={84}
                  paddingAngle={3}
                >
                  {paymentBreakdown.map((_, idx) => (
                    <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(val: unknown) => formatCurrency(Number(val))} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 space-y-1.5 text-xs">
            {paymentBreakdown.map((p, idx) => (
              <div key={p.name} className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-slate-700">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                  />
                  <span>{p.name}</span>
                </div>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {formatCurrency(p.value)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
