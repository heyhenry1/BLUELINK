import React from 'react';

interface IconProps {
  className?: string;
}

export const AVATAR_COLORS = [
  '#1A73E8',
  '#188038',
  '#E8710A',
  '#9334E6',
  '#D93025',
  '#12B5CB',
  '#E52592',
  '#B06000',
];

export function getAvatarColor(seed: string): string {
  let sum = 0;
  for (let i = 0; i < seed.length; i += 1) {
    sum += seed.charCodeAt(i);
  }
  return AVATAR_COLORS[sum % AVATAR_COLORS.length];
}

export function getAvatarInitials(name: string, letters = 2): string {
  const words = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '?';
  if (letters === 1) {
    return (words[0][0] || '?').toUpperCase();
  }
  const first = words[0][0] || '';
  const last = words.length > 1 ? words[words.length - 1][0] || '' : '';
  return `${first}${last}`.slice(0, letters).toUpperCase() || '?';
}

/** Authentic Gmail Reply arrow (Material curved left arrow) */
export function GmailReplyIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z" />
    </svg>
  );
}

/** Authentic Gmail Reply All arrow (Material double curved left arrow) */
export function GmailReplyAllIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M7 8V5l-7 7 7 7v-3l-4-4 4-4zm6 1V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z" />
    </svg>
  );
}

/** Authentic Gmail Forward arrow (Material curved right arrow) */
export function GmailForwardIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M14 9V5l7 7-7 7v-4.1c-5 0-8.5 1.6-11 5.1 1-5 4-10 11-11z" />
    </svg>
  );
}

/** Authentic Gmail Star (filled or outline) */
export function GmailStarIcon({ filled = false, className }: IconProps & { filled?: boolean }) {
  if (filled) {
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
        <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M22 9.24l-7.19-.62L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.63-7.03L22 9.24zM12 15.4l-3.76 2.27 1-4.28-3.32-2.88 4.38-.38L12 6.1l1.71 4.04 4.38.38-3.32 2.88 1 4.28L12 15.4z" />
    </svg>
  );
}

/** Authentic Gmail Importance Marker (bookmark chevron) */
export function GmailImportantIcon({ filled = false, className }: IconProps & { filled?: boolean }) {
  if (filled) {
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
        <path d="M3.5 18.99h11.17c.67 0 1.27-.32 1.63-.83L21 12l-4.7-6.17c-.36-.51-.96-.83-1.63-.83H3.5l5 7-5 6.99z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M4.5 18.99h10.17c.67 0 1.27-.32 1.63-.83L21 12l-4.7-6.17C15.94 5.32 15.34 5 14.67 5H4.5l5 7-5 6.99zM14.67 7l3.55 5-3.55 5H7.65l3.15-4.42.41-.58-.41-.58L7.65 7h7.02z" />
    </svg>
  );
}

/** Original solid black Mailsuite notification bell */
export function MailsuiteBellIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6v-5c0-3.07-1.63-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.64 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z" />
    </svg>
  );
}

/** Crisp aligned Mailsuite / WhatsApp single check */
export function MailsuiteSingleCheckIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M4.5 8.5l3.2 3.2L15.5 4" />
    </svg>
  );
}

/** Crisp aligned Mailsuite / WhatsApp double check */
export function MailsuiteDoubleCheckIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M1.8 8.6l3 3L12 4.2" />
      <path d="M7.6 8.6l3 3L18.2 4.2" />
    </svg>
  );
}
