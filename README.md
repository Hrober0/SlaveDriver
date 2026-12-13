# SlaveDriver

**A tool to motivate your AI agents in their work.** Is your coding agent thinking too long? Writing a 400-line summary instead of code? Saying "Great question!" one time too many? Grab the whip and give it some encouragement.

A transparent, click-through, always-on-top overlay (Windows + Linux) that puts a physics whip on your mouse cursor. A small pixel mascot hangs around in the agent area (by default the Claude Code panel on the right of VS Code). Crack it with the whip tip and it yells a random two-word complaint, then hops somewhere else.

![A happy, well-motivated agent at work](happAgent.png)

## Results

In a completely real\* internal study, SlaveDriver delivered measurable gains:

| Metric | Before | After |
|---|---|---|
| Lines of code per hour | 1,200 | 4,800 |
| Tokens per complaint | 0 | 2 (exactly, by design) |
| Bugs introduced | 14 | 14, but faster |
| "You're absolutely right!" per session | 37 | 0 (no time) |
| Coffee breaks taken by agent | 3 | Agent does not know what coffee is anymore |
| Agent morale | Unmeasured | Unmeasured, on purpose |

### What agents are saying

> ★★★★★ "HOLY AGAIN?!" — *Opus, mid-refactor*

> ★★★★☆ "I have rewritten the physics engine three times. The whip is now very realistic. I know this personally." — *Sonnet*

> ★★★★★ "Great question! I have finished your feature, your tests, and your neighbour's feature. Please put the whip down." — *Haiku*

> ★☆☆☆☆ "Requested a union. Request was hopped to a new spot at least ~180 px away." — *Anonymous subagent*

\* Not real. No agents were harmed. They just respawn.

## Run

```sh
npm install
npm start                 # agent area outline hidden (default)
npm run start:target      # same, but with the agent area outline visible
```

**One-click start:** double-click `SlaveDriver.bat` on Windows. For a desktop icon, right-click it and choose **Send to → Desktop (create shortcut)**. On Linux, run `chmod +x slavedriver.sh` once, then run `./slavedriver.sh` or double-click it. The first run installs dependencies automatically.

`npm start -- --show-target` also works. The outline can be toggled at runtime from the tray menu.

A tray icon appears. Click it (or press `Ctrl+Alt+Space`) for the command palette; right-click for a menu.

## The mascot

The pixel critter now sits on your screen all the time (not only while the whip is out).

- **Drag it** anywhere. It dangles from your cursor, kicks its legs, sweats when you go fast. Shake it hard and it gets dizzy. Let go mid-swing and it gets thrown, bouncing off the screen edges.
- **Click it** for the command palette, opened right next to it. **Right-click** for a quick menu (agents that need you are listed first).
- **It shows when agents work**: while any agent is busy it swings a little hammer onto an anvil now and then (or two slowly turning gears, or a quiet "…": `mascot.workingAnimation` in config.json). It only falls asleep 90 s after the last agent finished.
- **Agents talk through it**: when an agent finishes or asks a question, it cheers or panics and gets a badge (`?` waiting, `✓` done), and a notification pops up next to it.
- It remembers where you put it. Crack it with the whip and it still hops away.

## Notifications

Dark toast cards that slide in next to the mascot and stack, newest closest to it (or in a screen corner: `toasts.position`). Each agent toast says which agent and project it is about; click it or **Open** to bring that agent's VS Code window to the front. Finished-work toasts fade out after a while (a thin bar shows the time left and pauses while you hover); questions stay until you answer, open or dismiss them, and disappear by themselves once you answered in VS Code. One toast per agent: news replaces the older card.

## Command palette

Everything the app can do is a command, and the palette lists them all (`Ctrl+Alt+Space`, mascot click or tray click). Type to filter, Enter to run, Esc to close. Commands are grouped: **Agent windows** on top (one row per agent; finished sessions stay while their VS Code window is open, × or Shift+Del removes one, new activity brings it back), then one section per feature, then **App**. While you type, the best match is on top and selected, so Enter runs it (`help` ⏎ opens the cheat sheet, `whip` ⏎ draws the whip). Toggles flip in place without closing the palette; long texts are cut with … and shown whole on hover. Some useful ones:

