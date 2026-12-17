import { OrderStatus } from '../types';

const STATUS_STYLES: Record<OrderStatus, string> = {
  PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  PAYMENT_PROCESSING: 'bg-sky-50 text-sky-800 border-sky-200',
  PAID: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  PROCESSING: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  SHIPPED: 'bg-violet-50 text-violet-800 border-violet-200',
  DELIVERED: 'bg-[#2D6A4F]/10 text-[#2D6A4F] border-[#2D6A4F]/30',
  PAYMENT_FAILED: 'bg-red-50 text-red-700 border-red-200',
  CANCELLED: 'bg-stone-100 text-stone-600 border-stone-300',
  REFUNDED: 'bg-orange-50 text-orange-800 border-orange-200',
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span
      className={`font-mono-tech inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
        STATUS_STYLES[status] ?? 'bg-stone-100 text-stone-700 border-stone-200'
      }`}
    >
      {status.replace('_', ' ')}
    </span>
  );
}
