// End-to-end tests against a real PostgreSQL database and a fake Paystack/maps server.
// Run: TEST_DATABASE_URL=postgresql://.../dara_test npm test   (the database is wiped)
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { after, before, test } from 'node:test';

const SECRET = 'sk_test_fake';
const WHSEC = 'whsec_fake';
const ADMIN = 'test-admin-key-0123456789abcdef';
const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error('Set TEST_DATABASE_URL to a disposable database');

const transactions = new Map();
let fake;
let server;
let base;
let prisma;
let closeStreams;

before(async () => {
  fake = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const json = (body, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.url === '/transaction/initialize') {
      const body = JSON.parse(Buffer.concat(chunks));
      transactions.set(body.reference, { status: 'abandoned', amount: body.amount, currency: 'NGN' });
      return json({
        status: true,
        data: { authorization_url: `https://checkout.test/${body.reference}`, access_code: 'abc' },
      });
    }
    if (req.url.startsWith('/transaction/verify/')) {
      const tx = transactions.get(req.url.split('/').pop());
      return tx ? json({ status: true, data: tx }) : json({ status: false }, 400);
    }
    if (req.url.startsWith('/search')) {
      return json([{ display_name: 'Test Road, Uyo', lat: '5.04', lon: '7.92' }]);
    }
    json({ status: false }, 404);
  });
  await new Promise((r) => fake.listen(0, r));
  const fakeUrl = `http://127.0.0.1:${fake.address().port}`;

  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: databaseUrl,
    ADMIN_API_KEY: ADMIN,
    PAYSTACK_SECRET_KEY: SECRET,
    PAYSTACK_WEBHOOK_SECRET: WHSEC,
    PAYSTACK_BASE_URL: fakeUrl,
    NOMINATIM_BASE_URL: fakeUrl,
    GOOGLE_MAPS_API_KEY: '',
    STORE_LAT: '5.0377',
    STORE_LNG: '7.9128',
    DELIVERY_BASE_FEE: '700',
    DELIVERY_FEE_PER_KM: '150',
    DELIVERY_MAX_KM: '30',
    MERCHANT_EMAIL: '',
    SMTP_HOST: '',
    TELEGRAM_BOT_TOKEN: '',
    TELEGRAM_CHAT_ID: '',
  });

  ({ prisma } = await import('../src/db.js'));
  ({ closeStreams } = await import('../src/lib/events.js'));
  const { createApp } = await import('../src/app.js');
  await prisma.$executeRawUnsafe(
    'TRUNCATE "Notification","DeliveryEvent","Delivery","Payment","OrderItem","Order","Rider" RESTART IDENTITY CASCADE',
  );
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  closeStreams?.();
  server?.close();
  server?.closeAllConnections();
  fake?.close();
  await prisma?.$disconnect();
});

async function api(method, path, { body, headers = {}, raw } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: raw ?? (body && JSON.stringify(body)),
  });
  const text = await res.text();
  return { status: res.status, body: text.startsWith('{') ? JSON.parse(text) : text };
}

const admin = { 'x-api-key': ADMIN };
const hmac = (key, data) => crypto.createHmac('sha512', key).update(data).digest('hex');

const newOrder = (extra = {}) => ({
  customer: { name: 'Ada Obi', email: 'ada@example.com', phone: '+2348012345678' },
  delivery: { address: '1 Test Road, Uyo', lat: 5.05, lng: 7.93 },
  items: [{ productId: 'sample-jollof', quantity: 2 }],
  ...extra,
});

async function checkout() {
  const created = await api('POST', '/api/orders', { body: newOrder() });
  assert.equal(created.status, 201);
  const auth = { 'x-order-token': created.body.accessToken };
  const pay = await api('POST', `/api/orders/${created.body.order.id}/pay`, { headers: auth });
  assert.equal(pay.status, 201);
  return { order: created.body.order, auth, reference: pay.body.payment.reference };
}

const markPaid = (reference, extra = {}) =>
  transactions.set(reference, { ...transactions.get(reference), status: 'success', ...extra });

const webhookBody = (reference) =>
  JSON.stringify({ event: 'charge.success', data: { reference } });

const webhook = (reference) => {
  const raw = webhookBody(reference);
  return api('POST', '/api/webhooks/paystack', {
    raw,
    headers: { 'x-paystack-signature': hmac(SECRET, raw) },
  });
};

