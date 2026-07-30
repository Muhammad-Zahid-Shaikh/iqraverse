# IQRAVERSE AI — working full-stack prototype

This is a real, runnable full-stack application: an Express/Node backend with
a persistence layer, JWT auth, PDF ingestion, and Claude-powered AI routes,
plus a web frontend that talks to it over HTTP. It's the working skeleton
described in our build plan — not a mockup.

## What's actually implemented and tested

- **Free demo — no signup required** (`/` shows it at the top of the page) —
  a capped but genuinely full-quality preview: 6 free AI Teacher questions,
  2 sample quizzes, 1 sample learning path per visitor per day, all grounded
  in a pre-loaded sample chapter. Hitting a limit shows a friendly "create a
  free account to keep going" prompt rather than a dead end. See the product
  notes below on why it's shaped this way.
- **Admin panel** (`web/admin.html`) — a real, separate, password-protected
  dashboard: one-time secure bootstrap of the first admin account, live
  platform stats, a user list with plan/verification status, promoting a
  parent to admin, viewing and deleting uploaded library content, editing
  subscription prices (which immediately affects the real signup flow —
  tested), and viewing recent quiz activity across all learners
- **Parent account signup/login** (JWT-based)
- **Parent identity verification** — simulated step, wired exactly where a
  real KYC vendor (Persona/Onfido/Stripe Identity) would plug in
- **Subscription/plan selection** — simulated, wired exactly where Stripe
  Billing would plug in
- **Child learner profiles** under a verified parent account
- **PDF upload** for books/syllabi/papers/theses — real text extraction and
  chunking (tested with a real PDF end to end)
- **AI Teacher** — calibrated to stage + language, and when a book is
  selected, retrieves the relevant excerpt from that PDF and grounds its
  answer in it (retrieval-augmented generation), rather than inventing
  content or quoting large verbatim spans
- **AI Examination** — generates a quiz, grades it, and gives feedback
- **Learning Path generator**
- A **web frontend** (`web/index.html`) wired to all of the above

Every route above was tested with curl during development and works.

## Running it yourself

```bash
cd iqraverse
npm install
cp .env.example .env
# leave ANTHROPIC_API_KEY blank to run in MOCK MODE (safe, offline, fully testable)
# or set it to a real key to get live Claude answers
npm start
```

Then open `http://localhost:4000` in a browser — the web app is served
alongside the API. Everything up to and including AI replies works without
any key (mock mode); set `ANTHROPIC_API_KEY` to go live.

### Getting into the admin panel

1. Open `.env` and set `ADMIN_BOOTSTRAP_SECRET` to any password only you know.
2. Restart the server (`Ctrl+C`, then `npm start` again).
3. Go to `http://localhost:4000/admin.html` and fill in the "First-time
   setup" form, including that same secret.
4. This creates your one admin account. Log in with it below — the
   bootstrap form can't be used again once an admin exists (you'll get a
   409 error if you try). To promote additional accounts to admin later,
   use the "Promote a user to admin" box inside the dashboard itself.

## Why some things are simulated, on purpose

Three pieces genuinely cannot run inside a demo repo, and I've been explicit
about that rather than faking them silently:

1. **Real KYC** needs a licensed identity-verification vendor and a real
   government-ID pipeline — legally, this can't be built from scratch.
   `auth.js`'s `/verify-parent` route is the exact spot to swap in Persona,
   Onfido, or Stripe Identity's API.
2. **Real payments** need a PCI-compliant processor. `subscriptions.js`'s
   `/subscribe` route is shaped like a Stripe confirmation handler on
   purpose — swap the body for `stripe.subscriptions.create(...)` plus a
   webhook listener.
3. **Mobile apps (iOS/Android)** can't be compiled or run in this
   environment — no Xcode/Android Studio/simulators are available here. But
   this backend is mobile-ready as-is: a React Native app would call the
   exact same `/api/...` routes as `web/index.html` does. That's the next
   concrete build step — see below.

## What "production-ready" still requires

