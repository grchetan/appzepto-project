import { describe, expect, it } from 'vitest';
import { calculateOrderPricing } from '../../backend/src/domain/pricing';

describe('Authoritative Backend Pricing Calculator', () => {
  it('calculates subtotal, discount, tax, and shipping when below free-shipping threshold', () => {
    const result = calculateOrderPricing(
      [{ unitPrice: 100, discountPercent: 10, quantity: 1 }],
      { taxRate: 0.08, shippingFlatFee: 12, freeShippingThreshold: 150 }
    );

    expect(result.subtotal).toBe(100);
    expect(result.discount).toBe(10);
    expect(result.tax).toBe(7.2); // 8% of 90
    expect(result.shipping).toBe(12);
    expect(result.total).toBe(109.2);
  });

  it('grants free shipping when discounted subtotal meets threshold', () => {
    const result = calculateOrderPricing(
      [{ unitPrice: 100, discountPercent: 0, quantity: 2 }],
      { taxRate: 0.08, shippingFlatFee: 12, freeShippingThreshold: 150 }
    );

    expect(result.subtotal).toBe(200);
    expect(result.discount).toBe(0);
    expect(result.tax).toBe(16);
    expect(result.shipping).toBe(0);
    expect(result.total).toBe(216);
  });

  it('clamps invalid negative prices and discounts safely', () => {
    const result = calculateOrderPricing(
      [{ unitPrice: -50, discountPercent: 200, quantity: 2 }],
      { taxRate: 0.08, shippingFlatFee: 12, freeShippingThreshold: 150 }
    );

    expect(result.subtotal).toBe(0);
    expect(result.total).toBe(0);
  });
});
