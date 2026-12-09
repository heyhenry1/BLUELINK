import React, { useEffect, useMemo } from 'react';
import { CrmProvider, DEFAULT_SETTINGS, useCrm } from './app/store';
import { SettingsAndSessionModals } from './components/SettingsAndSessionModals';
import { useWorkspacePanels } from './components/useWorkspacePanels';
import { CampaignWorkspacePage } from './features/campaign/CampaignWorkspacePage';
import { CommunicationsPanel } from './features/communications/CommunicationsPanel';
import { Topbar } from './features/dialer/Topbar';
import { EmailWorkspacePage } from './features/email/EmailWorkspacePage';
import { FloatingComposerDock } from './features/email/FloatingComposerDock';
import { CompanyProfilePanel } from './features/leads/CompanyProfilePanel';
import { FinancialsModal } from './features/leads/FinancialsModal';
import { LeadFormModal } from './features/leads/LeadFormModal';
import { LeadsPanel } from './features/leads/LeadsPanel';
import { ScannerWorkspacePage } from './features/scanner/ScannerWorkspacePage';
import { storageKey } from './services/storage';
import { Splitter } from './ui';
import type { AppPage } from './types/crm';

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(clean)) return true;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const lum = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return lum > 0.45;
}

const SHORTCUT_PAGES: AppPage[] = ['Leads', 'Email', 'Scanner', 'Campaign'];

function LeadsWorkspace() {
  const { containerRef, widths, startDrag, handleResizeKey, resetWidth } = useWorkspacePanels({
    storageKey: storageKey('leads-panels'),
    defaults: [380, 400],
    minimums: [280, 320],
    contentMinimum: 440,
    directions: [1, -1],
  });

  return (
    <main ref={containerRef} className="workspace-main" aria-label="Leads workspace">
      <section className="sheet" style={{ width: widths[0], flex: '0 0 auto' }} aria-label="Leads list">
        <LeadsPanel />
      </section>
      <Splitter
        label="Resize leads list panel"
        onMouseDown={(e) => startDrag(0, e)}
        onKeyDown={(e) => handleResizeKey(0, e)}
        onReset={() => resetWidth(0)}
      />
      <section className="sheet flex-1" aria-label="Lead profile">
        <CompanyProfilePanel />
      </section>
      <Splitter
        label="Resize communications panel"
        onMouseDown={(e) => startDrag(1, e)}
        onKeyDown={(e) => handleResizeKey(1, e)}
        onReset={() => resetWidth(1)}
      />
      <section className="sheet" style={{ width: widths[1], flex: '0 0 auto' }} aria-label="Communications">
        <CommunicationsPanel />
      </section>
    </main>
  );
}

