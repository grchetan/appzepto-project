import { Check, Minus, Plus, ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import { ApiError } from '../api/client';
import { useCart } from '../context/CartContext';
import { Product } from '../types';
import { formatINR } from '../utils/currency';

interface ProductModalProps {
  product: Product | null;
  onClose: () => void;
}

export function ProductModal({ product, onClose }: ProductModalProps) {
  const { addToCart } = useCart();
  const [selectedVariantId, setSelectedVariantId] = useState<string>(
    product?.variants[0]?._id ?? ''
  );
  const [quantity, setQuantity] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!product) return null;

  const activeVariant =
    product.variants.find((v) => v._id === selectedVariantId) ?? product.variants[0];

  const basePrice = Math.max(0, product.price + (activeVariant?.priceAdjustment ?? 0));
  const finalUnitPrice =
    product.discountPercent > 0
      ? Math.round(basePrice * (1 - product.discountPercent / 100) * 100) / 100
      : basePrice;

  const handleAdd = async () => {
    if (!activeVariant) return;
    setError(null);
    setSubmitting(true);
    try {
      await addToCart(product._id, activeVariant._id, quantity);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to add to bag');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-[#141413]/55 backdrop-blur-xs"
        onClick={onClose}
      />

      <div className="relative z-10 grid w-full max-w-3xl overflow-hidden rounded-2xl border border-[#E2DDD5] bg-[#FAF8F5] shadow-2xl md:grid-cols-2 animate-fade-up">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 z-20 rounded-full bg-white/90 p-2 text-[#141413] shadow-sm hover:bg-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="relative aspect-square md:aspect-auto bg-[#EFECE6]">
          <img
            src={
              product.images[0] ||
              'https://images.unsplash.com/photo-1523381210434-271e8be1f52b?auto=format&fit=crop&w=900&q=80'
            }
            alt={product.name}
            className="h-full w-full object-cover"
          />
          {product.discountPercent > 0 && (
            <span className="font-mono-tech absolute left-4 top-4 rounded-full bg-[#C85A32] px-3 py-1 text-[11px] font-semibold text-white">
              -{product.discountPercent}% OFF
            </span>
          )}
        </div>

        <div className="flex flex-col justify-between p-6 sm:p-8">
          <div>
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-[11px] uppercase tracking-[0.18em] text-[#C85A32]">
                {product.category}
              </span>
              <span className="font-mono-tech text-[11px] text-[#66625B]">
                {activeVariant?.sku ?? product.sku}
              </span>
            </div>

            <h2 className="font-serif-display mt-2 text-3xl leading-tight text-[#141413]">
              {product.name}
            </h2>

            <div className="mt-3 flex items-baseline gap-3">
              <span className="font-mono-tech text-2xl font-semibold text-[#141413]">
                {formatINR(finalUnitPrice)}
              </span>
              {product.discountPercent > 0 && (
                <span className="font-mono-tech text-sm text-[#66625B] line-through">
                  {formatINR(basePrice)}
                </span>
              )}
            </div>

            <p className="mt-3 text-sm leading-relaxed text-[#66625B]">{product.description}</p>

            <div className="mt-6">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold uppercase tracking-wider text-[#141413]">
                  Select Variant (Size / Color)
                </span>
                {activeVariant && (
                  <span
                    className={`font-mono-tech text-[11px] ${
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

              <div className="mt-2.5 grid grid-cols-2 gap-2">
                {product.variants.map((variant) => {
                  const selected = variant._id === activeVariant?._id;
                  const outOfStock = variant.stock === 0;
                  return (
                    <button
                      key={variant._id}
                      type="button"
                      disabled={outOfStock}
                      onClick={() => {
                        setSelectedVariantId(variant._id);
                        setQuantity(1);
                        setError(null);
                      }}
                      className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition-all cursor-pointer ${
                        selected
                          ? 'border-[#141413] bg-[#141413] text-white'
                          : outOfStock
                            ? 'border-[#E2DDD5] bg-[#EFECE6]/60 text-[#66625B] opacity-55 cursor-not-allowed'
                            : 'border-[#E2DDD5] bg-white text-[#141413] hover:border-[#141413]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-3 w-3 shrink-0 rounded-full border border-white/40"
                          style={{ backgroundColor: variant.colorHex || '#141413' }}
                        />
                        <span className="truncate font-medium">
                          {variant.size} / {variant.color}
                        </span>
                      </div>
                      {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[#C85A32]" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="mt-6 space-y-3 border-t border-[#E2DDD5] pt-5">
            {error && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
            )}

            <div className="flex items-center gap-3">
              <div className="inline-flex items-center rounded-xl border border-[#E2DDD5] bg-white">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="px-3 py-3 text-[#66625B] hover:text-[#141413] cursor-pointer"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="font-mono-tech w-8 text-center text-sm font-semibold">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setQuantity((q) => Math.min(activeVariant?.stock || 1, q + 1))
                  }
                  className="px-3 py-3 text-[#66625B] hover:text-[#141413] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                disabled={!activeVariant || activeVariant.stock === 0 || submitting}
                onClick={handleAdd}
                className="flex-1 rounded-xl bg-[#141413] py-3.5 text-xs font-semibold uppercase tracking-widest text-white hover:bg-[#C85A32] disabled:opacity-45 transition-colors cursor-pointer"
              >
                {submitting
                  ? 'Adding...'
                  : activeVariant?.stock === 0
                    ? 'Out of Stock'
                    : `Add to Bag · ${formatINR(finalUnitPrice * quantity)}`}
              </button>
            </div>

            <div className="flex items-center gap-2 text-[11px] text-[#66625B]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#2D6A4F]" />
              <span>Atomic inventory lock applied at checkout · 15-min reservation hold</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
