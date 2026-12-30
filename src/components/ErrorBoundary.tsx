import React from 'react';
import { BRAND_LOGO_URL } from '../types/news';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let readable = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string; path?: string };
      if (parsed && parsed.error) {
        readable = `Database access error (${parsed.operationType || 'read'} on ${parsed.path || 'record'}): ${parsed.error}`;
      }
    } catch {
      // Standard error string
    }
    return { hasError: true, message: readable };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAF9F7] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-stone-200 p-8 text-center">
            <img
              src={BRAND_LOGO_URL}
              alt="BHARAT STATE"
              className="w-16 h-16 rounded-full mx-auto mb-4 object-cover"
            />
            <h1 className="text-2xl font-bold text-[#141211] mb-2">
              कुछ तकनीकी समस्या आई है
            </h1>
            <p className="text-sm text-stone-600 mb-6 break-words">
              {this.state.message}
            </p>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-5 py-2.5 bg-[#C41219] text-white text-sm font-semibold hover:bg-[#9B0E14] transition-colors cursor-pointer"
              >
                पृष्ठ पुनः लोड करें
              </button>
              <a
                href="/"
                className="px-5 py-2.5 border border-stone-300 text-stone-800 text-sm font-semibold hover:bg-stone-50 transition-colors"
              >
                होमपेज पर जाएँ
              </a>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
