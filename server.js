// SipStreak backend: Express REST API + JSON-file storage.
// Run: npm start   (serves the frontend too, at http://localhost:3000)
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const DB_FILE = process.env.SIP_DB || path.join(__dirname, 'data.json');
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GOALS = [6, 8, 10, 12];

// ---------- storage (atomic JSON file) ----------
let db = { users: {}, sessions: {} };
function loadDb() {
  try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch (e) { db = { users: {}, sessions: {} }; }
  db.users = db.users || {}; db.sessions = db.sessions || {};
}
function saveDb() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}
loadDb();

// ---------- helpers ----------
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return dayKey(d); };

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(password, salt, 64).toString('hex') };
}
function checkPassword(password, user) {
  const a = Buffer.from(hashPassword(password, user.salt).hash, 'hex');
  return crypto.timingSafeEqual(a, Buffer.from(user.hash, 'hex'));
}

const failures = new Map(); // email -> {count, until}  (basic brute-force guard)
function isLocked(email) { const f = failures.get(email); return f && f.until > Date.now(); }
function recordFailure(email) {
  const f = failures.get(email) || { count: 0, until: 0 };
  f.count += 1;
  if (f.count >= 5) { f.until = Date.now() + 60 * 1000; f.count = 0; }
  failures.set(email, f);
}

function todayRecord(user) {
  const k = dayKey();
  if (!user.days[k]) user.days[k] = { glasses: 0, goal: user.goal, log: [] };
  return user.days[k];
}
function computeStreak(user) {
  const met = (k) => user.days[k] && user.days[k].glasses >= user.days[k].goal;
  let i = met(daysAgo(0)) ? 0 : 1; // today not finished yet doesn't break the streak
  let streak = 0;
  while (met(daysAgo(i))) { streak++; i++; }
  return streak;
}
function stateFor(user) {
  const t = user.days[dayKey()] || { glasses: 0, goal: user.goal, log: [] };
  const weekly = [];
  for (let i = 6; i >= 0; i--) {
    const k = daysAgo(i);
    weekly.push({ date: k, glasses: user.days[k] ? user.days[k].glasses : 0 });
  }
  return {
    name: user.name, email: user.email, goal: user.goal,
    glasses: t.glasses, log: t.log, streak: computeStreak(user), weekly,
  };
}

// ---------- app ----------
const app = express();
app.use(cors());
app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(__dirname, '..', 'frontend')));

app.get('/api/health', (req, res) => res.json({ ok: true }));

function auth(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const email = token && db.sessions[token];
  const user = email && db.users[email];
  if (!user) return res.status(401).json({ error: 'Please login again.' });
  req.user = user; req.token = token;
  next();
}
function newSession(email) {
  const token = crypto.randomBytes(32).toString('hex');
  db.sessions[token] = email;
  return token;
}

app.post('/api/signup', (req, res) => {
  const name = String((req.body || {}).name || '').trim();
  const email = String((req.body || {}).email || '').trim().toLowerCase();
  const password = String((req.body || {}).password || '');
  if (!name || !email || !password) return res.status(400).json({ error: 'Please enter Name, Email ID and Password!' });
  if (name.length > 40) return res.status(400).json({ error: 'Name must be 40 characters or less.' });
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Please enter a valid Email ID!' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters!' });
  if (db.users[email]) return res.status(409).json({ error: 'Account already exists! Please click Login.' });
  const { salt, hash } = hashPassword(password);
  db.users[email] = { name, email, salt, hash, goal: 8, days: {}, createdAt: new Date().toISOString() };
  const token = newSession(email);
  saveDb();
  res.status(201).json({ token, state: stateFor(db.users[email]) });
});

app.post('/api/login', (req, res) => {
  const email = String((req.body || {}).email || '').trim().toLowerCase();
  const password = String((req.body || {}).password || '');
  if (!email || !password) return res.status(400).json({ error: 'Please enter Email ID and Password!' });
  if (isLocked(email)) return res.status(429).json({ error: 'Too many wrong attempts. Try again in a minute.' });
  const user = db.users[email];
  if (!user) { recordFailure(email); return res.status(401).json({ error: 'No account found! Click Create New Account.' }); }
  if (!checkPassword(password, user)) { recordFailure(email); return res.status(401).json({ error: 'Wrong Password!' }); }
  failures.delete(email);
  const token = newSession(email);
  saveDb();
  res.json({ token, state: stateFor(user) });
});

app.post('/api/logout', auth, (req, res) => {
  delete db.sessions[req.token];
  saveDb();
  res.json({ ok: true });
});

app.get('/api/state', auth, (req, res) => res.json(stateFor(req.user)));

app.post('/api/drink', auth, (req, res) => {
  const t = todayRecord(req.user);
  if (t.glasses >= 50) return res.status(400).json({ error: 'That is plenty of water for one day!' });
  t.glasses += 1;
  t.log.push(new Date().toISOString());
  saveDb();
  res.json(stateFor(req.user));
});

app.post('/api/reset', auth, (req, res) => {
  const t = todayRecord(req.user);
  t.glasses = 0; t.log = [];
  saveDb();
  res.json(stateFor(req.user));
});

app.post('/api/goal', auth, (req, res) => {
  const goal = Number((req.body || {}).goal);
  if (!GOALS.includes(goal)) return res.status(400).json({ error: 'Goal must be one of ' + GOALS.join(', ') });
  req.user.goal = goal;
  todayRecord(req.user).goal = goal;
  saveDb();
  res.json(stateFor(req.user));
});

app.get('/api/leaderboard', auth, (req, res) => {
  const k = dayKey();
  const rows = Object.values(db.users)
    .map((u) => ({ name: u.name, glasses: u.days[k] ? u.days[k].glasses : 0, isYou: u.email === req.user.email }))
    .sort((a, b) => b.glasses - a.glasses || a.name.localeCompare(b.name))
    .slice(0, 10);
  res.json(rows);
});

// keep the old stub endpoints working
app.get('/api/glasses', auth, (req, res) => res.json({ glasses: stateFor(req.user).glasses }));

app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' });
  console.error(err);
  res.status(500).json({ error: 'Server error.' });
});

if (require.main === module) {
  app.listen(PORT, () => console.log(`SipStreak running on http://localhost:${PORT}`));
}
module.exports = { app, loadDb, dayKey };
