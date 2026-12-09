import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ChevronLeft,
  ChevronUp,
  ChevronDown,
  ChevronRight,
  FileText,
  Maximize2,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ScannerResultRow, StagedDocument } from '../../types/scanner';
import { formatFileSize } from '../../services/scannerApi';
import { formatCurrencyOrBlank, maskSensitiveValue } from '../../services/scannerExport';

interface DocumentViewerProps {
  documents: StagedDocument[];
  selectedDocumentId: string | null;
  onSelectDocument: (docId: string) => void;
  linkedResult?: ScannerResultRow | null;
  maskSensitive?: boolean;
  expanded: boolean;
  onSetExpanded: (open: boolean) => void;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.2;

/**
 * Proportional document viewer for both the embedded Scanner preview and
 * the centered full-page modal. Guarantees all 4 corners and edges remain
 * unclipped, supports drag-panning/scrolling when zoomed, provides Fit to Page
 * + rotation + page navigation in an external bottom-right toolbar, and closes
 * on outside click or Escape with no close X button.
 */
export function DocumentViewer({
  documents,
  selectedDocumentId,
  onSelectDocument,
  linkedResult,
  maskSensitive = true,
  expanded,
  onSetExpanded,
}: DocumentViewerProps) {
  const activeIndex = documents.findIndex((d) => d.id === selectedDocumentId);
  const doc = activeIndex >= 0 ? documents[activeIndex] : documents[0] ?? null;
  const resolvedIndex = doc ? documents.findIndex((d) => d.id === doc.id) : -1;

  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [pageNum, setPageNum] = useState(1);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [previewBox, setPreviewBox] = useState({ width: 420, height: 320 });
  const [viewportBox, setViewportBox] = useState({ width: 920, height: 640 });
  const [isPanning, setIsPanning] = useState(false);

  const previewStageRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const panStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  }>({ active: false, startX: 0, startY: 0, scrollLeft: 0, scrollTop: 0 });

  const scrollTimer = useRef<number | null>(null);
  const stopScroll = () => { if (scrollTimer.current !== null) window.clearInterval(scrollTimer.current); scrollTimer.current = null; };
  const startScroll = (direction: number) => { stopScroll(); const step = () => viewportRef.current?.scrollBy(0, direction * 18); step(); scrollTimer.current = window.setInterval(step, 30); };
  useEffect(() => { window.addEventListener('blur', stopScroll); return () => { stopScroll(); window.removeEventListener('blur', stopScroll); }; }, [expanded]);
  const isImage = Boolean(doc?.objectUrl && doc.mimeType.startsWith('image/'));
  const isPdf = Boolean(
    doc?.objectUrl &&
      (doc.mimeType === 'application/pdf' || doc.name.toLowerCase().endsWith('.pdf'))
  );
  const totalPages = Math.max(1, doc?.pageCount ?? 1);

  // Measure embedded preview stage so all 4 corners stay strictly inside bounds
  useEffect(() => {
    const el = previewStageRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setPreviewBox({ width: rect.width, height: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Measure expanded modal viewport whenever open
  useEffect(() => {
    if (!expanded) return;
    const el = viewportRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportBox({ width: rect.width, height: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [expanded, doc?.id]);

  // Reset per-document viewer state when switching documents
  useEffect(() => {
    setZoom(1);
    setRotation(0);
    setPageNum(Math.min(totalPages, Math.max(1, linkedResult?.sourcePageNumber ?? 1)));
    setLoadError(null);
    setNaturalSize(null);

    if (!doc || !doc.objectUrl) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const safetyTimer = window.setTimeout(() => {
      if (!cancelled) setLoading(false);
    }, 900);

    return () => {
      cancelled = true;
      window.clearTimeout(safetyTimer);
    };
  }, [doc?.id, doc?.objectUrl, retryToken, linkedResult?.sourcePageNumber, totalPages]);

  const goPrevDoc = useCallback(() => {
    if (documents.length <= 1 || resolvedIndex < 0) return;
    const nextIdx = (resolvedIndex - 1 + documents.length) % documents.length;
    onSelectDocument(documents[nextIdx].id);
  }, [documents, resolvedIndex, onSelectDocument]);

  const goNextDoc = useCallback(() => {
    if (documents.length <= 1 || resolvedIndex < 0) return;
    const nextIdx = (resolvedIndex + 1) % documents.length;
    onSelectDocument(documents[nextIdx].id);
  }, [documents, resolvedIndex, onSelectDocument]);

  const fitToPage = useCallback(() => {
    setZoom(1);
    if (viewportRef.current) {
      viewportRef.current.scrollTo({ left: 0, top: 0, behavior: 'smooth' });
    }
  }, []);

  const zoomIn = useCallback(() => {
    setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))));
  }, []);

  const zoomOut = useCallback(() => {
    setZoom((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))));
  }, []);

  const rotateCw = useCallback(() => {
    setRotation((r) => (r + 90) % 360);
  }, []);

  // Keyboard navigation & Esc close inside expanded modal
  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onSetExpanded(false);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        zoomIn();
      } else if (e.key === '-') {
        e.preventDefault();
        zoomOut();
      } else if (e.key === '0') {
        e.preventDefault();
        fitToPage();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        rotateCw();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (totalPages > 1 && pageNum > 1) {
          setPageNum((p) => Math.max(1, p - 1));
        } else {
          goPrevDoc();
        }
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (totalPages > 1 && pageNum < totalPages) {
          setPageNum((p) => Math.min(totalPages, p + 1));
        } else {
          goNextDoc();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded, fitToPage, goNextDoc, goPrevDoc, onSetExpanded, pageNum, rotateCw, totalPages, zoomIn, zoomOut]);

