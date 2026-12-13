// Cheat sheet UI (React + Mantine, dark). It is read-only: it lists the commands. The palette runs them.
import '@mantine/core/styles.css';
import {
  Box, Code, Group, Kbd, MantineProvider, Paper, ScrollArea, Table, Text, TextInput, createTheme,
} from '@mantine/core';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { CommandView, GroupView } from '../../../shared/commands';
import { keys } from '../../../shared/ui/keys';
import { panelStyle, usePanel } from '../../../shared/ui/use-panel';
import type { HelpOpen } from '../protocol';

const theme = createTheme({ primaryColor: 'orange', defaultRadius: 'md', fontFamily: 'system-ui, "Segoe UI", sans-serif' });

const Keys = ({ accel }: { accel: string }) => (
  <Group gap={3} wrap="nowrap">{keys(accel).map((k) => <Kbd key={k} size="xs">{k}</Kbd>)}</Group>
);

interface Row { what: ReactNode; how: ReactNode; text: string }

function Section({ title, rows }: { title: string; rows: Row[] }) {
  if (!rows.length) return null;
  return (
    <Box mb="md">
      <Group gap={6} mb={4}>
        <Text size="xs" fw={700} c="dimmed" tt="uppercase">{title}</Text>
      </Group>
      <Table verticalSpacing={5} horizontalSpacing="sm" withRowBorders>
        <Table.Tbody>
          {rows.map((r, i) => (
            <Table.Tr key={i}>
              <Table.Td>{r.what}</Table.Td>
              <Table.Td w={150} ta="right">{r.how}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Box>
  );
}

const plain = (what: string, how: ReactNode, detail?: string): Row => ({
  what: (
    <Box>
      <Text size="sm">{what}</Text>
      {detail && <Text size="xs" c="dimmed">{detail}</Text>}
    </Box>
  ),
  how,
  text: `${what} ${detail ?? ''}`.toLowerCase(),
});

const dim = (s: string) => <Text size="xs" c="dimmed">{s}</Text>;

function commandRow(c: CommandView): Row {
  const r = plain(c.title, c.shortcut ? <Keys accel={c.shortcut} /> : dim('palette'), c.detail);
  r.text += ` ${c.group.title} ${(c.keywords ?? []).join(' ')}`.toLowerCase();
  return r;
}

function Help() {
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const panel = usePanel<HelpOpen>('help', root);
  const [query, setQuery] = useState('');
  useEffect(() => {
    setQuery('');
    input.current?.focus();
  }, [panel.seq]);
  const p = panel.payload;
  const q = query.trim().toLowerCase();
  const keep = (rows: Row[]) => (q ? rows.filter((r) => q.split(/\s+/).every((w) => r.text.includes(w))) : rows);

  const sections = useMemo(() => {
    const by = new Map<string, { g: GroupView; cs: CommandView[] }>();
    for (const c of p?.items ?? []) {
      if (!by.has(c.group.id)) by.set(c.group.id, { g: c.group, cs: [] });
      by.get(c.group.id)!.cs.push(c);
    }
    return [...by.values()].sort((a, b) => a.g.order - b.g.order);
  }, [p]);

  const mouse: Row[] = [
    ...(p?.mascot ? [
      plain('Click the mascot', dim('click'), 'Opens the command palette next to it'),
      plain('Right-click the mascot', dim('right-click'), 'Quick menu; agents that need you come first'),
      plain('Drag the mascot', dim('drag'), 'Move it anywhere; let go mid-swing to throw it'),
    ] : []),
    ...(p?.tray ? [
      plain('Click the tray icon', dim('click'), 'Opens the command palette'),
      plain('Right-click the tray icon', dim('right-click'), 'Menu, including Features on/off'),
    ] : []),
    plain('Click a notification', dim('click'), "Brings that agent's VS Code window to the front"),
  ];
  const paletteKeys: Row[] = [
    plain('Filter', dim('type'), 'Every word must match the name, section or description'),
    plain('Move', <Group gap={3}><Kbd size="xs">↑</Kbd><Kbd size="xs">↓</Kbd><Kbd size="xs">PgUp</Kbd><Kbd size="xs">PgDn</Kbd></Group>),
    plain('Run', <Kbd size="xs">Enter</Kbd>),
    plain('Close', <Kbd size="xs">Esc</Kbd>),
    plain('Remove an agent from the list', <Group gap={3}><Kbd size="xs">Shift</Kbd><Kbd size="xs">Del</Kbd></Group>, 'Or its × button; it comes back with its next activity'),
    plain('This cheat sheet', <Kbd size="xs">F1</Kbd>),
    plain('Agent windows', dim('top of palette'), 'One row per open agent: jump to its VS Code window'),
  ];

  return (
    <Box ref={root} p={10}>
      <Paper withBorder shadow="xl" radius="lg" style={{ overflow: 'hidden', ...panelStyle(panel.shown) }}>
        <Group justify="space-between" px="md" pt="md" pb={6}>
          <Text fw={800}>Cheat sheet</Text>
          <Text size="xs" c="dimmed"><Kbd size="xs">Esc</Kbd> close</Text>
        </Group>
        <TextInput
          ref={input}
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); panel.dismiss(); } }}
          placeholder="Search commands, keys…"
          spellCheck={false}
          autoComplete="off"
          px="md"
          pb="sm"
        />
        <Box style={{ borderTop: '1px solid var(--mantine-color-default-border)' }} />
        <ScrollArea.Autosize mah={600} type="auto" offsetScrollbars>
          <Box p="md">
            {sections.map(({ g, cs }) => (
              <Section key={g.id} title={g.title} rows={keep(cs.map(commandRow))} />
            ))}
            <Section title="Mouse" rows={keep(mouse)} />
            <Section title="Inside the palette" rows={keep(paletteKeys)} />
            <Text size="xs" c="dimmed">
              Shortcuts are global and set in <Code>{p?.configPath ?? 'config.json'}</Code> under{' '}
              <Code>shortcuts</Code>, as command id → key, e.g. <Code>"help.show": "CommandOrControl+Alt+H"</Code>.
              Empty means unbound. "palette" means: run it from the command palette.
            </Text>
          </Box>
        </ScrollArea.Autosize>
      </Paper>
    </Box>
  );
}

createRoot(document.getElementById('root')!).render(
  <MantineProvider theme={theme} forceColorScheme="dark">
    <Help />
  </MantineProvider>,
);