test('health, catalogue, maps and quotes', async () => {
  assert.equal((await api('GET', '/health')).status, 200);
  const catalogue = await api('GET', '/api/products');
  assert.equal(catalogue.body.products.length, 20);
  assert.equal(catalogue.body.products[0].id, 'sample-jollof');
  const search = await api('GET', '/api/maps/search?q=Test%20Road');
  assert.equal(search.body.results[0].lat, 5.04);
  assert.equal((await api('GET', '/api/maps/autocomplete?q=Test')).status, 501);
  const quote = await api('POST', '/api/maps/delivery-quote', { body: { lat: 5.05, lng: 7.93 } });
  assert.ok(quote.body.deliveryFeeKobo >= 70000);
  const far = await api('POST', '/api/maps/delivery-quote', { body: { lat: 6.5, lng: 3.4 } });
  assert.equal(far.status, 422);
});

test('validation and server-side pricing', async () => {
  const bad = await api('POST', '/api/orders', {
    body: newOrder({ delivery: { address: '1 Test Road', lat: null, lng: 7.9 } }),
  });
  assert.equal(bad.status, 400);
  const order = await api('POST', '/api/orders', {
    body: newOrder({ totalKobo: 1, items: [{ productId: 'sample-jollof', quantity: 2, unitPriceKobo: 1 }] }),
  });
  assert.equal(order.body.order.subtotalKobo, 700000);
  assert.equal(order.body.order.accessTokenHash, undefined);
  const id = order.body.order.id;
  assert.equal((await api('GET', `/api/orders/${id}`)).status, 401);
  assert.equal((await api('GET', '/api/admin/orders')).status, 401);
});

test('webhook signatures are enforced (both schemes)', async () => {
  const { reference, order, auth } = await checkout();
  markPaid(reference);
  const raw = webhookBody(reference);
  const forged = await api('POST', '/api/webhooks/paystack', {
    raw,
    headers: { 'x-paystack-signature': hmac('wrong', raw) },
  });
  assert.equal(forged.status, 401);

  const stale = Math.floor(Date.now() / 1000) - 600;
  const old = await api('POST', '/api/webhooks/paystack', {
    raw,
    headers: { 'paystack-signature': `t=${stale},v1=${hmac(WHSEC, `${stale}.${raw}`)}` },
  });
  assert.equal(old.status, 401);

  const now = Math.floor(Date.now() / 1000);
  const good = await api('POST', '/api/webhooks/paystack', {
    raw,
    headers: { 'paystack-signature': `t=${now},v1=key1:${hmac(WHSEC, `${now}.${raw}`)}` },
  });
  assert.equal(good.status, 200);
  const view = await api('GET', `/api/orders/${order.id}`, { headers: auth });
  assert.equal(view.body.order.status, 'PAID');
});

test('an unverified payment does not mark the order paid', async () => {
  const { reference } = await checkout();
  assert.equal((await webhook(reference)).status, 200);
  const result = await api('GET', `/api/payments/verify/${reference}`);
  assert.equal(result.body.orderStatus, 'PENDING_PAYMENT');
});

test('concurrent settlement creates one delivery and one alert', async () => {
  const { reference, order } = await checkout();
  markPaid(reference);
  const results = await Promise.all([
    webhook(reference),
    webhook(reference),
    api('GET', `/api/payments/verify/${reference}`),
  ]);
  assert.deepEqual(results.map((r) => r.status), [200, 200, 200]);
  assert.equal(await prisma.delivery.count({ where: { orderId: order.id } }), 1);
  assert.equal(
    await prisma.notification.count({ where: { orderId: order.id, type: 'order.paid' } }),
    1,
  );
});

test('wrong amounts and duplicate payments are flagged', async () => {
  const short = await checkout();
  markPaid(short.reference, {
    amount: 100,
    requested_amount: transactions.get(short.reference).amount,
  });
  const result = await api('GET', `/api/payments/verify/${short.reference}`);
  assert.equal(result.body.paymentStatus, 'FLAGGED');
  assert.equal(result.body.orderStatus, 'PENDING_PAYMENT');

  const fees = await checkout();
  const { amount } = transactions.get(fees.reference);
  markPaid(fees.reference, { amount: amount + 10000, requested_amount: amount });
  const withFees = await api('GET', `/api/payments/verify/${fees.reference}`);
  assert.equal(withFees.body.orderStatus, 'PAID');

  const double = await checkout();
  const second = await api('POST', `/api/orders/${double.order.id}/pay`, { headers: double.auth });
  markPaid(double.reference);
  markPaid(second.body.payment.reference);
  await webhook(double.reference);
  await webhook(second.body.payment.reference);
  const statuses = await prisma.payment.findMany({ where: { orderId: double.order.id } });
  assert.deepEqual(statuses.map((p) => p.status).sort(), ['FLAGGED', 'SUCCESS']);
});

