const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const fs = require('fs');

process.env.SIP_DB = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sip-')), 'db.json');
const { app, dayKey } = require('../backend/server.js');

let server, base;
test.before(async () => {
  await new Promise((r) => { server = app.listen(0, r); });
  base = 'http://localhost:' + server.address().port;
});
test.after(() => server.close());

async function call(p, method = 'GET', body, token) {
  const r = await fetch(base + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, data: await r.json() };
}
const user = { name: 'Priya', email: 'Priya@Example.com', password: 'secret123' };

test('signup validates input', async () => {
  assert.strictEqual((await call('/api/signup', 'POST', { ...user, email: 'bad' })).status, 400);
  assert.strictEqual((await call('/api/signup', 'POST', { ...user, password: '123' })).status, 400);
  assert.strictEqual((await call('/api/signup', 'POST', { name: '', email: user.email, password: user.password })).status, 400);
});

let token;
test('signup, duplicate and login', async () => {
  const s = await call('/api/signup', 'POST', user);
  assert.strictEqual(s.status, 201);
  assert.strictEqual(s.data.state.glasses, 0);
  assert.strictEqual((await call('/api/signup', 'POST', { ...user, email: 'priya@example.com' })).status, 409);
  assert.strictEqual((await call('/api/login', 'POST', { email: user.email, password: 'wrongpass' })).status, 401);
  const l = await call('/api/login', 'POST', { email: 'PRIYA@example.com', password: user.password });
  assert.strictEqual(l.status, 200);
  token = l.data.token;
});

test('password is stored hashed', () => {
  const raw = fs.readFileSync(process.env.SIP_DB, 'utf8');
  assert.ok(!raw.includes('secret123'));
});

test('protected routes need a token', async () => {
  assert.strictEqual((await call('/api/state')).status, 401);
  assert.strictEqual((await call('/api/drink', 'POST', null, 'fake')).status, 401);
});

test('drink, goal, streak, reset', async () => {
  let r = await call('/api/drink', 'POST', null, token);
  assert.strictEqual(r.data.glasses, 1);
  assert.strictEqual(r.data.log.length, 1);
  assert.strictEqual((await call('/api/goal', 'POST', { goal: 7 }, token)).status, 400);
  r = await call('/api/goal', 'POST', { goal: 6 }, token);
  assert.strictEqual(r.data.goal, 6);
  for (let i = 0; i < 5; i++) r = await call('/api/drink', 'POST', null, token);
  assert.strictEqual(r.data.glasses, 6);
  assert.strictEqual(r.data.streak, 1);
  r = await call('/api/reset', 'POST', null, token);
  assert.strictEqual(r.data.glasses, 0);
  assert.strictEqual(r.data.streak, 0);
});

test('weekly data has 7 days ending today', async () => {
  const r = await call('/api/state', 'GET', null, token);
  assert.strictEqual(r.data.weekly.length, 7);
  assert.strictEqual(r.data.weekly[6].date, dayKey());
});

test('users are isolated and leaderboard is real', async () => {
  const b = await call('/api/signup', 'POST', { name: '<b>Rahul</b>', email: 'rahul@example.com', password: 'password1' });
  await call('/api/drink', 'POST', null, b.data.token);
  await call('/api/drink', 'POST', null, b.data.token);
  const a = await call('/api/state', 'GET', null, token);
  assert.strictEqual(a.data.glasses, 0);
  const lb = await call('/api/leaderboard', 'GET', null, token);
  assert.strictEqual(lb.data[0].glasses, 2);
  assert.strictEqual(lb.data.filter((x) => x.isYou).length, 1);
});

test('brute force lockout after 5 wrong passwords', async () => {
  for (let i = 0; i < 5; i++) await call('/api/login', 'POST', { email: 'rahul@example.com', password: 'nope1234' });
  assert.strictEqual((await call('/api/login', 'POST', { email: 'rahul@example.com', password: 'password1' })).status, 429);
});

test('logout invalidates token', async () => {
  await call('/api/logout', 'POST', null, token);
  assert.strictEqual((await call('/api/state', 'GET', null, token)).status, 401);
});

test('static frontend is served', async () => {
  const r = await fetch(base + '/');
  assert.strictEqual(r.status, 200);
  assert.ok((await r.text()).includes('SipStreak'));
});
