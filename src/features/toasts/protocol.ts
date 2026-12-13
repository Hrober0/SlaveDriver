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
  /** A small line above the title, for example "Claude Code · VS Code". */
  source?: string;
  text: string;
  /** The label of the main button (for example "Open"). A click on the toast does the same. */
  action?: string;
  /** The toast closes automatically after this time. 0 = the toast stays until handled. */
  durationMs: number;
  sound: boolean;
}

/** The direction in which the stack grows. The newest toast is always closest to the anchor (the mascot). */
export interface ToastLayout {
  side: 'above' | 'below';
}
