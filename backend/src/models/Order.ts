import mongoose, { Document, Schema, Types } from 'mongoose';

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

export interface IOrderItem {
  productId: Types.ObjectId;
  variantId: Types.ObjectId;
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
}

export interface IOrderPricing {
  subtotal: number;
  discount: number;
  tax: number;
  shipping: number;
  total: number;
}

export interface IShippingAddress {
  fullName: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

export interface IStateHistoryEntry {
  from: OrderStatus | null;
  to: OrderStatus;
  reason?: string;
  actorId?: string;
  at: Date;
}

export interface IPaymentInfo {
  provider: string;
  method?: string;
  transactionId?: string;
  status: 'NONE' | 'PENDING' | 'SUCCESS' | 'FAILED' | 'TIMEOUT' | 'REFUNDED';
  simulatedOutcome?: 'SUCCESS' | 'FAILED' | 'TIMEOUT';
  paidAt?: Date;
  failureReason?: string;
}

export interface IOrder extends Document {
  _id: Types.ObjectId;
  orderNumber: string;
  userId: Types.ObjectId;
  items: IOrderItem[];
  pricing: IOrderPricing;
  shippingAddress: IShippingAddress;
  status: OrderStatus;
  stateHistory: IStateHistoryEntry[];
  reservationExpiresAt: Date;
  inventoryReleased: boolean;
  paymentInfo: IPaymentInfo;
  idempotencyKey?: string;
  createdAt: Date;
  updatedAt: Date;
}

const OrderItemSchema = new Schema<IOrderItem>(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    variantId: { type: Schema.Types.ObjectId, required: true },
    productName: { type: String, required: true },
    sku: { type: String, required: true },
    size: { type: String, required: true },
    color: { type: String, required: true },
    image: { type: String },
    unitPrice: { type: Number, required: true },
    discountPercent: { type: Number, required: true, default: 0 },
    quantity: { type: Number, required: true, min: 1 },
    lineSubtotal: { type: Number, required: true },
    lineDiscount: { type: Number, required: true },
  },
  { _id: false }
);

const OrderSchema = new Schema<IOrder>(
  {
    orderNumber: { type: String, required: true, unique: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    items: { type: [OrderItemSchema], required: true },
    pricing: {
      subtotal: { type: Number, required: true },
      discount: { type: Number, required: true },
      tax: { type: Number, required: true },
      shipping: { type: Number, required: true },
      total: { type: Number, required: true },
    },
    shippingAddress: {
      fullName: { type: String, required: true },
      phone: { type: String, required: true },
      line1: { type: String, required: true },
      line2: { type: String },
      city: { type: String, required: true },
      state: { type: String, required: true },
      postalCode: { type: String, required: true },
      country: { type: String, required: true },
    },
    status: {
      type: String,
      enum: [
        'PENDING',
        'PAYMENT_PROCESSING',
        'PAID',
        'PROCESSING',
        'SHIPPED',
        'DELIVERED',
        'PAYMENT_FAILED',
        'CANCELLED',
        'REFUNDED',
      ],
      default: 'PENDING',
      index: true,
    },
    stateHistory: {
      type: [
        {
          from: { type: String, default: null },
          to: { type: String, required: true },
          reason: { type: String },
          actorId: { type: String },
          at: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    reservationExpiresAt: { type: Date, required: true },
    inventoryReleased: { type: Boolean, default: false },
    paymentInfo: {
      provider: { type: String, default: 'MOCK_RAZORPAY_STRIPE' },
      method: { type: String, default: 'CARD' },
      transactionId: { type: String },
      status: {
        type: String,
        enum: ['NONE', 'PENDING', 'SUCCESS', 'FAILED', 'TIMEOUT', 'REFUNDED'],
        default: 'NONE',
      },
      simulatedOutcome: { type: String, enum: ['SUCCESS', 'FAILED', 'TIMEOUT'] },
      paidAt: { type: Date },
      failureReason: { type: String },
    },
    idempotencyKey: { type: String, index: true },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

OrderSchema.index({ userId: 1, createdAt: -1 });
OrderSchema.index({ status: 1, reservationExpiresAt: 1, inventoryReleased: 1 });
OrderSchema.index({ createdAt: -1 });
OrderSchema.index({ 'paymentInfo.status': 1 });

export const Order = mongoose.model<IOrder>('Order', OrderSchema);
