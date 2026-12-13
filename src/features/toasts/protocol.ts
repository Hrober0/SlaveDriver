export const TOAST_CH = {
  // main -> window
  show: 'sd:toasts:show',
  dismiss: 'sd:toasts:dismiss',
  layout: 'sd:toasts:layout',
  // window -> main
  ready: 'sd:toasts:ready',
  height: 'sd:toasts:height',
  action: 'sd:toasts:action',
  closed: 'sd:toasts:closed',
} as const;

export type ToastTone = 'question' | 'attention' | 'done' | 'info';

export interface ToastMsg {
  id: string;
  tone: ToastTone;
  title: string;
  /** Small line above the title, e.g. "Claude Code · VS Code". */
  source?: string;
  text: string;
  /** Label of the main button (e.g. "Open"); clicking the card does the same. */
  action?: string;
  /** Auto-dismiss after this long; 0 = stays until handled. */
  durationMs: number;
  sound: boolean;
}

/** Which way the stack grows: newest toast is always closest to the anchor (the mascot). */
export interface ToastLayout {
  side: 'above' | 'below';
}
