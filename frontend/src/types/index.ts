export type UserRole = 'CUSTOMER' | 'ADMIN';

export interface Address {
  _id: string;
  label: string;
  fullName: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  isDefault: boolean;
}

export interface User {
  _id: string;
  name: string;
  email: string;
  role: UserRole;
  phone?: string;
  addresses: Address[];
}

export interface ProductVariant {
  _id: string;
  sku: string;
  size: string;
  color: string;
  colorHex?: string;
  priceAdjustment: number;
  stock: number;
  reservedStock: number;
}

export interface Product {
  _id: string;
  name: string;
  slug: string;
  description: string;
  images: string[];
  category: string;
  price: number;
  discountPercent: number;
  sku: string;
  isActive: boolean;
  variants: ProductVariant[];
  totalSold: number;
  createdAt: string;
}

export interface CartItem {
  _id: string;
  productId: string;
  variantId: string;
  productName: string;
  slug: string;
  image: string | null;
  sku: string;
  size: string;
  color: string;
  colorHex?: string;
  unitPrice: number;
  discountPercent: number;
  availableStock: number;
  quantity: number;
  lineSubtotal: number;
  lineDiscount: number;
  lineNet: number;
}

export interface CartData {
  cartId: string;
  items: CartItem[];
  itemCount: number;
  summary: {
    subtotal: number;
    discount: number;
    tax: number;
    shipping: number;
    total: number;
  };
  isAbandoned: boolean;
  lastActivityAt: string;
}

export type OrderStatus =
  | 'PENDING'
  | 'PAYMENT_PROCESSING'
  | 'PAID'
  | 'PROCESSING'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'PAYMENT_FAILED'
  | 'CANCELLED'
  | 'REFUNDED';

export interface Order {
  _id: string;
  orderNumber: string;
  userId:
    | string
    | {
        _id: string;
        name: string;
        email: string;
        phone?: string;
      };
  items: Array<{
    productId: string;
    variantId: string;
    productName: string;
    sku: string;
    size: string;
    color: string;
    image?: string;
    unitPrice: number;
    discountPercent: number;
    quantity: number;
    lineSubtotal: number;
    lineDiscount: number;
  }>;
  pricing: {
    subtotal: number;
    discount: number;
    tax: number;
    shipping: number;
    total: number;
  };
  shippingAddress: {
    fullName: string;
    phone: string;
    line1: string;
    line2?: string;
    city: string;
    state: string;
    postalCode: string;
    country: string;
  };
  status: OrderStatus;
  stateHistory: Array<{
    from: OrderStatus | null;
    to: OrderStatus;
    reason?: string;
    actorId?: string;
    at: string;
  }>;
  reservationExpiresAt: string;
  inventoryReleased: boolean;
  paymentInfo: {
    provider: string;
    method?: string;
    transactionId?: string;
    status: string;
    simulatedOutcome?: string;
    paidAt?: string;
    failureReason?: string;
  };
  idempotencyKey?: string;
  createdAt: string;
}

export interface AdminDashboardData {
  metrics: {
    totalOrders: number;
    revenue: number;
    pendingOrders: number;
    failedPayments: number;
    lowStockCount: number;
  };
  salesAnalytics: Array<{
    date: string;
    revenue: number;
    orders: number;
  }>;
  lowStockProducts: Array<{
    _id: string;
    name: string;
    sku: string;
    category: string;
    lowVariants: ProductVariant[];
  }>;
  topProducts: Product[];
  orders: Order[];
  products: Product[];
  recentJobLogs: Array<{
    _id: string;
    jobType: string;
    queueBackend: string;
    referenceId: string;
    status: string;
    details: Record<string, unknown>;
    createdAt: string;
  }>;
  systemStatus: {
    queue: { backend: string; redisConnected: boolean };
    cache: { size: number; hits: number; misses: number };
  };
}
