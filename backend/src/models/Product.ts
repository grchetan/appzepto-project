import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IProductVariant {
  _id: Types.ObjectId;
  sku: string;
  size: string;
  color: string;
  colorHex?: string;
  priceAdjustment: number;
  stock: number;
  reservedStock: number;
}

export interface IProduct extends Document {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  description: string;
  images: string[];
  category: string;
  price: number;
  discountPercent: number;
  sku: string;
  isActive: boolean;
  variants: IProductVariant[];
  totalSold: number;
  createdAt: Date;
  updatedAt: Date;
}

const ProductVariantSchema = new Schema<IProductVariant>(
  {
    sku: { type: String, required: true, trim: true, uppercase: true },
    size: { type: String, required: true, trim: true },
    color: { type: String, required: true, trim: true },
    colorHex: { type: String, trim: true, default: '#141413' },
    priceAdjustment: { type: Number, default: 0 },
    stock: { type: Number, required: true, min: 0, default: 0 },
    reservedStock: { type: Number, required: true, min: 0, default: 0 },
  },
  { _id: true }
);

const ProductSchema = new Schema<IProduct>(
  {
    name: { type: String, required: true, trim: true, maxlength: 160 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    description: { type: String, required: true, trim: true, maxlength: 2500 },
    images: { type: [String], default: [] },
    category: { type: String, required: true, trim: true, index: true },
    price: { type: Number, required: true, min: 0 },
    discountPercent: { type: Number, min: 0, max: 90, default: 0 },
    sku: { type: String, required: true, unique: true, uppercase: true, trim: true },
    isActive: { type: Boolean, default: true, index: true },
    variants: { type: [ProductVariantSchema], required: true, default: [] },
    totalSold: { type: Number, default: 0, index: true },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform(_doc, ret: Record<string, unknown>) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

ProductSchema.index({ name: 'text', description: 'text', category: 'text', sku: 'text' });
ProductSchema.index({ isActive: 1, category: 1, createdAt: -1 });
ProductSchema.index({ 'variants.sku': 1 });
ProductSchema.index({ 'variants.stock': 1 });

export const Product = mongoose.model<IProduct>('Product', ProductSchema);
