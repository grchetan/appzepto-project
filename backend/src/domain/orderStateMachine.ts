import { OrderStatus } from '../models/Order';
import { Errors } from '../utils/errors';

export const ALLOWED_TRANSITIONS: Record<OrderStatus, ReadonlyArray<OrderStatus>> = {
  PENDING: ['PAYMENT_PROCESSING', 'CANCELLED'],
  PAYMENT_PROCESSING: ['PAID', 'PAYMENT_FAILED', 'CANCELLED'],
  PAID: ['PROCESSING', 'REFUNDED', 'CANCELLED'],
  PROCESSING: ['SHIPPED', 'REFUNDED', 'CANCELLED'],
  SHIPPED: ['DELIVERED', 'REFUNDED'],
  DELIVERED: ['REFUNDED'],
  PAYMENT_FAILED: [],
  CANCELLED: [],
  REFUNDED: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  const allowed = ALLOWED_TRANSITIONS[from];
  return Array.isArray(allowed) && allowed.includes(to);
}

export function assertValidTransition(from: OrderStatus, to: OrderStatus): void {
  if (from === to) {
    throw Errors.conflict(
      `Order is already in ${to} state`,
      'INVALID_STATE_TRANSITION',
      { from, to }
    );
  }
  if (!canTransition(from, to)) {
    throw Errors.badRequest(
      `Invalid order state transition from ${from} to ${to}`,
      { from, to, allowed: ALLOWED_TRANSITIONS[from] },
      'INVALID_STATE_TRANSITION'
    );
  }
}

export const TERMINAL_STATES: ReadonlyArray<OrderStatus> = [
  'DELIVERED',
  'PAYMENT_FAILED',
  'CANCELLED',
  'REFUNDED',
];

export const RELEASABLE_RESERVATION_STATES: ReadonlyArray<OrderStatus> = [
  'PENDING',
  'PAYMENT_PROCESSING',
  'PAID',
  'PROCESSING',
];
