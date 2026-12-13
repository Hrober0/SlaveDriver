// What we are running on. The only place that reads process.platform and desktop env variables;
// everything else asks the Platform services (src/platform/index.ts).

export type OsKind = 'windows' | 'linux' | 'mac' | 'other';
/** Windowing system. On Linux Electron normally runs through XWayland under a Wayland session. */
export type DisplayServer = 'win32' | 'quartz' | 'x11' | 'wayland' | 'unknown';
export type Desktop = 'kde' | 'gnome' | 'other' | 'none';

export interface PlatformInfo {
  os: OsKind;
  display: DisplayServer;
  desktop: Desktop;
}

export function detectPlatform(env: NodeJS.ProcessEnv = process.env, platform = process.platform): PlatformInfo {
  if (platform === 'win32') return { os: 'windows', display: 'win32', desktop: 'none' };
  if (platform === 'darwin') return { os: 'mac', display: 'quartz', desktop: 'none' };
  if (platform !== 'linux') return { os: 'other', display: 'unknown', desktop: 'other' };
  const wayland = env.XDG_SESSION_TYPE === 'wayland' || !!env.WAYLAND_DISPLAY;
  const de = (env.XDG_CURRENT_DESKTOP || env.DESKTOP_SESSION || '').toLowerCase();
  return {
    os: 'linux',
    display: wayland ? 'wayland' : env.DISPLAY ? 'x11' : 'unknown',
    desktop: de.includes('kde') ? 'kde' : de.includes('gnome') ? 'gnome' : 'other',
  };
}

export const describeInfo = (i: PlatformInfo): string =>
  i.os === 'linux' ? `linux / ${i.display} / ${i.desktop}` : i.os;
