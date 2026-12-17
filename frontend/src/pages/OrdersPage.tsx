import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  ChevronDown,
  Clock,
  CopyCheck,
  CreditCard,
  Package,
  PackageCheck,
  Radio,
  RefreshCw,
  RotateCcw,
  Truck,
  Webhook,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError, apiRequest } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { Order, OrderStatus } from '../types';
import { formatINR } from '../utils/currency';

const FULFILLMENT_STEPS: Array<{ key: OrderStatus; label: string; sub: string }> = [
  { key: 'PENDING', label: 'Order Placed', sub: 'Stock locked' },
  { key: 'PAID', label: 'Payment Paid', sub: 'Confirmed' },
  { key: 'PROCESSING', label: 'Processing', sub: 'Packing items' },
  { key: 'SHIPPED', label: 'Shipped', sub: 'In transit' },
  { key: 'DELIVERED', label: 'Delivered', sub: 'Fulfilled' },
];

function getStatusBanner(order: Order): {
  title: string;
  description: string;
  tone: string;
  icon: typeof CheckCircle2;
} {
  const paidBeforeCancel = order.stateHistory.some((h) => h.to === 'PAID');
  switch (order.status) {
    case 'PENDING':
      return {
        title: 'Payment Pending — Stock Reserved',
        description:
          'Your items are reserved for you. Please complete payment before the reservation timer expires.',
        tone: 'border-amber-300 bg-amber-50 text-amber-950',
        icon: Clock,
      };
    case 'PAYMENT_PROCESSING':
      return {
        title: 'Waiting for Payment Gateway Confirmation',
        description:
          'Your payment is in flight (simulated gateway timeout). Use the webhook panel below to confirm or fail it.',
        tone: 'border-sky-300 bg-sky-50 text-sky-950',
        icon: RefreshCw,
      };
    case 'PAID':
      return {
        title: `Payment Confirmed · ${formatINR(order.pricing.total)} Paid`,
        description:
          'Your payment succeeded! Our warehouse team will begin packing your order shortly.',
        tone: 'border-emerald-300 bg-emerald-50 text-emerald-950',
        icon: CheckCircle2,
      };
    case 'PROCESSING':
      return {
        title: 'Order is Being Prepared (Processing)',
        description:
          'Payment is confirmed and our warehouse is currently packing your items for dispatch.',
        tone: 'border-indigo-300 bg-indigo-50 text-indigo-950',
        icon: PackageCheck,
      };
    case 'SHIPPED':
      return {
        title: 'Order Shipped — On the Way',
        description: 'Your package has been handed over to our courier partner and is in transit.',
        tone: 'border-violet-300 bg-violet-50 text-violet-950',
        icon: Truck,
      };
    case 'DELIVERED':
      return {
        title: 'Order Delivered & Fulfilled',
        description: 'Your order has been successfully delivered. Thank you for shopping with us!',
        tone: 'border-[#2D6A4F]/40 bg-[#2D6A4F]/10 text-[#1B4332]',
        icon: CheckCircle2,
      };
    case 'PAYMENT_FAILED':
      return {
        title: 'Payment Failed — Order Not Placed',
        description:
          'The payment provider declined this transaction. Your reserved stock has been released and you were not charged.',
        tone: 'border-red-300 bg-red-50 text-red-950',
        icon: AlertTriangle,
      };
    case 'CANCELLED':
      return {
        title: 'Order Cancelled',
        description: paidBeforeCancel
          ? 'This order was cancelled after payment. Inventory has been restored and refund processing applies.'
          : 'This order was cancelled before payment. No charge was made and reserved inventory was released.',
        tone: 'border-stone-300 bg-stone-100 text-stone-900',
        icon: Ban,
      };
    case 'REFUNDED':
      return {
        title: `Order Refunded · ${formatINR(order.pricing.total)}`,
        description: 'Full refund has been issued and items were returned to stock.',
        tone: 'border-orange-300 bg-orange-50 text-orange-950',
        icon: RotateCcw,
      };
  }
}

