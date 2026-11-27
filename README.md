# SipStreak - Smart Water Reminder for Students

## Run
    npm install
    npm start          # open http://localhost:3000  (backend also serves the frontend)
    npm test           # 10 API tests

Always open the app through http://localhost:3000, not by double-clicking index.html.

## Structure
- backend/server.js  Express REST API, scrypt-hashed passwords, token sessions, JSON-file storage (backend/data.json)
- frontend/index.html  UI (Aqua mascot, voice reminders, dark mode, badges, weekly chart, leaderboard, invite)
- tests/api.test.js  automated API tests

## API
POST /api/signup, /api/login, /api/logout | GET /api/state | POST /api/drink, /api/reset, /api/goal | GET /api/leaderboard
(all except signup/login need `Authorization: Bearer <token>`)