  // Global mouse move/up for smooth scroll drag-panning when zoomed
  useEffect(() => {
    if (!expanded) return;
    const onMouseMove = (e: MouseEvent) => {
      const state = panStateRef.current;
      const vp = viewportRef.current;
      if (!state.active || !vp) return;
      const dx = e.clientX - state.startX;
      const dy = e.clientY - state.startY;
      vp.scrollLeft = state.scrollLeft - dx;
      vp.scrollTop = state.scrollTop - dy;
    };
    const onMouseUp = () => {
      if (!panStateRef.current.active) return;
      panStateRef.current.active = false;
      setIsPanning(false);
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [expanded]);

  const baseSize = naturalSize ?? { w: 850, h: 1100 };
  const isRotatedQuarter = rotation % 180 !== 0;

  // Compute embedded proportional 8.5x11 preview size fitting all 4 corners inside previewStageRef
  const previewAvailW = Math.max(140, previewBox.width - 18);
  const previewAvailH = Math.max(140, previewBox.height - 18);
  const previewFitScale = Math.min(previewAvailW / baseSize.w, previewAvailH / baseSize.h);
  const previewW = Math.round(baseSize.w * previewFitScale);
  const previewH = Math.round(baseSize.h * previewFitScale);

  // Compute expanded proportional size accounting for rotation so all 4 corners fit cleanly
  const modalAvailW = Math.max(200, viewportBox.width - 48);
  const modalAvailH = Math.max(200, viewportBox.height - 48);
  const effNatW = isRotatedQuarter ? baseSize.h : baseSize.w;
  const effNatH = isRotatedQuarter ? baseSize.w : baseSize.h;
  const modalFitScale = Math.min(modalAvailW / effNatW, modalAvailH / effNatH);
  const frameW = Math.max(140, Math.round(effNatW * modalFitScale * zoom));
  const frameH = Math.max(140, Math.round(effNatH * modalFitScale * zoom));
  const unrotW = isRotatedQuarter ? frameH : frameW;
  const unrotH = isRotatedQuarter ? frameW : frameH;

  const isPannable = expanded && (frameW > modalAvailW + 2 || frameH > modalAvailH + 2 || zoom > 1);

  const renderSummarySheet = (inModal: boolean) => {
    if (!doc) return null;
    const latestStmt = linkedResult?.statements?.[0];
    const summaryRows: Array<[string, string, boolean?]> = linkedResult
      ? ([
          ['Applicant', linkedResult.ownerName],
          ['Approval', formatCurrencyOrBlank(linkedResult.approvalAmount)],
          ['App Revenue', formatCurrencyOrBlank(linkedResult.appRevenue)],
          [
            latestStmt?.month ? `${latestStmt.month} deposits` : '',
            latestStmt ? formatCurrencyOrBlank(latestStmt.deposits) : '',
          ],
          ...(inModal
            ? ([
                [
                  'EIN',
                  linkedResult.ein
                    ? maskSensitive
                      ? maskSensitiveValue(linkedResult.ein, 'ein')
                      : linkedResult.ein
                    : '',
                ],
                [
                  'Bank Account',
                  linkedResult.bankAccount
                    ? maskSensitive
                      ? maskSensitiveValue(linkedResult.bankAccount, 'account')
                      : linkedResult.bankAccount
                    : '',
                ],
                [
                  'Daily Cashflow',
                  formatCurrencyOrBlank(linkedResult.dailyCashflow),
                  (linkedResult.dailyCashflow ?? 0) < 0,
                ],
              ] as Array<[string, string, boolean?]>)
            : []),
        ] as Array<[string, string, boolean?]>).filter(([label, value]) => label && value)
      : [];

    return (
      <article className="paper h-full w-full overflow-auto" data-modal={inModal}>
        <div className="paper-caption">Extracted summary, original unavailable</div>
        <div className="paper-title-row">
          <h3 className="paper-title" title={doc.name}>
            {linkedResult?.company || doc.extractedCompany || doc.name}
          </h3>
          <span className="num paper-size">
            {doc.pageCount ? `${doc.pageCount} pages` : formatFileSize(doc.sizeBytes)}
          </span>
        </div>
        <div className="paper-file" title={doc.name}>
          {doc.name}
        </div>
        {linkedResult ? (
          <dl className="paper-rows">
            {summaryRows.map(([label, value, negative]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd className="num" data-negative={negative || undefined}>
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        ) : doc.error || doc.detailsNote ? (
          <p className="paper-note">{doc.error || doc.detailsNote}</p>
        ) : null}
        {inModal && linkedResult && linkedResult.extractionIssues.length > 0 && (
          <p className="paper-issues">{linkedResult.extractionIssues.join(', ')}</p>
        )}
      </article>
    );
  };

  const renderEmbeddedContent = () => {
    if (!doc) {
      return (
        <div className="doc-empty">
          <span className="doc-empty-page" aria-hidden="true">
            <FileText />
          </span>
          <span className="text-[var(--ink-1)]">No document selected</span>
          <span>Staged and scanned documents appear here.</span>
        </div>
      );
    }
    if (loadError) {
      return (
        <div className="doc-empty">
          <AlertCircle className="h-6 w-6 text-[var(--crimson-600)]" />
          <span className="text-[var(--ink-1)]">{loadError}</span>
          <button
            type="button"
            className="link"
            onClick={(e) => {
              e.stopPropagation();
              setLoadError(null);
              setRetryToken((n) => n + 1);
            }}
          >
            Try again
          </button>
        </div>
      );
    }
    if (isImage && doc.objectUrl) {
      return (
        <div className="doc-preview-frame">
          <img
            src={doc.objectUrl}
            alt={doc.name}
            draggable={false}
            onLoad={(e) => {
              setLoading(false);
              const img = e.currentTarget;
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
              }
            }}
            onError={() => {
              setLoading(false);
              setLoadError('This image could not be previewed.');
            }}
            className="doc-preview-img"
            style={{ width: `${previewW}px`, height: `${previewH}px` }}
          />
        </div>
      );
    }
    if (isPdf && doc.objectUrl) {
      return (
        <div className="doc-preview-frame">
          <iframe
            key={`preview-${doc.id}-${pageNum}-${retryToken}`}
            src={`${doc.objectUrl}#page=${pageNum}&toolbar=0&navpanes=0&scrollbar=0&view=Fit`}
            title={doc.name}
            onLoad={() => setLoading(false)}
            className="doc-preview-pdf"
            style={{ width: `${previewW}px`, height: `${previewH}px` }}
          />
        </div>
      );
    }
    return (
      <div className="doc-preview-frame">
        <div
          className="doc-preview-sheet"
          style={{ width: `${previewW}px`, height: `${previewH}px` }}
        >
          {renderSummarySheet(false)}
        </div>
      </div>
    );
  };

  const renderModalContent = () => {
    if (!doc) return null;
    if (loadError) {
      return (
        <div className="doc-empty p-8">
          <AlertCircle className="h-6 w-6 text-[var(--crimson-600)]" />
          <span>{loadError}</span>
          <button
            type="button"
            className="link"
            onClick={() => {
              setLoadError(null);
              setRetryToken((n) => n + 1);
            }}
          >
            Try again
          </button>
        </div>
      );
    }
    if (isImage && doc.objectUrl) {
      return (
        <img
          src={doc.objectUrl}
          alt={doc.name}
          draggable={false}
          onLoad={(e) => {
            setLoading(false);
            const img = e.currentTarget;
            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
              setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
            }
          }}
          onError={() => {
            setLoading(false);
            setLoadError('This image could not be previewed.');
          }}
          className="doc-modal-img"
        />
      );
    }
    if (isPdf && doc.objectUrl) {
      return (
        <iframe
          key={`modal-${doc.id}-${pageNum}-${retryToken}`}
          src={`${doc.objectUrl}#page=${pageNum}&toolbar=0&navpanes=0&view=Fit`}
          title={doc.name}
          onLoad={() => setLoading(false)}
          className="doc-modal-pdf"
          style={isPannable ? { pointerEvents: isPanning ? 'none' : 'auto' } : undefined}
        />
      );
    }
    return renderSummarySheet(true);
  };

  const statusText = doc
    ? doc.ocrRecommended
      ? 'OCR recommended'
      : doc.status.replaceAll('_', ' ')
    : '';

  return (
    <>
      <div
        ref={previewStageRef}
        role="button"
        tabIndex={doc ? 0 : -1}
        aria-label={doc ? `Open full document view for ${doc.name}` : 'Document preview'}
        className="doc-preview-stage"
        data-clickable={Boolean(doc)}
        onClick={() => doc && onSetExpanded(true)}
        onKeyDown={(e) => {
          if (doc && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onSetExpanded(true);
          }
        }}
      >
        {renderEmbeddedContent()}
        {loading && (
          <div role="status" aria-label="Loading original document" className="doc-loading">
            <span className="spinner" />
          </div>
        )}
      </div>

      <footer className="doc-preview-footer">
        <div className="flex min-w-0 flex-1 items-baseline gap-2">
          <span className="doc-preview-title" title={doc?.name}>
            {doc?.name ?? 'Document preview'}
          </span>
          <span className="doc-preview-status">
            {doc ? (
              <span className={doc.ocrRecommended ? 'text-[var(--amber-600)]' : 'capitalize'}>
                {statusText}
              </span>
            ) : (
              `${documents.length} available`
            )}
          </span>
        </div>
        {documents.length > 1 && (
          <div className="pager">
            <button
              type="button"
              className="icon-btn icon-btn-sm"
              onClick={goPrevDoc}
              aria-label="Previous document"
              title="Previous document"
            >
              <ChevronLeft />
            </button>
            <span className="num pager-count">
              {resolvedIndex + 1} of {documents.length}
            </span>
            <button
              type="button"
              className="icon-btn icon-btn-sm"
              onClick={goNextDoc}
              aria-label="Next document"
              title="Next document"
            >
              <ChevronRight />
            </button>
          </div>
        )}
        {doc && (
          <button
            type="button"
            className="icon-btn icon-btn-sm"
            onClick={() => onSetExpanded(true)}
            aria-label="Open full document view"
            title="Open full document view"
          >
            <Maximize2 />
          </button>
        )}
      </footer>

      {expanded &&
        doc &&
        createPortal(
          <div
            className="doc-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={`Document viewer, ${doc.name}`}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) {
                onSetExpanded(false);
              }
            }}
          >
            <div className="doc-modal-shell">
              <div className="doc-lightbox-top">
                <div className="doc-lightbox-capsule min-w-0 max-w-[46vw]" onMouseDown={(e) => e.stopPropagation()}>
                  <span className="truncate font-medium">{doc.name}</span>
                  <span className="num shrink-0 text-[#CBD5E1]">
                    {documents.length > 1
                      ? `${resolvedIndex + 1} of ${documents.length}`
                      : `${pageNum} / ${totalPages}`}
                  </span>
                </div>

                <div className="doc-lightbox-capsule" onMouseDown={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="icon-btn on-dark"
                    onClick={zoomOut}
                    disabled={zoom <= MIN_ZOOM}
                    title="Zoom out (-)"
                    aria-label="Zoom out"
                  >
                    <ZoomOut />
                  </button>
                  <span className="num min-w-[44px] text-center">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    className="icon-btn on-dark"
                    onClick={zoomIn}
                    disabled={zoom >= MAX_ZOOM}
                    title="Zoom in (+)"
                    aria-label="Zoom in"
                  >
                    <ZoomIn />
                  </button>
                  <button
                    type="button"
                    className="doc-tool-btn"
                    onClick={fitToPage}
                    title="Fit to page (0)"
                    aria-label="Fit to page"
                  >
                    Fit to Page
                  </button>
                  <button
                    type="button"
                    className="icon-btn on-dark"
                    onClick={rotateCw}
                    title="Rotate 90° (R)"
                    aria-label="Rotate 90 degrees"
                  >
                    <RotateCw />
                  </button>
                  <button
                    type="button"
                    className="icon-btn on-dark"
                    onClick={() => onSetExpanded(false)}
                    title="Close viewer (Esc)"
                    aria-label="Close document viewer"
                  >
                    <X />
                  </button>
                </div>
              </div>

              <div
                ref={viewportRef}
                className="doc-viewport"
                data-pannable={isPannable}
                data-panning={isPanning}
                onMouseDown={(e) => {
                  // Clicking empty space anywhere outside the document frame closes immediately
                  if (
                    surfaceRef.current &&
                    !surfaceRef.current.contains(e.target as Node)
                  ) {
                    onSetExpanded(false);
                    return;
                  }
                  if (isPannable && viewportRef.current) {
                    e.preventDefault();
                    panStateRef.current = {
                      active: true,
                      startX: e.clientX,
                      startY: e.clientY,
                      scrollLeft: viewportRef.current.scrollLeft,
                      scrollTop: viewportRef.current.scrollTop,
                    };
                    setIsPanning(true);
                  }
                }}
              >
                <div className="doc-viewport-inner">
                  <div
                    ref={surfaceRef}
                    className="doc-surface-frame"
                    style={{
                      width: `${frameW}px`,
                      height: `${frameH}px`,
                    }}
                  >
                    <div
                      style={{
                        width: `${unrotW}px`,
                        height: `${unrotH}px`,
                        flexShrink: 0,
                        transform: `rotate(${rotation}deg)`,
                        transformOrigin: 'center center',
                        transition: isPanning ? 'none' : 'transform 140ms ease',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {renderModalContent()}
                    </div>
                  </div>
                </div>
                {loading && (
                  <div className="doc-loading on-dark">
                    <span className="spinner" />
                  </div>
                )}
              </div>

              <div className="doc-lightbox-bottom">
                <div className="doc-lightbox-capsule" onMouseDown={(e) => e.stopPropagation()}>
                  {[[-1, 'Scroll up', ChevronUp], [1, 'Scroll down', ChevronDown]].map(([direction, label, Icon]) => { const Arrow = Icon as typeof ChevronUp; return <button key={String(label)} type="button" className="icon-btn on-dark" aria-label={String(label)} onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); startScroll(Number(direction)); }} onPointerUp={stopScroll} onPointerCancel={stopScroll} onLostPointerCapture={stopScroll} onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) startScroll(Number(direction)); } }} onKeyUp={stopScroll}><Arrow /></button>; })}
                  {documents.length > 1 && (
                    <>
                      <button
                        type="button"
                        className="icon-btn on-dark"
                        onClick={goPrevDoc}
                        title="Previous document"
                        aria-label="Previous document"
                      >
                        <ChevronLeft />
                      </button>
                      <span className="num px-1">
                        Doc {resolvedIndex + 1}/{documents.length}
                      </span>
                      <button
                        type="button"
                        className="icon-btn on-dark"
                        onClick={goNextDoc}
                        title="Next document"
                        aria-label="Next document"
                      >
                        <ChevronRight />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="icon-btn on-dark"
                    onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                    disabled={pageNum <= 1}
                    title="Previous page"
                    aria-label="Previous page"
                  >
                    <ChevronLeft />
                  </button>
                  <span className="num px-1">
                    {pageNum} / {totalPages}
                  </span>
                  <button
                    type="button"
                    className="icon-btn on-dark"
                    onClick={() => setPageNum((p) => Math.min(totalPages, p + 1))}
                    disabled={pageNum >= totalPages}
                    title="Next page"
                    aria-label="Next page"
                  >
                    <ChevronRight />
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
