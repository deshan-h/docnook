# ShopToolsHub

100% browser-based everyday print, PDF, and image utility suite (`Images to PDF`, `PDF to JPG / PNG`, `Bulk PDF & Image Compressor`, `ID / NIC Card Sheet`), with an optional **ShopToolsHub Print Studio** desktop bridge in `local-bridge/`.

## Project Structure

- **`web-app/`** — Vite + React + Tailwind CSS v4 PWA featuring:
  - **Images to PDF**: Drag-and-drop image organizer, OCR page-number auto-arrange, document scan enhancement/cleanup, N-up/NIC layouts, and PDF preview/download.
  - **PDF to JPG / PNG**: Local high-DPI (`72–300 DPI`) PDF-to-image converter with ZIP export.
  - **Bulk PDF & Image Compressor**: Adaptive target-size compression (`500 KB`, `1 MB`, `2 MB`, `5 MB`, or custom) for online upload portals.
  - **ID / NIC Card Sheet**: Front/Back auto-crop, straighten, B&W photocopy enhancement, and clean A4 vertical/horizontal/duplex card sheets.
  - **Settings**: Light / Dark / System appearance.
- **`local-bridge/`** — Optional Electron Desktop App (`ShopToolsHub Print Studio`) & Express HTTP bridge (`http://localhost:9100`).

## Getting Started

1. **Install dependencies**:
   ```powershell
   npm --prefix web-app install
   ```
2. **Configure environment variables** (optional):
   - Copy `web-app/.env.example` to `web-app/.env` if overriding bridge or installer URLs.
3. **Run the Web App**:
   ```powershell
   npm run dev
   ```