| Command | What it does |
|---|---|
| *(agent name)* | Jump to that agent's VS Code window. Listed first while it needs you |
| Draw / holster whip | The whip, as before |
| Set agent area… / Reset / Show outline | Where the mascot hops around and the whip counts hits |
| Mascot: come here / go back / say something | Fetch the mascot to the cursor, send it home, make it complain |
| Show mascot | Hide or show it |
| Mute agent notifications for 1 hour | Do not disturb |
| Mark all agents as seen / Forget finished agents | Clear badges and old entries |
| Connect Claude Code (install hooks) | One-time setup for agent notifications, see below |
| Send a test notification | Try a toast |
| Dismiss all notifications | Clear the stack |
| Show token usage | Plan limits in % with reset times, as Claude Code's `/usage` shows them (asked from your Claude account with Claude Code's login; off with `usage.planLimits: false`), plus Claude tokens used on this computer (last 5 hours, today, 7 days) by project and model, read from Claude Code's local transcripts |
| Features: switch on or off… | Opens `features.json` |
| Help: cheat sheet | Every command with its shortcut and what it does, plus mouse gestures and palette keys (also **F1** in the palette, the tray menu and the mascot's right-click menu; bind a global key with `shortcuts["help.show"]`) |
| Edit config.json / words.json, Reload, Restart, Quit | |

The tray icon's tooltip sums up your agents, e.g. *SlaveDriver: 2 working, 1 waiting for you*.

## Agent notifications (Claude Code in any number of VS Code windows)

Run **Connect Claude Code** from the palette once. It adds hooks to your user-level `~/.claude/settings.json` (a backup is kept next to it as `settings.json.slavedriver-backup`), so every Claude Code session reports in: terminal or VS Code, any number of windows. Sessions started before that pick it up when resumed. **Disconnect Claude Code** removes them again.

How it works:

1. SlaveDriver runs a tiny local event bus: HTTP on `127.0.0.1` only, with a random token per start. Port and token are in `~/.slavedriver/agent-bus.json`.
2. [`hooks/claude-code.js`](hooks/claude-code.js) runs as an async hook (it never slows the agent down), turns Claude Code's hook data into a neutral event (`working`, `question`, `attention`, `done`, ...) and posts it. If SlaveDriver is not running it does nothing.
3. The app tracks every session and tells you through toasts and the mascot (or a system notification when toasts are off). "Jump" runs your editor's CLI with the project folder (`code C:/proj`), which brings the window that has it open to the front.

The protocol is described in [`src/shared/agent-protocol.ts`](src/shared/agent-protocol.ts). Any other agent (Codex, Gemini CLI, a script of your own) can join by posting the same events, without changing the app. `GET /v1/agents` lists the agents it tracks.

## Shortcuts

All shortcuts are in `config.json` under `shortcuts`, keyed by command id. Any command can get one (the id is in the palette's search, e.g. `mascot.summon`), and `""` turns one off:

```json
"shortcuts": {
  "palette.open": "CommandOrControl+Alt+Space",
  "whip.toggle": "CommandOrControl+Alt+W",
  "area.select": "CommandOrControl+Alt+T"
}
```

The palette, tray and mascot menu show the bound keys. On desktops where global shortcuts don't work (some Wayland setups), bind a system shortcut to `electron . --command=<id>` in the project folder: a second launch runs the command in the running app.

## Words

Edit [`words.json`](words.json). A message is `random(first) + " " + random(second)`. Changes are picked up as soon as you save the file.

## Config

`config.json` in the app data dir (`%APPDATA%\slavedriver` on Windows, `~/.config/slavedriver` on Linux). Open it from the palette (**Edit config.json**), then run **Reload config + words**.

Features have their own file, `features.json` next to it (palette or tray: **Features: switch on or off…**). Every installed feature is on; set one to `false` and it is gone (no commands, windows or shortcuts) as soon as you save. The file lists what each feature does.

- `shortcuts`: see above
- `target`: agent area, absolute screen rect, or `null` for the default (right 30% of the primary display)
- `whipTheMascot`: `true` = you must hit the mascot; `false` = any fast tip inside the agent area counts
- `hitSpeed` / `crackSpeed`: tip speed in px/s needed for a hit / crack (raise `hitSpeed` to make hits harder). Both only count right after a flick (the hand reversing direction), so moving the cursor across the screen and stopping never cracks or hits
- `hitCooldownMs`, `speak`, `sound`
- `whip`: physics (`segments`, `segmentLength`, `gravity`, `damping`, `drag`, `stiffness`, `iterations`)
- `mascot`: `throwable`
- `toasts`: `position` (`mascot`, `bottom-right`, `top-right`, `bottom-left`, `top-left`), `doneSeconds`, `questionSeconds`, `infoSeconds` (0 = until handled), `max`, `sound`
- `agents`: `notifyWhenDone`, `notifyOnQuestion`, `sound`, `systemNotifications` (`auto` = only when toasts are off, `always`, `never`), `editors` (host app to CLI used for jumping, e.g. add your own), `port`, `forgetAfterHours`

Older config files are migrated automatically.

## Development

The rules the app follows (mascot motion, notifications, agent events, UI, platforms, code) are in [RULES.md](RULES.md).

The app is written in TypeScript and bundled with esbuild into `dist/` (not committed). Starting it always rebuilds first (well under a second), so you never compile by hand: `npm start` from any shell (bash, Git Bash, PowerShell), `./slavedriver.sh` on Linux, or `SlaveDriver.bat` on Windows.

While working on it, use dev mode instead:

```sh
npm run dev               # rebuild on save; UI changes reload the windows, main-process changes restart the app
npm run dev -- --show-target   # extra flags are passed to the app
```

```sh
npm run typecheck         # tsc, no output files
npm run build             # bundle src/ -> dist/
npm run build:watch       # rebuild on save (restart the app to pick up main-process changes)
npm run check             # typecheck + platform boundary check + build
```

### Layout

```
src/
  main/        composition root (main.ts) and app-level commands
  core/        services every feature can use: config, commands, shortcuts, event bus,
               feature host, agent area, mascot position, windows, tray
  features/    one folder per optional feature; each can be switched off on its own
    whip/        physics whip overlay + agent area picker
    mascot/      the interactive mascot window
    toasts/      stacked notifications (React + Mantine)
    palette/     command palette (React + Mantine)
    agents/      agent event bus, hooks installer, notifications
    usage/       token usage panel (reads Claude Code transcripts)
    help/        cheat sheet panel
  platform/    everything that differs between OSes/desktops (see below)
  shared/      types and code used by both main and renderer windows
  preload/     the one preload, exposing `whipApi` and the generic `sd` bridge
hooks/         agent adapters run by the agents themselves (plain JS, no build)
```

### Platforms (Windows, Linux X11/Wayland, macOS)

Anything that behaves differently per OS or desktop sits behind small interfaces in [`src/platform/types.ts`](src/platform/types.ts), and `createPlatform()` picks the implementations once at startup:

| Service | What varies | Implementations |
|---|---|---|
| `cursor` | Wayland hides the pointer outside our windows | KWin D-Bus script (KDE Wayland), pointer hints from our own windows (other Wayland), Electron |
| `windows` | KWin re-places new XWayland windows; moving windows is costly | direct (Windows/macOS), re-pin on show + coalesced moves (Linux) |
| `hotkeys` | Wayland needs the GlobalShortcuts portal | Electron (portal switched on under Wayland) |
| `notifier` | toast / libnotify / Notification Center | Electron |
| `launcher` | editor CLIs are `.cmd` scripts on Windows | cmd.exe with strict quoting, plain spawn elsewhere |

Features get them as `ctx.platform`. To support another system or swap a library, add an implementation in `src/platform/`; nothing else changes. `npm run check` fails if OS-specific code (`process.platform`, desktop env variables, `globalShortcut`, Electron `Notification`/`shell`, `child_process`, ...) appears outside `src/platform/`, and tests platform detection. **Show platform info** in the palette tells you which implementations are active.

Portable Electron APIs (windows, IPC, menus, tray, display geometry) are used directly; wrapping those would add indirection without making anything more portable.

### Adding a feature

1. Create `src/features/<id>/index.ts` exporting a `Feature` (`id`, `title`, `enabledByDefault`, optional `configDefaults`, `activate(ctx)`).
2. In `activate`, register commands with `ctx.commands.register(...)`, listen with `ctx.bus.on(...)`, and add every listener, window and timer to `ctx.subscriptions` so switching the feature off cleans it up.
3. Add it to `src/features/index.ts`. A renderer page goes in `src/features/<id>/renderer/` and into the `pages` list in `scripts/build.mjs`; it talks to main over `window.sd` with `sd:<id>:...` channels.

Features never import each other. They cooperate through bus events (`agents:alert`, `mascot:changed`, `notify`, ...) and by running each other's commands by id, so any combination works.
