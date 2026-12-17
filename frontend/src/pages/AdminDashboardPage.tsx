import {
  Activity,
  AlertTriangle,
  BarChart3,
  Box,
  Check,
  Eye,
  IndianRupee,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ApiError, apiRequest } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { AdminDashboardData, Order, OrderStatus, Product } from '../types';
import { formatINR } from '../utils/currency';

const ALL_STATUSES: OrderStatus[] = [
  'PENDING',
  'PAYMENT_PROCESSING',
  'PAID',
  'PROCESSING',
  'SHIPPED',
  'DELIVERED',
  'PAYMENT_FAILED',
  'CANCELLED',
  'REFUNDED',
];

const NEXT_FULFILLMENT_ACTION: Partial<
  Record<OrderStatus, { next: OrderStatus; label: string; style: string }>
> = {
  PAID: {
    next: 'PROCESSING',
    label: 'Mark Processing',
    style: 'bg-indigo-600 hover:bg-indigo-700 text-white',
  },
  PROCESSING: {
    next: 'SHIPPED',
    label: 'Mark Shipped',
    style: 'bg-violet-600 hover:bg-violet-700 text-white',
  },
  SHIPPED: {
    next: 'DELIVERED',
    label: 'Mark Fulfilled / Delivered',
    style: 'bg-[#2D6A4F] hover:bg-[#1B4332] text-white',
  },
};