| Piece | Demo state | Production swap |
|---|---|---|
| Database | ✅ Real Postgres (`sql/schema.sql` + `pg`), no ORM binary downloads | Add `pgvector` when moving off keyword search |
| Book search | Keyword overlap (`lib/pdf.js`) | Embeddings + pgvector, using the same Postgres instance |
| File storage | Local `uploads/` folder | S3/GCS + CDN |
| KYC | Simulated | Persona / Onfido / Stripe Identity |
| Payments | Simulated | Stripe Billing (web) + StoreKit/Play Billing (mobile — required by Apple/Google, can't use Stripe directly inside the app) |
| Video content | Not built | Embed YouTube/Vimeo, or Mux/Cloudflare Stream if self-hosting |
| Translation | Per-request via Claude | Same approach scales fine; add next-intl/react-i18next for UI strings |
| Hosting | Local only | Backend: Railway/Render/Fly.io. Frontend: Vercel/Netlify |
| Mobile | Not built | React Native app calling this same API |

## Content rights — before you load a real library

Do not upload copyrighted textbooks, past papers, or theses you don't have
rights to — this applies even to a free/non-profit education product. Start
with:
- Open Educational Resources (OpenStax, CK-12, Project Gutenberg, national
  OER repositories) — legally clear
- Publisher licensing agreements for anything else
- Originally commissioned content

## The demo strategy this implements

A good "try before you buy" demo has three properties, and the build above
follows all three deliberately:

1. **No wall before the value.** The demo sits above the sign-up form, not
   behind it — a visitor sees the AI Teacher actually work before being
   asked for an email address. This is the single highest-leverage decision
   in the whole feature: most demos fail by asking for commitment before
   proving value.
2. **The cap is generous enough to complete the "aha" moment, not so
   generous it replaces a subscription.** 6 questions is enough for a real
   back-and-forth about a real topic; 1 learning path is enough to see the
   "wow, it planned my whole roadmap" reaction once. Tune these numbers
   against real conversion data once you're live — treat the current
   values as a starting hypothesis, not a final answer.
3. **The limit message sells, it doesn't just block.** "Create a free
   account to keep going" beside a visible remaining-count is a soft,
   specific nudge at the exact moment someone is most engaged — which
   converts far better than a generic paywall shown on page load.

A few things worth adding as you get real traffic:
- **Analytics on the demo funnel specifically** — how many people ask a
  question, how many hit the limit, how many convert afterward. That data
  should drive the limit numbers above, not guesswork.
- **A/B test the sample content.** The single seeded photosynthesis chapter
  is a placeholder — swap it for whatever topic is most likely to resonate
  with your actual target audience (e.g. a past-paper question for exam-prep
  markets, a picture-book excerpt for early-years markets).
- **IP-based rate limiting is easy to bypass** (VPN, private browsing). That's
  fine for a demo — the goal is to shape behavior for the vast majority of
  honest visitors, not to build airtight anti-abuse. Don't over-invest here
  before you have real abuse to respond to.

## Deploying so you stop downloading zips

Once this is connected to GitHub + Railway, updates work like this from then
on: I hand you changed files → you drop them into your GitHub repo (no
install, no terminal) → Railway notices the change and redeploys
automatically within about a minute → your live URL just updates itself.

### One-time setup

1. **Create a free GitHub account** at github.com if you don't have one.
2. **Create a new repository** (top-right "+" → "New repository"). Name it
   `iqraverse`. Leave it public or private, either works on the free tier.
3. **Upload this project's files**: on the new repo's page, click
   "Add file" → "Upload files", then drag everything from inside this
   project folder (`package.json`, `src/`, `web/`, `prisma/`, etc.) directly
   into the browser window — not wrapped in an outer folder. Your repo's
   homepage should show `package.json`, `src`, `web`, and so on directly at
   the top level.
   ⚠️ **Do not upload your `.env` file** — only `.env.example` should go up;
   the `.gitignore` in this repo already excludes `.env`, `node_modules`,
   and `data.json` if you use GitHub Desktop or the `git` command line, but
   the drag-and-drop web uploader doesn't respect `.gitignore`, so
   double-check your `.env` isn't in the folder you drag before uploading.
4. **Create a free Railway account** at railway.app, signing in with GitHub
   (this lets Railway see your repos).
5. **New Project → "Deploy from GitHub repo"** → select your `iqraverse`
   repo.
6. Railway auto-detects this as a Node app at the repo root — no Root
   Directory setting needed.
7. In **Variables**, add:
   - `ANTHROPIC_API_KEY` — your real key, to turn on live AI answers
   - `JWT_SECRET` — any long random string
   - `ADMIN_BOOTSTRAP_SECRET` — your own secret, used once to create your
     admin account
   (Leave `PORT` unset — Railway sets it automatically.)
8. In **Settings → Networking**, click **Generate Domain**. Railway gives
   you a real public URL like `https://iqraverse-production.up.railway.app`.
9. Open that URL — same app you've been testing, now live on the internet
   for anyone with the link.

### Setting up the database

This app requires a real Postgres database — data no longer resets on
redeploy. On Railway:

1. In your Railway project, click **"+ New"** → **"Database"** →
   **"Add PostgreSQL"**. This creates a separate Postgres service.
2. Open your app service → **Variables** → **"New Variable"** → click
   **"Add Reference"** (or similar, wording varies) → select the Postgres
   service's `DATABASE_URL`. This wires your app to the database without
   you ever handling the connection string by hand.
3. Redeploy. On first boot, the app automatically creates all needed
   tables (see `sql/schema.sql`) and seeds the demo book and default
   pricing plans — no manual migration step needed.

Once this is done, restarts and redeploys no longer wipe your data. (An
earlier version of this README described the storage as a temporary JSON
file with this exact limitation — that's now fixed.)

## Immediate next steps, in order

1. Decide the content-rights model above before ingesting any real library.
2. Get an `ANTHROPIC_API_KEY` and confirm live AI Teacher/Exam/Path
   responses (everything else in this repo is already wired for it).
3. Deploy the backend (Railway/Render) and frontend (Vercel) so you have a
   real public URL to test with actual users.
4. Start the React Native app, reusing this same API — that's the mobile
   deliverable, and I can scaffold it the same way I scaffolded this backend
   if you want to keep building here.
6. Bring in Stripe + a KYC vendor once you're ready to accept real users and
   real money — that's a legal/business step as much as a technical one.

<!-- redeploy trigger: confirming DATABASE_URL is picked up after Postgres was added -->
