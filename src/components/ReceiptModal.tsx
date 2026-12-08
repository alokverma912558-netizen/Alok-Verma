import React from 'react';
import { Printer, X } from 'lucide-react';
import type { BranchConfig, KOTOrder } from '../types';
import { formatCurrency } from '../utils/geo';
import { BranchAddress, BrandLogo } from './BrandMark';

interface ReceiptModalProps {
  branch: BranchConfig;
  kot: KOTOrder;
  mode: 'invoice' | 'kot';
  splitCount?: number;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  branch,
  kot,
  mode,
  splitCount = 1,
  onClose,
}) => {
  const halfGst = branch.gstRatePercent / 2;
  const effectiveSplit = Math.max(1, splitCount || kot.splitCount || 1);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 no-print">
          <h3 className="text-sm font-bold text-slate-900">
            {mode === 'kot' ? `Kitchen Order Ticket · ${kot.kotNumber}` : `GST Tax Invoice · ${kot.kotNumber}`}
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 overflow-y-auto text-slate-900">
          <div className="flex flex-col items-center text-center border-b border-dashed border-slate-300 pb-4">
            <BrandLogo logoUrl={branch.logoUrl} size="lg" tone="print" />
            <h2 className="mt-2.5 text-lg font-display font-extrabold tracking-tight text-slate-900">
              {branch.name}
            </h2>
            <BranchAddress branch={branch} size="xs" className="mt-1 max-w-xs text-center" />
            <p className="mt-1.5 text-xs text-slate-600 font-mono tabular-nums">
              Ph / WhatsApp: {branch.phone}
            </p>
            {mode === 'invoice' && (
              <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                GSTIN: {branch.gstin} · Branch: {branch.code}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-y-1.5 text-xs py-3 border-b border-dashed border-slate-300">
            <div>
              <span className="text-slate-500">Ticket: </span>
              <span className="font-mono font-bold">{kot.kotNumber}</span>
            </div>
            <div className="text-right font-mono tabular-nums text-slate-600">
              {new Date(kot.createdAt).toLocaleString('en-IN', {
                day: '2-digit',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </div>
            <div>
              <span className="text-slate-500">Type: </span>
              <span className="font-semibold">
                {kot.orderType} {kot.tableNumber ? `· ${kot.tableNumber}` : ''}
              </span>
            </div>
            <div className="text-right">
              <span className="text-slate-500">Source: </span>
              <span className="font-medium">{kot.source}</span>
            </div>
            {kot.customerName && (
              <div className="col-span-2 text-slate-700">
                Guest: <span className="font-medium">{kot.customerName}</span>
                {kot.customerPhone ? ` · ${kot.customerPhone}` : ''}
              </div>
            )}
            {kot.deliveryAddress && (
              <div className="col-span-2 text-slate-600">Address: {kot.deliveryAddress}</div>
            )}
          </div>

          <table className="w-full text-xs mt-3">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-1.5 text-left font-medium">Item</th>
                <th className="py-1.5 text-center font-medium w-12">Qty</th>
                {mode === 'invoice' && (
                  <th className="py-1.5 text-right font-medium w-20">Amount</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {kot.items.map((item) => (
                <tr key={item.id}>
                  <td className="py-2 pr-2">
                    <div className="font-semibold text-slate-900">{item.name}</div>
                    <div className="text-[11px] text-slate-500">
                      Spice: {item.spiceLevel}
                      {item.notes ? ` · Note: ${item.notes}` : ''}
                    </div>
                  </td>
                  <td className="py-2 text-center font-mono tabular-nums font-bold">
                    {item.quantity}
                  </td>
                  {mode === 'invoice' && (
                    <td className="py-2 text-right font-mono tabular-nums">
                      {formatCurrency(item.price * item.quantity)}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>

          {mode === 'invoice' ? (
            <div className="mt-3 pt-3 border-t border-dashed border-slate-300 space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatCurrency(kot.subtotal)}</span>
              </div>
              {kot.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount ({kot.discountPercent}%)</span>
                  <span className="font-mono tabular-nums">
                    -{formatCurrency(kot.discountAmount)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>CGST ({halfGst}%)</span>
                <span className="font-mono tabular-nums">{formatCurrency(kot.cgstAmount)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>SGST ({halfGst}%)</span>
                <span className="font-mono tabular-nums">{formatCurrency(kot.sgstAmount)}</span>
              </div>
              <div className="flex justify-between text-base font-display font-extrabold text-slate-900 pt-2 border-t border-slate-200">
                <span>Grand Total</span>
                <span className="font-mono tabular-nums">{formatCurrency(kot.totalAmount)}</span>
              </div>
              {effectiveSplit > 1 && (
                <div className="flex justify-between text-xs font-medium text-blue-700 bg-blue-50 rounded-md px-2.5 py-1.5 mt-1">
                  <span>Split equally ({effectiveSplit} guests)</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(kot.totalAmount / effectiveSplit)} / person
                  </span>
                </div>
              )}
              <div className="pt-2 text-center text-[11px] text-slate-500">
                Payment: <strong className="text-slate-800">{kot.paymentMode}</strong> ·{' '}
                {kot.paymentStatus}
                {kot.razorpayPaymentId ? ` · Ref: ${kot.razorpayPaymentId}` : ''}
              </div>
            </div>
          ) : (
            <div className="mt-4 pt-3 border-t border-dashed border-slate-300 text-center text-xs font-medium text-slate-600">
              Total Items: {kot.items.reduce((s, i) => s + i.quantity, 0)} · Fired by {kot.createdBy}
            </div>
          )}

          <p className="mt-5 text-center text-[11px] text-slate-500">
            Thank you for dining with Spicy Bite Restaurant, GOPIGANJ!
          </p>
        </div>
      </div>
    </div>
  );
};
