// Usage panel (React + Mantine, dark).
import '@mantine/core/styles.css';
import { Badge, Box, Group, MantineProvider, Paper, Progress, SegmentedControl, SimpleGrid, Stack, Text, createTheme } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { panelStyle, usePanel } from '../../../shared/ui/use-panel';
import { USAGE_UPDATE, type PlanLimits, type UsageReport, type UsageWindow } from '../protocol';

const theme = createTheme({ primaryColor: 'orange', defaultRadius: 'md', fontFamily: 'system-ui, "Segoe UI", sans-serif' });

/** Formats a number: 1234567 -> "1.2M" */
const fmt = (n: number): string =>
  n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n);

function Breakdown({ w }: { w: UsageWindow }) {
  const t = w.totals;
  const all = t.input + t.output + t.cacheWrite + t.cacheRead;
  const parts = [
    { label: 'Cache read', value: t.cacheRead, color: 'gray.6' },
    { label: 'Cache write', value: t.cacheWrite, color: 'yellow.7' },
    { label: 'Input', value: t.input, color: 'blue.5' },
    { label: 'Output', value: t.output, color: 'orange.6' },
  ];
  const maxProject = Math.max(1, ...w.projects.map((p) => p.tokens));
  return (
    <Stack gap="sm">
      <Group align="baseline" gap="xs">
        <Text fz={32} fw={800} lh={1}>{fmt(all)}</Text>
        <Text c="dimmed" size="sm">tokens · {t.requests} requests</Text>
      </Group>
      <Progress.Root size="lg">
        {parts.map((p) => (all ? <Progress.Section key={p.label} value={(p.value / all) * 100} color={p.color} /> : null))}
      </Progress.Root>
      <SimpleGrid cols={4} spacing={6}>
        {parts.map((p) => (
          <Box key={p.label}>
            <Text size="xs" c="dimmed">{p.label}</Text>
            <Text size="sm" fw={700}>{fmt(p.value)}</Text>
          </Box>
        ))}
      </SimpleGrid>
      {w.projects.length > 0 && (
        <Box>
          <Text size="xs" fw={700} c="dimmed" tt="uppercase" mb={4}>Projects</Text>
          <Stack gap={6}>
            {w.projects.map((p) => (
              <Box key={p.name}>
                <Group justify="space-between" gap="xs">
                  <Text size="sm" truncate style={{ flex: 1 }}>{p.name}</Text>
                  <Text size="sm" c="dimmed">{fmt(p.tokens)}</Text>
                </Group>
                <Progress value={(p.tokens / maxProject) * 100} size="xs" color="orange" />
              </Box>
            ))}
          </Stack>
        </Box>
      )}
      {w.models.length > 0 && (
        <Group gap={6}>
          {w.models.map((m) => <Badge key={m.name} variant="light" color="gray">{m.name} · {fmt(m.tokens)}</Badge>)}
        </Group>
      )}
    </Stack>
  );
}

const resetIn = (at: number): string => {
  const min = Math.max(0, Math.round((at - Date.now()) / 60000));
  const when = new Date(at).toLocaleString([], { weekday: min > 24 * 60 ? 'short' : undefined, hour: '2-digit', minute: '2-digit' });
  if (min < 60) return `resets in ${min} min (${when})`;
  if (min < 48 * 60) return `resets in ${Math.floor(min / 60)} h ${min % 60} min (${when})`;
  return `resets ${when}`;
};

const limitColor = (p: number) => (p >= 90 ? 'red' : p >= 70 ? 'yellow' : 'green');

/** Plan limits from the Claude account, as /usage of Claude Code shows them. */
function Limits({ l }: { l: PlanLimits | undefined }) {
  if (l === undefined) return <Text size="xs" c="dimmed" mb="md">Loading plan limits…</Text>;
  if (!l.ok) return l.reason === 'off' ? null : <Text size="xs" c="dimmed" mb="md">Plan limits: {l.reason}</Text>;
  return (
    <Stack gap={10} mb="md">
      {l.limits.map((x) => (
        <Box key={x.key}>
          <Group justify="space-between" gap="xs" mb={3}>
            <Text size="sm" fw={600}>{x.label}</Text>
            <Text size="sm" fw={700}>{Math.round(x.percent)}%</Text>
          </Group>
          <Progress value={x.percent} color={limitColor(x.percent)} size="md" />
          {x.resetsAt && <Text size="xs" c="dimmed" mt={2}>{resetIn(x.resetsAt)}</Text>}
        </Box>
      ))}
    </Stack>
  );
}

function Usage() {
  const root = useRef<HTMLDivElement>(null);
  const panel = usePanel<UsageReport>('usage', root);
  const [tab, setTab] = useState('0');
  const [r, setReport] = useState<UsageReport | null>(null);
  useEffect(() => { if (panel.payload) setReport(panel.payload); }, [panel.seq]);
  useEffect(() => { window.sd.on<UsageReport>(USAGE_UPDATE, setReport); }, []);
  const w = r?.windows[Number(tab)];
  return (
    <Box ref={root} p={10}>
      <Paper withBorder shadow="xl" radius="lg" p="md" style={panelStyle(panel.shown)}>
        <Group justify="space-between" mb="sm">
          <Text fw={800}>Claude token usage</Text>
          {r?.partial && <Badge variant="light" color="orange">reading…</Badge>}
        </Group>
        <Limits l={r?.limits} />
        {r && (
          <SegmentedControl
            fullWidth
            size="xs"
            mb="md"
            value={tab}
            onChange={setTab}
            data={r.windows.map((x, i) => ({ label: x.label, value: String(i) }))}
          />
        )}
        {w ? <Breakdown w={w} /> : <Text c="dimmed" size="sm">No Claude Code transcripts found.</Text>}
        <Text size="xs" c="dimmed" mt="md">
          Plan limits come from your Claude account (as in /usage); token counts from Claude Code transcripts on this
          computer ({r?.files ?? 0} files). Esc closes.
        </Text>
      </Paper>
    </Box>
  );
}

createRoot(document.getElementById('root')!).render(
  <MantineProvider theme={theme} forceColorScheme="dark">
    <Usage />
  </MantineProvider>,
);
