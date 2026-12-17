import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  CopyCheck,
  Package,
  Radio,
  RefreshCw,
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

const HAPPY_FLOW: OrderStatus[] = [
  'PENDING',
  'PAYMENT_PROCESSING',
  'PAID',
  'PROCESSING',
  'SHIPPED',
  'DELIVERED',
];

const FRIENDLY_STATUS_COPY: Record<OrderStatus, string> = {
  PENDING: 'Inventory reserved — awaiting payment confirmation.',
  PAYMENT_PROCESSING: 'Payment gateway processing — awaiting webhook or completion.',
  PAID: 'Payment confirmed! Waiting for store team to start packing.',
  PROCESSING: 'Your order is currently being packed & processed by the warehouse.',
  SHIPPED: 'Order has been dispatched and is in transit to your address.',
  DELIVERED: 'Order fulfilled and delivered!',
  PAYMENT_FAILED: 'Payment failed — reserved inventory was automatically released.',
  CANCELLED: 'Order cancelled and inventory released.',
  REFUNDED: 'Order refunded and inventory restored.',
};

export function OrdersPage() {
  const { user } = useAuth();
  const { id } = useParams();
  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastEventId, setLastEventId] = useState<string | null>(null);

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
    // Live poll every 5s so Admin status transitions (PROCESSING -> SHIPPED -> DELIVERED) appear automatically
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
      <div className="mx-auto max-w-5xl px-4 py-12">
        <div className="h-48 animate-pulse rounded-2xl bg-[#EFECE6]" />
      </div>
    );
  }

  if (id && selectedOrder) {
    const canCancel = ['PENDING', 'PAYMENT_PROCESSING', 'PAID', 'PROCESSING'].includes(
      selectedOrder.status
    );

    return (
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
        <div className="flex items-center justify-between">
          <Link
            to="/orders"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#66625B] hover:text-[#141413]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Orders
          </Link>

          <button
            type="button"
            onClick={() => void loadData(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E2DDD5] bg-white px-3 py-1 text-[11px] font-medium text-[#2D6A4F] cursor-pointer"
          >
            <Radio className="h-3 w-3 animate-pulse" />
            Live Sync Active (5s)
          </button>
        </div>

        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E2DDD5] pb-5">
          <div>
            <span className="font-mono-tech text-[11px] uppercase tracking-[0.18em] text-[#C85A32]">
              ORDER STATE MACHINE
            </span>
            <h1 className="font-serif-display mt-1 text-4xl">{selectedOrder.orderNumber}</h1>
            <p className="mt-1 text-xs font-medium text-[#141413]">
              {FRIENDLY_STATUS_COPY[selectedOrder.status]}
            </p>
            <p className="font-mono-tech mt-1 text-[11px] text-[#66625B]">
              Placed {new Date(selectedOrder.createdAt).toLocaleString()}
              {selectedOrder.paymentInfo?.method ? ` · ${selectedOrder.paymentInfo.method}` : ''}
              {selectedOrder.idempotencyKey ? ` · Key: ${selectedOrder.idempotencyKey}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <StatusBadge status={selectedOrder.status} />
            {canCancel && (
              <button
                type="button"
                onClick={() => void handleCancel(selectedOrder._id)}
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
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

        {/* Interactive State Machine Stepper */}
        <div className="rounded-2xl border border-[#E2DDD5] bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#66625B]">
              Live Fulfillment Progression
            </h2>
            {['PENDING', 'PAYMENT_PROCESSING'].includes(selectedOrder.status) && (
              <span className="font-mono-tech inline-flex items-center gap-1 text-[11px] text-amber-700">
                <Clock className="h-3.5 w-3.5" />
                Reservation expires: {new Date(selectedOrder.reservationExpiresAt).toLocaleTimeString()}
              </span>
            )}
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-6">
            {HAPPY_FLOW.map((step) => {
              const currentIdx = HAPPY_FLOW.indexOf(selectedOrder.status);
              const stepIdx = HAPPY_FLOW.indexOf(step);
              const isReached = currentIdx >= stepIdx && currentIdx !== -1;
              const isCurrent = selectedOrder.status === step;
              return (
                <div
                  key={step}
                  className={`rounded-xl border p-3 text-center transition-all ${
                    isCurrent
                      ? 'border-[#141413] bg-[#141413] text-white shadow-sm'
                      : isReached
                        ? 'border-[#2D6A4F]/40 bg-[#2D6A4F]/10 text-[#2D6A4F]'
                        : 'border-[#E2DDD5] bg-[#FAF8F5] text-[#66625B]'
                  }`}
                >
                  <div className="font-mono-tech text-[10px] font-semibold">
                    {step.replace('_', ' ')}
                  </div>
                </div>
              );
            })}
          </div>

          {selectedOrder.status === 'PENDING' && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <div className="text-xs text-amber-900">
                <p className="font-semibold">Inventory Reserved — Awaiting Payment</p>
                <p className="text-amber-800">Complete mock payment before the reservation expires.</p>
              </div>
              <button
                type="button"
                onClick={() => void handleRetryPayment(selectedOrder._id)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#141413] px-4 py-2 text-xs font-semibold text-white hover:bg-[#C85A32] cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Pay Now (SUCCESS)
              </button>
            </div>
          )}

          {(selectedOrder.status === 'PAYMENT_PROCESSING' || lastEventId) && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4">
              <div className="text-xs text-sky-900">
                <p className="flex items-center gap-1.5 font-semibold">
                  <Webhook className="h-4 w-4" />
                  Payment Gateway Webhook Simulator (`POST /api/webhooks/payment`)
                </p>
                <p className="text-sky-800">
                  {selectedOrder.status === 'PAYMENT_PROCESSING'
                    ? 'Gateway timed out — deliver an idempotent webhook callback to resolve this order.'
                    : 'Test sending the same webhook eventId again to verify idempotent deduplication.'}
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
                      Webhook: Succeeded
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleSimulateWebhook(selectedOrder._id, 'payment.failed')
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white cursor-pointer"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Webhook: Failed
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
          )}
        </div>

        {/* Items & Totals */}
        <div className="grid gap-6 md:grid-cols-3">
          <div className="md:col-span-2 rounded-2xl border border-[#E2DDD5] bg-white p-6 space-y-4">
            <h2 className="font-serif-display text-2xl">Line Items</h2>
            {selectedOrder.items.map((item, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between border-b border-[#E2DDD5]/60 pb-3 last:border-0 last:pb-0 text-xs"
              >
                <div>
                  <p className="font-semibold text-[#141413]">{item.productName}</p>
                  <p className="text-[#66625B]">
                    Size: {item.size} / {item.color} · SKU: {item.sku} · Qty: {item.quantity}
                  </p>
                </div>
                <div className="text-right font-mono-tech">
                  <p className="font-semibold">
                    {formatINR(item.lineSubtotal - item.lineDiscount)}
                  </p>
                  {item.lineDiscount > 0 && (
                    <p className="text-[10px] text-[#2D6A4F]">
                      -{formatINR(item.lineDiscount)} off
                    </p>
                  )}
                </div>
              </div>
            ))}

            <div className="border-t border-[#E2DDD5] pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#66625B]">
                State Transition Audit Log
              </h3>
              <div className="mt-2.5 space-y-2">
                {selectedOrder.stateHistory.map((h, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between rounded-lg bg-[#FAF8F5] px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-mono-tech font-semibold text-[#141413]">
                        {h.from ?? 'INIT'} → {h.to}
                      </span>
                      {h.reason && <span className="ml-2 text-[#66625B]">({h.reason})</span>}
                    </div>
                    <span className="font-mono-tech text-[10px] text-[#66625B]">
                      {new Date(h.at).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-2xl border border-[#E2DDD5] bg-white p-6 space-y-2 text-xs">
              <h2 className="font-serif-display text-2xl mb-2">Totals</h2>
              <div className="flex justify-between text-[#66625B]">
                <span>Subtotal</span>
                <span className="font-mono-tech">{formatINR(selectedOrder.pricing.subtotal)}</span>
              </div>
              <div className="flex justify-between text-[#2D6A4F]">
                <span>Discount</span>
                <span className="font-mono-tech">-{formatINR(selectedOrder.pricing.discount)}</span>
              </div>
              <div className="flex justify-between text-[#66625B]">
                <span>GST / Tax</span>
                <span className="font-mono-tech">{formatINR(selectedOrder.pricing.tax)}</span>
              </div>
              <div className="flex justify-between text-[#66625B]">
                <span>Shipping</span>
                <span className="font-mono-tech">{formatINR(selectedOrder.pricing.shipping)}</span>
              </div>
              <div className="flex justify-between border-t border-[#E2DDD5] pt-2 text-sm font-bold text-[#141413]">
                <span>Final Total</span>
                <span className="font-mono-tech">{formatINR(selectedOrder.pricing.total)}</span>
              </div>
            </div>

            <div className="rounded-2xl border border-[#E2DDD5] bg-white p-6 text-xs space-y-1">
              <h3 className="font-semibold uppercase tracking-wider text-[#66625B] mb-2">
                Shipping Address
              </h3>
              <p className="font-semibold">{selectedOrder.shippingAddress.fullName}</p>
              <p className="text-[#66625B]">{selectedOrder.shippingAddress.line1}</p>
              <p className="text-[#66625B]">
                {selectedOrder.shippingAddress.city}, {selectedOrder.shippingAddress.state}{' '}
                {selectedOrder.shippingAddress.postalCode}
              </p>
              <p className="font-mono-tech text-[#66625B]">{selectedOrder.shippingAddress.phone}</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="font-mono-tech text-[11px] uppercase tracking-[0.18em] text-[#C85A32]">
            LIVE ORDER TRACKING
          </span>
          <h1 className="font-serif-display mt-1 text-4xl">Your Orders</h1>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E2DDD5] bg-white px-3 py-1 text-[11px] font-medium text-[#2D6A4F]">
          <Radio className="h-3 w-3 animate-pulse" />
          Auto-updating live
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
          {orders.map((order) => (
            <Link
              key={order._id}
              to={`/orders/${order._id}`}
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E2DDD5] bg-white p-5 transition-all hover:border-[#141413]/50 hover:shadow-sm"
            >
              <div>
                <div className="flex items-center gap-3">
                  <span className="font-mono-tech text-sm font-bold text-[#141413]">
                    {order.orderNumber}
                  </span>
                  <StatusBadge status={order.status} />
                </div>
                <p className="mt-1 text-xs text-[#141413]">{FRIENDLY_STATUS_COPY[order.status]}</p>
                <p className="mt-0.5 text-[11px] text-[#66625B]">
                  {order.items.length} item(s) · {new Date(order.createdAt).toLocaleString()}
                </p>
              </div>
              <div className="text-right">
                <p className="font-mono-tech text-base font-bold text-[#141413]">
                  {formatINR(order.pricing.total)}
                </p>
                <p className="text-[11px] font-medium text-[#C85A32]">Track &amp; Inspect →</p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
