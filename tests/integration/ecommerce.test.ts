import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../backend/src/app';
import { connectDatabase, disconnectDatabase } from '../../backend/src/config/db';
import { queueManager } from '../../backend/src/jobs/queueManager';
import { signAccessToken } from '../../backend/src/middleware/auth';
import { Cart } from '../../backend/src/models/Cart';
import { IdempotencyRecord } from '../../backend/src/models/IdempotencyRecord';
import { JobLog } from '../../backend/src/models/JobLog';
import { Order } from '../../backend/src/models/Order';
import { Product } from '../../backend/src/models/Product';
import { User } from '../../backend/src/models/User';
import { WebhookEvent } from '../../backend/src/models/WebhookEvent';
import { catalogCache } from '../../backend/src/utils/cache';

process.env.NODE_ENV = 'test';
process.env.USE_MEMORY_DB = 'true';

const app = createApp();

const sampleAddress = {
  fullName: 'Test Buyer',
  phone: '+1-555-0144',
  line1: '100 Market Street',
  city: 'San Francisco',
  state: 'CA',
  postalCode: '94105',
  country: 'US',
};

describe('E-Commerce Integration, Security, Concurrency & Jobs', () => {
  beforeAll(async () => {
    await connectDatabase();
    await queueManager.init();
  });

  afterAll(async () => {
    await queueManager.shutdown();
    await disconnectDatabase();
  });

  beforeEach(async () => {
    catalogCache.clear();
    await Promise.all([
      User.deleteMany({}),
      Product.deleteMany({}),
      Cart.deleteMany({}),
      Order.deleteMany({}),
      IdempotencyRecord.deleteMany({}),
      WebhookEvent.deleteMany({}),
      JobLog.deleteMany({}),
    ]);
  });

  async function createTestUsers() {
    const custReg = await request(app).post('/api/auth/register').send({
      name: 'Customer One',
      email: 'cust@test.com',
      password: 'Pass@1234',
    });
    const adminReg = await request(app).post('/api/auth/register').send({
      name: 'Admin One',
      email: 'admin@test.com',
      password: 'Admin@1234',
    });

    await User.updateOne({ email: 'admin@test.com' }, { $set: { role: 'ADMIN' } });

    const customer = await User.findOne({ email: 'cust@test.com' }).lean();
    const admin = await User.findOne({ email: 'admin@test.com' }).lean();

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@test.com', password: 'Admin@1234' });

    return {
      customer: customer!,
      admin: admin!,
      customerToken: custReg.body.data.token as string,
      adminToken: adminLogin.body.data.token as string,
    };
  }

  async function createTestProduct(stock = 5) {
    return Product.create({
      name: 'Atelier Heavy Tee',
      slug: `atelier-tee-${Date.now()}`,
      description: 'Organic cotton heavyweight tee',
      category: 'Apparel',
      price: 100,
      discountPercent: 10,
      sku: `TEE-${Date.now()}`,
      isActive: true,
      variants: [
        {
          sku: `TEE-M-BLK-${Date.now()}`,
          size: 'Medium',
          color: 'Black',
          priceAdjustment: 0,
          stock,
          reservedStock: 0,
        },
      ],
    });
  }

  it('rejects invalid auth, expired tokens, unauthorized access, and mass assignment', async () => {
    const { customerToken } = await createTestUsers();

    // Invalid password
    const badLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'cust@test.com', password: 'wrong' });
    expect(badLogin.status).toBe(401);

    // Expired token (signed with past `exp` via custom JWT payload)
    const headerB64 = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payloadB64 = Buffer.from(
      JSON.stringify({
        sub: '507f1f77bcf86cd799439011',
        role: 'CUSTOMER',
        email: 'x@y.com',
        exp: Math.floor(Date.now() / 1000) - 60,
      })
    ).toString('base64url');
    const crypto = await import('crypto');
    const { env } = await import('../../backend/src/config/env');
    const sig = crypto
      .createHmac('sha256', env.jwtSecret)
      .update(`${headerB64}.${payloadB64}`)
      .digest('base64url');
    const expiredToken = `${headerB64}.${payloadB64}.${sig}`;
    const expiredRes = await request(app)
      .get('/api/orders')
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.error.code).toBe('TOKEN_EXPIRED');

    // Customer cannot access admin dashboard or create products
    const adminDashRes = await request(app)
      .get('/api/admin/dashboard')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(adminDashRes.status).toBe(403);

    const createProdRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ name: 'Hack' });
    expect(createProdRes.status).toBe(403);

    // Mass assignment attempt on register (`role: 'ADMIN'` must be ignored)
    const regRes = await request(app).post('/api/auth/register').send({
      name: 'Escalation Attempt',
      email: 'escalate@test.com',
      password: 'Password@123',
      role: 'ADMIN',
    });
    expect(regRes.status).toBe(201);
    expect(regRes.body.data.user.role).toBe('CUSTOMER');
  });

  it('persists cart across requests, validates stock, and computes checkout pricing exclusively on backend', async () => {
    const { customerToken } = await createTestUsers();
    const product = await createTestProduct(10);
    const variantId = product.variants[0]._id.toString();

    const addRes = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: product._id.toString(), variantId, quantity: 2 });
    expect(addRes.status).toBe(201);
    expect(addRes.body.data.itemCount).toBe(2);

    // Fetch cart again (survives refresh)
    const getCart = await request(app)
      .get('/api/cart')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(getCart.status).toBe(200);
    expect(getCart.body.data.summary.subtotal).toBe(200);
    expect(getCart.body.data.summary.discount).toBe(20); // 10%
    expect(getCart.body.data.summary.shipping).toBe(99); // below ₹1499 free shipping threshold

    // Tampered price sent from client should be ignored (Zod strips unknown fields + backend prices)
    const orderRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Idempotency-Key', 'order-pricing-1')
      .send({
        shippingAddress: sampleAddress,
        pricing: { total: 0.01 },
      });
    expect(orderRes.status).toBe(201);
    expect(orderRes.body.data.order.pricing.total).toBe(293.4); // 180 + 14.4 tax + 99 shipping
  });

  it('CONCURRENCY: allows strictly 5 of 20 simultaneous purchases when stock is 5 (zero overselling)', async () => {
    const product = await createTestProduct(5);
    const variantId = product.variants[0]._id.toString();

    // Create 20 distinct buyer tokens so rate/idempotency per user is isolated
    const users = await User.insertMany(
      Array.from({ length: 20 }).map((_, idx) => ({
        name: `Buyer ${idx}`,
        email: `buyer${idx}@concurrency.test`,
        passwordHash: '$2a$10$7EqJtq98hPqEX7fNZaFWoOhi5L0w5b2l9vQ2Q5rY5r1Q5rY5r1Q5a',
        role: 'CUSTOMER',
      }))
    );

    const tokens = users.map((u) =>
      signAccessToken({ sub: u._id.toString(), role: 'CUSTOMER', email: u.email })
    );

    const responses = await Promise.all(
      tokens.map((token, idx) =>
        request(app)
          .post('/api/orders')
          .set('Authorization', `Bearer ${token}`)
          .set('Idempotency-Key', `conc-key-${idx}`)
          .send({
            shippingAddress: sampleAddress,
            items: [
              {
                productId: product._id.toString(),
                variantId,
                quantity: 1,
              },
            ],
          })
      )
    );

    const successes = responses.filter((r) => r.status === 201);
    const conflicts = responses.filter((r) => r.status === 409);

    expect(successes).toHaveLength(5);
    expect(conflicts).toHaveLength(15);

    const refreshedProduct = await Product.findById(product._id).lean();
    expect(refreshedProduct?.variants[0].stock).toBe(0);
    expect(refreshedProduct?.variants[0].reservedStock).toBe(5);

    const totalOrdersCreated = await Order.countDocuments({});
    expect(totalOrdersCreated).toBe(5);
  });

  it('enforces Idempotency-Key on order & payment creation and rejects payload mismatch', async () => {
    const { customerToken } = await createTestUsers();
    const product = await createTestProduct(10);
    const variantId = product.variants[0]._id.toString();

    const payload = {
      shippingAddress: sampleAddress,
      items: [{ productId: product._id.toString(), variantId, quantity: 1 }],
    };

    const first = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Idempotency-Key', 'abc123')
      .send(payload);
    expect(first.status).toBe(201);

    const replay = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Idempotency-Key', 'abc123')
      .send(payload);
    expect(replay.status).toBe(201);
    expect(replay.headers['x-idempotent-replay']).toBe('true');
    expect(replay.body.data.order._id).toBe(first.body.data.order._id);

    // Same key with modified payload -> 422
    const mismatch = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Idempotency-Key', 'abc123')
      .send({
        ...payload,
        items: [{ productId: product._id.toString(), variantId, quantity: 3 }],
      });
    expect(mismatch.status).toBe(422);

    // Inventory should only be decremented once (9 remaining)
    const prodAfter = await Product.findById(product._id).lean();
    expect(prodAfter?.variants[0].stock).toBe(9);
  });

  it('handles Payment SUCCESS, FAILED, TIMEOUT and idempotent Webhooks correctly', async () => {
    const { customerToken, adminToken } = await createTestUsers();
    const product = await createTestProduct(10);
    const variantId = product.variants[0]._id.toString();

    // 1. FAILED payment releases reserved stock
    const orderFail = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        shippingAddress: sampleAddress,
        items: [{ productId: product._id.toString(), variantId, quantity: 2 }],
      });
    const failId = orderFail.body.data.order._id;

    const payFail = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ orderId: failId, simulateOutcome: 'FAILED' });
    expect(payFail.status).toBe(402);
    expect(payFail.body.data.order.status).toBe('PAYMENT_FAILED');

    let prodCheck = await Product.findById(product._id).lean();
    expect(prodCheck?.variants[0].stock).toBe(10);
    expect(prodCheck?.variants[0].reservedStock).toBe(0);

    // 2. TIMEOUT keeps PAYMENT_PROCESSING, then idempotent Webhook confirms PAID once
    const orderTimeout = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        shippingAddress: sampleAddress,
        items: [{ productId: product._id.toString(), variantId, quantity: 3 }],
      });
    const timeoutId = orderTimeout.body.data.order._id;

    const payTimeout = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ orderId: timeoutId, simulateOutcome: 'TIMEOUT' });
    expect(payTimeout.status).toBe(504);
    expect(payTimeout.body.data.order.status).toBe('PAYMENT_PROCESSING');

    // Deliver webhook twice with same eventId
    const wh1 = await request(app).post('/api/webhooks/payment').send({
      eventId: 'evt_duplicate_test_1',
      eventType: 'payment.succeeded',
      orderId: timeoutId,
    });
    expect(wh1.status).toBe(200);
    expect(wh1.body.data.duplicate).toBe(false);
    expect(wh1.body.data.orderStatus).toBe('PAID');

    const wh2 = await request(app).post('/api/webhooks/payment').send({
      eventId: 'evt_duplicate_test_1',
      eventType: 'payment.succeeded',
      orderId: timeoutId,
    });
    expect(wh2.status).toBe(200);
    expect(wh2.body.data.duplicate).toBe(true);

    prodCheck = await Product.findById(product._id).lean();
    expect(prodCheck?.variants[0].stock).toBe(7);
    expect(prodCheck?.variants[0].reservedStock).toBe(0);
    expect(prodCheck?.totalSold).toBe(3);

    // Admin cannot perform invalid transition PAID -> PENDING
    const badTransition = await request(app)
      .patch(`/api/orders/${timeoutId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'PENDING' });
    expect(badTransition.status).toBe(400);
  });

  it('runs background jobs for expired reservations and abandoned carts', async () => {
    const { customer, customerToken } = await createTestUsers();
    const product = await createTestProduct(6);
    const variantId = product.variants[0]._id.toString();

    // Create order and force reservationExpiresAt into the past
    const orderRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        shippingAddress: sampleAddress,
        items: [{ productId: product._id.toString(), variantId, quantity: 4 }],
      });
    const orderId = orderRes.body.data.order._id;
    await Order.updateOne(
      { _id: orderId },
      { $set: { reservationExpiresAt: new Date(Date.now() - 60_000) } }
    );

    const releaseSummary = await queueManager.runExpiredReservationSweep();
    expect(releaseSummary.releasedCount).toBe(1);

    const prodAfter = await Product.findById(product._id).lean();
    expect(prodAfter?.variants[0].stock).toBe(6);
    expect(prodAfter?.variants[0].reservedStock).toBe(0);

    // Create stale cart and trigger abandoned cart sweep
    await Cart.create({
      userId: customer._id,
      items: [{ productId: product._id, variantId: product.variants[0]._id, quantity: 1 }],
      lastActivityAt: new Date(Date.now() - 2 * 60 * 60_000),
      isAbandoned: false,
    });

    const abandonedSummary = await queueManager.runAbandonedCartSweep();
    expect(abandonedSummary.abandonedCount).toBe(1);

    const logs = await JobLog.find({}).lean();
    expect(logs.length).toBeGreaterThanOrEqual(2);
  });
});
