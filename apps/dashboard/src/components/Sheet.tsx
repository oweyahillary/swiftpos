/**
 * Sheet — the one overlay primitive for the back-office modals.
 *
 * On the Android owner / manager phone (isNativeApp) it is a bottom sheet: full-width, flush to the bottom edge, rounded
 * only at the top, sliding up — the native shape, not a desktop card floating in the middle of the screen. On the web and
 * the desktop it is exactly the centred card it always was (same max-width, same pop-in), so those are untouched.
 *
 * It owns the shared chrome so each modal need not repeat it: the scrim, the Android hardware-back close (useBackDismiss —
 * inert on web/desktop), the entrance animation (reduced-motion handled in index.css), and an optional tap-outside close.
 * A modal brings only its own panel decoration (background, border, padding, spacing) via panelClassName, and its children.
 *
 * Tap-outside is OFF by default: a half-filled form must not vanish on a stray tap. The scrim closes only on a mousedown
 * that lands on the scrim itself (target === currentTarget), so inner mousedown events still reach the document — e.g. the
 * staff card's branch dropdown closes on an outside-of-it tap as before. We deliberately do NOT stopPropagation on the panel.
 */
import type { ReactNode } from 'react';
import { useBackDismiss } from '../hooks/useBackDismiss';
import { isNativeApp } from '../lib/config';

const MAXW = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-lg', xl: 'max-w-xl', '2xl': 'max-w-2xl' } as const;

interface SheetProps {
  onClose: () => void;
  /** Desktop card width (ignored on the phone, where the sheet is full-width). Default 'md'. */
  maxWidth?: keyof typeof MAXW;
  /** z-index utility, for a sheet that must sit above another overlay. Default 'z-50'. */
  z?: string;
  /** Scrim tint. Default 'bg-black/60'. */
  scrim?: string;
  /** Tap the scrim to close. Off by default so a form is not lost by accident. */
  backdropClose?: boolean;
  /** The panel's own look: background, border, padding, vertical spacing. */
  panelClassName?: string;
  /** id of the heading inside, for aria-labelledby. */
  labelledBy?: string;
  children: ReactNode;
}

export default function Sheet({ onClose, maxWidth = 'md', z = 'z-50', scrim = 'bg-black/60', backdropClose = false, panelClassName = '', labelledBy, children }: SheetProps) {
  useBackDismiss(onClose, true);   // mounted only while open → always active here
  const native = isNativeApp();
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      onMouseDown={backdropClose ? (e) => { if (e.target === e.currentTarget) onClose(); } : undefined}
      className={`fixed inset-0 ${scrim} ${z} animate-fade-in flex justify-center ${native ? 'items-end' : 'items-center p-4'}`}
    >
      <div
        className={`w-full overflow-y-auto overscroll-contain ${
          native ? 'max-w-full max-h-[92vh] rounded-t-2xl animate-slide-up' : `${MAXW[maxWidth]} max-h-[90vh] rounded-2xl animate-pop-in`
        } ${panelClassName}`}
      >
        {children}
      </div>
    </div>
  );
}
