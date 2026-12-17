import { ArrowRight, Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { formatINR } from '../utils/currency';

export function CartDrawer() {
  const { cart, drawerOpen, setDrawerOpen, updateQuantity, removeItem } = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!drawerOpen) return null;

  const handleQty = async (itemId: string, nextQty: number) => {
    setErrorMsg(null);
    try {
      await updateQuantity(itemId, nextQty);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to update quantity');
    }
  };

  const handleCheckout = () => {
    setDrawerOpen(false);
    if (!user) {
      navigate('/auth?redirect=/checkout');
    } else {
      navigate('/checkout');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-[#141413]/45 backdrop-blur-xs transition-opacity"
        onClick={() => setDrawerOpen(false)}
      />

      <aside className="relative z-10 flex h-full w-full max-w-md flex-col bg-[#FAF8F5] shadow-2xl border-l border-[#E2DDD5]">
        <div className="flex items-center justify-between border-b border-[#E2DDD5] px-6 py-5">
          <div>
            <h2 className="font-serif-display text-2xl">Your Bag</h2>
            <p className="font-mono-tech text-[11px] uppercase tracking-wider text-[#66625B]">
              {cart?.itemCount ?? 0} {(cart?.itemCount ?? 0) === 1 ? 'item' : 'items'} · Persisted
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className="rounded-full p-2 text-[#66625B] hover:bg-[#EFECE6] hover:text-[#141413] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="mx-6 mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {!cart || cart.items.length === 0 ? (
            <div className="flex h-64 flex-col items-center justify-center text-center">
              <div className="mb-3 rounded-full bg-[#EFECE6] p-4 text-[#66625B]">
                <ShoppingBag className="h-6 w-6" />
              </div>
              <p className="font-serif-display text-xl">Your bag is empty</p>
              <p className="mt-1 text-xs text-[#66625B]">
                Explore the collection to add tailored goods.
              </p>
            </div>
          ) : (
            cart.items.map((item) => (
              <div
                key={item._id}
                className="flex gap-4 rounded-xl border border-[#E2DDD5] bg-white p-3.5"
              >
                <div className="h-20 w-18 shrink-0 overflow-hidden rounded-lg bg-[#EFECE6]">
                  {item.image ? (
                    <img
                      src={item.image}
                      alt={item.productName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-[#66625B]">
                      No img
                    </div>
                  )}
                </div>

                <div className="flex flex-1 flex-col justify-between min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        to={`/product/${item.slug}`}
                        onClick={() => setDrawerOpen(false)}
                        className="block truncate text-sm font-semibold text-[#141413] hover:text-[#C85A32]"
                      >
                        {item.productName}
                      </Link>
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs text-[#66625B]">
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-full border border-black/15"
                          style={{ backgroundColor: item.colorHex || '#141413' }}
                        />
                        <span>
                          {item.size} / {item.color}
                        </span>
                      </div>
                      <p className="font-mono-tech mt-0.5 text-[10px] text-[#66625B]">
                        {item.sku} · {item.availableStock} in stock
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void removeItem(item._id)}
                      className="text-[#66625B] hover:text-red-600 cursor-pointer"
                      aria-label="Remove item"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-2 flex items-center justify-between">
                    <div className="inline-flex items-center rounded-lg border border-[#E2DDD5] bg-[#FAF8F5]">
                      <button
                        type="button"
                        onClick={() => void handleQty(item._id, item.quantity - 1)}
                        className="px-2 py-1 text-[#66625B] hover:text-[#141413] cursor-pointer"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="font-mono-tech px-2.5 text-xs font-medium">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleQty(item._id, item.quantity + 1)}
                        className="px-2 py-1 text-[#66625B] hover:text-[#141413] cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>

                    <div className="text-right">
                      <p className="font-mono-tech text-sm font-semibold">
                        {formatINR(item.lineNet)}
                      </p>
                      {item.lineDiscount > 0 && (
                        <p className="font-mono-tech text-[10px] text-[#2D6A4F]">
                          -{formatINR(item.lineDiscount)} off
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {cart && cart.items.length > 0 && (
          <div className="border-t border-[#E2DDD5] bg-white px-6 py-5 space-y-3">
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-[#66625B]">
                <span>Subtotal</span>
                <span className="font-mono-tech">{formatINR(cart.summary.subtotal)}</span>
              </div>
              {cart.summary.discount > 0 && (
                <div className="flex justify-between text-[#2D6A4F]">
                  <span>Discount</span>
                  <span className="font-mono-tech">-{formatINR(cart.summary.discount)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#66625B]">
                <span>GST / Tax (8%)</span>
                <span className="font-mono-tech">{formatINR(cart.summary.tax)}</span>
              </div>
              <div className="flex justify-between text-[#66625B]">
                <span>Shipping {cart.summary.shipping === 0 ? '(Free above ₹1,499)' : ''}</span>
                <span className="font-mono-tech">
                  {cart.summary.shipping === 0 ? 'FREE' : formatINR(cart.summary.shipping)}
                </span>
              </div>
              <div className="flex justify-between border-t border-[#E2DDD5] pt-2 text-sm font-semibold text-[#141413]">
                <span>Estimated Total</span>
                <span className="font-mono-tech">{formatINR(cart.summary.total)}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCheckout}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#141413] px-5 py-3.5 text-xs font-semibold uppercase tracking-widest text-white hover:bg-[#C85A32] transition-colors cursor-pointer"
            >
              <span>{user ? 'Proceed to Checkout' : 'Sign In & Checkout'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
