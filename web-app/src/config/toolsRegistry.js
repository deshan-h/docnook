import {
  BulkCompressorIcon,
  IdCardSheetIcon,
  ImagesToPdfIcon,
  PdfToImageIcon,
} from '../components/ToolIcons';

export const TOOL_CATEGORIES = [
  { id: 'all', label: 'All Tools' },
  { id: 'pdf', label: 'PDF' },
  { id: 'image', label: 'Optimize' },
  { id: 'print', label: 'Print & Layout' },
];

export const TOOLS_REGISTRY = [
  {
    id: 'duplex-studio',
    name: 'Images to PDF',
    description:
      'Drag & drop JPG, PNG, or WebP images, auto-arrange by printed page numbers, zoom to inspect, and download your PDF.',
    category: 'pdf',
    categoryLabel: 'PDF Utilities',
    ready: true,
    icon: ImagesToPdfIcon,
  },
  {
    id: 'pdf-to-image',
    name: 'PDF to JPG / PNG',
    description:
      'Convert multi-page PDF documents into crisp, high-resolution JPG or PNG images right inside your browser.',
    category: 'pdf',
    categoryLabel: 'PDF Utilities',
    ready: true,
    icon: PdfToImageIcon,
  },
  {
    id: 'bulk-image-compressor',
    name: 'Bulk PDF & Image Compressor',
    description:
      'Compress PDFs and JPG/PNG/WebP scans in bulk to fit under upload limits (500 KB, 1 MB, 2 MB, 5 MB) with instant ZIP download.',
    category: 'image',
    categoryLabel: 'Image & Optimize',
    ready: true,
    icon: BulkCompressorIcon,
  },
  {
    id: 'id-card-sheet',
    name: 'ID / NIC Card Sheet',
    description:
      'Crop, straighten, enhance & arrange ID/NIC photos onto calibrated A4 sheets with cut guides.',
    category: 'print',
    categoryLabel: 'Print & Layout',
    ready: true,
    icon: IdCardSheetIcon,
  },
];
