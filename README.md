# ShopToolsHub

All-in-one browser-based print, PDF, and image utility suite with an optional **ShopToolsHub Print Studio** desktop bridge for direct silent printing, Windows WIA scanning, and Supabase-synced print activity tracking.

## Project Structure

- **`web-app/`** — Vite + React + Tailwind CSS v4 PWA featuring:
  - **Duplex Image Studio**: NAPS2-style drag-and-drop image organizer, rotation, reordering, N-up/NIC layouts, and direct opening in the Desktop App.
  - **ID / NIC Scan to A4**: Guided Front/Back WIA scanning, smart auto-crop, straightening, B&W photocopy enhancement, and A4 vertical/horizontal/duplex card sheets.
  - **PDF to JPG / PNG**: Local high-DPI (`72–300 DPI`) PDF-to-image converter with ZIP export.
  - **Bulk PDF & Image Compressor**: Adaptive target-size compression (`500 KB`, `1 MB`, `2 MB`, `5 MB`, or custom) for online upload portals.
  - **Print Activity & Counter**: Real-time local bridge + Supabase print log tracking and CSV export.
  - **Settings**: Light / Dark / System appearance and Supabase sync controls.
- **`local-bridge/`** — Electron Desktop App (`ShopToolsHub Print Studio`) & Express HTTP bridge (`http://localhost:9100`) providing:
  - Built-in PDF & Image viewer with full print dialog (`Size`, `Poster`, `Multiple`, `Booklet`, `Odd/Even`, `Manual 2-Step` & `Auto` duplex, Windows Printer `Properties`).
  - Windows WIA scanner capture (`/scanners`, `/scan`).
  - Persistent print job logging (`/print-logs`, SSE `/print-logs/stream`) and NSIS Windows installer build (`electron-builder`).
- **`supabase/`** — SQL migrations (`supabase/migrations/202612110001_create_print_jobs.sql`) for cloud print job tracking.

## Getting Started

1. **Install dependencies** (in `web-app/` and `local-bridge/`):
   ```powershell
   npm --prefix web-app install
   npm --prefix local-bridge install
   ```
2. **Configure environment variables**:
   - Copy `web-app/.env.example` to `web-app/.env` and set `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_BRIDGE_URL`, and `VITE_DESKTOP_INSTALLER_URL`.
   - (Optional) Copy `local-bridge/.env.example` to `local-bridge/.env` if overriding the default bridge `PORT=9100`.
3. **Run the Web App**:
   ```powershell
   npm run dev
   ```
4. **Run the Desktop Print & Scan Bridge**:
   ```powershell
   npm run start:desktop
   ```
5. **Build the Windows Installer** (outputs to `local-bridge/dist-installer/`):
   ```powershell
   npm run build:installer
   ```
