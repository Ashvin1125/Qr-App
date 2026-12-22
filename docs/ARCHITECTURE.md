# Tepexia SheetFlow — Architecture & Tech Stack

An **offline-first, mobile-friendly Web App (PWA)** layered into a **native Android APK via Capacitor 8**. Designed for laying out Tepexia Google Review and 3-in-1 NFC/QR cards (`tepexia.com`) onto full print sheets with exact physical measurements and automatic QR placement.

---

## 1. Core Architecture (Web + Android APK Layer)

```
┌──────────────────────────────────────────────────────────┐
│            Shared UI & Core Engine (React + TS)          │
│  • Template & QR-Slot Calibrator (pinch/zoom + auto-box) │
│  • Sheet Measurement & Auto-Grid Engine (mm / in)        │
│  • Batch QR Importer (PNG/SVG/JPG/ZIP + URL/CSV)         │
│  • Vector Print PDF & High-Res PNG Exporter              │
│  • Offline Storage (IndexedDB via Dexie / localforage)   │
└─────────────────────────┬────────────────────────────────┘
                          │  vite build -> dist/
           ┌──────────────┴──────────────┐
           ▼                             ▼
┌─────────────────────┐      ┌─────────────────────────────┐
│   Web App / PWA     │      │   Android APK (Capacitor 8) │
│ • Service Worker    │      │ • Bundled dist/ (100%       │
│   (offline cache)   │      │   offline from first tap)   │
│ • Download / Web    │      │ • @capacitor/filesystem     │
│   Share API         │      │ • @capacitor/share          │
│ • Installable on    │      │ • Android Print / File      │
│   Android & iOS     │      │   picker & StatusBar        │
└─────────────────────┘      └─────────────────────────────┘
```

### Offline Guarantee
- **100% Offline Core:** Template calibration, sheet calculations, QR image placement, generating vector QR codes from pasted `tepexia.com/r/<ID>` URLs/CSV, multi-sheet PDF/PNG export, and saved presets all run **locally on the device** with zero server dependency.
- **Optional Internet Only For:** Downloading fresh QR codes from `tepexia.com`, verifying live short-link redirects, sending exported PDFs via WhatsApp/email/Drive, and first-time PWA install (APK needs no internet after installing).

---

## 2. Tech Stack

### Frontend / Web Core
| Layer | Package / Tool | Purpose |
|---|---|---|
| Framework | **React 19 + TypeScript** | Fast, typed mobile-first UI |
| Build Tool | **Vite** | Fast dev server, tiny production bundle (`dist/`) |
| Styling | **Tailwind CSS + Lucide Icons** | Clean touch-friendly UI, responsive phone & desktop layouts |
| State Management | **Zustand** | Lightweight reactive store for active template, sheet settings, and QR queue |
| Canvas / Preview | **HTML5 Canvas** (2D) + pointer gestures | Zoom/pan preview, QR slot calibration, live rulers, bleed/crop-mark overlay |
| QR Auto-Detection | Pure Canvas pixel scan | Detects bright white rectangular QR box inside card artwork automatically |

### QR, Archive, PDF & Export Engine
| Layer | Package | Purpose |
|---|---|---|
| PDF Generation | **`pdf-lib`** | Exact `mm → pt` precision (`1 mm = 2.83465 pt`), multi-page sheets, crisp crop marks & cut outlines |
| QR Generation | **`qrcode`** | Offline vector/SVG & high-res QR generation from `tepexia.com/r/<ID>` URLs |
| Bulk ZIP Import | **`jszip`** | Drag/drop `.zip` files exported from the web dashboard |
| CSV Import/Export | **`papaparse`** | Import link lists & export print manifest (`Sheet, Row, Col, QR ID, URL`) |
| Duplicate Check | Built-in `Set` + optional **`jsqr`** | Decodes uploaded QR images offline to detect duplicate/broken codes |

### Offline Persistence & PWA
| Layer | Package | Purpose |
|---|---|---|
| Local Storage | **IndexedDB (`idb` or `dexie`)** | Stores card template images, saved presets, and print history offline (handles large images unlike `localStorage`) |
| PWA Support | **`vite-plugin-pwa`** (Workbox) | Generates `manifest.webmanifest` + Service Worker for full offline web caching |

### Android APK Layer (Capacitor 8)
| Package | Purpose |
|---|---|
| **`@capacitor/core` + `@capacitor/cli`** | Wraps `dist/` into a native Android project (`android/`) |
| **`@capacitor/android`** | Android WebView shell (targets **API 36 / Android 16**, `minSdk 24 / Android 7.0`) |
| **`@capacitor/filesystem`** | Save exported PDFs/PNGs/CSVs directly to device storage (Downloads / Documents) |
| **`@capacitor/share`** | Native Android share sheet (WhatsApp, Drive, Bluetooth, Print app) |
| **`@capacitor/status-bar`** *(optional)* | Clean edge-to-edge mobile chrome |