test('delivery: assign, track live, verify code, deliver', async () => {
  const { reference, order, auth } = await checkout();
  markPaid(reference);
  await webhook(reference);
  const paid = await api('GET', `/api/orders/${order.id}`, { headers: auth });
  const { trackingCode, deliveryCode } = paid.body.order.delivery;
  const delivery = await prisma.delivery.findUnique({ where: { orderId: order.id } });

  const rider = await api('POST', '/api/admin/riders', {
    headers: admin,
    body: { name: 'Emeka', phone: '08098765432' },
  });
  const riderAuth = { authorization: `Bearer ${rider.body.token}` };
  const assigned = await api('POST', `/api/admin/deliveries/${delivery.id}/assign`, {
    headers: admin,
    body: { riderId: rider.body.rider.id },
  });
  assert.equal(assigned.body.delivery.status, 'ASSIGNED');

  const jobs = await api('GET', '/api/rider/deliveries', { headers: riderAuth });
  assert.equal(jobs.body.deliveries.length, 1);
  assert.ok(!JSON.stringify(jobs.body).includes('deliveryCode'));

  const before = await api('GET', `/api/tracking/${trackingCode}`);
  assert.equal(before.body.tracking.rider.location, null);

  const abort = new AbortController();
  const stream = await fetch(`${base}/api/tracking/${trackingCode}/stream`, { signal: abort.signal });
  const reader = stream.body.getReader();
  const decoder = new TextDecoder();
  let seen = '';

  const status = (body) =>
    api('PATCH', `/api/rider/deliveries/${delivery.id}/status`, { headers: riderAuth, body });
  assert.equal((await status({ status: 'DELIVERED', deliveryCode })).status, 409);
  assert.equal((await status({ status: 'PICKED_UP' })).status, 200);
  assert.equal((await status({ status: 'IN_TRANSIT' })).status, 200);
  const ping = await api('POST', '/api/rider/location', {
    headers: riderAuth,
    body: { lat: 5.041, lng: 7.918 },
  });
  assert.equal(ping.status, 204);

  while (!seen.includes('"lat":5.041')) {
    const { value, done } = await reader.read();
    assert.ok(!done);
    seen += decoder.decode(value);
  }
  abort.abort();

  const moving = await api('GET', `/api/tracking/${trackingCode}`);
  assert.ok(moving.body.tracking.etaMinutes >= 1);
  const wrong = deliveryCode === '0000' ? '1111' : '0000';
  assert.equal((await status({ status: 'DELIVERED', deliveryCode: wrong })).status, 400);
  assert.equal((await status({ status: 'DELIVERED', deliveryCode })).status, 200);

  const done = await api('GET', `/api/orders/${order.id}`, { headers: auth });
  assert.equal(done.body.order.status, 'DELIVERED');
  const after_ = await api('GET', `/api/tracking/${trackingCode}`);
  assert.equal(after_.body.tracking.rider, null);
});

test('admin: workflow, notifications, cancellation, stream ticket', async () => {
  const { reference, order } = await checkout();
  markPaid(reference);
  await webhook(reference);
  const path = `/api/admin/orders/${order.id}/status`;
  const prep = await api('PATCH', path, { headers: admin, body: { status: 'PREPARING' } });
  assert.equal(prep.body.order.status, 'PREPARING');
  const cancel = await api('PATCH', path, { headers: admin, body: { status: 'CANCELLED' } });
  assert.equal(cancel.body.refundRequired, true);
  assert.equal(cancel.body.order.delivery.status, 'CANCELLED');

  const notes = await api('GET', '/api/admin/notifications?unread=true', { headers: admin });
  assert.ok(notes.body.unreadCount > 0);
  await api('POST', '/api/admin/notifications/read', { headers: admin, body: {} });
  const read = await api('GET', '/api/admin/notifications', { headers: admin });
  assert.equal(read.body.unreadCount, 0);

  const { body } = await api('POST', '/api/admin/stream-ticket', { headers: admin });
  const abort = new AbortController();
  const url = `${base}/api/admin/stream?ticket=${body.ticket}`;
  assert.equal((await fetch(url, { signal: abort.signal })).status, 200);
  assert.equal((await fetch(url)).status, 401);
  abort.abort();
});
