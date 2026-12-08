export type UserRole =
  | 'super_admin'
  | 'branch_manager'
  | 'cashier_pos'
  | 'waiter_captain'
  | 'kitchen_kds'
  | 'delivery_staff';

export type SpiceLevel =
  | 'Mild'
  | 'Medium'
  | 'Spicy'
  | 'Extra Spicy'
  | 'Soft'
  | 'Normal'
  | 'Crispy'
  | 'Regular';

export type TableStatus = 'Available' | 'Occupied' | 'Reserved' | 'Billed' | 'Cleaning';

export type OrderType = 'Dine-in' | 'Takeaway' | 'Online';

export type OrderSource = 'POS' | 'Waiter' | 'Table QR' | 'Web Storefront' | 'Zomato' | 'Swiggy' | 'WhatsApp';

export type KOTStatus = 'New' | 'Preparing' | 'Ready' | 'Dispatched' | 'Settled' | 'Cancelled';

export type PaymentMode = 'Pending' | 'Cash' | 'UPI / Razorpay' | 'Card' | 'Online Prepaid' | 'COD';

export type AlertType = 'call_waiter' | 'request_water' | 'request_bill' | 'order_ready';

export interface RoleDefinition {
  id: UserRole;
  label: string;
  shortLabel: string;
  description: string;
  allowedViews: AppView[];
  defaultView: AppView;
}

export type AppView =
  | 'pos'
  | 'kds'
  | 'waiter'
  | 'online'
  | 'qr_studio'
  | 'inventory'
  | 'analytics'
  | 'settings'
  | 'delivery';

export interface AuthSession {
  uid: string;
  name: string;
  emailOrPhone: string;
  role: UserRole;
  restaurantCode: string;
  provider: 'google' | 'password' | 'staff';
  token?: string;
  canSwitchRoles: boolean;
}

export type NomineeRelation =
  | ''
  | 'Mata (Mother)'
  | 'Pita (Father)'
  | 'Bhai (Brother)'
  | 'Bahan (Sister)'
  | 'Patni (Wife)'
  | 'Pati (Husband)'
  | 'Beta (Son)'
  | 'Beti (Daughter)'
  | 'Other';

export const NOMINEE_RELATIONS: Exclude<NomineeRelation, ''>[] = [
  'Mata (Mother)',
  'Pita (Father)',
  'Bhai (Brother)',
  'Bahan (Sister)',
  'Patni (Wife)',
  'Pati (Husband)',
  'Beta (Son)',
  'Beti (Daughter)',
  'Other',
];

export interface StaffAccountPublic {
  id: string;
  role: UserRole;
  displayName: string;
  email: string;
  phone: string;
  hasPassword: boolean;
  passwordMask?: string;
  canRevealPassword?: boolean;
  isCoreRole?: boolean;
  active: boolean;
  requireOtpOnLogin: boolean;
  // Owner-only Staff Onboarding KYC, Bank & Nominee details
  aadhaarNumber?: string;
  panNumber?: string;
  bankName?: string;
  bankAccountNumber?: string;
  bankIfsc?: string;
  nomineeName?: string;
  nomineeRelation?: NomineeRelation;
  nomineePhone?: string;
  joiningDate?: string;
  address?: string;
  emailVerified?: boolean;
  emailVerificationStatus?: 'unverified' | 'pending' | 'verified' | 'delayed' | 'bounced' | 'complained';
  emailVerifiedAt?: number;
  lastEmailEvent?: string;
  lastEmailEventAt?: number;
  updatedAt: number;
}

export interface RecipeIngredientUsage {
  ingredientId: string;
  quantity: number;
}

export interface MenuItem {
  id: string;
  branchId: string;
  name: string;
  category: string;
  price: number;
  isVeg: boolean;
  available: boolean;
  description: string;
  ingredients: string[];
  defaultSpice: SpiceLevel;
  prepTimeMins: number;
  imageUrl?: string;
  isSignature?: boolean;
  recipe?: RecipeIngredientUsage[];
}

