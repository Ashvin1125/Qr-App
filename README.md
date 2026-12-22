# Tepexia SheetFlow

Offline-first Google Review & 3-in-1 NFC/QR card sheet imposition studio (**React + Vite + Tailwind PWA**, **Express 5 REST API**, and **Capacitor Android APK**).

Upload a reference card design, set card dimensions in **inches** (e.g., `4 × 4 in`) and sheet dimensions in **feet** (e.g., `2 × 4 ft`, `4 × 4 ft`, `4 × 8 ft`), paste `tepexia.com/r/<ID>` URLs/CSV or upload PNG/JPG/`.zip` QR codes, and export **print-ready vector PDF sheets** with crop marks, die-cut outlines, and a CSV pairing manifest.

## Features
- **Card Template & QR-Slot Calibrator:** Upload card artwork, auto-detect white QR frame, drag or fine-nudge the QR slot, save reusable templates.
- **Sheet Measurements & Auto-Grid:** Defaults to **card sizes in inches (`4 × 4 in`)** and **sheet sizes in feet (`2×4 ft`, `2×3 ft`, `4×4 ft`, `4×8 ft`)** plus A4/A3/12×18"/13×19" presets. Compares `0°` vs `90°` fit automatically.
- **Batch QR Import & Duplicate Detection:** Paste URLs/CSV or upload PNG/JPG/`.zip` (offline decoding via `jsqr`). Automatically extracts Tepexia short IDs and flags duplicates before printing.
- **Print-Ready Vector PDF & CSV Manifest:** Exact `mm → pt` sizing, crisp vector QR modules, toggleable crop marks, magenta die-cut outlines, short-ID labels, and NFC pairing CSV manifest.
- **Offline-First + REST API Dual Mode:** Uses `/api/v1` when the backend server is reachable, and seamlessly falls back to local IndexedDB inside the PWA/Android APK.
- **Android APK Ready:** Native Capacitor project under `android/` with `@capacitor/filesystem`, `@capacitor/share`, and `@capacitor/status-bar`.

## Quick Start

```powershell
# 1. Install dependencies
npm install

# 2. Run REST API (http://127.0.0.1:4000/api/v1)
npm run dev:api

# 3. Run Web PWA (http://localhost:5173)
npm run dev:web
```

## Scripts
- `npm run dev:api` — Start Express REST API with watch reload
- `npm run dev:web` — Start Vite dev server (proxies `/api` → `http://127.0.0.1:4000`)
- `npm run build:api` — Compile server TypeScript to `dist/`
- `npm run build:web` — Build PWA into `dist/web/`
- `npm run typecheck` / `npm run typecheck:web` — TypeScript checks
- `npm run test:api` — Run automated test suite (`node:test`)
- `npm run cap:sync` — Build web app & sync into `android/`

## Documentation
- [Architecture & Tech Stack](docs/ARCHITECTURE.md)
- [Implementation Tasks](docs/TASKS.md)
- [PC Setup for Android APK](docs/PC_SETUP.md)
- [Free Deployment Plan](docs/DEPLOYMENT_PLAN.md)