export function AdminDashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'orders' | 'catalog' | 'jobs'>('orders');

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [orderSearch, setOrderSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [inspectOrder, setInspectOrder] = useState<Order | null>(null);
  const [showNewProduct, setShowNewProduct] = useState(false);
  const [testWaPhone, setTestWaPhone] = useState('+91');
  const [waState, setWaState] = useState<{
    provider: string;
    status: 'disconnected' | 'connecting' | 'qr_ready' | 'connected';
    qrDataUrl: string | null;
    connectedPhone: string | null;
    lastError: string | null;
  } | null>(null);

  const [newProd, setNewProd] = useState({
    name: '',
    description: '',
    category: 'Apparel',
    price: 1499,
    discountPercent: 0,
    sku: '',
    image:
      'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=80',
    color: 'Black',
    sizes: ['S', 'M', 'L', 'XL'] as string[],
    stockPerSize: 10,
  });

  const loadDashboard = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const params = new URLSearchParams();
        if (fromDate) params.set('from', fromDate);
        if (toDate) params.set('to', toDate);
        if (orderSearch) params.set('orderSearch', orderSearch);
        if (productSearch) params.set('productSearch', productSearch);
        const res = await apiRequest<AdminDashboardData>(`/admin/dashboard?${params.toString()}`);
        setData(res.data);
      } catch (err) {
        if (!silent) {
          setFeedback({
            type: 'err',
            msg: err instanceof ApiError ? err.message : 'Failed to load admin dashboard',
          });
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [fromDate, toDate, orderSearch, productSearch]
  );

  useEffect(() => {
    if (user?.role !== 'ADMIN') {
      setLoading(false);
      return;
    }
    void loadDashboard();
    const timer = setInterval(() => void loadDashboard(true), 8000);
    return () => clearInterval(timer);
  }, [user, loadDashboard]);

  const loadWaStatus = useCallback(async () => {
    try {
      const res = await apiRequest<{
        provider: string;
        status: 'disconnected' | 'connecting' | 'qr_ready' | 'connected';
        qrDataUrl: string | null;
        connectedPhone: string | null;
        lastError: string | null;
      }>('/admin/whatsapp/status');
      setWaState(res.data);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (user?.role !== 'ADMIN' || tab !== 'jobs') return;
    void loadWaStatus();
    const timer = setInterval(() => void loadWaStatus(), 2500);
    return () => clearInterval(timer);
  }, [user, tab, loadWaStatus]);

  const handleConnectQR = async (reset = false) => {
    setFeedback(null);
    try {
      const res = await apiRequest<{
        provider: string;
        status: 'disconnected' | 'connecting' | 'qr_ready' | 'connected';
        qrDataUrl: string | null;
        connectedPhone: string | null;
        lastError: string | null;
      }>('/admin/whatsapp/connect', {
        method: 'POST',
        body: JSON.stringify({ reset }),
      });
      setWaState(res.data);
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof ApiError ? err.message : 'Unable to start WhatsApp QR session',
      });
    }
  };

  const handleDisconnectQR = async () => {
    setFeedback(null);
    try {
      const res = await apiRequest<{
        provider: string;
        status: 'disconnected' | 'connecting' | 'qr_ready' | 'connected';
        qrDataUrl: string | null;
        connectedPhone: string | null;
        lastError: string | null;
      }>('/admin/whatsapp/disconnect', { method: 'POST' });
      setWaState(res.data);
      setFeedback({ type: 'ok', msg: 'WhatsApp session disconnected.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof ApiError ? err.message : 'Disconnect failed',
      });
    }
  };

  const handleTransition = async (orderId: string, nextStatus: OrderStatus) => {
    setFeedback(null);
    try {
      const res = await apiRequest<{ order: Order }>(`/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          reason: `Updated by Admin to ${nextStatus}`,
        }),
      });
      setFeedback({
        type: 'ok',
        msg: `Order ${res.data.order.orderNumber} updated to ${nextStatus}. Customer order page will reflect this automatically.`,
      });
      if (inspectOrder?._id === orderId) {
        setInspectOrder(res.data.order);
      }
      await loadDashboard(true);
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof ApiError ? err.message : 'Transition rejected by Order State Machine',
      });
    }
  };

  const handleRestockProduct = async (product: Product, addQty = 5) => {
    setFeedback(null);
    try {
      const updatedVariants = product.variants.map((v) => ({
        _id: v._id,
        sku: v.sku,
        size: v.size,
        color: v.color,
        colorHex: v.colorHex,
        priceAdjustment: v.priceAdjustment,
        stock: v.stock + addQty,
      }));
      await apiRequest(`/products/${product._id}`, {
        method: 'PUT',
        body: JSON.stringify({ variants: updatedVariants }),
      });
      setFeedback({
        type: 'ok',
        msg: `Added +${addQty} stock to every variant of "${product.name}".`,
      });
      await loadDashboard(true);
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof ApiError ? err.message : 'Restock failed',
      });
    }
  };

  const handleDeleteProduct = async (product: Product) => {
    setFeedback(null);
    try {
      await apiRequest(`/products/${product._id}`, { method: 'DELETE' });
      setFeedback({ type: 'ok', msg: `Deleted product "${product.name}".` });
      await loadDashboard(true);
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof ApiError ? err.message : 'Delete failed',
      });
    }
  };

  const handleRunJob = async (jobType: 'RELEASE_EXPIRED_RESERVATION' | 'ABANDONED_CART_CHECK') => {
    setFeedback(null);
    try {
      const res = await apiRequest<{ jobType: string; result: Record<string, unknown> }>(
        '/admin/jobs/run',
        {
          method: 'POST',
          body: JSON.stringify({ jobType }),
        }
      );
      setFeedback({
        type: 'ok',
        msg: `Job ${jobType} executed: ${JSON.stringify(res.data.result)}`,
      });
      await loadDashboard(true);
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof ApiError ? err.message : 'Job trigger failed',
      });
    }
  };

  const handleTestWhatsApp = async () => {
    setFeedback(null);
    try {
      const res = await apiRequest<{ sent: boolean; provider: string; details?: unknown }>(
        '/admin/whatsapp/test',
        {
          method: 'POST',
          body: JSON.stringify({ phone: testWaPhone }),
        }
      );
      setFeedback({
        type: res.data.sent ? 'ok' : 'err',
        msg: res.data.sent
          ? `WhatsApp dispatched via [${res.data.provider}] to ${testWaPhone}`
          : `WhatsApp failed (${res.data.provider}): ${JSON.stringify(res.data.details)}`,
      });
      await loadDashboard(true);
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof ApiError ? err.message : 'Test WhatsApp failed',
      });
    }
  };

  const handleCreateProduct = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const chosenSizes = newProd.sizes.length > 0 ? newProd.sizes : ['M'];
    try {
      await apiRequest('/products', {
        method: 'POST',
        body: JSON.stringify({
          name: newProd.name,
          description: newProd.description,
          category: newProd.category,
          price: Number(newProd.price),
          discountPercent: Number(newProd.discountPercent),
          sku: newProd.sku,
          images: newProd.image ? [newProd.image] : [],
          variants: chosenSizes.map((sz) => ({
            sku: `${newProd.sku}-${sz}-${newProd.color.slice(0, 3).toUpperCase()}`,
            size: sz,
            color: newProd.color,
            colorHex: newProd.color.toLowerCase() === 'white' ? '#F3EFEA' : '#141413',
            priceAdjustment: 0,
            stock: Number(newProd.stockPerSize),
          })),
        }),
      });
      setShowNewProduct(false);
      setFeedback({
        type: 'ok',
        msg: `Created "${newProd.name}" with sizes (${chosenSizes.join(', ')}) & invalidated catalog cache.`,
      });
      await loadDashboard(true);
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof ApiError ? err.message : 'Failed to create product',
      });
    }
  };

  const toggleSize = (sz: string) => {
    setNewProd((prev) => ({
      ...prev,
      sizes: prev.sizes.includes(sz) ? prev.sizes.filter((s) => s !== sz) : [...prev.sizes, sz],
    }));
  };

  if (!user || user.role !== 'ADMIN') {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="font-serif-display text-3xl">Admin Authorization Required</h1>
        <p className="mt-2 text-xs text-[#66625B]">
          Sign in with `admin@aether.store` to access the Operations Console.
        </p>
      </div>
    );
  }

  const getCustomerDisplay = (order: Order) => {
    if (order.userId && typeof order.userId === 'object') {
      return {
        name: order.userId.name,
        email: order.userId.email,
        phone: order.userId.phone || order.shippingAddress.phone,
      };
    }
    return {
      name: order.shippingAddress.fullName,
      email: 'Customer Account',
      phone: order.shippingAddress.phone,
    };
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#141413] pb-16">
      <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-10 space-y-8">
        {/* Header + Filters */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E2DDD5] pb-6">
          <div>
            <span className="font-mono-tech text-[11px] uppercase tracking-[0.2em] text-[#C85A32]">
              OPERATIONS &amp; FULFILLMENT TELEMETRY (INR)
            </span>
            <h1 className="font-serif-display mt-1 text-4xl text-[#141413]">Admin Console</h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="rounded-xl border border-[#E2DDD5] bg-white px-3 py-2 text-[#141413] focus:border-[#141413] focus:outline-none"
            />
            <span className="text-[#66625B]">to</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="rounded-xl border border-[#E2DDD5] bg-white px-3 py-2 text-[#141413] focus:border-[#141413] focus:outline-none"
            />
            {(fromDate || toDate) && (
              <button
                type="button"
                onClick={() => {
                  setFromDate('');
                  setToDate('');
                }}
                className="rounded-xl border border-[#E2DDD5] bg-white px-3 py-2 text-[#141413] hover:bg-[#EFECE6] cursor-pointer"
              >
                Reset
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadDashboard(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2DDD5] bg-white px-3.5 py-2 font-semibold text-[#141413] hover:border-[#141413] cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5 text-[#C85A32]" />
              Refresh
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs font-medium ${
              feedback.type === 'ok'
                ? 'border-[#2D6A4F]/30 bg-[#2D6A4F]/10 text-[#1B4332]'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {feedback.msg}
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[
            {
              label: 'Total Revenue',
              value: formatINR(data?.metrics.revenue ?? 0),
              icon: IndianRupee,
              accent: 'text-[#2D6A4F]',
              bg: 'bg-[#2D6A4F]/10',
            },
            {
              label: 'Total Orders',
              value: String(data?.metrics.totalOrders ?? 0),
              icon: ShoppingCart,
              accent: 'text-sky-700',
              bg: 'bg-sky-50',
            },
            {
              label: 'Pending / In-Flight',
              value: String(data?.metrics.pendingOrders ?? 0),
              icon: Activity,
              accent: 'text-amber-700',
              bg: 'bg-amber-50',
            },
            {
              label: 'Failed Payments',
              value: String(data?.metrics.failedPayments ?? 0),
              icon: AlertTriangle,
              accent: 'text-red-600',
              bg: 'bg-red-50',
            },
            {
              label: 'Low-Stock Products',
              value: String(data?.metrics.lowStockCount ?? 0),
              icon: Box,
              accent: 'text-[#C85A32]',
              bg: 'bg-[#C85A32]/10',
            },
          ].map((kpi) => {
            const Icon = kpi.icon;
            return (
              <div
                key={kpi.label}
                className="rounded-2xl border border-[#E2DDD5] bg-white p-5 shadow-2xs"
              >
                <div className="flex items-center justify-between text-xs font-medium text-[#66625B]">
                  <span>{kpi.label}</span>
                  <span className={`rounded-lg p-1.5 ${kpi.bg}`}>
                    <Icon className={`h-4 w-4 ${kpi.accent}`} />
                  </span>
                </div>
                <p className="font-mono-tech mt-3 text-2xl font-bold text-[#141413]">
                  {kpi.value}
                </p>
              </div>
            );
          })}
        </div>

        {/* Chart + Top Products */}
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-2xl border border-[#E2DDD5] bg-white p-6">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#141413]">
                <BarChart3 className="h-4 w-4 text-[#C85A32]" />
                <span>Revenue Analytics (₹)</span>
              </div>
              <span className="font-mono-tech text-[10px] text-[#66625B]">
                PAID + FULFILLED ORDERS
              </span>
            </div>

            <div className="h-64 w-full">
              {data && data.salesAnalytics.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.salesAnalytics}>
                    <defs>
                      <linearGradient id="revGradLight" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#C85A32" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#C85A32" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2DDD5" />
                    <XAxis dataKey="date" stroke="#66625B" fontSize={11} />
                    <YAxis stroke="#66625B" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #E2DDD5',
                        borderRadius: '12px',
                        fontSize: '12px',
                        color: '#141413',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="revenue"
                      stroke="#C85A32"
                      strokeWidth={2.5}
                      fill="url(#revGradLight)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-[#66625B]">
                  {loading ? 'Loading chart...' : 'No paid orders in selected date range.'}
                </div>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-[#E2DDD5] bg-white p-6">
            <h2 className="text-sm font-semibold text-[#141413]">Top Performing Products</h2>
            <div className="mt-4 space-y-3">
              {data?.topProducts.map((p) => (
                <div
                  key={p._id}
                  className="flex items-center justify-between rounded-xl border border-[#E2DDD5] bg-[#FAF8F5] px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#141413]">{p.name}</p>
                    <p className="font-mono-tech text-[10px] text-[#66625B]">
                      {p.sku} · {formatINR(p.price)}
                    </p>
                  </div>
                  <span className="font-mono-tech shrink-0 rounded-full bg-white border border-[#E2DDD5] px-2.5 py-1 text-[10px] font-semibold text-[#C85A32]">
                    {p.totalSold} sold
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2DDD5] pb-3">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['orders', 'Orders & Fulfillment'],
                ['catalog', 'Catalog & Low-Stock Alerts'],
                ['jobs', 'Background Jobs & Cache'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`rounded-xl px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  tab === key
                    ? 'bg-[#141413] text-white'
                    : 'border border-[#E2DDD5] bg-white text-[#66625B] hover:border-[#141413] hover:text-[#141413]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === 'catalog' && (
            <button
              type="button"
              onClick={() => setShowNewProduct(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#C85A32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#141413] transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              New Product (Multi-Size)
            </button>
          )}
        </div>

        {/* TAB 1: ORDERS & FULFILLMENT */}
        {tab === 'orders' && (
          <div className="space-y-4">
            <div className="relative max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#66625B]" />
              <input
                type="text"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Search order #, status, customer..."
                className="w-full rounded-xl border border-[#E2DDD5] bg-white py-2.5 pl-9 pr-3 text-xs text-[#141413] placeholder-[#66625B] focus:border-[#141413] focus:outline-none"
              />
            </div>

            <div className="overflow-x-auto rounded-2xl border border-[#E2DDD5] bg-white">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E2DDD5] bg-[#FAF8F5] text-[11px] uppercase tracking-wider text-[#66625B]">
                  <tr>
                    <th className="px-4 py-3.5">Order &amp; Items</th>
                    <th className="px-4 py-3.5">Ordered By (Customer)</th>
                    <th className="px-4 py-3.5">Amount &amp; Payment</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-4 py-3.5">Quick Fulfillment / State</th>
                    <th className="px-4 py-3.5 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2DDD5]/70">
                  {data?.orders.map((order) => {
                    const cust = getCustomerDisplay(order);
                    const quickAction = NEXT_FULFILLMENT_ACTION[order.status];
                    return (
                      <tr key={order._id} className="hover:bg-[#FAF8F5]/80">
                        <td className="px-4 py-3.5">
                          <div className="font-mono-tech font-bold text-[#141413]">
                            {order.orderNumber}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#66625B]">
                            {order.items
                              .map((i) => `${i.productName} (${i.size}×${i.quantity})`)
                              .join(', ')}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-semibold text-[#141413]">{cust.name}</div>
                          <div className="font-mono-tech text-[10px] text-[#66625B]">
                            {cust.email} · {cust.phone}
                          </div>
                          <div className="text-[10px] text-[#66625B]">
                            Ship to: {order.shippingAddress.city}, {order.shippingAddress.state}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-mono-tech font-semibold text-[#141413]">
                            {formatINR(order.pricing.total)}
                          </div>
                          <div className="font-mono-tech text-[10px] text-[#66625B]">
                            {order.paymentInfo.method || 'CARD'} · {order.paymentInfo.status}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <StatusBadge status={order.status} />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap items-center gap-2">
                            {quickAction && (
                              <button
                                type="button"
                                onClick={() => void handleTransition(order._id, quickAction.next)}
                                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer ${quickAction.style}`}
                              >
                                <Truck className="h-3 w-3" />
                                {quickAction.label}
                              </button>
                            )}
                            <select
                              value={order.status}
                              onChange={(e) =>
                                void handleTransition(order._id, e.target.value as OrderStatus)
                              }
                              className="rounded-lg border border-[#E2DDD5] bg-[#FAF8F5] px-2 py-1.5 text-[11px] text-[#141413]"
                            >
                              {ALL_STATUSES.map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </select>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => setInspectOrder(order)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#E2DDD5] bg-[#FAF8F5] px-2.5 py-1.5 text-[11px] font-medium text-[#141413] hover:border-[#141413] cursor-pointer"
                          >
                            <Eye className="h-3 w-3" />
                            View
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: CATALOG & LOW STOCK */}
        {tab === 'catalog' && (
          <div className="space-y-6">
            <div className="relative max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#66625B]" />
              <input
                type="text"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Search products by name, SKU, category..."
                className="w-full rounded-xl border border-[#E2DDD5] bg-white py-2.5 pl-9 pr-3 text-xs text-[#141413] placeholder-[#66625B] focus:border-[#141413] focus:outline-none"
              />
            </div>

            {data && data.lowStockProducts.length > 0 && (
              <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5">
                <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-900">
                  <AlertTriangle className="h-4 w-4 text-amber-700" />
                  Low-Stock Variants (≤ 5 units)
                </h3>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {data.lowStockProducts.map((item) => (
                    <div
                      key={item._id}
                      className="rounded-xl border border-amber-200 bg-white p-3.5 text-xs"
                    >
                      <p className="font-semibold text-[#141413]">{item.name}</p>
                      <div className="mt-1.5 space-y-1">
                        {item.lowVariants.map((v) => (
                          <div key={v._id} className="flex justify-between font-mono-tech text-[11px]">
                            <span className="text-[#66625B]">
                              {v.size}/{v.color}
                            </span>
                            <span className="font-semibold text-amber-700">{v.stock} left</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="overflow-x-auto rounded-2xl border border-[#E2DDD5] bg-white">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E2DDD5] bg-[#FAF8F5] text-[11px] uppercase tracking-wider text-[#66625B]">
                  <tr>
                    <th className="px-4 py-3.5">SKU</th>
                    <th className="px-4 py-3.5">Product &amp; Sizes</th>
                    <th className="px-4 py-3.5">Category</th>
                    <th className="px-4 py-3.5">Price</th>
                    <th className="px-4 py-3.5">Total Stock</th>
                    <th className="px-4 py-3.5">Reserved</th>
                    <th className="px-4 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2DDD5]/70">
                  {data?.products.map((p) => {
                    const totalStock = p.variants.reduce((s, v) => s + v.stock, 0);
                    const totalReserved = p.variants.reduce((s, v) => s + v.reservedStock, 0);
                    const sizesSummary = Array.from(new Set(p.variants.map((v) => v.size))).join(', ');
                    return (
                      <tr key={p._id} className="hover:bg-[#FAF8F5]/80">
                        <td className="font-mono-tech px-4 py-3.5 text-[#66625B]">{p.sku}</td>
                        <td className="px-4 py-3.5">
                          <div className="font-semibold text-[#141413]">{p.name}</div>
                          <div className="font-mono-tech text-[10px] text-[#66625B]">
                            Sizes: {sizesSummary}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-[#66625B]">{p.category}</td>
                        <td className="font-mono-tech px-4 py-3.5 font-medium">
                          {formatINR(p.price)}
                        </td>
                        <td className="font-mono-tech px-4 py-3.5 font-semibold text-[#2D6A4F]">
                          {totalStock}
                        </td>
                        <td className="font-mono-tech px-4 py-3.5 font-semibold text-amber-700">
                          {totalReserved}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleRestockProduct(p, 5)}
                              className="rounded-lg border border-[#E2DDD5] bg-[#FAF8F5] px-2.5 py-1 text-[11px] font-semibold text-[#2D6A4F] hover:border-[#2D6A4F] cursor-pointer"
                            >
                              +5 Stock
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteProduct(p)}
                              className="rounded-lg border border-[#E2DDD5] bg-[#FAF8F5] p-1.5 text-[#66625B] hover:border-red-300 hover:text-red-600 cursor-pointer"
                              title="Delete Product"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: JOBS & OBSERVABILITY */}
        {tab === 'jobs' && (
          <div className="space-y-6">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-[#E2DDD5] bg-white p-5 space-y-3">
                <h3 className="text-sm font-semibold text-[#141413]">Runtime Infrastructure</h3>
                <div className="font-mono-tech space-y-1.5 text-xs text-[#66625B]">
                  <div>
                    Queue Backend:{' '}
                    <span className="font-semibold text-[#C85A32]">
                      {data?.systemStatus.queue.backend.toUpperCase()}
                    </span>
                  </div>
                  <div>
                    Redis Connected:{' '}
                    <span className="font-semibold text-[#141413]">
                      {data?.systemStatus.queue.redisConnected ? 'YES' : 'NO (Fallback active)'}
                    </span>
                  </div>
                  <div>
                    Catalog Cache Hits / Misses: {data?.systemStatus.cache.hits ?? 0} /{' '}
                    {data?.systemStatus.cache.misses ?? 0}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-[#E2DDD5] bg-white p-5 space-y-3">
                <h3 className="text-sm font-semibold text-[#141413]">Trigger Background Sweeps</h3>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleRunJob('RELEASE_EXPIRED_RESERVATION')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#141413] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#C85A32] cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Release Expired Reservations
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRunJob('ABANDONED_CART_CHECK')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2DDD5] bg-[#FAF8F5] px-3.5 py-2 text-xs font-semibold text-[#141413] hover:border-[#141413] cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5 text-[#C85A32]" />
                    Detect Abandoned Carts
                  </button>
                </div>

                <div className="border-t border-[#E2DDD5] pt-3">
                  <p className="text-xs font-semibold text-[#141413]">Test WhatsApp Bot Alert</p>
                  <div className="mt-2 flex gap-2">
                    <input
                      type="text"
                      value={testWaPhone}
                      onChange={(e) => setTestWaPhone(e.target.value)}
                      placeholder="+9198XXXXXXXX"
                      className="font-mono-tech flex-1 rounded-xl border border-[#E2DDD5] bg-[#FAF8F5] px-3 py-2 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void handleTestWhatsApp()}
                      className="rounded-xl bg-[#2D6A4F] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1B4332] cursor-pointer"
                    >
                      Send Test WhatsApp
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* WhatsApp QR Scanner Card */}
            <div className="rounded-2xl border border-[#E2DDD5] bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-[#141413]">
                    WhatsApp QR Connect (Personal Number via Baileys)
                  </h3>
                  <p className="mt-0.5 text-xs text-[#66625B]">
                    Scan once with WhatsApp → Linked Devices. Session persists in MongoDB.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`font-mono-tech rounded-full border px-3 py-1 text-[10px] font-semibold uppercase ${
                      waState?.status === 'connected'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : waState?.status === 'qr_ready'
                          ? 'border-amber-200 bg-amber-50 text-amber-800'
                          : 'border-[#E2DDD5] bg-[#FAF8F5] text-[#66625B]'
                    }`}
                  >
                    {waState?.status ?? 'disconnected'}
                    {waState?.connectedPhone ? ` · ${waState.connectedPhone}` : ''}
                  </span>

                  {waState?.status !== 'connected' ? (
                    <button
                      type="button"
                      onClick={() => void handleConnectQR(false)}
                      className="rounded-xl bg-[#141413] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#C85A32] cursor-pointer"
                    >
                      Generate QR Code
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleDisconnectQR()}
                      className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
                    >
                      Disconnect
                    </button>
                  )}

                  {waState?.status === 'qr_ready' && (
                    <button
                      type="button"
                      onClick={() => void handleConnectQR(true)}
                      className="rounded-xl border border-[#E2DDD5] bg-[#FAF8F5] px-3 py-2 text-xs font-medium text-[#141413] cursor-pointer"
                    >
                      Reset QR
                    </button>
                  )}
                </div>
              </div>

              {waState?.lastError && (
                <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  {waState.lastError}
                </p>
              )}

              {waState?.qrDataUrl && (
                <div className="mt-4 flex flex-col items-center rounded-2xl border border-[#E2DDD5] bg-[#FAF8F5] p-6">
                  <img
                    src={waState.qrDataUrl}
                    alt="WhatsApp Link QR Code"
                    className="h-56 w-56 rounded-xl border border-[#E2DDD5] bg-white p-2 shadow-sm"
                  />
                  <p className="mt-3 text-xs font-medium text-[#141413]">
                    Open WhatsApp on your phone → Linked Devices → Link a Device → Scan this QR
                  </p>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-[#E2DDD5] bg-white p-5">
              <h3 className="text-sm font-semibold text-[#141413] mb-3">
                Recent Background Job Logs
              </h3>
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {data?.recentJobLogs.length === 0 ? (
                  <p className="text-xs text-[#66625B]">No background jobs logged yet.</p>
                ) : (
                  data?.recentJobLogs.map((log) => (
                    <div
                      key={log._id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2DDD5] bg-[#FAF8F5] px-3.5 py-2.5 font-mono-tech text-[11px]"
                    >
                      <div>
                        <span className="text-[#C85A32] font-semibold">{log.jobType}</span>
                        <span className="ml-2 text-[#66625B]">({log.queueBackend})</span>
                        <span className="ml-2 text-[#141413]">Ref: {log.referenceId}</span>
                      </div>
                      <span className="text-[#66625B]">
                        {new Date(log.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Inspect Order Modal (Light Theme) */}
      {inspectOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/45 backdrop-blur-xs p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-[#E2DDD5] bg-white p-6 text-[#141413] max-h-[90vh] overflow-y-auto space-y-5 shadow-2xl">
            <div className="flex items-start justify-between border-b border-[#E2DDD5] pb-4">
              <div>
                <span className="font-mono-tech text-[10px] uppercase tracking-widest text-[#C85A32]">
                  ORDER INSPECTOR
                </span>
                <h2 className="font-serif-display text-3xl text-[#141413]">
                  {inspectOrder.orderNumber}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setInspectOrder(null)}
                className="rounded-full p-1.5 text-[#66625B] hover:bg-[#EFECE6] hover:text-[#141413] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 text-xs">
              <div className="rounded-xl border border-[#E2DDD5] bg-[#FAF8F5] p-4 space-y-1">
                <p className="font-semibold text-[#66625B] uppercase text-[10px]">Customer</p>
                <p className="font-semibold text-[#141413]">
                  {getCustomerDisplay(inspectOrder).name}
                </p>
                <p className="font-mono-tech text-[#66625B]">
                  {getCustomerDisplay(inspectOrder).email}
                </p>
                <p className="text-[#141413] mt-2">{inspectOrder.shippingAddress.line1}</p>
                <p className="text-[#66625B]">
                  {inspectOrder.shippingAddress.city}, {inspectOrder.shippingAddress.state}{' '}
                  {inspectOrder.shippingAddress.postalCode}
                </p>
              </div>
              <div className="rounded-xl border border-[#E2DDD5] bg-[#FAF8F5] p-4 space-y-1">
                <p className="font-semibold text-[#66625B] uppercase text-[10px]">
                  Payment &amp; Pricing
                </p>
                <p className="font-mono-tech text-lg font-bold text-[#141413]">
                  {formatINR(inspectOrder.pricing.total)}
                </p>
                <p className="font-mono-tech text-[#66625B]">
                  {inspectOrder.paymentInfo.method || 'CARD'} · {inspectOrder.paymentInfo.status}
                </p>
                {inspectOrder.paymentInfo.transactionId && (
                  <p className="font-mono-tech text-[10px] text-[#66625B]">
                    Txn: {inspectOrder.paymentInfo.transactionId}
                  </p>
                )}
                <div className="pt-1">
                  <StatusBadge status={inspectOrder.status} />
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[#E2DDD5] bg-[#FAF8F5] p-4 space-y-2 text-xs">
              <p className="font-semibold text-[#66625B] uppercase text-[10px]">Ordered Items</p>
              {inspectOrder.items.map((item, idx) => (
                <div
                  key={idx}
                  className="flex justify-between border-b border-[#E2DDD5] pb-2 last:border-0"
                >
                  <span>
                    {item.productName} ({item.size} / {item.color}) × {item.quantity}
                  </span>
                  <span className="font-mono-tech font-semibold">
                    {formatINR(item.lineSubtotal - item.lineDiscount)}
                  </span>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-[#E2DDD5] bg-[#FAF8F5] p-4 space-y-2 text-xs">
              <p className="font-semibold text-[#66625B] uppercase text-[10px]">State History</p>
              {inspectOrder.stateHistory.map((h, i) => (
                <div key={i} className="flex justify-between font-mono-tech text-[11px]">
                  <span>
                    {h.from ?? 'INIT'} → <span className="text-[#C85A32] font-semibold">{h.to}</span>{' '}
                    <span className="text-[#66625B]">({h.reason})</span>
                  </span>
                  <span className="text-[#66625B]">{new Date(h.at).toLocaleTimeString()}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* New Product Modal (Light Theme) */}
      {showNewProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/45 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl border border-[#E2DDD5] bg-white p-6 text-[#141413] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E2DDD5] pb-3">
              <h2 className="font-serif-display text-2xl">Add Catalog Product (Multi-Size)</h2>
              <button
                type="button"
                onClick={() => setShowNewProduct(false)}
                className="rounded-full p-1 text-[#66625B] hover:bg-[#EFECE6] hover:text-[#141413] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreateProduct} className="mt-4 space-y-3 text-xs">
              <input
                required
                placeholder="Product Name (e.g. Oversized Graphic Tee)"
                value={newProd.name}
                onChange={(e) => setNewProd({ ...newProd, name: e.target.value })}
                className="w-full rounded-xl border border-[#E2DDD5] bg-[#FAF8F5] px-3 py-2.5"
              />
              <textarea
                required
                placeholder="Description"
                value={newProd.description}
                onChange={(e) => setNewProd({ ...newProd, description: e.target.value })}
                className="w-full rounded-xl border border-[#E2DDD5] bg-[#FAF8F5] px-3 py-2.5"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  required
                  placeholder="Category"
                  value={newProd.category}
                  onChange={(e) => setNewProd({ ...newProd, category: e.target.value })}
                  className="rounded-xl border border-[#E2DDD5] bg-[#FAF8F5] px-3 py-2"
                />
                <input
                  required
                  type="number"
                  placeholder="Price (₹)"
                  value={newProd.price}
                  onChange={(e) => setNewProd({ ...newProd, price: Number(e.target.value) })}
                  className="rounded-xl border border-[#E2DDD5] bg-[#FAF8F5] px-3 py-2"
                />
                <input
                  required
                  placeholder="Base SKU"
                  value={newProd.sku}
                  onChange={(e) => setNewProd({ ...newProd, sku: e.target.value })}
                  className="rounded-xl border border-[#E2DDD5] bg-[#FAF8F5] px-3 py-2"
                />
              </div>

              <div>
                <p className="mb-1.5 font-semibold text-[#141413]">Select Sizes (T-Shirt / Apparel):</p>
                <div className="flex flex-wrap gap-2">
                  {['S', 'M', 'L', 'XL', 'XXL'].map((sz) => {
                    const checked = newProd.sizes.includes(sz);
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => toggleSize(sz)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 font-mono-tech font-semibold cursor-pointer ${
                          checked
                            ? 'border-[#141413] bg-[#141413] text-white'
                            : 'border-[#E2DDD5] bg-[#FAF8F5] text-[#141413]'
                        }`}
                      >
                        {checked && <Check className="h-3 w-3" />}
                        {sz}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  placeholder="Color (e.g. Black)"
                  value={newProd.color}
                  onChange={(e) => setNewProd({ ...newProd, color: e.target.value })}
                  className="rounded-xl border border-[#E2DDD5] bg-[#FAF8F5] px-3 py-2"
                />
                <input
                  required
                  type="number"
                  placeholder="Stock per size"
                  value={newProd.stockPerSize}
                  onChange={(e) =>
                    setNewProd({ ...newProd, stockPerSize: Number(e.target.value) })
                  }
                  className="rounded-xl border border-[#E2DDD5] bg-[#FAF8F5] px-3 py-2"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-[#141413] py-3 font-semibold text-white hover:bg-[#C85A32] transition-colors cursor-pointer"
              >
                Create Product with {newProd.sizes.length || 1} Size Variants
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