function WorkspaceShell() {
  const { activePage, setActivePage, settings, updateSettings, toast, localSaveFailed } = useCrm();

  const topbarIsLight = useMemo(() => isLightHex(settings.topbarColor || DEFAULT_SETTINGS.topbarColor), [settings.topbarColor]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        if (e.key === '=' || e.key === '+') {
          e.preventDefault();
          updateSettings({ viewportScale: Math.min(150, (Number(settings.viewportScale) || 100) + 5) });
          return;
        }
        if (e.key === '-') {
          e.preventDefault();
          updateSettings({ viewportScale: Math.max(75, (Number(settings.viewportScale) || 100) - 5) });
          return;
        }
        if (e.key === '0') {
          e.preventDefault();
          updateSettings({ viewportScale: 100 });
          return;
        }
      }
      if (settings.navigationShortcuts && e.altKey && !e.ctrlKey && !e.metaKey) {
        const index = Number(e.key) - 1;
        if (index >= 0 && index < SHORTCUT_PAGES.length) {
          e.preventDefault();
          setActivePage(SHORTCUT_PAGES[index]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settings.navigationShortcuts, settings.viewportScale, setActivePage, updateSettings]);

  const cssVars = useMemo(
    () =>
      ({
        '--gutter': `${settings.panelGap ?? 8}px`,
        '--bg': settings.backgroundColor || DEFAULT_SETTINGS.backgroundColor,
        '--surface': settings.panelColor || DEFAULT_SETTINGS.panelColor,
        '--sheet': settings.panelColor || DEFAULT_SETTINGS.panelColor,
        '--line': settings.dividerColor || DEFAULT_SETTINGS.dividerColor,
        '--line-soft': settings.dividerColor || DEFAULT_SETTINGS.dividerColor,
        '--accent': settings.accentColor || DEFAULT_SETTINGS.accentColor,
        '--topbar-custom': settings.topbarColor || DEFAULT_SETTINGS.topbarColor,
        '--topbar-ink': topbarIsLight ? '#232933' : '#FFFFFF',
        '--topbar-muted': topbarIsLight ? '#5A6577' : '#B9C4D4',
        '--topbar-border': topbarIsLight ? (settings.dividerColor || '#E2E8F0') : 'rgba(255, 255, 255, 0.08)',
        '--topbar-well': topbarIsLight ? '#F8FAFC' : 'color-mix(in srgb, var(--topbar-custom, #172335) 86%, #000)',
        '--topbar-active-bg': topbarIsLight ? '#EFF6FF' : 'rgba(255, 255, 255, 0.12)',
        '--topbar-active-ink': topbarIsLight ? (settings.accentColor || '#2563EB') : '#FFFFFF',
        '--radius-sheet': `${settings.cornerRadius ?? 12}px`,
        '--radius-control': `${settings.buttonRadius ?? 8}px`,
        '--type-adjust': `${Math.max(-1.5, Number(settings.fontOffset) || 0)}px`,
        '--weight-adjust': `${Number(settings.fontWeightOffset) || 0}`,
        '--motion-factor': `${(Number(settings.animationSpeed) ?? 100) / 100}`,
        '--lead-row-custom': `${settings.leadRowHeight ?? 84}px`,
        '--comm-row-custom': `${settings.commRowHeight ?? 84}px`,
        '--email-row-custom': `${settings.emailRowHeight ?? 54}px`,
        '--campaign-row-custom': `${settings.campaignRowHeight ?? 42}px`,
        '--message-type-adjust': `${settings.messageTextOffset ?? 0}px`,
        '--message-spacing': `${settings.messageSpacing ?? 7}px`,
        zoom: `${settings.viewportScale ?? 100}%`,
      }) as React.CSSProperties,
    [settings, topbarIsLight]
  );

  useEffect(() => {
    const root = document.documentElement.style;
    for (const [k, v] of Object.entries(cssVars)) {
      if (k.startsWith('--') && typeof v === 'string') {
        root.setProperty(k, v);
      }
    }
  }, [cssVars]);

  return (
    <div
      className="workspace-root flex h-full w-full flex-col overflow-hidden"
      data-scale={settings.displayScale}
      data-text-size={settings.textSize}
      data-topbar-tone={topbarIsLight ? 'light' : 'dark'}
      style={cssVars}
    >
      <Topbar />

      {localSaveFailed && (
        <div className="inline-notice" role="status">
          <span>Browser storage limit reached. Recent edits may not persist after reload.</span>
        </div>
      )}

      {activePage === 'Leads' && <LeadsWorkspace />}
      {activePage === 'Email' && <EmailWorkspacePage />}
      {activePage === 'Scanner' && <ScannerWorkspacePage />}
      {activePage === 'Campaign' && <CampaignWorkspacePage />}

      <FloatingComposerDock />
      <LeadFormModal />
      <FinancialsModal />
      <SettingsAndSessionModals />

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <span>{toast.message}</span>
          {toast.undoAction && (
            <button type="button" onClick={toast.undoAction}>
              {toast.undoLabel ?? 'Undo'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <CrmProvider>
      <WorkspaceShell />
    </CrmProvider>
  );
}
