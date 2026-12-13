// Toast stack (React + Mantine, dark). The main process sends show and dismiss. This window
// animates the toasts in and out and runs their timers (paused on hover). It reports its height,
// so that the window size fits the stack.
import '@mantine/core/styles.css';
import './toasts.css';
import { Box, Button, CloseButton, Group, MantineProvider, Paper, Text, createTheme } from '@mantine/core';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { playChime } from '../../../shared/chime';
import type { SdBridge } from '../../../shared/ipc';
import { TOAST_CH, type ToastLayout, type ToastMsg, type ToastTone } from '../protocol';

declare global {
  interface Window {
    sd: SdBridge;
  }
}

const sd = window.sd;

const theme = createTheme({
  primaryColor: 'orange',
  defaultRadius: 'md',
  fontFamily: 'system-ui, "Segoe UI", sans-serif',
});

const TONE: Record<ToastTone, { color: string; icon: string }> = {
  question: { color: 'yellow', icon: '?' },
  attention: { color: 'orange', icon: '!' },
  done: { color: 'teal', icon: '✓' },
  info: { color: 'gray', icon: 'i' },
};

type Phase = 'enter' | 'shown' | 'exit';
interface Item { msg: ToastMsg; phase: Phase }

function Toast({ item, onDismiss, onAction, onGone }: {
  item: Item; onDismiss(): void; onAction(): void; onGone(): void;
}) {
  const { msg, phase } = item;
  const tone = TONE[msg.tone];
  const [hover, setHover] = useState(false);

  return (
    <div
      className={`toast-wrap phase-${phase}`}
      onTransitionEnd={(e) => {
        // The height collapse is the last transition of the exit animation.
        if (phase === 'exit' && e.target === e.currentTarget && e.propertyName === 'grid-template-rows') onGone();
      }}
    >
      <div className="toast-inner">
        <Paper
          className="toast-card"
          withBorder
          shadow="lg"
          radius="lg"
          onMouseEnter={() => setHover(true)}
          onMouseLeave={() => setHover(false)}
          onClick={() => (msg.action ? onAction() : undefined)}
          style={{ cursor: msg.action ? 'pointer' : 'default', ['--tone' as string]: `var(--mantine-color-${tone.color}-6)` }}
        >
          <Group wrap="nowrap" align="flex-start" gap="sm">
            <div className="toast-icon">{tone.icon}</div>
            <Box style={{ flex: 1, minWidth: 0 }}>
              {msg.source && <Text size="xs" c="dimmed" lh={1.3}>{msg.source}</Text>}
              <Text size="sm" fw={700} lh={1.35} truncate>{msg.title}</Text>
              <Text size="sm" c="gray.4" lh={1.4} lineClamp={3} mt={2}>{msg.text}</Text>
              {msg.action && (
                <Group mt={8} gap={6}>
                  <Button size="compact-xs" variant="light" color={tone.color} onClick={(e) => { e.stopPropagation(); onAction(); }}>
                    {msg.action}
                  </Button>
                </Group>
              )}
            </Box>
            <CloseButton size="sm" variant="subtle" onClick={(e) => { e.stopPropagation(); onDismiss(); }} aria-label="Dismiss" />
          </Group>
          {msg.durationMs > 0 && (
            <div
              className="toast-timer"
              style={{ animationDuration: `${msg.durationMs}ms`, animationPlayState: hover ? 'paused' : 'running' }}
              onAnimationEnd={onDismiss}
            />
          )}
        </Paper>
      </div>
    </div>
  );
}

function Stack() {
  const [items, setItems] = useState<Item[]>([]);
  const [layout, setLayout] = useState<ToastLayout>({ side: 'above' });
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    sd.on<ToastMsg>(TOAST_CH.show, (msg) => {
      setItems((xs) => [...xs, { msg, phase: 'enter' }]);
      if (msg.sound) playChime(msg.tone === 'done' ? 'done' : 'question');
      // Two frames: the toast gets its layout collapsed first. Then it opens with a transition.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        setItems((xs) => xs.map((x) => (x.msg.id === msg.id && x.phase === 'enter' ? { ...x, phase: 'shown' } : x)));
      }));
    });
    sd.on<string>(TOAST_CH.dismiss, (id) => {
      setItems((xs) => xs.map((x) => (x.msg.id === id ? { ...x, phase: 'exit' } : x)));
    });
    sd.on<ToastLayout>(TOAST_CH.layout, setLayout);
    sd.send(TOAST_CH.ready);
  }, []);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const ro = new ResizeObserver(() => sd.send(TOAST_CH.height, el.getBoundingClientRect().height));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const exit = (id: string) => setItems((xs) => xs.map((x) => (x.msg.id === id ? { ...x, phase: 'exit' } : x)));
  const gone = (id: string) => {
    setItems((xs) => xs.filter((x) => x.msg.id !== id));
    sd.send(TOAST_CH.closed, id);
  };

  // The newest toast is closest to the mascot. When the stack is above the mascot, the newest toast is at the bottom.
  const ordered = layout.side === 'above' ? items : [...items].reverse();
  return (
    <div className={`stack side-${layout.side}`}>
      <div ref={root} className="stack-inner">
        {ordered.map((it) => (
          <Toast
            key={it.msg.id}
            item={it}
            onDismiss={() => exit(it.msg.id)}
            onAction={() => { exit(it.msg.id); sd.send(TOAST_CH.action, it.msg.id); }}
            onGone={() => gone(it.msg.id)}
          />
        ))}
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <MantineProvider theme={theme} forceColorScheme="dark">
    <Stack />
  </MantineProvider>,
);
