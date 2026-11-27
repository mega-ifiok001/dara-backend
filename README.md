# Dara Backend

API for taking orders, accepting Paystack payments, notifying the store, handling delivery addresses and tracking deliveries.

**Stack:** Node.js (20.19+), Express 5, PostgreSQL, Prisma 7.

## Quick start

```bash
cp .env.example .env      # then fill it in (see below)
docker compose up -d      # local PostgreSQL, or paste a Neon/Supabase DATABASE_URL
npm install
npm run db:migrate        # create the tables
npm run dev               # http://localhost:4000/health
```

The storefront catalogue is hard-coded in `src/catalog.js`; products are not stored in PostgreSQL. Edit that file to change product IDs, names, prices, image URLs, or availability. `GET /api/products` returns each product's `imageUrl`. Orders keep a snapshot of each purchased item's name and price for receipts and payment records.

Minimum `.env` values:

| Variable | Value |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `ADMIN_API_KEY` | `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `PAYSTACK_SECRET_KEY` / `PAYSTACK_PUBLIC_KEY` | Paystack dashboard > Settings > API Keys |
| `STORE_LAT` / `STORE_LNG` | Your pickup point |

`.env` is git-ignored. Never commit keys.

## Order flow

1. `POST /api/maps/delivery-quote` shows the delivery fee.
2. `POST /api/orders` creates the order and returns an `accessToken`. Keep it on the customer's device.
3. `POST /api/orders/:id/pay` returns a Paystack `authorizationUrl`. Redirect the customer there.
4. Paystack calls the webhook, and your callback page calls `GET /api/payments/verify/:reference`. Either one marks the order paid.
5. The store is notified. The customer can see a tracking code and a 4-digit delivery code (also emailed if SMTP is set).
6. The store assigns a rider. The rider updates the status and sends their location.
7. The rider enters the customer's delivery code to complete the delivery.

## Endpoints

Money is always in **kobo** (NGN 1 = 100 kobo).

### Public

| Method | Path | Notes |
|---|---|---|
| GET | `/health` | |
| GET | `/api/products` | Available products |
| GET | `/api/maps/search?q=` | Address to coordinates |
| GET | `/api/maps/autocomplete?q=&sessionToken=` | Google key required |
| GET | `/api/maps/places/:placeId?sessionToken=` | Google key required |
| GET | `/api/maps/reverse?lat=&lng=` | Coordinates to address (map pin) |
| POST | `/api/maps/delivery-quote` | `{lat, lng}` |
| POST | `/api/orders` | See example |
| GET | `/api/orders/:id` | Header `x-order-token` |
| POST | `/api/orders/:id/pay` | Header `x-order-token` |
| GET | `/api/payments/verify/:reference` | Confirms with Paystack |
| POST | `/api/webhooks/paystack` | Called by Paystack |
| GET | `/api/tracking/:code` | Status, rider, distance, ETA, timeline |
| GET | `/api/tracking/:code/stream` | Live updates (Server-Sent Events, event `tracking`) |

### Store (header `x-api-key: ADMIN_API_KEY`)

Keep this key on a server or a private staff tool. Never ship it in your public website.

| Method | Path |
|---|---|
| GET | `/api/admin/orders?status=&page=` |
| GET | `/api/admin/orders/:id` |
| PATCH | `/api/admin/orders/:id/status` (`PREPARING`, `READY`, `DELIVERED`, `CANCELLED`) |
| GET, POST | `/api/admin/riders` (POST returns the rider token once) |
| PATCH | `/api/admin/riders/:id` |
| POST | `/api/admin/riders/:id/reset-token` |
| GET | `/api/admin/deliveries?status=` |
| POST | `/api/admin/deliveries/:id/assign` (`{riderId}`) |
| GET | `/api/admin/notifications?unread=true` |
| POST | `/api/admin/notifications/read` (`{ids?}`) |
| GET | `/api/admin/notifications/failed` |
| POST | `/api/admin/stream-ticket` |
| GET | `/api/admin/stream?ticket=` (events `notification`, `delivery`) |

### Rider (header `Authorization: Bearer <rider token>`)

| Method | Path |
|---|---|
| GET | `/api/rider/deliveries` |
| PATCH | `/api/rider/deliveries/:id/status` (`PICKED_UP`, `IN_TRANSIT`, `ARRIVED`, `DELIVERED` + `deliveryCode`, `FAILED`) |
| POST | `/api/rider/location` (`{lat, lng}`, send every 10-20 seconds while delivering) |

## Examples

```bash
curl -X POST http://localhost:4000/api/orders -H 'Content-Type: application/json' -d '{
  "customer": {"name": "Ada Obi", "email": "ada@example.com", "phone": "+2348012345678"},
  "delivery": {"address": "1 Oron Road, Uyo", "lat": 5.03, "lng": 7.93},
  "items": [{"productId": "sample-jollof", "quantity": 2}]
}'

