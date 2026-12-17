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
    style: 'bg-indigo-600 hover:bg-indigo-500 text-white',
  },
  PROCESSING: {
    next: 'SHIPPED',
    label: 'Mark Shipped',
    style: 'bg-violet-600 hover:bg-violet-500 text-white',
  },
  SHIPPED: {
    next: 'DELIVERED',
    label: 'Mark Fulfilled / Delivered',
    style: 'bg-emerald-600 hover:bg-emerald-500 text-white',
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
    <div className="min-h-screen bg-[#141413] text-stone-100 pb-16">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
        {/* Header + Filters */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-stone-800 pb-6">
          <div>
            <span className="font-mono-tech text-[11px] uppercase tracking-[0.2em] text-[#E8845C]">
              OPERATIONS &amp; FULFILLMENT TELEMETRY (INR)
            </span>
            <h1 className="font-serif-display mt-1 text-4xl text-white">Admin Console</h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-stone-200"
            />
            <span className="text-stone-500">to</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-stone-200"
            />
            {(fromDate || toDate) && (
              <button
                type="button"
                onClick={() => {
                  setFromDate('');
                  setToDate('');
                }}
                className="rounded-lg border border-stone-700 px-3 py-2 text-stone-300 hover:bg-stone-800 cursor-pointer"
              >
                Reset
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadDashboard(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-stone-200 hover:bg-stone-800 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5 text-[#E8845C]" />
              Refresh
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs ${
              feedback.type === 'ok'
                ? 'border-emerald-500/40 bg-emerald-950/60 text-emerald-300'
                : 'border-red-500/40 bg-red-950/60 text-red-300'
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
              accent: 'text-emerald-400',
            },
            {
              label: 'Total Orders',
              value: String(data?.metrics.totalOrders ?? 0),
              icon: ShoppingCart,
              accent: 'text-sky-400',
            },
            {
              label: 'Pending / In-Flight',
              value: String(data?.metrics.pendingOrders ?? 0),
              icon: Activity,
              accent: 'text-amber-400',
            },
            {
              label: 'Failed Payments',
              value: String(data?.metrics.failedPayments ?? 0),
              icon: AlertTriangle,
              accent: 'text-red-400',
            },
            {
              label: 'Low-Stock Products',
              value: String(data?.metrics.lowStockCount ?? 0),
              icon: Box,
              accent: 'text-[#E8845C]',
            },
          ].map((kpi) => {
            const Icon = kpi.icon;
            return (
              <div
                key={kpi.label}
                className="rounded-2xl border border-stone-800 bg-stone-900/80 p-5"
              >
                <div className="flex items-center justify-between text-xs text-stone-400">
                  <span>{kpi.label}</span>
                  <Icon className={`h-4 w-4 ${kpi.accent}`} />
                </div>
                <p className="font-mono-tech mt-3 text-2xl font-bold text-white">{kpi.value}</p>
              </div>
            );
          })}
        </div>

        {/* Chart + Top Products */}
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-2xl border border-stone-800 bg-stone-900/80 p-6">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <BarChart3 className="h-4 w-4 text-[#E8845C]" />
                <span>Revenue Analytics (₹)</span>
              </div>
              <span className="font-mono-tech text-[10px] text-stone-400">
                PAID + FULFILLED ORDERS
              </span>
            </div>

            <div className="h-64 w-full">
              {data && data.salesAnalytics.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.salesAnalytics}>
                    <defs>
                      <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#C85A32" stopOpacity={0.5} />
                        <stop offset="95%" stopColor="#C85A32" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#292524" />
                    <XAxis dataKey="date" stroke="#78716c" fontSize={11} />
                    <YAxis stroke="#78716c" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#1c1917',
                        border: '1px solid #44403c',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="revenue"
                      stroke="#E8845C"
                      strokeWidth={2}
                      fill="url(#revGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-stone-500">
                  {loading ? 'Loading chart...' : 'No paid orders in selected date range.'}
                </div>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-stone-800 bg-stone-900/80 p-6">
            <h2 className="text-sm font-semibold text-white">Top Performing Products</h2>
            <div className="mt-4 space-y-3">
              {data?.topProducts.map((p) => (
                <div
                  key={p._id}
                  className="flex items-center justify-between rounded-xl border border-stone-800 bg-stone-950/60 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-stone-100">{p.name}</p>
                    <p className="font-mono-tech text-[10px] text-stone-400">
                      {p.sku} · {formatINR(p.price)}
                    </p>
                  </div>
                  <span className="font-mono-tech shrink-0 rounded-full bg-stone-800 px-2.5 py-1 text-[10px] text-[#E8845C]">
                    {p.totalSold} sold
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-800 pb-3">
          <div className="flex gap-2">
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
                    ? 'bg-[#C85A32] text-white'
                    : 'bg-stone-900 text-stone-300 hover:bg-stone-800'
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
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-[#141413] hover:bg-[#E8845C] hover:text-white cursor-pointer"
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
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-500" />
              <input
                type="text"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Search order #, status, customer..."
                className="w-full rounded-xl border border-stone-700 bg-stone-900 py-2 pl-9 pr-3 text-xs text-stone-100 placeholder-stone-500"
              />
            </div>

            <div className="overflow-x-auto rounded-2xl border border-stone-800 bg-stone-900/80">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-stone-800 text-[11px] uppercase tracking-wider text-stone-400">
                  <tr>
                    <th className="px-4 py-3">Order &amp; Items</th>
                    <th className="px-4 py-3">Ordered By (Customer)</th>
                    <th className="px-4 py-3">Amount &amp; Payment</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Quick Fulfillment / State</th>
                    <th className="px-4 py-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-800/80">
                  {data?.orders.map((order) => {
                    const cust = getCustomerDisplay(order);
                    const quickAction = NEXT_FULFILLMENT_ACTION[order.status];
                    return (
                      <tr key={order._id} className="hover:bg-stone-800/30">
                        <td className="px-4 py-3">
                          <div className="font-mono-tech font-semibold text-white">
                            {order.orderNumber}
                          </div>
                          <div className="mt-0.5 text-[11px] text-stone-400">
                            {order.items.map((i) => `${i.productName} (${i.size}×${i.quantity})`).join(', ')}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-stone-100">{cust.name}</div>
                          <div className="font-mono-tech text-[10px] text-stone-400">
                            {cust.email} · {cust.phone}
                          </div>
                          <div className="text-[10px] text-stone-500">
                            Ship to: {order.shippingAddress.city}, {order.shippingAddress.state}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-mono-tech font-semibold text-stone-100">
                            {formatINR(order.pricing.total)}
                          </div>
                          <div className="font-mono-tech text-[10px] text-stone-400">
                            {order.paymentInfo.method || 'CARD'} · {order.paymentInfo.status}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={order.status} />
                        </td>
                        <td className="px-4 py-3">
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
                              className="rounded-lg border border-stone-700 bg-stone-950 px-2 py-1.5 text-[11px] text-stone-200"
                            >
                              {ALL_STATUSES.map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </select>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => setInspectOrder(order)}
                            className="inline-flex items-center gap-1 rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-[11px] text-stone-200 hover:border-stone-500 cursor-pointer"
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
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-500" />
              <input
                type="text"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Search products by name, SKU, category..."
                className="w-full rounded-xl border border-stone-700 bg-stone-900 py-2 pl-9 pr-3 text-xs text-stone-100 placeholder-stone-500"
              />
            </div>

            {data && data.lowStockProducts.length > 0 && (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-950/25 p-5">
                <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
                  <AlertTriangle className="h-4 w-4" />
                  Low-Stock Variants (≤ 5 units)
                </h3>
                <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {data.lowStockProducts.map((item) => (
                    <div
                      key={item._id}
                      className="rounded-xl border border-amber-500/20 bg-stone-900/90 p-3 text-xs"
                    >
                      <p className="font-semibold text-white">{item.name}</p>
                      <div className="mt-1.5 space-y-1">
                        {item.lowVariants.map((v) => (
                          <div key={v._id} className="flex justify-between font-mono-tech text-[11px]">
                            <span className="text-stone-400">
                              {v.size}/{v.color}
                            </span>
                            <span className="text-amber-400">{v.stock} left</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="overflow-x-auto rounded-2xl border border-stone-800 bg-stone-900/80">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-stone-800 text-[11px] uppercase tracking-wider text-stone-400">
                  <tr>
                    <th className="px-4 py-3">SKU</th>
                    <th className="px-4 py-3">Product &amp; Sizes</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Price</th>
                    <th className="px-4 py-3">Total Stock</th>
                    <th className="px-4 py-3">Reserved</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-800/80">
                  {data?.products.map((p) => {
                    const totalStock = p.variants.reduce((s, v) => s + v.stock, 0);
                    const totalReserved = p.variants.reduce((s, v) => s + v.reservedStock, 0);
                    const sizesSummary = Array.from(new Set(p.variants.map((v) => v.size))).join(', ');
                    return (
                      <tr key={p._id} className="hover:bg-stone-800/30">
                        <td className="font-mono-tech px-4 py-3 text-stone-400">{p.sku}</td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-white">{p.name}</div>
                          <div className="font-mono-tech text-[10px] text-stone-400">
                            Sizes: {sizesSummary}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-stone-300">{p.category}</td>
                        <td className="font-mono-tech px-4 py-3">{formatINR(p.price)}</td>
                        <td className="font-mono-tech px-4 py-3 text-emerald-400">{totalStock}</td>
                        <td className="font-mono-tech px-4 py-3 text-amber-400">
                          {totalReserved}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleRestockProduct(p, 5)}
                              className="rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-1 text-[11px] font-medium text-emerald-400 hover:border-emerald-500 cursor-pointer"
                            >
                              +5 Stock
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteProduct(p)}
                              className="rounded-lg border border-stone-700 bg-stone-950 p-1.5 text-stone-400 hover:text-red-400 cursor-pointer"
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
              <div className="rounded-2xl border border-stone-800 bg-stone-900/80 p-5 space-y-3">
                <h3 className="text-sm font-semibold text-white">Runtime Infrastructure</h3>
                <div className="font-mono-tech space-y-1.5 text-xs text-stone-300">
                  <div>
                    Queue Backend:{' '}
                    <span className="text-[#E8845C]">
                      {data?.systemStatus.queue.backend.toUpperCase()}
                    </span>
                  </div>
                  <div>
                    Redis Connected:{' '}
                    <span>{data?.systemStatus.queue.redisConnected ? 'YES' : 'NO (Fallback active)'}</span>
                  </div>
                  <div>
                    Catalog Cache Hits / Misses: {data?.systemStatus.cache.hits ?? 0} /{' '}
                    {data?.systemStatus.cache.misses ?? 0}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-stone-800 bg-stone-900/80 p-5 space-y-3">
                <h3 className="text-sm font-semibold text-white">Trigger Background Sweeps</h3>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleRunJob('RELEASE_EXPIRED_RESERVATION')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#C85A32] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Release Expired Reservations
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRunJob('ABANDONED_CART_CHECK')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-stone-700 bg-stone-950 px-3.5 py-2 text-xs font-semibold text-stone-200 hover:bg-stone-800 cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Detect Abandoned Carts
                  </button>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-stone-800 bg-stone-900/80 p-5">
              <h3 className="text-sm font-semibold text-white mb-3">Recent Background Job Logs</h3>
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {data?.recentJobLogs.length === 0 ? (
                  <p className="text-xs text-stone-500">No background jobs logged yet.</p>
                ) : (
                  data?.recentJobLogs.map((log) => (
                    <div
                      key={log._id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-800 bg-stone-950/70 px-3.5 py-2.5 font-mono-tech text-[11px]"
                    >
                      <div>
                        <span className="text-[#E8845C] font-semibold">{log.jobType}</span>
                        <span className="ml-2 text-stone-400">({log.queueBackend})</span>
                        <span className="ml-2 text-stone-300">Ref: {log.referenceId}</span>
                      </div>
                      <span className="text-stone-500">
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

      {/* Inspect Order Modal */}
      {inspectOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-stone-700 bg-stone-900 p-6 text-stone-100 max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-start justify-between">
              <div>
                <span className="font-mono-tech text-[10px] uppercase tracking-widest text-[#E8845C]">
                  ORDER INSPECTOR
                </span>
                <h2 className="font-serif-display text-3xl text-white">
                  {inspectOrder.orderNumber}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setInspectOrder(null)}
                className="text-stone-400 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 text-xs">
              <div className="rounded-xl border border-stone-800 bg-stone-950 p-4 space-y-1">
                <p className="font-semibold text-stone-400 uppercase text-[10px]">Customer</p>
                <p className="font-semibold text-white">{getCustomerDisplay(inspectOrder).name}</p>
                <p className="font-mono-tech text-stone-400">
                  {getCustomerDisplay(inspectOrder).email}
                </p>
                <p className="text-stone-300 mt-2">{inspectOrder.shippingAddress.line1}</p>
                <p className="text-stone-400">
                  {inspectOrder.shippingAddress.city}, {inspectOrder.shippingAddress.state}{' '}
                  {inspectOrder.shippingAddress.postalCode}
                </p>
              </div>
              <div className="rounded-xl border border-stone-800 bg-stone-950 p-4 space-y-1">
                <p className="font-semibold text-stone-400 uppercase text-[10px]">
                  Payment &amp; Pricing
                </p>
                <p className="font-mono-tech text-lg font-bold text-white">
                  {formatINR(inspectOrder.pricing.total)}
                </p>
                <p className="font-mono-tech text-stone-400">
                  {inspectOrder.paymentInfo.method || 'CARD'} · {inspectOrder.paymentInfo.status}
                </p>
                {inspectOrder.paymentInfo.transactionId && (
                  <p className="font-mono-tech text-[10px] text-stone-500">
                    Txn: {inspectOrder.paymentInfo.transactionId}
                  </p>
                )}
                <div className="pt-1">
                  <StatusBadge status={inspectOrder.status} />
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-stone-800 bg-stone-950 p-4 space-y-2 text-xs">
              <p className="font-semibold text-stone-400 uppercase text-[10px]">Ordered Items</p>
              {inspectOrder.items.map((item, idx) => (
                <div key={idx} className="flex justify-between border-b border-stone-800 pb-2 last:border-0">
                  <span>
                    {item.productName} ({item.size} / {item.color}) × {item.quantity}
                  </span>
                  <span className="font-mono-tech">
                    {formatINR(item.lineSubtotal - item.lineDiscount)}
                  </span>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-stone-800 bg-stone-950 p-4 space-y-2 text-xs">
              <p className="font-semibold text-stone-400 uppercase text-[10px]">State History</p>
              {inspectOrder.stateHistory.map((h, i) => (
                <div key={i} className="flex justify-between font-mono-tech text-[11px]">
                  <span>
                    {h.from ?? 'INIT'} → <span className="text-[#E8845C]">{h.to}</span>{' '}
                    <span className="text-stone-400">({h.reason})</span>
                  </span>
                  <span className="text-stone-500">{new Date(h.at).toLocaleTimeString()}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* New Product Modal with Multi-Size Picker */}
      {showNewProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-stone-700 bg-stone-900 p-6 text-stone-100">
            <div className="flex items-center justify-between">
              <h2 className="font-serif-display text-2xl">Add Catalog Product (Multi-Size)</h2>
              <button
                type="button"
                onClick={() => setShowNewProduct(false)}
                className="text-stone-400 hover:text-white cursor-pointer"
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
                className="w-full rounded-lg border border-stone-700 bg-stone-950 px-3 py-2"
              />
              <textarea
                required
                placeholder="Description"
                value={newProd.description}
                onChange={(e) => setNewProd({ ...newProd, description: e.target.value })}
                className="w-full rounded-lg border border-stone-700 bg-stone-950 px-3 py-2"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  required
                  placeholder="Category"
                  value={newProd.category}
                  onChange={(e) => setNewProd({ ...newProd, category: e.target.value })}
                  className="rounded-lg border border-stone-700 bg-stone-950 px-3 py-2"
                />
                <input
                  required
                  type="number"
                  placeholder="Price (₹)"
                  value={newProd.price}
                  onChange={(e) => setNewProd({ ...newProd, price: Number(e.target.value) })}
                  className="rounded-lg border border-stone-700 bg-stone-950 px-3 py-2"
                />
                <input
                  required
                  placeholder="Base SKU"
                  value={newProd.sku}
                  onChange={(e) => setNewProd({ ...newProd, sku: e.target.value })}
                  className="rounded-lg border border-stone-700 bg-stone-950 px-3 py-2"
                />
              </div>

              <div>
                <p className="mb-1.5 font-semibold text-stone-300">Select Sizes (T-Shirt / Apparel):</p>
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
                            ? 'border-[#C85A32] bg-[#C85A32] text-white'
                            : 'border-stone-700 bg-stone-950 text-stone-300'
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
                  className="rounded-lg border border-stone-700 bg-stone-950 px-3 py-2"
                />
                <input
                  required
                  type="number"
                  placeholder="Stock per size"
                  value={newProd.stockPerSize}
                  onChange={(e) =>
                    setNewProd({ ...newProd, stockPerSize: Number(e.target.value) })
                  }
                  className="rounded-lg border border-stone-700 bg-stone-950 px-3 py-2"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-[#C85A32] py-2.5 font-semibold text-white cursor-pointer"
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
