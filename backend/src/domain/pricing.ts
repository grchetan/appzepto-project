import { env } from '../config/env';

export interface PricedLineInput {
  unitPrice: number;
  discountPercent: number;
  quantity: number;
}

export interface CalculatedLinePricing {
  lineSubtotal: number;
  lineDiscount: number;
  lineNet: number;
}

export interface CalculatedOrderPricing {
  subtotal: number;
  discount: number;
  tax: number;
  shipping: number;
  total: number;
  lines: CalculatedLinePricing[];
}

export function roundCurrency(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

export function calculateOrderPricing(
  items: PricedLineInput[],
  options?: {
    taxRate?: number;
    shippingFlatFee?: number;
    freeShippingThreshold?: number;
  }
): CalculatedOrderPricing {
  const taxRate = options?.taxRate ?? env.taxRate;
  const shippingFlatFee = options?.shippingFlatFee ?? env.shippingFlatFee;
  const freeShippingThreshold = options?.freeShippingThreshold ?? env.freeShippingThreshold;

  let subtotal = 0;
  let discount = 0;

  const lines: CalculatedLinePricing[] = items.map((item) => {
    const safePrice = Math.max(0, item.unitPrice);
    const safeDiscount = Math.min(90, Math.max(0, item.discountPercent));
    const safeQty = Math.max(1, Math.floor(item.quantity));

    const lineSubtotal = roundCurrency(safePrice * safeQty);
    const lineDiscount = roundCurrency(lineSubtotal * (safeDiscount / 100));
    const lineNet = roundCurrency(lineSubtotal - lineDiscount);

    subtotal = roundCurrency(subtotal + lineSubtotal);
    discount = roundCurrency(discount + lineDiscount);

    return { lineSubtotal, lineDiscount, lineNet };
  });

  const discountedSubtotal = roundCurrency(Math.max(0, subtotal - discount));
  const tax = roundCurrency(discountedSubtotal * taxRate);
  const shipping =
    discountedSubtotal === 0 || discountedSubtotal >= freeShippingThreshold
      ? 0
      : roundCurrency(shippingFlatFee);
  const total = roundCurrency(discountedSubtotal + tax + shipping);

  return {
    subtotal,
    discount,
    tax,
    shipping,
    total,
    lines,
  };
}
