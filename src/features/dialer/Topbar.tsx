import React, { useEffect, useRef, useState } from 'react';
import { Bell, Delete, Grid3x3, LogOut, Mail, Mic, MicOff, Phone, PhoneOff, Settings2, Smartphone } from 'lucide-react';
import { playDtmf } from '../../services/dtmf';
import { motion } from 'motion/react';
import { DIALER_DEVICES, useCrm } from '../../app/store';
import type { AppPage } from '../../types/crm';
import { formatTimer } from '../../utils/formatters';
import { NotificationsDropdown } from '../notifications/NotificationsDropdown';
import { Popover, MenuList } from '../../ui';

const KEYPAD = [
  ['1', ''], ['2', 'ABC'], ['3', 'DEF'],
  ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'],
  ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'],
  ['*', ''], ['0', '+'], ['#', ''],
];
const NAV_TABS: AppPage[] = ['Leads', 'Email', 'Scanner', 'Campaign'];
type OpenMenu = 'keypad' | 'device' | 'notifications' | 'user' | null;

export function Topbar() {
  const {
    activePage,
    setActivePage,
    dialerNumber,
    setDialerNumber,
    callState,
    callSeconds,
    isMuted,
    setIsMuted,
    selectedDeviceId,
    setSelectedDeviceId,
    toggleCall,
    notifications,
    settings,
    setActiveModal,
    showToast,
  } = useCrm();

  const [open, setOpen] = useState<OpenMenu>(null);
  const [dialerPos, setDialerPos] = useState<{ x: number; y: number } | null>(null);
  const [isDraggingDialer, setIsDraggingDialer] = useState(false);

  const dialerRef = useRef<HTMLDivElement>(null);
  const deviceRef = useRef<HTMLButtonElement>(null);
  const bellRef = useRef<HTMLButtonElement>(null);
  const userRef = useRef<HTMLButtonElement>(null);

  const dragStateRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    width: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, originX: 0, originY: 0, width: 0 });
  const suppressClickRef = useRef(false);

  const toggle = (m: OpenMenu) => setOpen(o => (o === m ? null : m));
  const close = () => setOpen(null);

  const unread = notifications.filter(
    n => n.unread && (settings.notifications.trackedOpenAlerts || n.kind !== 'email_open')
  ).length;
  const device = DIALER_DEVICES.find(d => d.id === selectedDeviceId) ?? DIALER_DEVICES[0];
  const live = callState !== 'idle';

  const appendDigit = (digit: string) => {
    if (settings.dtmfEnabled) playDtmf(digit, settings.soundVolume);
    if (digit === '*' || digit === '#') {
      setDialerNumber(`${dialerNumber}${digit}`);
      return;
    }
    setDialerNumber(`${dialerNumber.replace(/\D/g, '')}${digit}`);
  };
  const backspace = () => setDialerNumber(dialerNumber.replace(/\D/g, '').slice(0, -1));

  // Freely movable dialer: click-and-hold from anywhere on the dialer, zero snapping or bounds restriction.
  // Movement <= 4px preserves normal button clicks and phone number input focus/typing.
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const ds = dragStateRef.current;
      if (!ds.active) return;
      const dx = e.clientX - ds.startX;
      const dy = e.clientY - ds.startY;
      if (!ds.moved && Math.hypot(dx, dy) > 4) {
        ds.moved = true;
        setIsDraggingDialer(true);
        setOpen(prev => (prev === 'keypad' ? null : prev));
        window.getSelection()?.removeAllRanges();
        if (document.activeElement instanceof HTMLElement && dialerRef.current?.contains(document.activeElement)) {
          document.activeElement.blur();
        }
      }
      if (ds.moved) {
        setDialerPos({
          x: ds.originX + dx,
          y: ds.originY + dy,
        });
      }
    };

    const onPointerUp = () => {
      const ds = dragStateRef.current;
      if (!ds.active) return;
      ds.active = false;
      if (ds.moved) {
        setIsDraggingDialer(false);
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 60);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, []);

  const handleDialerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = dialerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    dragStateRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left,
      originY: rect.top,
      width: rect.width,
    };
  };

  const handleDialerClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  return (
    <header className="topbar">
      {/* Main navigation */}
      <div className="topbar-left">
        <nav className="topnav" aria-label="Main navigation">
          {NAV_TABS.map(tab => (
            <button
              key={tab}
              type="button"
              className="topnav-item"
              aria-current={tab === activePage ? 'page' : undefined}
              onClick={() => setActivePage(tab)}
            >
              {tab}
              {tab === activePage && (
                <motion.span
                  layoutId="topnav-glow"
                  className="topnav-glow"
                  transition={{ type: 'spring', stiffness: 520, damping: 40 }}
                />
              )}
            </button>
          ))}
        </nav>
      </div>

      {/* Center: Freely movable Dialer with integrated phone switcher icon on the right */}
      <div className="topbar-dialer-group">
        <div
          className="dialer-slot"
          style={dialerPos ? { width: dragStateRef.current.width || 380, height: 40 } : undefined}
        >
          <div
            ref={dialerRef}
            className={`dialer ${dialerPos ? 'dialer-floating' : ''} ${isDraggingDialer ? 'dialer-dragging' : ''}`}
            data-live={live}
            style={
              dialerPos
                ? {
                    position: 'fixed',
                    left: dialerPos.x,
                    top: dialerPos.y,
                    zIndex: 105,
                  }
                : undefined
            }
            onPointerDown={handleDialerPointerDown}
            onClickCapture={handleDialerClickCapture}
          >
            <button
              type="button"
              className="dialer-ctl"
              aria-label="Dialpad"
              title="Dialpad"
              aria-expanded={open === 'keypad'}
              onClick={() => toggle('keypad')}
            >
              <Grid3x3 />
            </button>
            <button
              type="button"
              className="dialer-ctl"
              data-muted={isMuted}
              aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              onClick={() => setIsMuted(m => !m)}
            >
              {isMuted ? <MicOff /> : <Mic />}
            </button>
            <div className="dialer-well">
              <span className="dialer-timer num">
                {callState === 'active' && (
                  <span className="flex h-[10px] items-end gap-[2px]" aria-hidden="true">
                    <span className="eq-bar-1 h-full w-[2px] origin-bottom rounded-full bg-[#34D399]" />
                    <span className="eq-bar-2 h-full w-[2px] origin-bottom rounded-full bg-[#34D399]" />
                    <span className="eq-bar-3 h-full w-[2px] origin-bottom rounded-full bg-[#34D399]" />
                  </span>
                )}
                {callState === 'ringing' ? 'Dialing' : formatTimer(callSeconds)}
              </span>
              <input
                className="dialer-input num"
                value={dialerNumber}
                onChange={e => setDialerNumber(e.target.value)}
                onKeyDown={e => {
                  if (settings.dtmfEnabled && /^[0-9*#]$/.test(e.key)) playDtmf(e.key, settings.soundVolume);
                  if (e.key === 'Enter') toggleCall();
                }}
                placeholder="Dial a number"
                aria-label="Dialer phone number"
              />
            </div>
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              className="call-btn"
              data-live={live}
              onClick={toggleCall}
              aria-label={live ? 'End call' : 'Start call'}
              title={live ? 'End call' : 'Start call'}
            >
              {live ? <PhoneOff /> : <Phone />}
            </motion.button>
          </div>
        </div>
      </div>

      {/* Right: Notification Bell on opposite side of divider from User Profile Circle */}
      <div className="topbar-right">
            <button
              ref={deviceRef}
              type="button"
              className="dialer-device-ctl"
              aria-expanded={open === 'device'}
              aria-label={`Calling device: ${device.name}`}
              title={`Calling device: ${device.name}`}
              onClick={() => toggle('device')}
            >
              <Smartphone />
              <span className="device-dot" data-ready={device.state === 'Ready'} />
            </button>

        <button
          ref={bellRef}
          type="button"
          className="icon-btn on-dark"
          aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
          aria-expanded={open === 'notifications'}
          onClick={() => toggle('notifications')}
        >
          <Bell />
          {unread > 0 && <span className="bell-count num">{unread}</span>}
        </button>
        <span className="topbar-vsep" aria-hidden="true" />
        <button
          ref={userRef}
          type="button"
          className="user-btn"
          aria-label="User menu"
          title="Account"
          aria-expanded={open === 'user'}
          onClick={() => toggle('user')}
        >
          DC
        </button>
      </div>

      <Popover open={open === 'keypad'} onClose={close} anchor={dialerRef} align="start" label="Dialpad" className="keypad">
        <div className="keypad-display">
          <span className="num truncate">{dialerNumber || 'Enter number'}</span>
          <button type="button" className="icon-btn icon-btn-sm" onClick={backspace} aria-label="Backspace digit">
            <Delete />
          </button>
        </div>
        <div className="keypad-grid">
          {KEYPAD.map(([k, sub]) => (
            <button key={k} type="button" onClick={() => appendDigit(k)}>
              <span className="num">{k}</span>
              {sub && <small>{sub}</small>}
            </button>
          ))}
        </div>
        <div className="keypad-foot">
          <motion.button type="button" whileTap={{ scale: 0.92 }} className="keypad-call" data-live={live} onClick={toggleCall} aria-label={live ? 'End call' : 'Start call'} title={live ? 'End call' : 'Start call'}>
            {live ? <PhoneOff /> : <Phone />}
          </motion.button>
        </div>
      </Popover>

      <Popover open={open === 'device'} onClose={close} anchor={deviceRef} align="end" label="Calling device" className="menu" style={{ width: 260 }}>
        <div className="menu-label">Calling device</div>
        {DIALER_DEVICES.map(d => (
          <button
            key={d.id}
            type="button"
            role="menuitemradio"
            aria-checked={d.id === selectedDeviceId}
            className="menu-item"
            onClick={() => {
              setSelectedDeviceId(d.id);
              close();
              showToast(`Device switched to ${d.name}`);
            }}
          >
            <Smartphone />
            <span className="truncate">{d.name}</span>
            <span className="hint">
              <span className="status" data-tone={d.state === 'Ready' ? 'success' : 'neutral'}>
                {d.state}
              </span>
            </span>
          </button>
        ))}
      </Popover>

      <Popover open={open === 'notifications'} onClose={close} anchor={bellRef} align="end" label="Notifications" style={{ width: 520 }}>
        <NotificationsDropdown onClose={close} />
      </Popover>

      <Popover open={open === 'user'} onClose={close} anchor={userRef} align="end" label="Account" className="menu" style={{ width: 260 }}>
        <div className="px-2.5 pb-2 pt-1.5">
          <div className="text-ui-small font-medium text-[var(--ink-1)]">Workspace</div>
        </div>
        <div className="menu-sep" />
        <MenuList
          onDone={close}
          items={[
            { label: 'Email accounts', icon: <Mail />, onSelect: () => setActiveModal('mailboxSettings') },
            { label: 'Workspace settings', icon: <Settings2 />, onSelect: () => setActiveModal('settings') },
            'separator',
            { label: 'Log out', icon: <LogOut />, danger: true, onSelect: () => setActiveModal('logoutConfirm') },
          ]}
        />
      </Popover>
    </header>
  );
}
