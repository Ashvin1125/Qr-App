# Tepexia SheetFlow — Implementation Tasks

Follow these phases in order. The **Web App / PWA (Phases 1–5)** can be built and tested right away with what is already installed on your PC; **Phase 6** layers the Android APK on top once the Android SDK is installed (see [PC_SETUP.md](./PC_SETUP.md)).

---

## Phase 0: Environment & Project Setup
- [x] Inspect PC tools (`Node v26.13.1`, `npm 11.20.0`, `Git 2.52.0`, `JDK 21`, Chrome/Edge found).
- [ ] Set `JAVA_HOME` to `C:\Program Files\Java\jdk-21` (needed for Phase 6).
- [ ] Install Android SDK (API 36 + `platform-tools` + `build-tools`) and set `ANDROID_HOME` (needed for Phase 6).
- [ ] Scaffold Vite + React + TypeScript + Tailwind CSS project inside `Qr-App`.
- [ ] Install core npm packages: `zustand`, `lucide-react`, `pdf-lib`, `qrcode`, `jszip`, `papaparse`, `idb`, `jsqr`, `vite-plugin-pwa`.

---

## Phase 1: Card Template & QR-Slot Calibrator
- [ ] File upload / gallery picker for reference card artwork (PNG, JPG, SVG).
- [ ] Built-in preset card dimensions (CR80 `85.6 × 54 mm`, Square `90 × 90 mm`, Standee `100 × 150 mm`, Custom).
- [ ] Interactive canvas to drag & resize the QR placement box on top of the card image.
- [ ] **Mobile-friendly fine controls:** pinch-to-zoom + directional nudge pad (`0.1 mm` / `0.5 mm` steps) + corner radius & inner padding sliders.
- [ ] **Auto-Detect QR Frame:** one-tap button that scans for the bright white bordered rectangle (like on the Tepexia 3-in-1 card) and snaps the QR box to it.
- [ ] Optional short-ID label placement (e.g., `AB12CD`) under the QR or outside the trim line.
- [ ] Save/load/delete reusable card templates in IndexedDB (offline).

---

## Phase 2: Sheet Measurements & Auto-Grid Engine
- [ ] Unit toggle (`mm` / `in`) with instant conversion across all fields.
- [ ] Sheet size presets (`A4`, `A3`, `12×18"`, `13×19"`) + custom Width × Height.
- [ ] Controls for margins (top/right/bottom/left), card gaps (`gapX`, `gapY`), bleed, and corner radius.
- [ ] Pure engine module (`src/engine/grid.ts`) calculating max `rows × cols`, auto-centering, and optional `90°` rotation comparison.
- [ ] Save/load custom sheet measurement presets in IndexedDB.
- [ ] Summary card showing: `Cards per sheet`, `Total sheets needed`, `Waste / sheet utilization %`.

---

## Phase 3: Batch QR Import & Placement
- [ ] **Image Upload:** pick multiple QR images (PNG/JPG/SVG) from phone gallery or files.
- [ ] **ZIP Import:** extract and sort QR images automatically by filename (`jszip`).
- [ ] **URL / CSV Paste & Import:** paste `tepexia.com/r/<ID>` links (one per line) or upload CSV; generate crisp vector QR codes offline via `qrcode`.
- [ ] Extract 6-char Tepexia ID automatically from URLs matching `tepexia.com/r/<ID>` or from filenames.
- [ ] **Offline Duplicate Detection:** decode image QRs with `jsqr` and flag duplicate IDs/URLs before printing.
- [ ] Manual slot management: reorder, swap two cards, replace one QR, or remove an item.

---

## Phase 4: Interactive Multi-Sheet Preview
- [ ] Zoomable & pannable preview canvas showing real-world rulers (`mm` / `in`).
- [ ] Multi-sheet switcher (`Sheet 1 / N`, `Sheet 2 / N`, ...).
- [ ] Toggle overlays: crop marks, bleed box, die-cut rounded outline, grid slot coordinates (`R1C1`, `R1C2`).
- [ ] Tap any card on the preview to inspect its QR label/URL or swap it quickly.

---

## Phase 5: Print-Ready Export & Offline PWA
- [ ] **Vector Print PDF Export (`pdf-lib`):**
  - Exact physical sheet size (`mm → pt`).
  - Crisp vector QR rendering for URL-generated codes; high-res unblurred embedding for image QRs.
  - Multi-page PDF when QR count exceeds one sheet.
  - Toggleable crop marks, hairline die-cut paths, rounded borders, and optional sheet footer (`Sheet 1/4 • Template Name`).
- [ ] **High-Res PNG Export:** optional raster sheet export (`150` / `300 DPI`) with memory-safe warning on mobile.
- [ ] **Manifest CSV Export:** `Sheet, Row, Col, Tepexia ID, URL/Filename` for fast NFC chip pairing & QC.
- [ ] Configure `vite-plugin-pwa` (app icons, splash colors, offline Service Worker caching).
- [ ] Verify offline mode on phone browser (open in Airplane Mode and export a test sheet).

---

## Phase 6: Android APK Layer (Capacitor 8)
- [ ] Install `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `@capacitor/filesystem`, `@capacitor/share`, `@capacitor/status-bar`.
- [ ] Initialize Capacitor config (`appId: com.tepexia.sheetflow`, `appName: Tepexia SheetFlow`, `webDir: dist`).
- [ ] Add Android platform (`npx cap add android`) and configure app icons & splash screen.
- [ ] Implement platform abstraction (`src/platform/fileOutput.ts`) to use native Android save/share when running inside APK, falling back to browser download/share on web.
- [ ] Configure Android permissions/FileProvider for saving & sharing PDFs safely on Android 10–16.
- [ ] Build debug APK (`cd android && .\gradlew.bat assembleDebug`) and test on a real Android phone (offline Airplane Mode + print/share test).
- [ ] Generate release signing keystore & build signed release APK (`assembleRelease`) for distribution to team devices.

---

## Phase 7 (Optional Future Enhancements)
- [ ] Direct Tepexia admin API sync to fetch unprinted QR batches automatically.
- [ ] Duplex / double-sided mirrored back-sheet export.
- [ ] Print history log to reprint a single damaged card slot.
- [ ] iOS build (requires macOS + Xcode) using the same Capacitor codebase.
