import mongoose, { Document, Schema, Types } from 'mongoose';

export interface ICartItem {
  _id: Types.ObjectId;
  productId: Types.ObjectId;
  variantId: Types.ObjectId;
  quantity: number;
  addedAt: Date;
}

export interface ICart extends Document {
  _id: Types.ObjectId;
  userId?: Types.ObjectId;
  guestSessionId?: string;
  items: ICartItem[];
  lastActivityAt: Date;
  isAbandoned: boolean;
  abandonedNotifiedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const CartItemSchema = new Schema<ICartItem>(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    variantId: { type: Schema.Types.ObjectId, required: true },
    quantity: { type: Number, required: true, min: 1, max: 50 },
    addedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const CartSchema = new Schema<ICart>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User' },
    guestSessionId: { type: String, trim: true },
    items: { type: [CartItemSchema], default: [] },
    lastActivityAt: { type: Date, default: Date.now, index: true },
    isAbandoned: { type: Boolean, default: false, index: true },
    abandonedNotifiedAt: { type: Date },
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

CartSchema.index({ userId: 1 }, { unique: true, sparse: true });
CartSchema.index({ guestSessionId: 1 }, { unique: true, sparse: true });
CartSchema.index({ isAbandoned: 1, lastActivityAt: 1 });

export const Cart = mongoose.model<ICart>('Cart', CartSchema);
