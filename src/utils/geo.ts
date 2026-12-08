/**
 * Calculates great-circle distance between two GPS coordinates in meters using the Haversine formula.
 */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000; // Earth radius in meters
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatElapsed(createdAt: number, nowMs: number): { text: string; minutes: number } {
  const diffSec = Math.max(0, Math.floor((nowMs - createdAt) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return {
    text: `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
    minutes: mins,
  };
}

export function isSafeHttpUrl(url: string): boolean {
  const trimmed = (url || '').trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function computeBillTotals(
  subtotal: number,
  discountPercent: number,
  gstRatePercent: number
) {
  const safeDiscountPct = Math.max(0, Math.min(100, discountPercent));
  const discountAmount = Number(((subtotal * safeDiscountPct) / 100).toFixed(2));
  const taxable = Math.max(0, subtotal - discountAmount);
  const halfGst = gstRatePercent / 2;
  const cgstAmount = Number(((taxable * halfGst) / 100).toFixed(2));
  const sgstAmount = Number(((taxable * halfGst) / 100).toFixed(2));
  const totalAmount = Number((taxable + cgstAmount + sgstAmount).toFixed(2));
  return {
    subtotal: Number(subtotal.toFixed(2)),
    discountPercent: safeDiscountPct,
    discountAmount,
    cgstAmount,
    sgstAmount,
    totalAmount,
  };
}