export interface DiningTable {
  id: string;
  branchId: string;
  number: string; // e.g., T1, T2
  zone: 'Main Hall' | 'Family AC' | 'Terrace' | 'Booth';
  seats: number;
  status: TableStatus;
  guestCount: number;
  reservedBy?: string;
  reservedTime?: string;
  reservedPhone?: string;
  currentWaiter?: string;
}

export interface OrderItem {
  id: string;
  menuItemId: string;
  name: string;
  price: number;
  quantity: number;
  spiceLevel: SpiceLevel;
  notes?: string;
  isVeg: boolean;
  ready: boolean;
}

export interface KOTOrder {
  id: string;
  branchId: string;
  kotNumber: string; // e.g., KOT-101
  tableId?: string;
  tableNumber?: string;
  orderType: OrderType;
  source: OrderSource;
  status: KOTStatus;
  kdsVisible: boolean;
  items: OrderItem[];
  subtotal: number;
  discountPercent: number;
  discountAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  totalAmount: number;
  paymentMode: PaymentMode;
  paymentStatus: 'Unpaid' | 'Paid';
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  customerName?: string;
  customerPhone?: string;
  deliveryAddress?: string;
  deliveryRider?: string;
  deliveryLat?: number;
  deliveryLng?: number;
  deliveryPinExact?: boolean;
  riderLat?: number;
  riderLng?: number;
  riderUpdatedAt?: number;
  riderEtaMins?: number;
  riderDistanceKm?: number;
  deliveryOtpRequired?: boolean;
  deliveryOtpVerified?: boolean;
  deliveryOtpVerifiedAt?: number;
  deliveryOtpLocked?: boolean;
  createdBy: string;
  createdAt: number; // epoch ms
  updatedAt: number;
  settledAt?: number;
  splitCount?: number;
}

export interface PublicTrackedOrder {
  id: string;
  kotNumber: string;
  orderType: OrderType;
  source: OrderSource;
  status: KOTStatus;
  items: { name: string; quantity: number; spiceLevel: SpiceLevel; isVeg: boolean; ready: boolean }[];
  totalAmount: number;
  paymentMode: PaymentMode;
  paymentStatus: 'Unpaid' | 'Paid';
  deliveryAddressPreview?: string;
  deliveryRider?: string;
  deliveryLat?: number;
  deliveryLng?: number;
  deliveryPinExact?: boolean;
  riderLat?: number;
  riderLng?: number;
  riderUpdatedAt?: number;
  riderEtaMins?: number;
  riderDistanceKm?: number;
  deliveryOtpRequired?: boolean;
  deliveryOtp?: string;
  deliveryOtpVerified?: boolean;
  deliveryOtpVerifiedAt?: number;
  deliveryOtpLocked?: boolean;
  deliveryOtpGeneratedAt?: number;
  branch: {
    name: string;
    phone: string;
    lat: number;
    lng: number;
    address: string;
  };
  createdAt: number;
  updatedAt: number;
  settledAt?: number;
}

export interface ServiceAlert {
  id: string;
  branchId: string;
  tableNumber: string;
  type: AlertType;
  message: string;
  resolved: boolean;
  createdAt: number;
  resolvedBy?: string;
}

export interface InventoryItem {
  id: string;
  branchId: string;
  name: string;
  category: string;
  unit: 'kg' | 'L' | 'pcs' | 'pkt';
  currentStock: number;
  minStock: number;
  costPerUnit: number;
  lastRestockedAt: number;
}

export type SubscriptionTier = 'demo' | 'starter' | 'pro' | 'enterprise';
export type TenantStatus = 'active' | 'inactive';

export interface TenantFeatureFlags {
  pos: boolean;
  kds: boolean;
  tableQr: boolean;
  onlineOrdering: boolean;
  whatsappOrdering: boolean;
  aiAssistant: boolean;
  miniGames: boolean;
  wifiSharing: boolean;
  analytics: boolean;
  inventory: boolean;
}

export const DEFAULT_TENANT_FEATURES: TenantFeatureFlags = {
  pos: true,
  kds: true,
  tableQr: true,
  onlineOrdering: true,
  whatsappOrdering: true,
  aiAssistant: true,
  miniGames: true,
  wifiSharing: true,
  analytics: true,
  inventory: true,
};

export interface MasterAdminSession {
  token: string;
  email: string;
  name: string;
  expiresAt: number;
}

