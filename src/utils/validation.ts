export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const BRANCH_CODE_REGEX = /^[A-Za-z0-9][A-Za-z0-9-]{2,19}$/;
export const KOT_NUMBER_REGEX = /^(KOT-?)?\d{1,6}$/i;
export const UPI_ID_REGEX = /^[a-zA-Z0-9._-]{2,}@[a-zA-Z]{2,}$/;
export const PAN_REGEX = /^[A-Z]{5}\d{4}[A-Z]$/;
export const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const PERSON_NAME_REGEX = /[a-zA-Z\u0900-\u097F]{2,}/;

export function isValidEmail(value: string): boolean {
  const v = value.trim();
  return v.length <= 120 && EMAIL_REGEX.test(v);
}

/**
 * Accepts Indian 10-digit mobile numbers (optional +91/91/0 prefix)
 * or valid international numbers starting with + (10-13 digits).
 * Rejects repeated-digit junk like 0000000000 or 1111111111.
 */
export function isValidMobile(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  // Must only contain digits and standard phone formatting characters
  if (!/^[+\d\s().-]+$/.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, '');
  if (/^(\d)\1+$/.test(digits)) return false;

  if (digits.length === 10) {
    return /^[6-9]\d{9}$/.test(digits);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return /^[6-9]\d{9}$/.test(digits.slice(1));
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    return /^[6-9]\d{9}$/.test(digits.slice(2));
  }
  if (trimmed.startsWith('+') && digits.length >= 10 && digits.length <= 13) {
    return true;
  }
  return false;
}

export function classifyIdentifier(value: string): 'email' | 'phone' | null {
  const v = value.trim();
  if (!v) return null;
  if (v.includes('@')) {
    return isValidEmail(v) ? 'email' : null;
  }
  return isValidMobile(v) ? 'phone' : null;
}

export function isValidPersonName(value: string): boolean {
  const v = value.trim();
  return v.length >= 2 && v.length <= 80 && PERSON_NAME_REGEX.test(v);
}

export function isValidBranchCode(value: string): boolean {
  return BRANCH_CODE_REGEX.test(value.trim());
}

export function isValidKotNumber(value: string): boolean {
  return KOT_NUMBER_REGEX.test(value.trim());
}

export function isValidUpiId(value: string): boolean {
  return UPI_ID_REGEX.test(value.trim());
}

export function isValidGstin(value: string): boolean {
  return GSTIN_REGEX.test(value.trim().toUpperCase());
}

export function isValidAadhaar(value: string): boolean {
  const digits = value.replace(/\D/g, '');
  return digits.length === 12 && !/^(\d)\1{11}$/.test(digits);
}

export function isValidPan(value: string): boolean {
  return PAN_REGEX.test(value.trim().toUpperCase().replace(/\s/g, ''));
}

export function isValidBankAccount(value: string): boolean {
  const digits = value.replace(/\D/g, '');
  return digits.length >= 8 && digits.length <= 20 && !/^(\d)\1+$/.test(digits);
}

export function isValidIfsc(value: string): boolean {
  return IFSC_REGEX.test(value.trim().toUpperCase().replace(/\s/g, ''));
}
