import { describe, expect, it } from 'vitest';
import {
  ALLOWED_TRANSITIONS,
  assertValidTransition,
  canTransition,
} from '../../backend/src/domain/orderStateMachine';
import { OrderStatus } from '../../backend/src/models/Order';

describe('Order State Machine', () => {
  it('allows the standard fulfillment lifecycle transitions', () => {
    const chain: OrderStatus[] = [
      'PENDING',
      'PAYMENT_PROCESSING',
      'PAID',
      'PROCESSING',
      'SHIPPED',
      'DELIVERED',
    ];
    for (let i = 0; i < chain.length - 1; i++) {
      expect(canTransition(chain[i], chain[i + 1])).toBe(true);
      expect(() => assertValidTransition(chain[i], chain[i + 1])).not.toThrow();
    }
  });

  it('rejects invalid backward and terminal transitions such as DELIVERED -> PENDING', () => {
    expect(canTransition('DELIVERED', 'PENDING')).toBe(false);
    expect(() => assertValidTransition('DELIVERED', 'PENDING')).toThrow(
      /Invalid order state transition/
    );

    expect(canTransition('CANCELLED', 'PAID')).toBe(false);
    expect(canTransition('PAYMENT_FAILED', 'PAID')).toBe(false);
    expect(canTransition('REFUNDED', 'SHIPPED')).toBe(false);
    expect(canTransition('PENDING', 'SHIPPED')).toBe(false);
  });

  it('rejects same-state self-transitions', () => {
    expect(() => assertValidTransition('PAID', 'PAID')).toThrow(/already in PAID/);
  });

  it('keeps terminal failure states with zero outgoing transitions', () => {
    expect(ALLOWED_TRANSITIONS.CANCELLED).toEqual([]);
    expect(ALLOWED_TRANSITIONS.PAYMENT_FAILED).toEqual([]);
    expect(ALLOWED_TRANSITIONS.REFUNDED).toEqual([]);
  });
});