function getPaymentBadge(order: Order): { label: string; cls: string } {
  const s = order.paymentInfo?.status;
  if (s === 'SUCCESS') {
    return { label: 'PAID', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
  }
  if (s === 'REFUNDED') {
    return { label: 'REFUNDED', cls: 'bg-orange-100 text-orange-800 border-orange-200' };
  }
  if (s === 'FAILED') {
    return { label: 'PAYMENT FAILED', cls: 'bg-red-100 text-red-700 border-red-200' };
  }
  if (s === 'TIMEOUT' || order.status === 'PAYMENT_PROCESSING') {
    return { label: 'AWAITING GATEWAY', cls: 'bg-sky-100 text-sky-800 border-sky-200' };
  }
  return { label: 'UNPAID', cls: 'bg-amber-100 text-amber-800 border-amber-200' };
}

export function OrdersPage() {
  const { user } = useAuth();
  const { id } = useParams();
  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastEventId, setLastEventId] = useState<string | null>(null);
  const [showDevTools, setShowDevTools] = useState(false);

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        if (id) {
          const res = await apiRequest<{ order: Order }>(`/orders/${id}`);
          setSelectedOrder(res.data.order);
        } else {
          const res = await apiRequest<{ orders: Order[] }>('/orders?mine=true');
          setOrders(res.data.orders);
        }
      } catch (err) {
        if (!silent) {
          setErrorMsg(err instanceof ApiError ? err.message : 'Unable to load orders');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [id]
  );

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    void loadData();
    const timer = setInterval(() => {
      void loadData(true);
    }, 5000);
    return () => clearInterval(timer);
  }, [user, loadData]);

  const handleCancel = async (orderId: string) => {
    setActionMsg(null);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ order: Order }>(`/orders/${orderId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled by customer via order portal' }),
      });
      setSelectedOrder(res.data.order);
      setActionMsg('Order cancelled and reserved inventory released.');
      await loadData(true);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to cancel order');
    }
  };

  const handleSimulateWebhook = async (
    orderId: string,
    eventType: 'payment.succeeded' | 'payment.failed',
    reuseEventId?: string
  ) => {
    setActionMsg(null);
    setErrorMsg(null);
    try {
      const eventId = reuseEventId ?? `evt_ui_${orderId}_${eventType}_${Date.now()}`;
      setLastEventId(eventId);
      const res = await apiRequest<{ duplicate: boolean; orderStatus: string }>(
        '/webhooks/payment',
        {
          method: 'POST',
          body: JSON.stringify({
            eventId,
            eventType,
            orderId,
          }),
        }
      );
      setActionMsg(
        res.data.duplicate
          ? `Idempotent Webhook Deduplicated! Event ${eventId} was already processed (Order remains ${res.data.orderStatus}).`
          : `Webhook ${eventType} delivered -> Order transitioned to ${res.data.orderStatus}.`
      );
      await loadData(true);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Webhook delivery failed');
    }
  };

  const handleRetryPayment = async (orderId: string) => {
    setActionMsg(null);
    setErrorMsg(null);
    try {
      await apiRequest('/payments', {
        method: 'POST',
        idempotencyKey: `retry_${orderId}_${Date.now()}`,
        body: JSON.stringify({ orderId, simulateOutcome: 'SUCCESS', paymentMethod: 'UPI' }),
      });
      setActionMsg('Payment completed successfully!');
      await loadData(true);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Payment retry failed');
    }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="font-serif-display text-3xl">Sign in to view your orders</h1>
        <Link
          to="/auth?redirect=/orders"
          className="mt-4 inline-block rounded-xl bg-[#141413] px-6 py-3 text-xs font-semibold uppercase tracking-widest text-white"
        >
          Sign In
        </Link>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-[1440px] px-4 py-12 sm:px-6 lg:px-10">
        <div className="h-56 animate-pulse rounded-3xl bg-[#EFECE6]" />
      </div>
    );
  }

  // FULL-PAGE ORDER DETAIL VIEW
  if (id && selectedOrder) {
    const canCancel = ['PENDING', 'PAYMENT_PROCESSING', 'PAID', 'PROCESSING'].includes(
      selectedOrder.status
    );
    const banner = getStatusBanner(selectedOrder);
    const BannerIcon = banner.icon;
    const payBadge = getPaymentBadge(selectedOrder);
    const isCancelledOrFailed = ['CANCELLED', 'PAYMENT_FAILED', 'REFUNDED'].includes(
      selectedOrder.status
    );

    const reachedStates = new Set(selectedOrder.stateHistory.map((h) => h.to));
    reachedStates.add(selectedOrder.status);

    return (
      <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-10 space-y-6 animate-fade-up">
        {/* Top Nav Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/orders"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#66625B] hover:text-[#141413]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to All Orders
          </Link>

          <button
            type="button"
            onClick={() => void loadData(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E2DDD5] bg-white px-3.5 py-1.5 text-[11px] font-medium text-[#2D6A4F] cursor-pointer"
          >
            <Radio className="h-3 w-3 animate-pulse" />
            Live Auto-Sync (5s)
          </button>
        </div>

        {/* Order Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E2DDD5] pb-5">
          <div>
            <span className="font-mono-tech text-[11px] uppercase tracking-[0.18em] text-[#C85A32]">
              ORDER SUMMARY &amp; TRACKING
            </span>
            <h1 className="font-serif-display mt-1 text-4xl sm:text-5xl text-[#141413]">
              {selectedOrder.orderNumber}
            </h1>
            <p className="font-mono-tech mt-1.5 text-xs text-[#66625B]">
              Placed on {new Date(selectedOrder.createdAt).toLocaleString()}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span
              className={`font-mono-tech rounded-full border px-3 py-1 text-[11px] font-semibold ${payBadge.cls}`}
            >
              PAYMENT: {payBadge.label}
            </span>
            <StatusBadge status={selectedOrder.status} />
            {canCancel && (
              <button
                type="button"
                onClick={() => void handleCancel(selectedOrder._id)}
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
              >
                Cancel Order
              </button>
            )}
          </div>
        </div>

        {actionMsg && (
          <div className="rounded-xl border border-[#2D6A4F]/30 bg-[#2D6A4F]/10 px-4 py-3 text-xs font-medium text-[#2D6A4F]">
            {actionMsg}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        {/* Clear Human-Readable Status Banner */}
        <div className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5 sm:p-6 ${banner.tone}`}>
          <div className="flex items-start gap-4">
            <div className="rounded-xl bg-white/80 p-3 shadow-xs">
              <BannerIcon className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-serif-display text-2xl sm:text-3xl leading-tight">
                {banner.title}
              </h2>
              <p className="mt-1 text-xs sm:text-sm opacity-90">{banner.description}</p>
            </div>
          </div>

          {selectedOrder.status === 'PENDING' && (
            <button
              type="button"
              onClick={() => void handleRetryPayment(selectedOrder._id)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#141413] px-5 py-3 text-xs font-semibold uppercase tracking-wider text-white hover:bg-[#C85A32] cursor-pointer"
            >
              <CreditCard className="h-4 w-4" />
              Complete Payment ({formatINR(selectedOrder.pricing.total)})
            </button>
          )}
        </div>

        {/* Visual Fulfillment Timeline (Shows Actual History + Terminal Branch if Cancelled/Failed) */}
        <div className="rounded-2xl border border-[#E2DDD5] bg-white p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#66625B]">
              Order Progress Timeline
            </h3>
            {['PENDING', 'PAYMENT_PROCESSING'].includes(selectedOrder.status) && (
              <span className="font-mono-tech inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-[11px] text-amber-800">
                <Clock className="h-3.5 w-3.5" />
                Stock lock expires at {new Date(selectedOrder.reservationExpiresAt).toLocaleTimeString()}
              </span>
            )}
          </div>

          <div
            className={`grid gap-3 ${
              isCancelledOrFailed ? 'grid-cols-2 sm:grid-cols-6' : 'grid-cols-2 sm:grid-cols-5'
            }`}
          >
            {FULFILLMENT_STEPS.map((step) => {
              const reached = reachedStates.has(step.key);
              const isCurrent = selectedOrder.status === step.key;
              return (
                <div
                  key={step.key}
                  className={`rounded-xl border p-3.5 transition-all ${
                    isCurrent
                      ? 'border-[#141413] bg-[#141413] text-white shadow-sm'
                      : reached
                        ? 'border-[#2D6A4F]/40 bg-[#2D6A4F]/10 text-[#1B4332]'
                        : 'border-[#E2DDD5] bg-[#FAF8F5] text-[#66625B] opacity-60'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono-tech text-[10px] font-bold uppercase">
                      {step.label}
                    </span>
                    {reached && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                  </div>
                  <p
                    className={`mt-1 text-[11px] ${
                      isCurrent ? 'text-stone-300' : reached ? 'text-[#2D6A4F]' : 'text-[#66625B]'
                    }`}
                  >
                    {reached ? step.sub : 'Not reached'}
                  </p>
                </div>
              );
            })}

            {isCancelledOrFailed && (
              <div
                className={`rounded-xl border p-3.5 ${
                  selectedOrder.status === 'PAYMENT_FAILED'
                    ? 'border-red-400 bg-red-600 text-white'
                    : selectedOrder.status === 'REFUNDED'
                      ? 'border-orange-400 bg-orange-600 text-white'
                      : 'border-stone-800 bg-stone-800 text-white'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono-tech text-[10px] font-bold uppercase">
                    {selectedOrder.status.replace('_', ' ')}
                  </span>
                  <XCircle className="h-3.5 w-3.5 shrink-0" />
                </div>
                <p className="mt-1 text-[11px] text-white/85">
                  {selectedOrder.inventoryReleased ? 'Stock returned' : 'Final state'}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Main 3-Column Details: Items + Payment Receipt + Shipping */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Items + Audit Log */}
          <div className="lg:col-span-7 space-y-6">
            <div className="rounded-2xl border border-[#E2DDD5] bg-white p-6 space-y-4">
              <h2 className="font-serif-display text-2xl">Ordered Items</h2>
              {selectedOrder.items.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-4 border-b border-[#E2DDD5]/60 pb-4 last:border-0 last:pb-0"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="h-16 w-14 shrink-0 overflow-hidden rounded-lg bg-[#EFECE6]">
                      {item.image && (
                        <img
                          src={item.image}
                          alt={item.productName}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#141413]">
                        {item.productName}
                      </p>
                      <p className="text-xs text-[#66625B]">
                        Size: <span className="font-semibold text-[#141413]">{item.size}</span> ·{' '}
                        Color: {item.color} · Qty: {item.quantity}
                      </p>
                      <p className="font-mono-tech text-[10px] text-[#66625B]">SKU: {item.sku}</p>
                    </div>
                  </div>

                  <div className="text-right font-mono-tech shrink-0">
                    <p className="text-sm font-semibold text-[#141413]">
                      {formatINR(item.lineSubtotal - item.lineDiscount)}
                    </p>
                    {item.lineDiscount > 0 && (
                      <p className="text-[11px] text-[#2D6A4F]">
                        -{formatINR(item.lineDiscount)} saved
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-[#E2DDD5] bg-white p-6">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#66625B]">
                Order Activity &amp; State History
              </h3>
              <div className="mt-3 space-y-2">
                {selectedOrder.stateHistory.map((h, i) => (
                  <div
                    key={i}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FAF8F5] px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-mono-tech font-semibold text-[#141413]">
                        {h.from ?? 'CREATED'} → {h.to}
                      </span>
                      {h.reason && <span className="ml-2 text-[#66625B]">· {h.reason}</span>}
                    </div>
                    <span className="font-mono-tech text-[10px] text-[#66625B]">
                      {new Date(h.at).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Payment Receipt + Totals + Shipping */}
          <div className="lg:col-span-5 space-y-6">
            {/* Payment Details Card */}
            <div className="rounded-2xl border border-[#E2DDD5] bg-white p-6 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h2 className="font-serif-display text-2xl">Payment Details</h2>
                <span
                  className={`font-mono-tech rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${payBadge.cls}`}
                >
                  {payBadge.label}
                </span>
              </div>

              <div className="space-y-2 border-t border-[#E2DDD5] pt-3">
                <div className="flex justify-between">
                  <span className="text-[#66625B]">Method</span>
                  <span className="font-mono-tech font-semibold text-[#141413]">
                    {selectedOrder.paymentInfo.method || 'CARD'} ({selectedOrder.paymentInfo.provider})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#66625B]">Gateway Status</span>
                  <span className="font-mono-tech font-semibold text-[#141413]">
                    {selectedOrder.paymentInfo.status}
                  </span>
                </div>
                {selectedOrder.paymentInfo.transactionId && (
                  <div className="flex justify-between">
                    <span className="text-[#66625B]">Transaction ID</span>
                    <span className="font-mono-tech text-[#141413]">
                      {selectedOrder.paymentInfo.transactionId}
                    </span>
                  </div>
                )}
                {selectedOrder.paymentInfo.paidAt && (
                  <div className="flex justify-between">
                    <span className="text-[#66625B]">Paid On</span>
                    <span className="font-mono-tech text-[#2D6A4F]">
                      {new Date(selectedOrder.paymentInfo.paidAt).toLocaleString()}
                    </span>
                  </div>
                )}
                {selectedOrder.paymentInfo.failureReason && (
                  <div className="rounded-lg bg-red-50 p-2 text-[11px] text-red-700">
                    {selectedOrder.paymentInfo.failureReason}
                  </div>
                )}
              </div>
            </div>

            {/* Price Breakdown Card */}
            <div className="rounded-2xl border border-[#E2DDD5] bg-white p-6 space-y-2 text-xs">
              <h2 className="font-serif-display text-2xl mb-2">Price Breakdown</h2>
              <div className="flex justify-between text-[#66625B]">
                <span>Subtotal</span>
                <span className="font-mono-tech">{formatINR(selectedOrder.pricing.subtotal)}</span>
              </div>
              <div className="flex justify-between text-[#2D6A4F]">
                <span>Discount</span>
                <span className="font-mono-tech">-{formatINR(selectedOrder.pricing.discount)}</span>
              </div>
              <div className="flex justify-between text-[#66625B]">
                <span>GST / Tax (8%)</span>
                <span className="font-mono-tech">{formatINR(selectedOrder.pricing.tax)}</span>
              </div>
              <div className="flex justify-between text-[#66625B]">
                <span>Shipping</span>
                <span className="font-mono-tech">
                  {selectedOrder.pricing.shipping === 0
                    ? 'FREE'
                    : formatINR(selectedOrder.pricing.shipping)}
                </span>
              </div>
              <div className="flex justify-between border-t border-[#E2DDD5] pt-3 text-base font-bold text-[#141413]">
                <span>Final Total</span>
                <span className="font-mono-tech">{formatINR(selectedOrder.pricing.total)}</span>
              </div>
            </div>

            {/* Shipping Card */}
            <div className="rounded-2xl border border-[#E2DDD5] bg-white p-6 text-xs space-y-1">
              <h3 className="font-semibold uppercase tracking-wider text-[#66625B] mb-2">
                Delivery Address
              </h3>
              <p className="font-semibold text-sm text-[#141413]">
                {selectedOrder.shippingAddress.fullName}
              </p>
              <p className="text-[#66625B]">{selectedOrder.shippingAddress.line1}</p>
              <p className="text-[#66625B]">
                {selectedOrder.shippingAddress.city}, {selectedOrder.shippingAddress.state}{' '}
                {selectedOrder.shippingAddress.postalCode}
              </p>
              <p className="font-mono-tech text-[#66625B] pt-1">
                {selectedOrder.shippingAddress.phone}
              </p>
            </div>
          </div>
        </div>

        {/* Gateway / Webhook Simulator (Shown prominently on PAYMENT_PROCESSING, collapsible otherwise) */}
        {(selectedOrder.status === 'PAYMENT_PROCESSING' || lastEventId || showDevTools) ? (
          <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="text-xs text-sky-950">
              <p className="flex items-center gap-1.5 font-semibold">
                <Webhook className="h-4 w-4 text-sky-700" />
                Payment Gateway Webhook Simulator (`POST /api/webhooks/payment`)
              </p>
              <p className="mt-0.5 text-sky-800">
                {selectedOrder.status === 'PAYMENT_PROCESSING'
                  ? 'Simulate an asynchronous payment webhook callback to confirm or fail this order.'
                  : 'Test sending the same webhook eventId again to confirm idempotent deduplication.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {selectedOrder.status === 'PAYMENT_PROCESSING' && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      void handleSimulateWebhook(selectedOrder._id, 'payment.succeeded')
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-[#2D6A4F] px-3 py-2 text-xs font-semibold text-white cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Webhook: Payment Succeeded
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleSimulateWebhook(selectedOrder._id, 'payment.failed')
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white cursor-pointer"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Webhook: Payment Failed
                  </button>
                </>
              )}
              {lastEventId && (
                <button
                  type="button"
                  onClick={() =>
                    void handleSimulateWebhook(
                      selectedOrder._id,
                      'payment.succeeded',
                      lastEventId
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-sky-400 bg-white px-3 py-2 text-xs font-semibold text-sky-900 cursor-pointer"
                >
                  <CopyCheck className="h-3.5 w-3.5" />
                  Re-send Duplicate Webhook
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowDevTools(true)}
              className="inline-flex items-center gap-1 text-[11px] font-mono-tech text-[#66625B] hover:text-[#141413] cursor-pointer"
            >
              <ChevronDown className="h-3.5 w-3.5" />
              Show Gateway / Idempotency Details (Key: {selectedOrder.idempotencyKey || 'N/A'})
            </button>
          </div>
        )}
      </div>
    );
  }

  // FULL-PAGE ORDER LIST VIEW
  return (
    <div className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DDD5] pb-5">
        <div>
          <span className="font-mono-tech text-[11px] uppercase tracking-[0.18em] text-[#C85A32]">
            LIVE ORDER &amp; PAYMENT TRACKING
          </span>
          <h1 className="font-serif-display mt-1 text-4xl">Your Orders</h1>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E2DDD5] bg-white px-3.5 py-1.5 text-[11px] font-medium text-[#2D6A4F]">
          <Radio className="h-3 w-3 animate-pulse" />
          Auto-updating live (5s)
        </span>
      </div>

      {orders.length === 0 ? (
        <div className="rounded-2xl border border-[#E2DDD5] bg-white p-12 text-center">
          <Package className="mx-auto h-8 w-8 text-[#66625B]" />
          <p className="font-serif-display mt-3 text-2xl">No orders yet</p>
          <Link
            to="/"
            className="mt-4 inline-block rounded-xl bg-[#141413] px-5 py-2.5 text-xs font-semibold uppercase tracking-wider text-white"
          >
            Start Shopping
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const banner = getStatusBanner(order);
            const payBadge = getPaymentBadge(order);
            const firstImage = order.items[0]?.image;
            return (
              <Link
                key={order._id}
                to={`/orders/${order._id}`}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E2DDD5] bg-white p-5 transition-all hover:border-[#141413]/50 hover:shadow-md"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className="h-16 w-14 shrink-0 overflow-hidden rounded-xl bg-[#EFECE6]">
                    {firstImage ? (
                      <img
                        src={firstImage}
                        alt={order.items[0].productName}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center">
                        <Package className="h-5 w-5 text-[#66625B]" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono-tech text-sm font-bold text-[#141413]">
                        {order.orderNumber}
                      </span>
                      <StatusBadge status={order.status} />
                      <span
                        className={`font-mono-tech rounded-full border px-2 py-0.5 text-[10px] font-semibold ${payBadge.cls}`}
                      >
                        {payBadge.label}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-[#141413]">{banner.title}</p>
                    <p className="mt-0.5 truncate text-[11px] text-[#66625B]">
                      {order.items.map((i) => `${i.productName} (${i.size}×${i.quantity})`).join(', ')} ·{' '}
                      {new Date(order.createdAt).toLocaleString()}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <p className="font-mono-tech text-lg font-bold text-[#141413]">
                    {formatINR(order.pricing.total)}
                  </p>
                  <p className="text-[11px] font-semibold text-[#C85A32]">
                    View Full Details &amp; Timeline →
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
