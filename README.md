# DocNook

100% browser-based, private PDF, print layout, OCR, QR, and compression toolkit built for teachers, students, offices, and print shops.

## Features

- **PDF & Documents**
  - **Images to PDF**: Drag & drop JPG/PNG/WebP scans, OCR page-number auto-arrange, deskew/cleanup studio, and PDF export.
  - **PDF to JPG / PNG**: Export multi-page PDFs at `72–300 DPI` individually or as a ZIP.
  - **Merge & Organize PDF**: Merge multiple PDFs, reorder via drag & drop, rotate, duplicate, or extract selected pages.
  - **PDF Sign & Stamp**: Draw signatures or upload rubber seal images (auto white-background removal) and stamp any PDF.
  - **Watermark & Page #s**: Add diagonal/header/footer text watermarks and automatic page numbers.
- **Print & Photo**
  - **ID / NIC Card Sheet**: Auto-crop, straighten, and arrange Front/Back ID cards onto clean A4 sheets.
  - **Passport Photo Sheet**: Frame `35×45mm`, `2×2"`, or license photos onto `4×6` / A4 sheets plus single `300 DPI` JPG.
  - **Multi-Copy A4 Grid**: Tile business cards, stickers, flashcards, tickets, or flyers (`2×2` to `8×10`) with cut marks.
- **Utilities & Optimize**
  - **Image to Text (OCR)**: Extract editable Sinhala & English text from photos, scanned PDFs, and clipboard screenshots (`Ctrl+V`).
  - **QR Code Studio**: Generate PNG, SVG, or A4 sticker sheets for links, WhatsApp, Wi-Fi, and text.
  - **PDF & Image Compressor**: Adaptive target-size compression (`500 KB`, `1 MB`, `2 MB`, `5 MB`, or custom) with ZIP export.

## Project Structure

- `public/` — Static PWA manifest, service worker, favicon, and app icons
- `src/`
  - `components/` — Reusable UI components (`RibbonButton`, `ToolEmptyState`, `PdfViewerModal`, `FeedbackBanner`, `DocumentEditorModal`, `CardCropModal`, `ToolIcons`, `ToolHeader`)
  - `config/` — App configuration and tool registry (`appConfig.js`, `toolsRegistry.js`)
  - `tools/` — Standalone browser tool modules
  - `utils/` — Pure client-side PDF, image, OCR, and ZIP engines

## Getting Started

```powershell
npm install
npm run dev
```

Build for production:

```powershell
npm run lint
npm run build
```
