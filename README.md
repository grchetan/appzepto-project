# AETHER // ATELIER — E-Commerce Order Processing & Inventory System

Production-style full-stack e-commerce application implementing **Task 3** of the Appzeto Machine Test: catalog management with multi-attribute variants, persistent shopping carts, server-authoritative checkout pricing, atomic concurrency-safe inventory reservations, a strict order state machine, idempotent order/payment processing, background jobs (BullMQ/Redis + fallback), idempotent payment webhooks, an editorial storefront UI, and an operations-grade Admin Dashboard.

---

## 1. How to Run the Project

### Option A: Full Stack with Docker Compose (MongoDB 7 + Redis 7 + Backend + Frontend)
```bash
cp .env.example .env
docker compose up --build
```
- **Frontend UI:** http://localhost:5173
- **Backend API:** http://localhost:5000/api/health
- **MongoDB:** `mongodb://localhost:27017/aether_commerce`
- **Redis:** `redis://localhost:6379`

### Option B: Local Development with External MongoDB (MongoDB Atlas or Local `mongod`)
1. Copy `.env.example` to `.env` and set `MONGODB_URI`.
2. Install all dependencies:
   ```bash
   npm run install:all
   ```
3. Seed sample catalog & demo accounts:
   ```bash
   npm run seed
   ```
4. Start backend and frontend in separate terminals:
   ```bash
   npm run dev:backend
   npm run dev:frontend
   ```

### Option C: Instant Local Preview without MongoDB/Docker Installed
If you want to run the full application immediately without starting Docker or installing MongoDB locally:
```bash
npm run install:all
npm run dev:memory --prefix backend
# In another terminal:
npm run dev:frontend
```
> Note: `dev:memory` launches an isolated in-memory MongoDB instance (`mongodb-memory-server`) and auto-seeds products and demo users on startup.

### Demo Accounts (Auto-seeded)
| Role | Email | Password |
| :--- | :--- | :--- |
| **Customer** | `customer@aether.store` | `Customer@12345` |
| **Admin** | `admin@aether.store` | `Admin@12345` |

---

## 2. Environment Variables

Defined in [`.env.example`](.env.example):

| Variable | Description | Default |
| :--- | :--- | :--- |
| `NODE_ENV` | Runtime mode (`development`, `production`, `test`) | `development` |
| `PORT` | Express API port | `5000` |
| `CLIENT_URL` | Allowed CORS origin(s) for frontend | `http://localhost:5173` |
| `MONGODB_URI` | MongoDB connection URI (Local, Docker, or Atlas SRV) | `mongodb://localhost:27017/aether_commerce` |
| `USE_MEMORY_DB` | Spin up in-memory MongoDB for local testing without daemon | `false` |
| `REDIS_URL` | Redis URI for BullMQ queues (falls back to in-memory runner if unset/offline) | `redis://localhost:6379` |
| `JWT_SECRET` | Secret key for signing JWT access tokens | *(set in `.env`)* |
| `JWT_EXPIRES_IN` | Access token lifetime | `1d` |
| `CSRF_SECRET` | Secret supporting CSRF cookie protection | *(set in `.env`)* |
| `WEBHOOK_SECRET` | HMAC-SHA256 secret for `POST /api/webhooks/payment` verification | `whsec_mock_aether_commerce_secret` |
| `TAX_RATE` | Tax percentage applied server-side | `0.08` |
| `SHIPPING_FLAT_FEE` | Standard shipping fee | `12.00` |
| `FREE_SHIPPING_THRESHOLD` | Discounted subtotal threshold for free shipping | `150.00` |
| `RESERVATION_TTL_MINUTES` | Minutes before unpaid reserved stock expires | `15` |
| `ABANDONED_CART_MINUTES` | Inactivity window before a cart is flagged abandoned | `30` |
| `VITE_API_URL` | Frontend API base URL | `http://localhost:5000/api` |

---

## 3. Database Setup (MongoDB)

### Local Docker MongoDB
`docker-compose.yml` provisions `mongo:7` on port `27017` with persistent volume `mongo_data`.

