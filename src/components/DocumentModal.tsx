// Official documentation for the technologies used in this file:
// - React: https://react.dev/
// - TypeScript: https://www.typescriptlang.org/docs/
// - Tailwind CSS: https://tailwindcss.com/docs
// - Lucide React Icons: https://lucide.dev/guide/packages/lucide-react

import React from 'react';
import { X, ExternalLink, Download, Image as ImageIcon } from 'lucide-react';

interface DocumentModalProps {
  url: string | null;
  title: string;
  onClose: () => void;
}

/**
 * Lightbox modal used for viewing grocery photos (e.g. Forest Whole Foods or
 * Waitrose delivery images). PDF and HTML reports open directly in a new browser tab.
 */
export const DocumentModal: React.FC<DocumentModalProps> = ({
  url,
  title,
  onClose,
}) => {
  if (!url) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl h-[85vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Modal Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0 pr-4">
            <ImageIcon className="w-5 h-5 text-blue-400 shrink-0" />
            <h3 className="font-bold text-base truncate text-slate-100">{title}</h3>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 shadow-sm"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open in New Tab</span>
            </a>
            <a
              href={url}
              download
              className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </a>
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors ml-2"
              title="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 bg-slate-100 overflow-auto p-4 flex flex-col items-center justify-center">
          <div className="max-h-full max-w-full flex items-center justify-center">
            <img
              src={url}
              alt={title}
              className="max-h-[72vh] max-w-full object-contain rounded-lg shadow-md border border-slate-200 bg-white"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
