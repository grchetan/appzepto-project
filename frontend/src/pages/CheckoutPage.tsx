import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  Key,
  Lock,
  RefreshCw,
  Smartphone,
} from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError, apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { Order } from '../types';
import { formatINR } from '../utils/currency';

type PaymentOutcome = 'SUCCESS' | 'FAILED' | 'TIMEOUT';
type PaymentMethod = 'UPI' | 'CARD' | 'NETBANKING';

export function CheckoutPage() {
  const { user } = useAuth();
  const { cart, refreshCart } = useCart();
  const navigate = useNavigate();

  const defaultAddr = user?.addresses.find((a) => a.isDefault) ?? user?.addresses[0];

  const [shipping, setShipping] = useState({
    fullName: defaultAddr?.fullName || user?.name || '',
    phone: defaultAddr?.phone || user?.phone || '+91-98111-01999',
    line1: defaultAddr?.line1 || '',
    line2: defaultAddr?.line2 || '',
    city: defaultAddr?.city || '',
    state: defaultAddr?.state || '',
    postalCode: defaultAddr?.postalCode || '',
    country: defaultAddr?.country || 'IN',
  });

  useEffect(() => {
    if (defaultAddr) {
      setShipping({
        fullName: defaultAddr.fullName,
        phone: defaultAddr.phone,
        line1: defaultAddr.line1,
        line2: defaultAddr.line2 || '',
        city: defaultAddr.city,
        state: defaultAddr.state,
        postalCode: defaultAddr.postalCode,
        country: defaultAddr.country || 'IN',
      });
    }
  }, [defaultAddr?._id]);

  const [idempotencyKey, setIdempotencyKey] = useState(() => `idem_${crypto.randomUUID()}`);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [upiId, setUpiId] = useState('customer@okaxis');
  const [simulateOutcome, setSimulateOutcome] = useState<PaymentOutcome>('SUCCESS');
  const [submitting, setSubmitting] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<Order | null>(null);
  const [statusLog, setStatusLog] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="font-serif-display text-3xl">Sign in required for checkout</h1>
        <Link
          to="/auth?redirect=/checkout"
          className="mt-4 inline-block rounded-xl bg-[#141413] px-6 py-3 text-xs font-semibold uppercase tracking-widest text-white"
        >
          Sign In
        </Link>
      </div>
    );
  }

  if (!cart || cart.items.length === 0) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="font-serif-display text-3xl">Your bag is empty</h1>
        <p className="mt-2 text-xs text-[#66625B]">Add items before proceeding to checkout.</p>
        <Link
          to="/"
          className="mt-5 inline-block rounded-xl bg-[#141413] px-6 py-3 text-xs font-semibold uppercase tracking-widest text-white"
        >
          Browse Catalog
        </Link>
      </div>
    );
  }

  const handleCheckout = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    setStatusLog(['1. Creating Order with Idempotency-Key & locking MongoDB inventory...']);

    try {
      const orderRes = await apiRequest<{ order: Order }>('/orders', {
        method: 'POST',
        idempotencyKey,
        body: JSON.stringify({
          shippingAddress: shipping,
          clearCart: true,
        }),
      });

      const order = orderRes.data.order;
      setCreatedOrder(order);
      setStatusLog((prev) => [
        ...prev,
        `2. Order ${order.orderNumber} reserved (${orderRes.meta.idempotentReplay ? 'IDEMPOTENT REPLAY' : 'NEW'}). Total: ${formatINR(order.pricing.total)}`,
        `3. Authorizing ${paymentMethod} payment via Gateway (Outcome: ${simulateOutcome})...`,
      ]);

      try {
        await apiRequest('/payments', {
          method: 'POST',
          idempotencyKey: `pay_${idempotencyKey}`,
          body: JSON.stringify({
            orderId: order._id,
            simulateOutcome,
            paymentMethod,
          }),
        });
        await refreshCart();
        navigate(`/orders/${order._id}`);
      } catch (payErr) {
        await refreshCart();
        if (payErr instanceof ApiError && (payErr.status === 402 || payErr.status === 504)) {
          navigate(`/orders/${order._id}`);
          return;
        }
        throw payErr;
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Checkout failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTestIdempotentReplay = async () => {
    setError(null);
    try {
      const res = await apiRequest<{ order: Order }>('/orders', {
        method: 'POST',
        idempotencyKey,
        body: JSON.stringify({
          shippingAddress: shipping,
          clearCart: true,
        }),
      });
      setCreatedOrder(res.data.order);
      setStatusLog((prev) => [
        ...prev,
        `REPLAY CHECK -> X-Idempotent-Replay: ${res.meta.idempotentReplay} | Returned existing Order ${res.data.order.orderNumber} (no duplicate order created)`,
      ]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Replay test failed');
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8">
        <span className="font-mono-tech text-[11px] uppercase tracking-[0.18em] text-[#C85A32]">
          ATOMIC INVENTORY LOCK · SERVER-VERIFIED PRICING (INR)
        </span>
        <h1 className="font-serif-display mt-1 text-4xl">Checkout &amp; Payment Gateway</h1>
      </div>

      <form onSubmit={handleCheckout} className="grid gap-8 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-6">
          {/* Saved Address Quick Selector */}
          {user.addresses.length > 0 && (
            <div className="rounded-2xl border border-[#E2DDD5] bg-white p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#66625B]">
                Saved Addresses
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {user.addresses.map((addr) => (
                  <button
                    key={addr._id}
                    type="button"
                    onClick={() =>
                      setShipping({
                        fullName: addr.fullName,
                        phone: addr.phone,
                        line1: addr.line1,
                        line2: addr.line2 || '',
                        city: addr.city,
                        state: addr.state,
                        postalCode: addr.postalCode,
                        country: addr.country || 'IN',
                      })
                    }
                    className="rounded-xl border border-[#E2DDD5] bg-[#FAF8F5] px-3 py-2 text-left text-xs hover:border-[#141413] cursor-pointer"
                  >
                    <span className="font-semibold text-[#141413]">{addr.label}</span>
                    <span className="ml-2 text-[#66625B]">{addr.line1}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Shipping Details */}
          <div className="rounded-2xl border border-[#E2DDD5] bg-white p-6">
            <h2 className="font-serif-display text-2xl">Shipping Destination</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold">Full Name</label>
                <input
                  required
                  value={shipping.fullName}
                  onChange={(e) => setShipping({ ...shipping, fullName: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#E2DDD5] px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">Phone</label>
                <input
                  required
                  value={shipping.phone}
                  onChange={(e) => setShipping({ ...shipping, phone: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#E2DDD5] px-3.5 py-2.5 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold">Address Line 1</label>
                <input
                  required
                  value={shipping.line1}
                  onChange={(e) => setShipping({ ...shipping, line1: e.target.value })}
                  placeholder="42 Indiranagar 100ft Road"
                  className="mt-1 w-full rounded-xl border border-[#E2DDD5] px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">City</label>
                <input
                  required
                  value={shipping.city}
                  onChange={(e) => setShipping({ ...shipping, city: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#E2DDD5] px-3.5 py-2.5 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold">State</label>
                  <input
                    required
                    value={shipping.state}
                    onChange={(e) => setShipping({ ...shipping, state: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#E2DDD5] px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold">PIN / Postal Code</label>
                  <input
                    required
                    value={shipping.postalCode}
                    onChange={(e) => setShipping({ ...shipping, postalCode: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#E2DDD5] px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Live Payment Gateway Simulator */}
          <div className="rounded-2xl border border-[#E2DDD5] bg-white p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-serif-display text-2xl">Payment Gateway</h2>
                <p className="text-xs text-[#66625B]">
                  Choose payment rail &amp; gateway test outcome (SUCCESS / FAILED / TIMEOUT)
                </p>
              </div>
              <span className="font-mono-tech rounded-full bg-[#141413] px-3 py-1 text-[10px] font-semibold text-white">
                LIVE GATEWAY SANDBOX
              </span>
            </div>

            {/* Payment Method Tabs */}
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'UPI', label: 'UPI / QR', icon: Smartphone },
                  { id: 'CARD', label: 'Card', icon: CreditCard },
                  { id: 'NETBANKING', label: 'NetBanking', icon: Building2 },
                ] as const
              ).map((m) => {
                const Icon = m.icon;
                const active = paymentMethod === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMethod(m.id)}
                    className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold transition-all cursor-pointer ${
                      active
                        ? 'border-[#141413] bg-[#141413] text-white'
                        : 'border-[#E2DDD5] bg-[#FAF8F5] text-[#141413] hover:border-[#141413]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Method Specific Mock Fields */}
            {paymentMethod === 'UPI' && (
              <div className="rounded-xl border border-[#E2DDD5] bg-[#FAF8F5] p-3.5">
                <label className="block text-[11px] font-semibold text-[#66625B]">
                  Mock UPI ID / VPA
                </label>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  className="font-mono-tech mt-1 w-full rounded-lg border border-[#E2DDD5] bg-white px-3 py-2 text-xs"
                />
              </div>
            )}

            {paymentMethod === 'CARD' && (
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#E2DDD5] bg-[#FAF8F5] p-3.5 text-xs">
                <div className="col-span-2">
                  <label className="block text-[11px] font-semibold text-[#66625B]">
                    Mock Card Number
                  </label>
                  <input
                    readOnly
                    value="4242 •••• •••• 4242"
                    className="font-mono-tech mt-1 w-full rounded-lg border border-[#E2DDD5] bg-white px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#66625B]">Expiry</label>
                  <input
                    readOnly
                    value="12/29"
                    className="font-mono-tech mt-1 w-full rounded-lg border border-[#E2DDD5] bg-white px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#66625B]">CVV</label>
                  <input
                    readOnly
                    value="•••"
                    className="font-mono-tech mt-1 w-full rounded-lg border border-[#E2DDD5] bg-white px-3 py-2"
                  />
                </div>
              </div>
            )}

            {paymentMethod === 'NETBANKING' && (
              <div className="rounded-xl border border-[#E2DDD5] bg-[#FAF8F5] p-3.5 text-xs">
                <label className="block text-[11px] font-semibold text-[#66625B]">
                  Select Bank (Sandbox)
                </label>
                <select className="mt-1 w-full rounded-lg border border-[#E2DDD5] bg-white px-3 py-2">
                  <option>HDFC Bank (Mock Sandbox)</option>
                  <option>ICICI Bank (Mock Sandbox)</option>
                  <option>SBI NetBanking (Mock Sandbox)</option>
                </select>
              </div>
            )}

            {/* Gateway Outcome Selector */}
            <div>
              <p className="text-xs font-semibold text-[#141413]">
                Simulated Gateway Response
              </p>
              <div className="mt-2 grid gap-3 sm:grid-cols-3">
                {(
                  [
                    {
                      val: 'SUCCESS',
                      title: 'SUCCESS',
                      desc: 'PAID · Commits stock & sends email job',
                      icon: CheckCircle2,
                      color: 'text-[#2D6A4F]',
                    },
                    {
                      val: 'FAILED',
                      title: 'FAILED',
                      desc: 'PAYMENT_FAILED · Releases reserved stock',
                      icon: AlertTriangle,
                      color: 'text-red-600',
                    },
                    {
                      val: 'TIMEOUT',
                      title: 'TIMEOUT (504)',
                      desc: 'PAYMENT_PROCESSING · Resolve via webhook',
                      icon: Clock,
                      color: 'text-amber-700',
                    },
                  ] as const
                ).map((opt) => {
                  const Icon = opt.icon;
                  const active = simulateOutcome === opt.val;
                  return (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => setSimulateOutcome(opt.val)}
                      className={`rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                        active
                          ? 'border-[#141413] bg-[#FAF8F5] ring-1 ring-[#141413]'
                          : 'border-[#E2DDD5] hover:border-[#141413]/40'
                      }`}
                    >
                      <div className={`flex items-center gap-1.5 text-xs font-bold ${opt.color}`}>
                        <Icon className="h-4 w-4" />
                        <span>{opt.title}</span>
                      </div>
                      <p className="mt-1.5 text-[11px] leading-snug text-[#66625B]">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Idempotency-Key Control */}
            <div className="border-t border-[#E2DDD5] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-[#141413]">
                  <Key className="h-3.5 w-3.5 text-[#C85A32]" />
                  Idempotency-Key Header
                </label>
                <div className="flex items-center gap-3">
                  {createdOrder && (
                    <button
                      type="button"
                      onClick={() => void handleTestIdempotentReplay()}
                      className="text-[11px] font-semibold text-[#2D6A4F] hover:underline cursor-pointer"
                    >
                      Test Replay Same Key
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIdempotencyKey(`idem_${crypto.randomUUID()}`)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#C85A32] hover:underline cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Regenerate
                  </button>
                </div>
              </div>
              <input
                type="text"
                value={idempotencyKey}
                onChange={(e) => setIdempotencyKey(e.target.value)}
                className="font-mono-tech mt-1.5 w-full rounded-xl border border-[#E2DDD5] bg-[#FAF8F5] px-3 py-2 text-xs text-[#141413]"
              />
            </div>
          </div>
        </div>

        {/* Order Summary Column */}
        <div className="lg:col-span-5">
          <div className="sticky top-24 rounded-2xl border border-[#E2DDD5] bg-white p-6 space-y-5">
            <h2 className="font-serif-display text-2xl">Order Summary</h2>

            <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
              {cart.items.map((item) => (
                <div key={item._id} className="flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#141413]">
                      {item.productName} × {item.quantity}
                    </p>
                    <p className="text-[#66625B]">
                      Size: {item.size} / {item.color}
                    </p>
                  </div>
                  <span className="font-mono-tech font-medium">{formatINR(item.lineNet)}</span>
                </div>
              ))}
            </div>

            <div className="space-y-2 border-t border-[#E2DDD5] pt-4 text-xs">
              <div className="flex justify-between text-[#66625B]">
                <span>Subtotal</span>
                <span className="font-mono-tech">{formatINR(cart.summary.subtotal)}</span>
              </div>
              <div className="flex justify-between text-[#2D6A4F]">
                <span>Discount</span>
                <span className="font-mono-tech">-{formatINR(cart.summary.discount)}</span>
              </div>
              <div className="flex justify-between text-[#66625B]">
                <span>GST / Tax (8%)</span>
                <span className="font-mono-tech">{formatINR(cart.summary.tax)}</span>
              </div>
              <div className="flex justify-between text-[#66625B]">
                <span>Shipping</span>
                <span className="font-mono-tech">
                  {cart.summary.shipping === 0 ? 'FREE' : formatINR(cart.summary.shipping)}
                </span>
              </div>
              <div className="flex justify-between border-t border-[#E2DDD5] pt-3 text-base font-bold text-[#141413]">
                <span>Final Total (Server Verified)</span>
                <span className="font-mono-tech">{formatINR(cart.summary.total)}</span>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                {error}
              </div>
            )}

            {statusLog.length > 0 && (
              <div className="rounded-xl bg-[#141413] p-3 font-mono-tech text-[11px] text-stone-200 space-y-1">
                {statusLog.map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#141413] py-4 text-xs font-semibold uppercase tracking-widest text-white hover:bg-[#C85A32] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <CreditCard className="h-4 w-4" />
              <span>
                {submitting
                  ? 'Reserving & Processing...'
                  : `Pay ${formatINR(cart.summary.total)} via ${paymentMethod}`}
              </span>
            </button>

            <div className="flex items-center justify-center gap-1.5 text-[11px] text-[#66625B]">
              <Lock className="h-3 w-3" />
              <span>Prices are computed exclusively on the server</span>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
