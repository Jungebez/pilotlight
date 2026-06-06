# PilotLight

Real-time AI situational coaching. The loop: **Observe → Understand → Guide → Verify → Adjust.**
A Next.js PWA. Your Anthropic API key stays on the server.

---

## What's inside

```
pilotlight/
├─ app/
│  ├─ api/guide/route.js   ← backend: holds the API key, calls Claude, rate-limits
│  ├─ layout.js            ← fonts + PWA manifest link
│  └─ page.js              ← the whole frontend (setup + the live loop)
├─ public/
│  ├─ manifest.json        ← makes it installable to a phone home screen
│  └─ icon.svg             ← the flame mark
├─ next.config.js          ← grants camera/mic permission to the app
├─ package.json
└─ .env.local.example      ← copy to .env.local, paste your key
```

---

## Run it on your laptop (5 minutes)

1. **Install Node.js 18+** if you don't have it: https://nodejs.org

2. **Install dependencies** (from inside the `pilotlight` folder):
   ```bash
   npm install
   ```

3. **Add your API key.** Get one at https://console.anthropic.com, then:
   ```bash
   cp .env.local.example .env.local
   ```
   Open `.env.local` and paste your key after `ANTHROPIC_API_KEY=`.

4. **Start it:**
   ```bash
   npm run dev
   ```
   Open http://localhost:3000 in Chrome. Camera + voice work on `localhost`.

---

## Put it on your phone (deploy to Vercel — free)

Camera and microphone REQUIRE HTTPS, so to test on a phone you deploy.

1. Push this folder to a **GitHub repo** (or use the Vercel CLI: `npm i -g vercel` then `vercel`).
2. Go to https://vercel.com, "Add New Project," import the repo.
3. In the project's **Settings → Environment Variables**, add:
   - Name: `ANTHROPIC_API_KEY`
   - Value: your key
4. Deploy. You get an HTTPS URL like `pilotlight.vercel.app`.
5. Open that URL **on your phone**, allow camera + mic, and run a real task.
   On iOS/Android you can "Add to Home Screen" — it installs like an app.

---

## What works vs. what's next

**Working now:** the full loop, server-side Claude calls, rear camera snapshots
sent with each verification, spoken steps, the red-line safety brain (STOP / CAUTION
banners), four task domains, basic per-IP rate limiting.

**Before real users (the plumbing left to do):**
- **Accounts + sessions** — add auth (Clerk or Supabase Auth) and store session
  history in a database so people can resume and you can see what happens.
- **Payments** — Stripe. Each session is several vision+text calls, so cost-per-user
  is real and recurring. Price as a subscription or session credits, not one-time.
- **Durable rate limiting** — swap the in-memory limiter in `route.js` for Upstash
  Redis keyed by user id (the current one resets when the server restarts).
- **Pick ONE vertical to harden** — tune the system prompt and intake for, say,
  small-shop IT troubleshooting, and make that flow genuinely excellent before widening.

---

## Cost note

Every step is an API call, and snapshots add image tokens. Watch your Anthropic
console usage while testing. The turn-based design (you tap "confirm") deliberately
uses far fewer calls than always-on streaming would — keep it that way until the
unit economics are proven.
