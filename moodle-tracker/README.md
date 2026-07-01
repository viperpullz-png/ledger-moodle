# Ledger — a Moodle tracker for your iPhone home screen

A small web app that logs into your Moodle with your normal username/password,
and shows a clean dashboard of **due dates, grades, and courses**. Install it
to your iPhone home screen and it behaves like a regular app — full screen,
own icon, no browser bar.

Because it's a web app (not something submitted to the App Store), you can
deploy it once and just share the link with classmates. Everyone signs in
with their *own* Moodle account — nothing is shared between users.

## How it works

- Moodle exposes an API ("web services") that the official Moodle mobile app
  uses. This app authenticates the same way: it trades your username/password
  for a login token (`/login/token.php`), then uses that token to pull your
  courses, due dates, and grades.
- A tiny backend (`/api/login.js`, `/api/data.js`) does the actual talking to
  Moodle, because phone browsers block a plain web page from calling another
  site's API directly (CORS). Your password passes through this backend once,
  to get the token — it is never stored or logged anywhere.
- The token itself is stored only in **your own phone's browser storage**,
  never sent anywhere else.

⚠️ **One requirement outside my control:** your school's Moodle admin must
have "Web services" and the mobile app service enabled. Most schools that
support the official Moodle app already have this on. If sign-in fails with
a message about web services being disabled, that's the fix needed — ask
your school's IT/Moodle admin, or check **Site administration → Advanced
features → Enable web services** (if you have admin access) and that the
**Mobile** service is enabled under **Site administration → Plugins → Web
services → Mobile app**.

## Deploy it (free, ~5 minutes)

1. Create a free account at [vercel.com](https://vercel.com) (you can sign in
   with GitHub).
2. Push this folder to a new GitHub repo (or use `vercel` CLI to deploy
   directly — see below).
3. In Vercel: **Add New → Project**, import the repo, click **Deploy**. No
   configuration needed — Vercel detects the `/api` folder automatically.
4. You'll get a URL like `https://ledger-yourname.vercel.app`. That's the
   link to share with classmates.

**Or deploy from the command line, no GitHub needed:**

```bash
npm install -g vercel
cd ledger-moodle-tracker
vercel --prod
```

Follow the prompts (first deploy asks a few setup questions — defaults are
fine). It'll print your live URL when done.

## Installing it on iPhone

1. Open the deployed link in **Safari** (must be Safari, not Chrome, for
   iOS home screen installs to work fully).
2. Tap the **Share** button → **Add to Home Screen**.
3. Open it from the home screen icon — it now runs full-screen like a native
   app.

Share the same link with classmates; each person does this on their own
phone with their own Moodle login.

## Project structure

```
├── index.html        # login screen + dashboard shell
├── style.css          # visual design
├── app.js              # login flow, data fetching, rendering
├── manifest.json     # PWA config (icon, name, colors)
├── sw.js                 # service worker (caches the app shell for fast reloads)
├── icons/                # app icons
└── api/
    ├── login.js        # exchanges username/password for a Moodle token
    └── data.js          # fetches courses, due dates, and grades using the token
```

## Customizing

- Colors/fonts live at the top of `style.css` (`:root` CSS variables) and in
  the Google Fonts `<link>` in `index.html`.
- To add more data (e.g. forum posts, messages), add a new Moodle web
  service function call in `api/data.js` — Moodle's full function list is at
  `https://yourschool.moodle.com/admin/webservice/documentation.php` once
  logged in as an admin.

## Privacy note for classmates

Worth saying explicitly when you share this: the app talks directly to your
school's Moodle using a small proxy you're hosting. It doesn't send data to
any third party. Still, it's a personal project rather than an
officially-supported app, so treat it accordingly (e.g. don't rely on it as
your only source of due dates for anything high-stakes).
