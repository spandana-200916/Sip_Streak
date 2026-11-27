# What was wrong and what changed

## Serious problems found
1. Backend was a stub (one global counter) and the frontend never called it: everything lived in localStorage.
2. Passwords were stored in plain text in localStorage.
3. Glasses, streak, history and goal were shared by every account on the browser.
4. Startup crash: the logged-in start-up code ran before `let glasses/goal` were declared, so a refresh while logged in threw an error.
5. No day rollover: yesterday's glasses carried into today, streak never reset, weekly report was hard-coded [5,7,4,8,6,3,...].
6. Leaderboard used fake friends (Priya/Rahul/Aarav). Two elements had id="leaderboard", so the render wiped the heading and the Challenge button.
7. XSS: user names were put into innerHTML.
8. Badges never locked again after Reset; "halfway" was hard-coded to 4 glasses.
9. Reminder used blocking alert(); "Challenge sent" was a fake message; Reset had no confirmation.

## Fixes
- Real REST API with per-user data stored per day; streak, weekly report and leaderboard computed on the server.
- scrypt password hashing, random session tokens, 5-wrong-password lockout, input validation.
- Login by Email + Password; unique email; password minimum 6.
- Frontend rewired to the API; start-up order fixed; names escaped; duplicate id fixed.
- Challenge now opens a real WhatsApp message; Reset asks for confirmation; badges update both ways.
- 10 automated API tests; the full flow (signup, drink, reload, leaderboard, reset) was also run in a real browser with no page errors.
- node_modules removed from the zip (run `npm install`), .gitignore added.

## Before you submit
- [ ] Re-read the problem statement and tick every required feature
- [ ] npm install && npm test && npm start, then click every button once
- [ ] Delete backend/data.json (it holds test accounts)
- [ ] Make sure screenshots/report match this version (login is now Email + Password)
