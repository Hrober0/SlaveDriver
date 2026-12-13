// Palette UI (React + Mantine). The main process sends the command list at open. This window
// filters the list, lets the user select a command and sends back the command id to run.
import '@mantine/core/styles.css';
import {
  Badge, Box, CloseButton, Group, Kbd, MantineProvider, Paper, ScrollArea, Switch, Text, TextInput, Tooltip, createTheme,
} from '@mantine/core';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createRoot } from 'react-dom/client';
import type { CommandView, GroupView, PaletteOpen } from '../../../shared/commands';
import { keys } from '../../../shared/ui/keys';
import { panelStyle, usePanel } from '../../../shared/ui/use-panel';
import { PALETTE_CH, type PaletteRun } from '../protocol';

/** The command of the cheat sheet (help feature). F1 in the palette opens the cheat sheet. */
const HELP = 'help.show';


const theme = createTheme({
  primaryColor: 'orange',
  defaultRadius: 'md',
  fontFamily: 'system-ui, "Segoe UI", sans-serif',
});

/** Each typed word must occur in the command text. Title matches get a higher rank. Returns -1 for no match. */
function score(c: CommandView, query: string): number {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return c.priority ?? 0;
  const title = c.title.toLowerCase();
  const hay = `${c.group.title} ${c.title} ${c.detail ?? ''} ${(c.keywords ?? []).join(' ')} ${c.id}`.toLowerCase();
  let s = 0;
  for (const w of words) {
    if (!hay.includes(w)) return -1;
    s += title.startsWith(w) ? 30 : title.includes(w) ? 15 : 5;
  }
  return s + (c.priority ?? 0) / 10;
}


