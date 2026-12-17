import bcrypt from 'bcryptjs';
import { connectDatabase, disconnectDatabase } from './config/db';
import { logger } from './config/logger';
import { Order } from './models/Order';
import { Product } from './models/Product';
import { User } from './models/User';

export async function seedDatabase(): Promise<void> {
  const hasAdmin = await User.findOne({ email: 'admin@aether.store' }).lean();
  const hasCustomer = await User.findOne({ email: 'customer@aether.store' }).lean();

  if (!hasAdmin) {
    const adminHash = await bcrypt.hash('Admin@12345', 10);
    await User.create({
      name: 'Elena Vance (Admin)',
      email: 'admin@aether.store',
      passwordHash: adminHash,
      role: 'ADMIN',
      phone: '+91-98200-01100',
      addresses: [
        {
          label: 'Atelier HQ',
          fullName: 'Elena Vance',
          phone: '+91-98200-01100',
          line1: '14 Linking Road, Bandra West',
          city: 'Mumbai',
          state: 'MH',
          postalCode: '400050',
          country: 'IN',
          isDefault: true,
        },
      ],
    });
  }

  if (!hasCustomer) {
    const customerHash = await bcrypt.hash('Customer@12345', 10);
    await User.create({
      name: 'Aarav Sharma',
      email: 'customer@aether.store',
      passwordHash: customerHash,
      role: 'CUSTOMER',
      phone: '+91-98111-01999',
      addresses: [
        {
          label: 'Home Studio',
          fullName: 'Aarav Sharma',
          phone: '+91-98111-01999',
          line1: '42 Indiranagar 100ft Road',
          city: 'Bengaluru',
          state: 'KA',
          postalCode: '560038',
          country: 'IN',
          isDefault: true,
        },
      ],
    });
  }

  const hasMainCatalog = await Product.findOne({ sku: 'AET-TEE-001' }).lean();
  if (!hasMainCatalog) {
    const products = await Product.create([
      {
        name: 'Heavyweight Atelier Tee',
        slug: 'heavyweight-atelier-tee',
        description:
          '320gsm combed organic cotton jersey with dropped shoulders, architectural collar rib, and garment-dyed matte finish. Available in S, M, L, XL, and XXL.',
        images: [
          'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=80',
        ],
        category: 'Apparel',
        price: 1299,
        discountPercent: 10,
        sku: 'AET-TEE-001',
        isActive: true,
        totalSold: 42,
        variants: [
          { sku: 'AET-TEE-001-S-BLK', size: 'S', color: 'Black', colorHex: '#141413', priceAdjustment: 0, stock: 12, reservedStock: 0 },
          { sku: 'AET-TEE-001-M-BLK', size: 'M', color: 'Black', colorHex: '#141413', priceAdjustment: 0, stock: 18, reservedStock: 0 },
          { sku: 'AET-TEE-001-L-BLK', size: 'L', color: 'Black', colorHex: '#141413', priceAdjustment: 0, stock: 10, reservedStock: 0 },
          { sku: 'AET-TEE-001-XL-BLK', size: 'XL', color: 'Black', colorHex: '#141413', priceAdjustment: 0, stock: 8, reservedStock: 0 },
          { sku: 'AET-TEE-001-XXL-BLK', size: 'XXL', color: 'Black', colorHex: '#141413', priceAdjustment: 100, stock: 5, reservedStock: 0 },
          { sku: 'AET-TEE-001-M-WHT', size: 'M', color: 'White', colorHex: '#F3EFEA', priceAdjustment: 0, stock: 14, reservedStock: 0 },
          { sku: 'AET-TEE-001-L-WHT', size: 'L', color: 'White', colorHex: '#F3EFEA', priceAdjustment: 0, stock: 11, reservedStock: 0 },
          { sku: 'AET-TEE-001-XL-WHT', size: 'XL', color: 'White', colorHex: '#F3EFEA', priceAdjustment: 0, stock: 7, reservedStock: 0 },
        ],
      },
      {
        name: 'Merino Knit Overshirt',
        slug: 'merino-knit-overshirt',
        description:
          'Structured double-knit Australian merino overshirt with horn buttons and concealed chest utility pocket.',
        images: [
          'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?auto=format&fit=crop&w=900&q=80',
        ],
        category: 'Outerwear',
        price: 4499,
        discountPercent: 0,
        sku: 'AET-OVR-002',
        isActive: true,
        totalSold: 29,
        variants: [
          { sku: 'AET-OVR-002-M-OLV', size: 'M', color: 'Olive', colorHex: '#4A5D4E', priceAdjustment: 0, stock: 8, reservedStock: 0 },
          { sku: 'AET-OVR-002-L-OLV', size: 'L', color: 'Olive', colorHex: '#4A5D4E', priceAdjustment: 0, stock: 4, reservedStock: 0 },
          { sku: 'AET-OVR-002-XL-OBS', size: 'XL', color: 'Obsidian', colorHex: '#18181B', priceAdjustment: 200, stock: 11, reservedStock: 0 },
        ],
      },
      {
        name: 'Monolith Ceramic Pour-Over Set',
        slug: 'monolith-ceramic-pour-over',
        description:
          'Wheel-thrown stoneware dripper and thermal carafe glazed in satin basalt. Engineered for clean thermal retention.',
        images: [
          'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=900&q=80',
        ],
        category: 'Objects',
        price: 2499,
        discountPercent: 15,
        sku: 'AET-OBJ-003',
        isActive: true,
        totalSold: 64,
        variants: [
          { sku: 'AET-OBJ-003-STD-BAS', size: 'Standard', color: 'Basalt', colorHex: '#2B2B2A', priceAdjustment: 0, stock: 3, reservedStock: 0 },
          { sku: 'AET-OBJ-003-STD-SND', size: 'Standard', color: 'Sandstone', colorHex: '#D8CFC4', priceAdjustment: 0, stock: 14, reservedStock: 0 },
        ],
      },
      {
        name: 'Ballistic Weekender Duffel',
        slug: 'ballistic-weekender-duffel',
        description:
          '1680D water-repellent ballistic nylon duffel with full-grain vegetable-tanned leather handles and brass hardware.',
        images: [
          'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=900&q=80',
        ],
        category: 'Carry',
        price: 5499,
        discountPercent: 0,
        sku: 'AET-CRY-004',
        isActive: true,
        totalSold: 19,
        variants: [
          { sku: 'AET-CRY-004-42L-BLK', size: '42L', color: 'Carbon', colorHex: '#1F1F1D', priceAdjustment: 0, stock: 7, reservedStock: 0 },
          { sku: 'AET-CRY-004-42L-TER', size: '42L', color: 'Terracotta', colorHex: '#C85A32', priceAdjustment: 300, stock: 2, reservedStock: 0 },
        ],
      },
      {
        name: 'Chrono Field Watch 38mm',
        slug: 'chrono-field-watch-38',
        description:
          'Brushed 316L stainless steel case with domed sapphire crystal, Swiss quartz movement, and Italian calfskin strap.',
        images: [
          'https://images.unsplash.com/photo-1524805444758-089113d48a6d?auto=format&fit=crop&w=900&q=80',
        ],
        category: 'Accessories',
        price: 8999,
        discountPercent: 5,
        sku: 'AET-ACC-005',
        isActive: true,
        totalSold: 31,
        variants: [
          { sku: 'AET-ACC-005-38-SLV', size: '38mm', color: 'Silver / Espresso', colorHex: '#8C6D46', priceAdjustment: 0, stock: 6, reservedStock: 0 },
          { sku: 'AET-ACC-005-38-BLK', size: '38mm', color: 'PVD Black', colorHex: '#111111', priceAdjustment: 500, stock: 5, reservedStock: 0 },
        ],
      },
      {
        name: 'Raw Selvedge Atelier Trouser',
        slug: 'raw-selvedge-atelier-trouser',
        description:
          '14oz Japanese shuttle-loom selvedge denim cut in a relaxed tapered silhouette with reinforced felled seams.',
        images: [
          'https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&w=900&q=80',
        ],
        category: 'Apparel',
        price: 3799,
        discountPercent: 0,
        sku: 'AET-TRS-006',
        isActive: true,
        totalSold: 23,
        variants: [
          { sku: 'AET-TRS-006-30-IND', size: '30', color: 'Indigo', colorHex: '#1E2D40', priceAdjustment: 0, stock: 10, reservedStock: 0 },
          { sku: 'AET-TRS-006-32-IND', size: '32', color: 'Indigo', colorHex: '#1E2D40', priceAdjustment: 0, stock: 14, reservedStock: 0 },
          { sku: 'AET-TRS-006-34-IND', size: '34', color: 'Indigo', colorHex: '#1E2D40', priceAdjustment: 0, stock: 4, reservedStock: 0 },
        ],
      },
    ]);

    const customer = await User.findOne({ email: 'customer@aether.store' });
    if (customer && (await Order.countDocuments({ orderNumber: /^AET-SEED-/ })) === 0) {
      const p0 = products[0];
      const p2 = products[2];
      const now = Date.now();
      await Order.create([
        {
          orderNumber: 'AET-SEED-1001',
          userId: customer._id,
          items: [
            {
              productId: p0._id,
              variantId: p0.variants[1]._id,
              productName: p0.name,
              sku: p0.variants[1].sku,
              size: p0.variants[1].size,
              color: p0.variants[1].color,
              image: p0.images[0],
              unitPrice: p0.price,
              discountPercent: p0.discountPercent,
              quantity: 2,
              lineSubtotal: 2598,
              lineDiscount: 259.8,
            },
          ],
          pricing: { subtotal: 2598, discount: 259.8, tax: 187.06, shipping: 0, total: 2525.26 },
          shippingAddress: {
            fullName: 'Aarav Sharma',
            phone: '+91-98111-01999',
            line1: '42 Indiranagar 100ft Road',
            city: 'Bengaluru',
            state: 'KA',
            postalCode: '560038',
            country: 'IN',
          },
          status: 'DELIVERED',
          stateHistory: [
            { from: null, to: 'PENDING', reason: 'Seeded order', at: new Date(now - 3 * 86400_000) },
            { from: 'PENDING', to: 'PAID', reason: 'Seeded payment', at: new Date(now - 3 * 86400_000) },
            { from: 'PAID', to: 'DELIVERED', reason: 'Delivered', at: new Date(now - 86400_000) },
          ],
          reservationExpiresAt: new Date(now + 15 * 60_000),
          inventoryReleased: false,
          paymentInfo: {
            provider: 'MOCK_GATEWAY',
            method: 'UPI',
            transactionId: 'txn_seed_1001',
            status: 'SUCCESS',
            paidAt: new Date(now - 3 * 86400_000),
          },
          createdAt: new Date(now - 3 * 86400_000),
        },
        {
          orderNumber: 'AET-SEED-1002',
          userId: customer._id,
          items: [
            {
              productId: p2._id,
              variantId: p2.variants[1]._id,
              productName: p2.name,
              sku: p2.variants[1].sku,
              size: p2.variants[1].size,
              color: p2.variants[1].color,
              image: p2.images[0],
              unitPrice: p2.price,
              discountPercent: p2.discountPercent,
              quantity: 1,
              lineSubtotal: 2499,
              lineDiscount: 374.85,
            },
          ],
          pricing: { subtotal: 2499, discount: 374.85, tax: 169.93, shipping: 0, total: 2294.08 },
          shippingAddress: {
            fullName: 'Aarav Sharma',
            phone: '+91-98111-01999',
            line1: '42 Indiranagar 100ft Road',
            city: 'Bengaluru',
            state: 'KA',
            postalCode: '560038',
            country: 'IN',
          },
          status: 'PAID',
          stateHistory: [
            { from: null, to: 'PENDING', reason: 'Seeded order', at: new Date(now - 86400_000) },
            { from: 'PENDING', to: 'PAID', reason: 'Seeded payment', at: new Date(now - 86400_000) },
          ],
          reservationExpiresAt: new Date(now + 15 * 60_000),
          inventoryReleased: false,
          paymentInfo: {
            provider: 'MOCK_GATEWAY',
            method: 'CARD',
            transactionId: 'txn_seed_1002',
            status: 'SUCCESS',
            paidAt: new Date(now - 86400_000),
          },
          createdAt: new Date(now - 86400_000),
        },
      ]);
    }
  }

  logger.info('Database seed check complete');
}

if (require.main === module) {
  connectDatabase()
    .then(() => seedDatabase())
    .then(() => disconnectDatabase())
    .then(() => {
      console.log('Seed completed successfully.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
