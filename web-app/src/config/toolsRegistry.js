import {
  BarChart3,
  CreditCard,
  FileImage,
  Layers,
  Minimize2,
} from 'lucide-react';

export const TOOL_CATEGORIES = [
  { id: 'all', label: 'All Tools' },
  { id: 'print', label: 'Print & Layout' },
  { id: 'pdf', label: 'PDF Utilities' },
  { id: 'image', label: 'Image & Scan' },
];

export const TOOLS_REGISTRY = [
  {
    id: 'duplex-studio',
    name: 'Duplex Image Studio',
    description:
      'Align front and back images onto A4 sheets with N-up layouts, crop marks, reverse stack ordering, in-app PDF viewer, and direct Desktop App printing.',
    category: 'print',
    categoryLabel: 'Print & Layout',
    ready: true,
    icon: Layers,
    accentClass: 'bg-indigo-50 text-indigo-600 ring-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-400 dark:ring-indigo-900',
  },
  {
    id: 'print-tracker',
    name: 'Print Activity & Counter',
    description:
      'Track every PDF and photo printed through the ShopToolsHub Desktop App or Web App — daily page counts, printer usage, and CSV export.',
    category: 'print',
    categoryLabel: 'Print & Layout',
    ready: true,
    icon: BarChart3,
    accentClass: 'bg-emerald-50 text-emerald-600 ring-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-400 dark:ring-emerald-900',
  },
  {
    id: 'pdf-to-image',
    name: 'PDF to JPG / PNG',
    description:
      'Convert multi-page PDF documents into crisp, high-resolution JPG or PNG images right inside your browser.',
    category: 'pdf',
    categoryLabel: 'PDF Utilities',
    ready: true,
    icon: FileImage,
    accentClass: 'bg-sky-50 text-sky-600 ring-sky-100 dark:bg-sky-950/60 dark:text-sky-400 dark:ring-sky-900',
  },
  {
    id: 'id-card-sheet',
    name: 'ID / NIC Card Sheet',
    description:
      'Crop, straighten, enhance & arrange ID/NIC scans onto calibrated A4 sheets with cut guides.',
    category: 'print',
    categoryLabel: 'Print & Layout',
    ready: true,
    icon: CreditCard,
    accentClass: 'bg-violet-50 text-violet-600 ring-violet-100 dark:bg-violet-950/60 dark:text-violet-400 dark:ring-violet-900',
  },
  {
    id: 'bulk-image-compressor',
    name: 'Bulk PDF & Image Compressor',
    description:
      'Compress PDFs and JPG/PNG/WebP scans in bulk to fit under upload limits (500 KB, 1 MB, 2 MB, 5 MB) with instant ZIP download.',
    category: 'image',
    categoryLabel: 'Image & Scan',
    ready: true,
    icon: Minimize2,
    accentClass: 'bg-amber-50 text-amber-600 ring-amber-100 dark:bg-amber-950/60 dark:text-amber-400 dark:ring-amber-900',
  },
];