/** One line of text. Text that is too long ends with "…". Then a tooltip shows the full text on hover. */
function Clip({ text, size, fw, c }: { text: string; size: 'xs' | 'sm'; fw?: number; c?: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [cut, setCut] = useState(false);
  return (
    <Tooltip
      label={text}
      disabled={!cut}
      multiline
      maw={420}
      openDelay={350}
      withinPortal
      position="bottom-start"
      middlewares={{ flip: true, shift: { padding: 8 } }}
      styles={{ tooltip: { fontSize: 12, whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }}
    >
      <Text
        ref={ref}
        size={size}
        fw={fw}
        c={c}
        truncate
        style={{ minWidth: 0 }}
        onMouseEnter={() => { const el = ref.current; setCut(!!el && el.scrollWidth > el.clientWidth + 1); }}
      >
        {text}
      </Text>
    </Tooltip>
  );
}

const rowStyle = (active: boolean): React.CSSProperties => ({
  borderRadius: 'var(--mantine-radius-sm)',
  background: active ? 'var(--mantine-color-orange-light)' : undefined,
  cursor: 'pointer',
  minWidth: 0,
});

function useScrollIntoView(active: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  return ref;
}

/** Only a visual switch. The user clicks the row, not the switch (no nested buttons). */
const Toggle = ({ on }: { on: boolean }) => (
  <Switch checked={on} readOnly size="xs" tabIndex={-1} aria-hidden style={{ pointerEvents: 'none' }} />
);

const SectionTitle = ({ g }: { g: GroupView }) => (
  <Box px="md" pt={10} pb={2}>
    <Text size="xs" fw={700} c="dimmed" tt="uppercase">{g.title}</Text>
  </Box>
);

function Item({ c, active, onPick, onHover, onDismiss }: {
  c: CommandView; active: boolean; onPick(): void; onHover(): void; onDismiss(): void;
}) {
  const ref = useScrollIntoView(active);
  const [hover, setHover] = useState(false);
  return (
    <Box
      ref={ref}
      role="option"
      aria-selected={active}
      onClick={onPick}
      onMouseMove={onHover}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      px="md"
      py={7}
      style={rowStyle(active)}
    >
      <Group justify="space-between" wrap="nowrap" gap="sm">
        <Box style={{ minWidth: 0, flex: 1 }}>
          <Group gap={6} wrap="nowrap" style={{ minWidth: 0 }}>
            <Clip text={c.title} size="sm" fw={500} />
            {c.badge && <Badge size="xs" color={c.badge.color} variant="light" style={{ flexShrink: 0 }}>{c.badge.label}</Badge>}
          </Group>
          {c.detail && <Clip text={c.detail} size="xs" c="dimmed" />}
        </Box>
        <Group gap={6} wrap="nowrap" style={{ flexShrink: 0 }}>
          {c.shortcut && (
            <Group gap={3} wrap="nowrap">
              {keys(c.shortcut).map((k) => <Kbd key={k} size="xs">{k}</Kbd>)}
            </Group>
          )}
          {c.checked !== undefined && <Toggle on={c.checked} />}
          {c.dismissible && (
            <Tooltip label="Remove from list (Shift+Del)" openDelay={400} withinPortal>
              <CloseButton
                size="sm"
                aria-label="Remove from list"
                style={{ visibility: hover || active ? 'visible' : 'hidden' }}
                onClick={(e) => { e.stopPropagation(); onDismiss(); }}
              />
            </Tooltip>
          )}
        </Group>
      </Group>
    </Box>
  );
}

interface Section { g: GroupView; best: number; cs: CommandView[] }

function Palette() {
  const [items, setItems] = useState<CommandView[]>([]);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const panel = usePanel<PaletteOpen>('palette', root);

  useEffect(() => {
    if (!panel.payload) return;
    setItems(panel.payload.items);
    setQuery(panel.payload.query);
    setActive(0);
    input.current?.focus();
    input.current?.select();
  }, [panel.seq]);
  // Live updates while the palette is open (a toggle changed, an agent was added or removed). The query stays.
  useEffect(() => { window.sd.on<CommandView[]>(PALETTE_CH.items, setItems); }, []);

  // One section per group (agent windows, each feature, app). In a section, the best matches come
  // first. Without a query, the sections have a fixed order, so each command stays at a known position.
  // With a query, the section with the best match comes first. Thus the top row (selected) is the
  // best match and Enter runs it: "help" Enter opens the cheat sheet, "whip" Enter draws the whip.
  const sections = useMemo(() => {
    const scored = items
      .map((c) => ({ c, s: score(c, query) }))
      .filter((x) => x.s >= 0)
      .sort((a, b) => b.s - a.s);
    const by = new Map<string, Section>();
    for (const { c, s } of scored) {
      if (!by.has(c.group.id)) by.set(c.group.id, { g: c.group, best: s, cs: [] });
      by.get(c.group.id)!.cs.push(c);
    }
    const typed = query.trim().length > 0;
    return [...by.values()].sort((a, b) => (typed ? b.best - a.best : 0) || a.g.order - b.g.order);
  }, [items, query]);
  const flat = useMemo(() => sections.flatMap((s) => s.cs), [sections]);
  const hasHelp = useMemo(() => items.some((c) => c.id === HELP), [items]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => setActive((a) => Math.min(a, Math.max(0, flat.length - 1))), [flat.length]);

  const run = (c: CommandView | undefined) => {
    if (!c) return;
    const r: PaletteRun = { id: c.id, stay: c.checked !== undefined };
    window.sd.send(PALETTE_CH.run, r);
  };
  const dismiss = (c: CommandView | undefined) => {
    if (c?.dismissible) window.sd.send(PALETTE_CH.dismiss, c.id);
  };

  const onKey = (e: KeyboardEvent) => {
    const move = (d: number) => {
      e.preventDefault();
      if (flat.length) setActive((a) => (a + d + flat.length) % flat.length);
    };
    switch (e.key) {
      case 'ArrowDown': move(1); break;
      case 'ArrowUp': move(-1); break;
      case 'PageDown': move(5); break;
      case 'PageUp': move(-5); break;
      case 'Enter': e.preventDefault(); run(flat[active]); break;
      case 'Escape': e.preventDefault(); panel.dismiss(); break;
      case 'Delete': if (e.shiftKey && flat[active]?.dismissible) { e.preventDefault(); dismiss(flat[active]); } break;
      case 'F1': if (hasHelp) { e.preventDefault(); window.sd.send(PALETTE_CH.run, { id: HELP } satisfies PaletteRun); } break;
    }
  };

  let index = 0;
  const next = () => index++;
  return (
    <Box ref={root} p={10}>
      <Paper withBorder shadow="xl" radius="lg" style={{ overflow: 'hidden', ...panelStyle(panel.shown) }}>
        <TextInput
          ref={input}
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
          onKeyDown={onKey}
          placeholder="Type a command…"
          spellCheck={false}
          autoComplete="off"
          variant="unstyled"
          size="lg"
          px="md"
          leftSection={<Text c="orange" fw={800}>›</Text>}
          styles={{ input: { fontSize: 16 } }}
        />
        <Box style={{ borderTop: '1px solid var(--mantine-color-default-border)' }} />
        <ScrollArea.Autosize mah={380} type="auto" scrollbars="y" offsetScrollbars>
          <Box p={6} style={{ minWidth: 0 }}>
            {flat.length === 0 && <Text c="dimmed" size="sm" p="md">No matching command.</Text>}
            {sections.map(({ g, cs }) => {
              return (
                <Box key={g.id} mb={4}>
                  <SectionTitle g={g} />
                  {cs.map((c) => {
                    const i = next();
                    return (
                      <Item key={c.id} c={c} active={i === active} onPick={() => run(c)} onHover={() => setActive(i)}
                        onDismiss={() => dismiss(c)} />
                    );
                  })}
                </Box>
              );
            })}
          </Box>
        </ScrollArea.Autosize>
        <Group gap="md" px="md" py={6} wrap="nowrap" style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}>
          <Text size="xs" c="dimmed"><Kbd size="xs">↑</Kbd> <Kbd size="xs">↓</Kbd> select</Text>
          <Text size="xs" c="dimmed"><Kbd size="xs">Enter</Kbd> run</Text>
          <Text size="xs" c="dimmed"><Kbd size="xs">Esc</Kbd> close</Text>
          {hasHelp && <Text size="xs" c="dimmed" ml="auto"><Kbd size="xs">F1</Kbd> cheat sheet</Text>}
        </Group>
      </Paper>
    </Box>
  );
}

createRoot(document.getElementById('root')!).render(
  <MantineProvider theme={theme} forceColorScheme="dark">
    <Palette />
  </MantineProvider>,
);
