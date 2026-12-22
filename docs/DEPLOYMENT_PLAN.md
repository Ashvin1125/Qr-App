# Free Deployment Plan — Tepexia SheetFlow

Because **Tepexia SheetFlow** is **offline-first** (all grid math, QR detection, duplicate checks, PDF export, and CSV manifest generation work right in the browser via IndexedDB), you can deploy it **100% free** with zero credit card needed.

---

## Option 1 (Recommended — \$0/month forever): Static PWA on Vercel or Cloudflare Pages

Best for using on **Android & iPhone immediately** with fast global HTTPS, zero sleep/cold-start delay, and full offline Airplane Mode support.

### Using Cloudflare Pages (Free, unlimited bandwidth)
1. Go to https://dash.cloudflare.com → **Workers & Pages → Create → Pages → Connect to Git**.
2. Select **`Ashvin1125/Qr-App`**.
3. Build settings:
   - **Framework preset:** `Vite`
   - **Build command:** `npm run build:web`
   - **Build output directory:** `dist/web`
4. Click **Save and Deploy** — live in ~60 seconds at `https://qr-app-xxx.pages.dev`.
5. Every `git push` to `main` auto-deploys.

### Using Vercel (Equally easy alternative)
1. Go to https://vercel.com/new and import **`Ashvin1125/Qr-App`**.
2. Build settings:
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build:web`
   - **Output Directory:** `dist/web`
3. Deploy — live at `https://qr-app-xxx.vercel.app`.

> **How to install on your phone:** Open the deployed HTTPS URL in Chrome (Android) or Safari (iPhone) → tap **Add to Home Screen / Install App**. Once opened once, it works **completely offline**.

---

## Option 2 (Optional): Add Free Cloud REST API on Render

Only needed if you want multiple staff/devices hitting a **live shared `/api/v1` backend**.

### Backend on Render (Free Web Service)
1. Go to https://dashboard.render.com → **New → Web Service** → connect `Ashvin1125/Qr-App`.
2. Configure:
   - **Runtime:** `Node`
   - **Build Command:** `npm install && npm run build:api`
   - **Start Command:** `npm run start:api`
   - **Instance Type:** `Free`
3. Environment Variables:
   - `PORT` = `10000` *(Render sets this automatically)*
   - `HOST` = `0.0.0.0` *(important so Render routes traffic properly!)*
   - `CORS_ORIGIN` = `https://your-frontend.pages.dev` *(your Cloudflare/Vercel URL)*

### Important Free-Tier Caveats on Render
- **Spins down after ~15 min idle** (~30–50 sec wake-up on the next request).
- **Ephemeral disk:** Free tier wipes `data/*.json` on restarts/redeploys.
  - Works great right now for **stateless endpoints** (`/layouts/calculate`, `/exports/pdf`, `/exports/manifest`).
  - When you're ready for persistent cloud templates across devices, swap `JsonCollectionStore` for a free database tier: **Supabase (Postgres)**, **Turso (SQLite)**, or **MongoDB Atlas (M0 free 512 MB)**.

### Connecting the Frontend to a Remote API
- Right now the frontend calls relative `/api/v1` (great for local Vite proxy or same-origin hosting).
- For separate frontend + Render backend hosting, add `VITE_API_BASE=https://your-api.onrender.com/api/v1` and read `import.meta.env.VITE_API_BASE ?? '/api/v1'` in `src/lib/apiClient.ts`.

---

## Option 3: Free Android `.apk` Builds (No Android Studio Needed!)

You can build installable `.apk` files either:
- **Locally** using Android SDK API 37 (see [PC_SETUP.md](./PC_SETUP.md)), **OR**
- **Free on GitHub Actions** (`ubuntu-latest` has 2,000 free CI minutes/month for private repos, unlimited for public repos):
  - Runs `npm ci`, `npm run build:web`, `npx cap sync android`, and `./gradlew assembleDebug`.
  - Uploads `app-debug.apk` as a downloadable build artifact right inside GitHub → **Actions** tab (you just download it to your Android phone and install!).

---

## Summary Comparison

| Layer | Best Free Host | Cost | Persistence |
|---|---|---|---|
| **Web App / PWA (Android + iPhone)** | Cloudflare Pages or Vercel | **\$0/mo** | Device IndexedDB (offline) |
| **Optional REST API (`/api/v1`)** | Render Free Web Service | **\$0/mo** | Ephemeral (add free Supabase/MongoDB later) |
| **Android APK Builds** | Local PC or GitHub Actions | **\$0/mo** | N/A (installable `.apk`) |
| **Source Code & CI** | GitHub (`Ashvin1125/Qr-App`) | **\$0/mo** | Git |
