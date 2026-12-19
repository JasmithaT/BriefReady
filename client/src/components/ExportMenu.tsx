import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, Download, FileDown, Printer, X } from "lucide-react";
import {
  buildExportMarkdown,
  buildPrintableHtml,
  type ExportBundleOptions,
  formatExportFilename,
  formatPrintableHtmlFilename,
} from "../utils/exportBundle.ts";

interface ExportMenuProps {
  disabled?: boolean;
  getExportOptions: () => ExportBundleOptions | null;
}

const PRINT_BLOCKED_MESSAGE =
  "Printing is blocked here. Open the app in its own tab and try again.";

export const ExportMenu: React.FC<ExportMenuProps> = ({
  disabled = false,
  getExportOptions,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showHtmlFallback, setShowHtmlFallback] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const printFrameRef = useRef<HTMLIFrameElement | null>(null);
  const cleanupTimerRef = useRef<number | null>(null);
  const loadTimerRef = useRef<number | null>(null);
  const blockDetectTimerRef = useRef<number | null>(null);
  const isPrintingRef = useRef(false);
  const lastPrintableRef = useRef<{ html: string; date?: Date } | null>(null);

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      if (cleanupTimerRef.current !== null) {
        window.clearTimeout(cleanupTimerRef.current);
      }
      if (loadTimerRef.current !== null) {
        window.clearTimeout(loadTimerRef.current);
      }
      if (blockDetectTimerRef.current !== null) {
        window.clearTimeout(blockDetectTimerRef.current);
      }
      if (printFrameRef.current?.parentNode) {
        printFrameRef.current.parentNode.removeChild(printFrameRef.current);
      }
    };
  }, []);

  const handleDownloadMarkdown = () => {
    if (disabled || isExporting) return;
    const exportOptions = getExportOptions();
    if (!exportOptions) return;

    setMenuOpen(false);
    setErrorMessage(null);
    setStatusMessage(null);
    setIsExporting(true);

    let objectUrl: string | null = null;
    try {
      const markdown = buildExportMarkdown(exportOptions);
      const filename = formatExportFilename(exportOptions.exportDate);
      const blob = new Blob([markdown], {
        type: "text/markdown;charset=utf-8",
      });
      objectUrl = URL.createObjectURL(blob);

      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filename;
      anchor.rel = "noopener";
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);

      setStatusMessage(`Downloaded ${filename}`);
      window.setTimeout(() => setStatusMessage(null), 2500);
    } catch {
      setErrorMessage(
        "Unable to download Markdown file. Try copying the brief instead."
      );
    } finally {
      if (objectUrl) {
        const urlToRevoke = objectUrl;
        window.setTimeout(() => URL.revokeObjectURL(urlToRevoke), 1000);
      }
      setIsExporting(false);
    }
  };

  const handleDownloadPrintableHtml = () => {
    setErrorMessage(null);
    setShowHtmlFallback(false);
    setStatusMessage(null);

    let objectUrl: string | null = null;
    try {
      const saved = lastPrintableRef.current;
      const exportOptions = saved ? null : getExportOptions();
      const html = saved?.html ?? (exportOptions ? buildPrintableHtml(exportOptions) : null);
      if (!html) return;

      const filename = formatPrintableHtmlFilename(
        saved?.date ?? exportOptions?.exportDate
      );
      const blob = new Blob([html], {
        type: "text/html;charset=utf-8",
      });
      objectUrl = URL.createObjectURL(blob);

      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filename;
      anchor.rel = "noopener";
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);

      setStatusMessage(`Downloaded ${filename}`);
      window.setTimeout(() => setStatusMessage(null), 2500);
    } catch {
      setErrorMessage(
        "Unable to download printable HTML file. Try downloading Markdown instead."
      );
    } finally {
      if (objectUrl) {
        const urlToRevoke = objectUrl;
        window.setTimeout(() => URL.revokeObjectURL(urlToRevoke), 1000);
      }
    }
  };

  const handleSaveAsPdf = () => {
    if (disabled || isExporting || isPrintingRef.current) return;
    const exportOptions = getExportOptions();
    if (!exportOptions) return;

    isPrintingRef.current = true;
    setMenuOpen(false);
    setErrorMessage(null);
    setShowHtmlFallback(false);
    setStatusMessage(null);
    setIsExporting(true);

    const clearTimers = () => {
      if (cleanupTimerRef.current !== null) {
        window.clearTimeout(cleanupTimerRef.current);
        cleanupTimerRef.current = null;
      }
      if (loadTimerRef.current !== null) {
        window.clearTimeout(loadTimerRef.current);
        loadTimerRef.current = null;
      }
      if (blockDetectTimerRef.current !== null) {
        window.clearTimeout(blockDetectTimerRef.current);
        blockDetectTimerRef.current = null;
      }
    };

    try {
      const html = buildPrintableHtml(exportOptions);
      lastPrintableRef.current = { html, date: exportOptions.exportDate };

      clearTimers();
      if (printFrameRef.current?.parentNode) {
        printFrameRef.current.parentNode.removeChild(printFrameRef.current);
        printFrameRef.current = null;
      }

      const iframe = document.createElement("iframe");
      iframe.setAttribute("aria-hidden", "true");
      iframe.title = "BriefReady print document";
      // Keep real A4 dimensions off-screen (not w-0 h-0 / opacity-0) so browsers compute print layout
      iframe.className =
        "fixed -left-[9999px] top-0 w-[210mm] h-[297mm] border-0 pointer-events-none";
      printFrameRef.current = iframe;

      let cleanedUp = false;
      const cleanupIframe = () => {
        if (cleanedUp) return;
        cleanedUp = true;
        if (cleanupTimerRef.current !== null) {
          window.clearTimeout(cleanupTimerRef.current);
          cleanupTimerRef.current = null;
        }
        if (blockDetectTimerRef.current !== null) {
          window.clearTimeout(blockDetectTimerRef.current);
          blockDetectTimerRef.current = null;
        }
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
        if (printFrameRef.current === iframe) {
          printFrameRef.current = null;
        }
      };

      const showBlockedMessage = () => {
        setErrorMessage(PRINT_BLOCKED_MESSAGE);
        setShowHtmlFallback(true);
      };

      let printed = false;
      const triggerPrint = () => {
        if (printed) return;
        printed = true;
        if (loadTimerRef.current !== null) {
          window.clearTimeout(loadTimerRef.current);
          loadTimerRef.current = null;
        }

        let beforeOrAfterPrintFired = false;
        try {
          const frameWindow = iframe.contentWindow;
          if (!frameWindow || typeof frameWindow.print !== "function") {
            throw new Error("Print unavailable");
          }

          frameWindow.addEventListener(
            "beforeprint",
            () => {
              beforeOrAfterPrintFired = true;
            },
            { once: true }
          );
          frameWindow.addEventListener(
            "afterprint",
            () => {
              beforeOrAfterPrintFired = true;
              cleanupIframe();
            },
            { once: true }
          );

          // 60-second fallback removal if afterprint does not fire
          cleanupTimerRef.current = window.setTimeout(cleanupIframe, 60_000);

          frameWindow.focus();
          frameWindow.print();

          // In sandboxed iframes without allow-modals, print() returns silently without throwing
          let isSandboxedContext = false;
          try {
            isSandboxedContext = window.self !== window.top;
          } catch {
            isSandboxedContext = true;
          }
          if (isSandboxedContext && !beforeOrAfterPrintFired) {
            blockDetectTimerRef.current = window.setTimeout(() => {
              if (!beforeOrAfterPrintFired) {
                showBlockedMessage();
              }
            }, 400);
          }
        } catch {
          showBlockedMessage();
          cleanupIframe();
        } finally {
          isPrintingRef.current = false;
          setIsExporting(false);
        }
      };

      iframe.addEventListener("load", triggerPrint, { once: true });

      if (typeof iframe.srcdoc === "string") {
        iframe.srcdoc = html;
        document.body.appendChild(iframe);
      } else {
        document.body.appendChild(iframe);
        const frameDoc = (iframe as HTMLIFrameElement).contentDocument;
        if (!frameDoc) {
          throw new Error("Print document unavailable");
        }
        frameDoc.open();
        frameDoc.write(html);
        frameDoc.close();
      }

      // Fallback if load event does not fire promptly for srcdoc/document.write
      loadTimerRef.current = window.setTimeout(() => {
        if (!printed) {
          triggerPrint();
        }
      }, 300);
    } catch {
      clearTimers();
      setErrorMessage(PRINT_BLOCKED_MESSAGE);
      setShowHtmlFallback(true);
      if (printFrameRef.current?.parentNode) {
        printFrameRef.current.parentNode.removeChild(printFrameRef.current);
        printFrameRef.current = null;
      }
      isPrintingRef.current = false;
      setIsExporting(false);
    }
  };

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        disabled={disabled || isExporting}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((prev) => !prev)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Export</span>
        <ChevronDown className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
      </button>

      {menuOpen && !disabled && (
        <div
          role="menu"
          aria-label="Export options"
          className="absolute right-0 mt-1.5 w-52 rounded-lg border border-slate-200 bg-white py-1 shadow-lg z-30"
        >
          <button
            type="button"
            role="menuitem"
            onClick={handleDownloadMarkdown}
            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors"
          >
            <FileDown className="h-3.5 w-3.5 text-slate-600 shrink-0" aria-hidden="true" />
            <span>Download Markdown</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={handleSaveAsPdf}
            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors"
          >
            <Printer className="h-3.5 w-3.5 text-slate-600 shrink-0" aria-hidden="true" />
            <span>Save as PDF</span>
          </button>
        </div>
      )}

      {(statusMessage || errorMessage) && (
        <div
          aria-live="polite"
          role={errorMessage ? "alert" : "status"}
          className={`absolute right-0 mt-2 w-80 rounded-lg border px-3 py-2.5 text-xs font-medium shadow-md z-30 ${
            errorMessage
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <span>{errorMessage ?? statusMessage}</span>
            {errorMessage && (
              <button
                type="button"
                aria-label="Dismiss message"
                onClick={() => {
                  setErrorMessage(null);
                  setShowHtmlFallback(false);
                }}
                className="text-red-600 hover:text-red-900 shrink-0"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          {errorMessage && showHtmlFallback && (
            <button
              type="button"
              onClick={handleDownloadPrintableHtml}
              className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-900 hover:bg-red-100/70 transition-colors"
            >
              <FileDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Download printable HTML</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
