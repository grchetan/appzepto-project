import {
  ArrowLeft,
  ArrowRight,
  Minus,
  PackageCheck,
  Plus,
  RefreshCw,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError, apiRequest } from '../api/client';
import { useCart } from '../context/CartContext';
import { Product, ProductVariant } from '../types';
import { formatINR } from '../utils/currency';

export function ProductDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addToCart } = useCart();

  const [product, setProduct] = useState<Product | null>(null);
  const [related, setRelated] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedColor, setSelectedColor] = useState<string>('');
  const [selectedSize, setSelectedSize] = useState<string>('');
  const [quantity, setQuantity] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!id) return;
      setLoading(true);
      setError(null);
      setActionError(null);
      try {
        const res = await apiRequest<{ product: Product }>(`/products/${id}`);
        if (!active) return;
        const p = res.data.product;
        setProduct(p);
        const firstInStock = p.variants.find((v) => v.stock > 0) ?? p.variants[0];
        if (firstInStock) {
          setSelectedColor(firstInStock.color);
          setSelectedSize(firstInStock.size);
        }
        setQuantity(1);

        const listRes = await apiRequest<{ products: Product[] }>('/products?limit=4');
        if (active) {
          setRelated(listRes.data.products.filter((item) => item._id !== p._id).slice(0, 3));
        }
      } catch (err) {
        if (active) {
          setError(err instanceof ApiError ? err.message : 'Product not found');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return () => {
      active = false;
    };
  }, [id]);

  const colors = useMemo(() => {
    if (!product) return [];
    return Array.from(
      new Map(product.variants.map((v) => [v.color, v.colorHex || '#141413'])).entries()
    );
  }, [product]);

  const sizesForColor = useMemo(() => {
    if (!product) return [];
    const matching = product.variants.filter((v) => v.color === selectedColor);
    return matching.length > 0 ? matching : product.variants;
  }, [product, selectedColor]);

  const activeVariant: ProductVariant | undefined = useMemo(() => {
    if (!product) return undefined;
    return (
      product.variants.find((v) => v.color === selectedColor && v.size === selectedSize) ??
      product.variants.find((v) => v.color === selectedColor) ??
      product.variants[0]
    );
  }, [product, selectedColor, selectedSize]);

  const handleSelectColor = (color: string) => {
    setSelectedColor(color);
    setActionError(null);
    setQuantity(1);
    if (product) {
      const sameSize = product.variants.find((v) => v.color === color && v.size === selectedSize);
      if (!sameSize) {
        const firstForColor =
          product.variants.find((v) => v.color === color && v.stock > 0) ??
          product.variants.find((v) => v.color === color);
        if (firstForColor) setSelectedSize(firstForColor.size);
      }
    }
  };

  const handleAdd = async (goToCheckout = false) => {
    if (!product || !activeVariant) return;
    setActionError(null);
    setSubmitting(true);
    try {
      await addToCart(product._id, activeVariant._id, quantity);
      if (goToCheckout) {
        navigate('/checkout');
      }
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to add item to bag');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-10">
        <div className="grid gap-10 lg:grid-cols-12">
          <div className="lg:col-span-7 aspect-[4/3] animate-pulse rounded-3xl bg-[#EFECE6]" />
          <div className="lg:col-span-5 h-[520px] animate-pulse rounded-3xl bg-[#EFECE6]" />
        </div>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="mx-auto max-w-xl px-4 py-24 text-center">
        <h1 className="font-serif-display text-4xl">Product Unavailable</h1>
        <p className="mt-2 text-sm text-[#66625B]">{error ?? 'This item could not be found.'}</p>
        <Link
          to="/"
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#141413] px-6 py-3 text-xs font-semibold uppercase tracking-widest text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Catalog
        </Link>
      </div>
    );
  }

  const basePrice = Math.max(0, product.price + (activeVariant?.priceAdjustment ?? 0));
  const finalUnitPrice =
    product.discountPercent > 0
      ? Math.round(basePrice * (1 - product.discountPercent / 100) * 100) / 100
      : basePrice;
  const savings = Math.max(0, basePrice - finalUnitPrice);

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-10 space-y-16 animate-fade-up">
      {/* Breadcrumb Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2DDD5] pb-4">
        <div className="flex items-center gap-2 text-xs text-[#66625B]">
          <Link to="/" className="inline-flex items-center gap-1.5 font-semibold text-[#141413] hover:text-[#C85A32]">
            <ArrowLeft className="h-3.5 w-3.5" />
            All Products
          </Link>
          <span>/</span>
          <span>{product.category}</span>
          <span>/</span>
          <span className="text-[#141413] font-medium truncate max-w-[240px]">{product.name}</span>
        </div>

        <span className="font-mono-tech rounded-full border border-[#E2DDD5] bg-white px-3 py-1 text-[11px] text-[#66625B]">
          SKU: {activeVariant?.sku ?? product.sku}
        </span>
      </div>

      {/* Main Full-Page 2-Column Editorial Layout */}
      <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
        {/* Left: Sticky Full-Scale Imagery */}
        <div className="lg:col-span-7 lg:sticky lg:top-24 space-y-4">
          <div className="relative aspect-[4/4] sm:aspect-[5/4] overflow-hidden rounded-3xl border border-[#E2DDD5] bg-[#EFECE6]">
            <img
              src={
                product.images[0] ||
                'https://images.unsplash.com/photo-1523381210434-271e8be1f52b?auto=format&fit=crop&w=1200&q=85'
              }
              alt={product.name}
              className="h-full w-full object-cover"
            />
            <div className="absolute left-5 top-5 flex flex-wrap gap-2">
              {product.discountPercent > 0 && (
                <span className="font-mono-tech rounded-full bg-[#C85A32] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm">
                  SAVE {product.discountPercent}%
                </span>
              )}
              <span className="font-mono-tech rounded-full bg-white/95 px-3.5 py-1.5 text-xs font-semibold text-[#141413] shadow-sm">
                {product.totalSold} SOLD
              </span>
            </div>
          </div>
        </div>

        {/* Right: Structured Purchase & Variant Controls */}
        <div className="lg:col-span-5 rounded-3xl border border-[#E2DDD5] bg-white p-6 sm:p-8 space-y-6">
          <div>
            <span className="font-mono-tech text-[11px] uppercase tracking-[0.2em] text-[#C85A32]">
              {product.category}
            </span>
            <h1 className="font-serif-display mt-2 text-4xl sm:text-5xl leading-[1.06] text-[#141413]">
              {product.name}
            </h1>

            <div className="mt-4 flex flex-wrap items-baseline gap-3">
              <span className="font-mono-tech text-3xl font-bold text-[#141413]">
                {formatINR(finalUnitPrice)}
              </span>
              {product.discountPercent > 0 && (
                <>
                  <span className="font-mono-tech text-base text-[#66625B] line-through">
                    {formatINR(basePrice)}
                  </span>
                  <span className="font-mono-tech rounded-md bg-[#2D6A4F]/10 px-2 py-0.5 text-xs font-semibold text-[#2D6A4F]">
                    Save {formatINR(savings)}
                  </span>
                </>
              )}
            </div>
            <p className="mt-1 text-[11px] text-[#66625B]">
              Inclusive of quality inspection · 8% GST calculated at checkout
            </p>
          </div>

          <p className="text-sm leading-relaxed text-[#66625B] border-t border-[#E2DDD5] pt-5">
            {product.description}
          </p>

          {/* Step 1: Color Swatch Picker */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold uppercase tracking-wider text-[#141413]">
                1. Color: <span className="text-[#C85A32]">{selectedColor}</span>
              </span>
              <span className="font-mono-tech text-[11px] text-[#66625B]">
                {colors.length} finish{colors.length === 1 ? '' : 'es'}
              </span>
            </div>

            <div className="flex flex-wrap gap-2.5">
              {colors.map(([colorName, hex]) => {
                const active = colorName === selectedColor;
                return (
                  <button
                    key={colorName}
                    type="button"
                    onClick={() => handleSelectColor(colorName)}
                    className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition-all cursor-pointer ${
                      active
                        ? 'border-[#141413] bg-[#141413] text-white shadow-xs'
                        : 'border-[#E2DDD5] bg-[#FAF8F5] text-[#141413] hover:border-[#141413]'
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-black/20"
                      style={{ backgroundColor: hex }}
                    />
                    <span>{colorName}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Size Selector Matrix */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold uppercase tracking-wider text-[#141413]">
                2. Size: <span className="text-[#C85A32]">{activeVariant?.size}</span>
              </span>
              {activeVariant && (
                <span
                  className={`font-mono-tech text-[11px] font-medium ${
                    activeVariant.stock === 0
                      ? 'text-red-600'
                      : activeVariant.stock <= 5
                        ? 'text-[#B45309]'
                        : 'text-[#2D6A4F]'
                  }`}
                >
                  {activeVariant.stock} available · {activeVariant.reservedStock} reserved
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              {sizesForColor.map((variant) => {
                const selected = variant._id === activeVariant?._id;
                const out = variant.stock === 0;
                return (
                  <button
                    key={variant._id}
                    type="button"
                    disabled={out}
                    onClick={() => {
                      setSelectedSize(variant.size);
                      setQuantity(1);
                      setActionError(null);
                    }}
                    className={`flex flex-col items-center justify-center rounded-xl border py-2.5 px-2 transition-all cursor-pointer ${
                      selected
                        ? 'border-[#141413] bg-[#141413] text-white'
                        : out
                          ? 'border-[#E2DDD5] bg-[#EFECE6]/60 text-[#66625B] opacity-50 cursor-not-allowed line-through'
                          : 'border-[#E2DDD5] bg-[#FAF8F5] text-[#141413] hover:border-[#141413]'
                    }`}
                  >
                    <span className="font-mono-tech text-xs font-bold">{variant.size}</span>
                    <span
                      className={`font-mono-tech text-[9px] mt-0.5 ${
                        selected ? 'text-stone-300' : 'text-[#66625B]'
                      }`}
                    >
                      {out ? 'Sold out' : `${variant.stock} left`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {actionError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              {actionError}
            </div>
          )}

          {/* Quantity & Action Buttons */}
          <div className="space-y-3 border-t border-[#E2DDD5] pt-5">
            <div className="flex items-center gap-3">
              <div className="inline-flex items-center rounded-xl border border-[#E2DDD5] bg-[#FAF8F5]">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="px-3.5 py-3.5 text-[#66625B] hover:text-[#141413] cursor-pointer"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="font-mono-tech w-9 text-center text-sm font-semibold">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setQuantity((q) => Math.min(activeVariant?.stock || 1, q + 1))
                  }
                  className="px-3.5 py-3.5 text-[#66625B] hover:text-[#141413] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                disabled={!activeVariant || activeVariant.stock === 0 || submitting}
                onClick={() => void handleAdd(false)}
                className="flex-1 rounded-xl bg-[#141413] py-4 text-xs font-semibold uppercase tracking-widest text-white hover:bg-[#C85A32] disabled:opacity-45 transition-colors cursor-pointer"
              >
                {submitting
                  ? 'Adding...'
                  : activeVariant?.stock === 0
                    ? 'Out of Stock'
                    : `Add to Bag · ${formatINR(finalUnitPrice * quantity)}`}
              </button>
            </div>

            <button
              type="button"
              disabled={!activeVariant || activeVariant.stock === 0 || submitting}
              onClick={() => void handleAdd(true)}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#141413] bg-white py-3.5 text-xs font-semibold uppercase tracking-widest text-[#141413] hover:bg-[#EFECE6] disabled:opacity-45 transition-colors cursor-pointer"
            >
              <span>Express Checkout</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          {/* Engineering & Store Guarantees */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-[#E2DDD5] pt-5 text-xs text-[#66625B]">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#2D6A4F] mt-0.5" />
              <span>Atomic MongoDB inventory lock prevents overselling</span>
            </div>
            <div className="flex items-start gap-2.5">
              <Truck className="h-4 w-4 shrink-0 text-[#C85A32] mt-0.5" />
              <span>Complimentary shipping on orders above ₹1,499</span>
            </div>
            <div className="flex items-start gap-2.5">
              <PackageCheck className="h-4 w-4 shrink-0 text-[#141413] mt-0.5" />
              <span>15-min reservation hold during gateway checkout</span>
            </div>
            <div className="flex items-start gap-2.5">
              <RefreshCw className="h-4 w-4 shrink-0 text-[#141413] mt-0.5" />
              <span>Live order status updates from warehouse to delivery</span>
            </div>
          </div>
        </div>
      </div>

      {/* Related Products Full-Page Grid */}
      {related.length > 0 && (
        <section className="border-t border-[#E2DDD5] pt-12">
          <div className="flex items-center justify-between mb-6">
            <div>
              <span className="font-mono-tech text-[10px] uppercase tracking-[0.2em] text-[#C85A32]">
                CURATED PAIRINGS
              </span>
              <h2 className="font-serif-display text-3xl text-[#141413]">More from the Atelier</h2>
            </div>
            <Link
              to="/"
              className="text-xs font-semibold uppercase tracking-wider text-[#141413] hover:text-[#C85A32]"
            >
              View All →
            </Link>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((item) => {
              const discPrice =
                item.discountPercent > 0
                  ? Math.round(item.price * (1 - item.discountPercent / 100) * 100) / 100
                  : item.price;
              return (
                <Link
                  key={item._id}
                  to={`/product/${item.slug}`}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-[#E2DDD5] bg-white transition-all hover:-translate-y-0.5 hover:border-[#141413]/40 hover:shadow-md"
                >
                  <div className="aspect-[4/3] overflow-hidden bg-[#EFECE6]">
                    <img
                      src={item.images[0]}
                      alt={item.name}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  </div>
                  <div className="p-5 flex items-center justify-between">
                    <div>
                      <p className="font-mono-tech text-[10px] uppercase tracking-wider text-[#C85A32]">
                        {item.category}
                      </p>
                      <h3 className="font-serif-display text-xl text-[#141413]">{item.name}</h3>
                    </div>
                    <span className="font-mono-tech text-sm font-semibold text-[#141413]">
                      {formatINR(discPrice)}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