---

## 3. Core Data Models

```ts
type Unit = 'mm' | 'in';

interface CardTemplate {
  id: string;
  name: string;                 // e.g. "Tepexia 3-in-1 Connect Card"
  imageDataUrl: string;         // Stored in IndexedDB
  cardWidthMm: number;          // e.g. 85.6 (CR80) or custom standee size
  cardHeightMm: number;         // e.g. 54.0 or 100.0
  cornerRadiusMm: number;       // e.g. 4.0
  bleedMm: number;              // e.g. 2.0
  // QR slot expressed as normalized fractions (0..1) of card artwork
  qrSlot: {
    x: number;
    y: number;
    width: number;
    height: number;
    paddingPct: number;         // Quiet zone inside white frame
    cornerRadiusMm: number;
  };
  idLabel?: {
    enabled: boolean;
    yOffsetMm: number;
    fontSizePt: number;
  };
}

interface SheetConfig {
  id: string;
  name: string;                 // e.g. "A3 PVC (12x18)"
  sheetWidthMm: number;         // e.g. 297 (A3) / 304.8 (12")
  sheetHeightMm: number;        // e.g. 420 (A3) / 457.2 (18")
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  gapXMm: number;
  gapYMm: number;
  allowRotate90: boolean;
  showCropMarks: boolean;
  showDieCutOutline: boolean;
  dpi: 150 | 300 | 600;
}

interface QrItem {
  id: string;
  label?: string;               // e.g. 6-char Tepexia ID "AB12CD"
  sourceType: 'image' | 'url';
  sourceValue: string;          // data URL / blob ref or URL string
  decodedText?: string;         // Used for duplicate detection
}
```

---

## 4. Key Measurement & Layout Math

1. **Unit normalization:** All internal math uses **millimeters (`mm`)**.
   - `1 in = 25.4 mm`
   - `1 mm = 2.83464567 PDF pt`
   - `pixels = (mm / 25.4) × dpi`
2. **Grid capacity calculation (tested at `0°` and optional `90°`):**
   - `usableW = sheetWidthMm - marginLeftMm - marginRightMm`
   - `usableH = sheetHeightMm - marginTopMm - marginBottomMm`
   - `cols = floor((usableW + gapXMm) / (slotW + gapXMm))`
   - `rows = floor((usableH + gapYMm) / (slotH + gapYMm))`
   - `perSheet = cols × rows`, `totalSheets = ceil(qrItems.length / perSheet)`
3. **Auto-center grid on sheet:** Centers the computed grid block inside the usable area so margins remain balanced for guillotine/die-cut trimming.
4. **QR placement:** Locks aspect ratio (`1:1`), centers the QR inside `qrSlot` with configurable quiet-zone padding, and renders crisp vector modules inside PDFs (never blurry).

---

## 5. Planned Folder Structure

```text
Qr-App/
├── docs/
│   ├── ARCHITECTURE.md         # This document
│   ├── TASKS.md                # Phased implementation checklist
│   └── PC_SETUP.md             # PC status, missing downloads & env setup
├── public/
│   └── icons/                  # PWA & app icons
├── src/
│   ├── components/
│   │   ├── TemplateStep/       # Card upload, auto-detect, drag/nudge QR slot
│   │   ├── SheetStep/          # Sheet/card measurements, presets, auto-fit stats
│   │   ├── QrBatchStep/        # Image/ZIP/CSV/URL import & duplicate warnings
│   │   ├── PreviewStep/        # Multi-sheet zoomable preview & slot swapping
│   │   └── ExportStep/         # PDF/PNG/Manifest export + Share
│   ├── engine/
│   │   ├── units.ts            # mm / in / pt / px conversions
│   │   ├── grid.ts             # Auto-grid & sheet pagination math
│   │   ├── qrDetect.ts         # Auto-detect white QR frame in card artwork
│   │   ├── qrDecode.ts         # Optional offline decode for duplicate check
│   │   └── pdfExporter.ts      # pdf-lib vector sheet generator + crop marks
│   ├── platform/
│   │   └── fileOutput.ts       # Web download/share vs Capacitor Filesystem/Share
│   ├── store/
│   │   └── useAppStore.ts      # Zustand state + IndexedDB persistence
│   ├── App.tsx
│   └── main.tsx
├── android/                    # Generated later by `npx cap add android`
├── capacitor.config.ts
├── vite.config.ts
└── package.json
```
