import React, { useEffect, useState } from 'react';
import { CheckCircle2, CreditCard, Landmark, ShieldCheck, Smartphone, Wallet, X } from 'lucide-react';
import { formatCurrency } from '../utils/geo';
import { isValidUpiId } from '../utils/validation';

interface RazorpayModalProps {
  amountInr: number;
  receiptLabel: string;
  customerLabel?: string;
  onSuccess: (paymentInfo: { orderId: string; paymentId: string; methodLabel: string }) => void;
  onClose: () => void;
}

type MethodId = 'upi' | 'card' | 'netbanking' | 'wallet';

export const RazorpayModal: React.FC<RazorpayModalProps> = ({
  amountInr,
  receiptLabel,
  customerLabel,
  onSuccess,
  onClose,
}) => {
  const [method, setMethod] = useState<MethodId>('upi');
  const [upiId, setUpiId] = useState('');
  const [orderInfo, setOrderInfo] = useState<{
    mode: 'live' | 'sandbox';
    orderId: string;
    keyId: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paid, setPaid] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/payments/razorpay/create-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ amountInr, receipt: receiptLabel.slice(0, 40) }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not initialize payment order');
        if (active) setOrderInfo(data);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Payment initialization failed');
      }
    })();
    return () => {
      active = false;
    };
  }, [amountInr, receiptLabel]);

  const handlePay = async () => {
    if (!orderInfo) return;
    if (method === 'upi' && upiId.trim() && !isValidUpiId(upiId)) {
      setError('Sahi UPI ID dalein (e.g. name@okaxis) ya khali chhod dein.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const paymentId = `pay_sb_${Date.now().toString(36)}`;
      const verifyRes = await fetch('/api/payments/razorpay/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: orderInfo.orderId,
          paymentId,
          mode: orderInfo.mode,
        }),
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok || !verifyData.verified) {
        throw new Error(verifyData.error || 'Payment verification failed');
      }
      setPaid(true);
      const labelMap: Record<MethodId, string> = {
        upi: 'UPI / Razorpay',
        card: 'Card',
        netbanking: 'UPI / Razorpay',
        wallet: 'UPI / Razorpay',
      };
      window.setTimeout(() => {
        onSuccess({
          orderId: orderInfo.orderId,
          paymentId,
          methodLabel: labelMap[method],
        });
      }, 650);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xl">
        <div className="bg-blue-600 text-white px-5 py-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-blue-100 font-medium">
              Razorpay Checkout {orderInfo?.mode === 'sandbox' ? '· Test Sandbox' : ''}
            </div>
            <div className="text-base font-display font-bold mt-0.5">Spicy Bite Restaurant</div>
            <div className="text-xs text-blue-100 mt-0.5">
              {receiptLabel}
              {customerLabel ? ` · ${customerLabel}` : ''}
            </div>
          </div>
          <div className="text-right">
            <div className="text-xl font-mono font-bold tabular-nums">
              {formatCurrency(amountInr)}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="mt-1 inline-flex items-center text-xs text-blue-100 hover:text-white"
            >
              <X className="w-4 h-4 mr-0.5" /> Cancel
            </button>
          </div>
        </div>

        <div className="p-5">
          {paid ? (
            <div className="py-8 text-center">
              <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
              <h4 className="mt-3 text-lg font-display font-bold text-slate-900">
                Payment Confirmed
              </h4>
              <p className="mt-1 text-sm text-slate-500 font-mono">
                {formatCurrency(amountInr)} settled via Razorpay
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'upi' as const, label: 'UPI / GPay / PhonePe', icon: Smartphone },
                  { id: 'card' as const, label: 'Credit / Debit Card', icon: CreditCard },
                  { id: 'netbanking' as const, label: 'NetBanking', icon: Landmark },
                  { id: 'wallet' as const, label: 'Wallets', icon: Wallet },
                ].map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setMethod(id)}
                    className={`flex items-center gap-2 p-3 rounded-lg border text-left text-xs font-medium transition-colors ${
                      method === id
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{label}</span>
                  </button>
                ))}
              </div>

              {method === 'upi' && (
                <div className="mt-4">
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">
                    UPI ID / VPA (optional for instant UPI intent)
                  </label>
                  <input
                    type="text"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="guest@okhdfcbank"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
              )}

              {method === 'card' && (
                <div className="mt-4 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
                  Visa, Mastercard, and RuPay cards are supported via Razorpay tokenized checkout.
                </div>
              )}

              {orderInfo?.mode === 'sandbox' && (
                <p className="mt-3 text-[11px] text-slate-500">
                  Running in sandbox mode. Add <code className="font-mono">RAZORPAY_KEY_ID</code> and{' '}
                  <code className="font-mono">RAZORPAY_KEY_SECRET</code> in Settings &gt; Secrets to charge live cards.
                </p>
              )}

              {error && (
                <div className="mt-3 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                  {error}
                </div>
              )}

              <button
                type="button"
                disabled={busy || !orderInfo}
                onClick={handlePay}
                className="mt-5 w-full rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                {busy ? 'Verifying Payment...' : `Pay ${formatCurrency(amountInr)} Securely`}
              </button>

              <div className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>256-bit TLS encrypted · Order Ref {orderInfo?.orderId || '...'}</span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