curl -X POST http://localhost:4000/api/orders/ORDER_ID/pay -H 'x-order-token: ACCESS_TOKEN'
```

Live updates in the browser:

```js
// Customer tracking page
const stream = new EventSource(`${API}/api/tracking/${code}/stream`);
stream.addEventListener('tracking', (e) => render(JSON.parse(e.data)));

// Store dashboard: get a ticket (through your own server), then connect.
// A ticket works once, so request a new one whenever you reconnect.
const orders = new EventSource(`${API}/api/admin/stream?ticket=${ticket}`);
orders.addEventListener('notification', (e) => showAlert(JSON.parse(e.data)));
orders.onerror = () => { orders.close(); reconnectWithNewTicket(); };
```

## Paystack setup

In the dashboard under **Settings > API Keys & Webhooks**:

- Set the webhook URL to `https://YOUR-API-DOMAIN/api/webhooks/paystack`. For local testing, expose port 4000 with a tunnel such as ngrok.
- If you are given a webhook signing secret (`whsec_...`), set `PAYSTACK_WEBHOOK_SECRET`. The older secret-key signature is also supported.
- Test with [Paystack test cards](https://paystack.com/docs/payments/test-payments/).

Payments with the wrong amount, duplicate payments and payments for cancelled orders are marked `FLAGGED` and the store is alerted. Refunds are issued manually from the Paystack dashboard.

## Notifications

New paid orders always appear in the dashboard feed and live stream. Optional channels:

- **Email:** set the `SMTP_*`, `EMAIL_FROM` and `MERCHANT_EMAIL` variables. Customers also get confirmation and pickup emails.
- **Telegram:** create a bot with @BotFather, send it a message, and set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`.

Failed sends are retried up to 5 times.

## Maps

Without `GOOGLE_MAPS_API_KEY`, address search uses OpenStreetMap Nominatim. Its [usage policy](https://operations.osmfoundation.org/policies/nominatim/) allows 1 request per second and forbids autocomplete, so set a real contact in `NOMINATIM_USER_AGENT` and move to Google (enable **Geocoding API** and **Places API (New)**) as traffic grows. Many Nigerian addresses are missing from map data: let customers drop a pin and add a landmark in `delivery.note`.

Distances and ETAs are estimates (straight-line distance x 1.3), not turn-by-turn routing.

## Tests

```bash
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/dara_test npm test
```

The test database is **wiped**. Run `DATABASE_URL=$TEST_DATABASE_URL npm run db:migrate` on it first. Paystack and maps are faked.

## Deployment notes

- Build: `npm install && npm run db:migrate`. Start: `npm start`.
- Set `NODE_ENV=production`, `TRUST_PROXY=1` (behind one proxy), `CORS_ORIGINS`, `APP_URL` and `FRONTEND_URL`.
- Run a single instance on an always-on host. Live streams, rate limits and caches are held in memory, so this is not suited to serverless hosting.
- Delivery uses your own riders. No third-party courier is integrated.