export interface BranchConfig {
  id: string;
  slug?: string; // e.g. spicy-bite-gopiganj
  code: string; // SB-GOP-01
  name: string;
  tagline: string;
  logoUrl: string;
  phone: string;
  whatsapp: string;
  email: string;
  gstin: string;
  addressPrefix: string;
  addressHighlight: string; // GOPIGANJ
  addressSuffix: string;
  googleMapsUrl?: string;
  geofenceLat: number;
  geofenceLng: number;
  geofenceRadiusMeters: number;
  wifiSsid: string;
  wifiPassword: string;
  gstRatePercent: number; // 5 (2.5% CGST + 2.5% SGST)
  activeOffer: string;
  allowRemoteQrPreview: boolean;
  kitchenOpenTime?: string; // "HH:MM" 24-hour format (default "10:00" IST)
  kitchenCloseTime?: string; // "HH:MM" 24-hour format (default "23:00" IST)
  kitchenAutoSchedule?: boolean; // auto switch Online/Offline by real time (default true)
  // Centralized Master Builder SaaS Controls
  tenantStatus?: TenantStatus; // default 'active'
  subscriptionTier?: SubscriptionTier; // default 'enterprise' for HQ, 'demo' for new
  subscriptionExpiresAt?: string; // ISO date string YYYY-MM-DD (optional demo/billing expiry)
  suspendedReason?: string;
  features?: TenantFeatureFlags;
  createdAt?: number;
  updatedAt: number;
}

export interface TicTacToeRoom {
  roomId: string;
  board: (string | null)[];
  turn: 'X' | 'O';
  playerXTable: string;
  playerOTable: string | null;
  winner: 'X' | 'O' | 'Draw' | null;
  updatedAt: number;
}

export interface RestaurantState {
  branches: BranchConfig[];
  activeBranchId: string;
  menuItems: MenuItem[];
  tables: DiningTable[];
  kots: KOTOrder[];
  alerts: ServiceAlert[];
  inventory: InventoryItem[];
  nextKotSeq: number;
  games: Record<string, TicTacToeRoom>;
}

export const ROLE_DEFINITIONS: Record<UserRole, RoleDefinition> = {
  super_admin: {
    id: 'super_admin',
    label: 'Super Admin / Owner',
    shortLabel: 'Owner',
    description: 'Full multi-branch control, POS, KDS, QR Studio, inventory, analytics & settings.',
    allowedViews: ['pos', 'kds', 'waiter', 'online', 'delivery', 'qr_studio', 'inventory', 'analytics', 'settings'],
    defaultView: 'pos',
  },
  branch_manager: {
    id: 'branch_manager',
    label: 'Branch Manager',
    shortLabel: 'Manager',
    description: 'Branch operations, billing, kitchen monitor, inventory, reports & table QR setup.',
    allowedViews: ['pos', 'kds', 'waiter', 'online', 'delivery', 'qr_studio', 'inventory', 'analytics'],
    defaultView: 'pos',
  },
  cashier_pos: {
    id: 'cashier_pos',
    label: 'Cashier / POS',
    shortLabel: 'Cashier',
    description: 'Table billing, GST invoices, split bills, KOT settlement & online order sync.',
    allowedViews: ['pos', 'online'],
    defaultView: 'pos',
  },
  waiter_captain: {
    id: 'waiter_captain',
    label: 'Waiter / Captain',
    shortLabel: 'Captain',
    description: 'Mobile tableside ordering, firing KOTs & resolving guest alerts.',
    allowedViews: ['waiter'],
    defaultView: 'waiter',
  },
  kitchen_kds: {
    id: 'kitchen_kds',
    label: 'Kitchen Display',
    shortLabel: 'KDS Display',
    description: 'Read-only live Kitchen Display Screen showing active KOT orders and timers.',
    allowedViews: ['kds'],
    defaultView: 'kds',
  },
  delivery_staff: {
    id: 'delivery_staff',
    label: 'Delivery Staff',
    shortLabel: 'Delivery',
    description: 'Active home delivery orders, customer addresses & dispatch completion.',
    allowedViews: ['delivery'],
    defaultView: 'delivery',
  },
};