### MongoDB Atlas Setup
1. Create a free M0 cluster in [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Create a database user and allow your IP address under **Network Access**.
3. Copy your SRV connection string into `.env`:
   ```env
   MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/aether_commerce?retryWrites=true&w=majority
   ```
4. Run `npm run seed` to populate initial products, variants, and demo accounts.

---

## 4. Architecture

```text
e:\Appzepto
├── backend/                  # Express + TypeScript + Mongoose API
│   └── src/
│       ├── config/           # Env parsing, MongoDB connection, JSON structured logger
│       ├── domain/           # Pure business rules (Order State Machine, Server Pricing)
│       ├── jobs/             # BullMQ + Redis worker & graceful in-memory fallback
│       ├── middleware/       # Auth/RBAC, Zod validation, Idempotency, Security, Error Handler
│       ├── models/           # Mongoose schemas & compound/TTL/unique indexes
│       ├── routes/           # REST API endpoints
│       ├── services/         # Atomic Inventory, Order orchestration, Payment & Webhooks
│       └── utils/            # L1 TTL catalog cache, NoSQL/XSS sanitizers, typed AppError
├── frontend/                 # React 19 + TypeScript + Vite + Tailwind CSS + Recharts
│   └── src/
│       ├── api/              # Typed fetch client with Bearer, Guest Session & Idempotency-Key
│       ├── components/       # Navbar, CartDrawer, ProductModal, StatusBadge
│       ├── context/          # AuthContext & CartContext
│       └── pages/            # Catalog, Auth, Profile/Addresses, Checkout, Orders, Admin Console
├── tests/                    # Vitest Unit + Integration + 20-user Concurrency Suite
├── docker-compose.yml
├── .env.example
└── README.md
```

### Order State Machine
```text
PENDING ──▶ PAYMENT_PROCESSING ──▶ PAID ──▶ PROCESSING ──▶ SHIPPED ──▶ DELIVERED
   │                 │               │           │             │            │
   ▼                 ▼               ▼           ▼             ▼            ▼
CANCELLED      PAYMENT_FAILED    REFUNDED / CANCELLED      REFUNDED     REFUNDED
```
Invalid transitions (e.g., `DELIVERED -> PENDING`, `CANCELLED -> PAID`) are explicitly rejected by `assertValidTransition()` in [`backend/src/domain/orderStateMachine.ts`](backend/src/domain/orderStateMachine.ts).

---

## 5. API Documentation

### Authentication & Profile
- `POST /api/auth/register` — Register customer account (always assigns `CUSTOMER` role; merges guest cart)
- `POST /api/auth/login` — Authenticate and receive JWT + HTTP-only cookie + CSRF token
- `POST /api/auth/logout` — Clear auth cookies
- `GET /api/auth/me` — Fetch authenticated profile
- `PATCH /api/auth/profile` — Update name/phone
- `GET / POST /api/auth/addresses` & `PATCH / DELETE /api/auth/addresses/:addressId` — Manage saved shipping addresses

### Product Catalog
- `GET /api/products` — List products (`page`, `limit`, `category`, `search`, `sort`) with L1 TTL cache (`X-Cache: HIT|MISS`)
- `GET /api/products/:id` — Product detail by `_id` or `slug`
- `POST /api/products` — Create product + variants *(Admin)*
- `PUT /api/products/:id` — Update product + invalidate cache *(Admin)*
- `DELETE /api/products/:id` — Delete product + invalidate cache *(Admin)*

### Shopping Cart
- `GET /api/cart` — Fetch cart (supports `Authorization: Bearer` or `X-Guest-Session`) with server-computed totals
- `POST /api/cart/items` — Add variant to cart (validates stock)
- `PATCH /api/cart/items/:id` — Update quantity (or `0` to remove)
- `DELETE /api/cart/items/:id` — Remove item from cart

### Orders, Payments & Webhooks
- `POST /api/orders` — Create order, compute pricing server-side, atomically reserve stock (supports `Idempotency-Key`)
- `GET /api/orders` — List user orders (or all orders for Admin)
- `GET /api/orders/:id` — Get order details with ownership check
- `POST /api/orders/:id/cancel` — Cancel order and atomically restore reserved inventory
- `PATCH /api/orders/:id/status` — Admin state transition validated against state machine
- `POST /api/payments` — Mock payment provider supporting `SUCCESS`, `FAILED`, `TIMEOUT` (supports `Idempotency-Key`)
- `POST /api/webhooks/payment` — Idempotent payment webhook (`eventId` deduplication + optional `x-webhook-signature` HMAC check)

### Admin Dashboard & Jobs
- `GET /api/admin/dashboard` — Metrics (`totalOrders`, `revenue`, `pendingOrders`, `failedPayments`), `salesAnalytics`, `lowStockProducts`, `topProducts`, date filters (`from`, `to`), `orderSearch`, `productSearch`, `recentJobLogs`
- `POST /api/admin/jobs/run` — Manually trigger `RELEASE_EXPIRED_RESERVATION` or `ABANDONED_CART_CHECK`

---

## 6. Database & Indexing Strategy

| Collection | Key Indexes | Purpose |
| :--- | :--- | :--- |
| `users` | `email` (unique), `role` | Fast login lookup and role filtering |
| `products` | `slug` (unique), `sku` (unique), `{ isActive: 1, category: 1, createdAt: -1 }`, text index on `(name, description, category, sku)`, `variants.sku`, `variants.stock` | Fast catalog pagination, search, variant lookup, and low-stock queries |
| `carts` | `userId` (unique sparse), `guestSessionId` (unique sparse), `{ isAbandoned: 1, lastActivityAt: 1 }` | Instant user/guest cart lookup and efficient abandoned-cart background sweeps |
| `orders` | `orderNumber` (unique), `{ userId: 1, createdAt: -1 }`, `{ status: 1, reservationExpiresAt: 1, inventoryReleased: 1 }`, `{ createdAt: -1 }` | Fast customer history, admin analytics aggregations, and expired reservation sweeps |
| `idempotencyrecords` | `{ key: 1, scope: 1 }` (unique), `expiresAt` (`expireAfterSeconds: 0` TTL) | Duplicate request prevention with automatic TTL cleanup |
| `webhookevents` | `eventId` (unique), `orderId` | Idempotent webhook deduplication |
| `joblogs` | `jobType`, `referenceId`, `{ createdAt: -1 }` | Background job observability & audit trail |

---

## 7. Concurrency Strategy

To guarantee zero overselling under simultaneous load (e.g., 20 concurrent users purchasing a variant with `stock = 5`):
1. **Atomic Conditional Subdocument Update (`$elemMatch` + `$gte`)**:
   `Product.findOneAndUpdate` matches `{ _id, isActive: true, variants: { $elemMatch: { _id: variantId, stock: { $gte: qty } } } }` and atomically applies `$inc: { 'variants.$.stock': -qty, 'variants.$.reservedStock': qty }`. Because MongoDB acquires a single-document write lock for `findOneAndUpdate`, concurrent requests serialize cleanly at the variant level—only 5 updates see `stock >= 1`; the remaining 15 receive `null` and fail with `409 Conflict (INSUFFICIENT_STOCK)`.
2. **Deterministic Multi-Item Locking & Compensation**:
   Items in multi-line orders are sorted by `variantId` before reservation. If any subsequent line lacks stock, compensating `$inc` updates immediately roll back earlier lines in the batch.
3. **Idempotent Inventory Release (`inventoryReleased: false -> true`)**:
   Before restoring stock on cancellation, payment failure, or reservation expiry, `releaseOrderInventory()` atomically flips `inventoryReleased` from `false` to `true` via `findOneAndUpdate`. Even if a customer cancels at the exact millisecond the expiry background job runs, stock can never be double-restored.

---

## 8. Security Considerations

- **NoSQL Injection**: Recursive request sanitizer strips `$`-prefixed keys and dotted keys from `body`, `query`, and `params`.
- **XSS Mitigation**: Strict Helmet CSP headers + input text sanitization (`<script>`, inline `on*` handlers, angle brackets).
- **CSRF Protection**: Double-submit `csrf_token` / `X-CSRF-Token` validation for cookie-authenticated state-changing requests (`POST`, `PATCH`, `PUT`, `DELETE`).
- **Broken Authorization & Mass Assignment**: Ownership verified on orders/addresses; RBAC `requireRole('ADMIN')` enforced server-side; Zod schemas strip unknown fields (so `role: 'ADMIN'` on `/register` or client-supplied `pricing` on `/orders` is ignored).
- **Sensitive Data Exposure**: `passwordHash` has `select: false` and is stripped in `toJSON`; production errors mask stack traces behind structured `{ success: false, error: { code, message }, requestId }`.
- **Rate Limiting**: Separate limiters for general API, `/api/auth/*`, and checkout/payment routes.

---

## 9. Testing Strategy

Automated tests live in [`tests/`](tests) using **Vitest**, **Supertest**, and **mongodb-memory-server**:
```bash
npm test
```
- **Unit Tests**: Order state machine valid/invalid transitions, server-side pricing calculations, NoSQL/XSS sanitizers.
- **Integration Tests**:
  - Invalid auth, expired JWT tokens, RBAC enforcement, mass assignment protection
  - Cart persistence and server-authoritative checkout pricing
  - **20-User Simultaneous Concurrency Test**: Proves strictly 5 of 20 concurrent requests succeed for `stock = 5`, 15 return `409`, and final `stock === 0`
  - `Idempotency-Key` replay & payload mismatch (`422`)
  - Payment `SUCCESS`, `FAILED`, and `TIMEOUT` flows + duplicate `POST /api/webhooks/payment` deduplication
  - Background jobs: expired reservation stock release & abandoned cart detection

---

## 10. Known Limitations

- Payment provider and email dispatch are mocked (`MOCK_STRIPE` and `JobLog` records) rather than connected to live Stripe/SMTP credentials.
- Multi-item atomic reservation uses deterministic ordering + compensating rollback rather than multi-document ACID transactions so it works on standalone MongoDB as well as replica sets.
- Catalog caching uses an in-memory L1 TTL cache (`catalogCache`) with mutation invalidation; multi-node horizontal scaling would swap its backing store to Redis.

---

## 11. What I Would Improve With Another 2 Days

1. **Redis-backed Distributed Cache & Idempotency Lock**: Share catalog cache invalidation across horizontally scaled API replicas via Redis Pub/Sub.
2. **MongoDB Replica Set Multi-Document Transactions**: Wrap multi-item order creation + inventory reservation + cart clearing in a `mongoose.startSession()` transaction when running on a replica set.
3. **Real-Time Stock & Order Updates via WebSockets**: Broadcast live variant stock decrements and order status transitions to connected clients.
4. **OpenAPI / Swagger Spec & Playwright E2E Suite**: Generate live `/api/docs` Swagger UI and add browser-level checkout E2E tests.
