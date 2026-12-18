import {
  BulkCompressorIcon,
  BulkCropIcon,
  IdCardSheetIcon,
  ImagesToPdfIcon,
  OcrToolIcon,
  PassportPhotoIcon,
  PdfOrganizerIcon,
  PdfSignStampIcon,
  PdfToImageIcon,
  PdfWatermarkIcon,
  QrStudioIcon,
  RepeatGridIcon,
} from '../components/ToolIcons';

export const TOOL_CATEGORIES = [
  { id: 'all', label: 'All Tools' },
  { id: 'pdf', label: 'PDF' },
  { id: 'print', label: 'Print & Layout' },
  { id: 'image', label: 'OCR & Optimize' },
];

export const TOOLS_REGISTRY = [
  // 1. Core PDF & Document Workflow
  {
    id: 'duplex-studio',
    name: 'Images to PDF',
    description:
      'Drag & drop JPG, PNG, or WebP images, auto-arrange by printed page numbers, zoom to inspect, and download your PDF.',
    category: 'pdf',
    group: 'PDF & Documents',
    categoryLabel: 'Create PDF',
    ready: true,
    icon: ImagesToPdfIcon,
  },
  {
    id: 'pdf-to-image',
    name: 'PDF to JPG / PNG',
    description:
      'Convert multi-page PDF documents into crisp, high-resolution JPG or PNG images right inside your browser.',
    category: 'pdf',
    group: 'PDF & Documents',
    categoryLabel: 'Export Images',
    ready: true,
    icon: PdfToImageIcon,
  },
  {
    id: 'pdf-organizer',
    name: 'Merge & Organize PDF',
    description:
      'Merge multiple PDFs, drag & drop to reorder, rotate or remove pages, and extract selected pages.',
    category: 'pdf',
    group: 'PDF & Documents',
    categoryLabel: 'Merge & Split',
    ready: true,
    icon: PdfOrganizerIcon,
  },
  {
    id: 'pdf-sign-stamp',
    name: 'PDF Sign & Stamp',
    description:
      'Draw signatures or upload rubber seal photos (auto transparent BG) and place them on PDFs.',
    category: 'pdf',
    group: 'PDF & Documents',
    categoryLabel: 'Forms & Sign',
    ready: true,
    icon: PdfSignStampIcon,
  },
  {
    id: 'pdf-watermark-pages',
    name: 'Watermark & Page #s',
    description:
      'Add diagonal watermarks, headers/footers, and automatic page numbers to any PDF.',
    category: 'pdf',
    group: 'PDF & Documents',
    categoryLabel: 'Stamp & Number',
    ready: true,
    icon: PdfWatermarkIcon,
  },

  // 2. Print, ID & Photo Sheet Layouts
  {
    id: 'id-card-sheet',
    name: 'ID / NIC Card Sheet',
    description:
      'Crop, straighten, enhance & arrange ID/NIC photos onto calibrated A4 sheets without border clutter.',
    category: 'print',
    group: 'Print & Photo',
    categoryLabel: 'NIC / ID Print',
    ready: true,
    icon: IdCardSheetIcon,
  },
  {
    id: 'passport-photo',
    name: 'Passport Photo Sheet',
    description:
      'Frame SL Passport (35×45mm), Driving License, or 2×2" photos onto 4×6 or A4 sheets & 300 DPI JPG.',
    category: 'print',
    group: 'Print & Photo',
    categoryLabel: 'Studio & Visa',
    ready: true,
    icon: PassportPhotoIcon,
  },
  {
    id: 'repeat-grid-sheet',
    name: 'Multi-Copy A4 Grid',
    description:
      'Tile one card, sticker, flashcard, ticket, or flyer in a 2×2 to 8×10 print sheet with cut marks.',
    category: 'print',
    group: 'Print & Photo',
    categoryLabel: 'Cards & Flyers',
    ready: true,
    icon: RepeatGridIcon,
  },

  // 3. Scan, QR & Portal Upload Optimization
  {
    id: 'image-to-text',
    name: 'Image to Text (OCR)',
    description:
      'Extract editable Sinhala and English text from book pages, notes, and screenshots in your browser.',
    category: 'image',
    group: 'Utilities & Optimize',
    categoryLabel: 'Sinhala & Eng',
    ready: true,
    icon: OcrToolIcon,
  },
  {
    id: 'qr-studio',
    name: 'QR Code Studio',
    description:
      'Generate PNG, SVG, or A4 sticker sheets for links, WhatsApp chats, Wi-Fi networks, and text.',
    category: 'print',
    group: 'Utilities & Optimize',
    categoryLabel: 'Links & Stickers',
    ready: true,
    icon: QrStudioIcon,
  },
  {
    id: 'bulk-image-crop',
    name: 'Bulk Image Auto-Crop',
    description:
      'Auto-trim blank paper margins and remove unwanted camera/desk backgrounds from multiple images at once with ZIP download.',
    category: 'image',
    group: 'Utilities & Optimize',
    categoryLabel: 'Auto Trim & Cut',
    ready: true,
    icon: BulkCropIcon,
  },
  {
    id: 'bulk-image-compressor',
    name: 'PDF & Image Compressor',
    description:
      'Compress PDFs and JPG/PNG/WebP scans in bulk to fit under upload limits (500 KB, 1 MB, 2 MB, 5 MB) with instant ZIP download.',
    category: 'image',
    group: 'Utilities & Optimize',
    categoryLabel: 'Reduce File Size',
    ready: true,
    icon: BulkCompressorIcon,
  },
];
