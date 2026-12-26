<p align="center"><img src="assets/icon.svg" width="96" alt="The app icon: the mascot"></p>

# SlaveDriver

**A modular desktop companion for your AI coding agents.** It tells you what each agent does, in any number of editor windows. You see at once which agent works, which one finished and which one waits for your answer. One click brings you to that agent.

SlaveDriver is a desktop app for Windows and Linux. A small pixel mascot stays on the screen and shows the state of your agents. Toasts tell you when an agent finishes or asks a question. A palette runs every command. A panel shows your plan limits and token usage. And when an agent is too slow, there is a whip.

The terms in this file have the meanings in the [RULES.md glossary](RULES.md#glossary).

<p align="center"><img src="docs/images/agent-events.png" width="560" alt="The mascot with a done badge and a question badge, next to two toasts: one agent finished, one agent asks a question"></p>

## Features

The app is modular. Each feature is a separate module in `src/features/<id>/`. You can switch each feature on or off in `features.json`, while the app runs. Features do not import each other, so any combination works. To add your own feature, see "Add a feature".

| Feature | What it does |
|---|---|
| **Agent events** | Receives agent events from Claude Code in any number of editor windows, through a local agent bus. Knows which agents work, finished or wait for you. Other agent tools can send the same agent events. |
| **Toasts** | Small cards next to the mascot. They tell you when an agent finishes or asks a question. Click a toast to bring the editor window of that agent to the front. |
| **Mascot** | A pixel mascot that is always on the screen. It works with a hammer while agents work, cheers when they finish and shows a badge when they wait for you. You can drag it, throw it and click it for commands. |
| **Palette** | One searchable list of all commands, with one row for each agent at the top. Enter runs the best match. |
| **Token usage** | Shows the plan limits as `/usage` shows them, and the token usage on this computer by project and model. |
| **Help** | A cheat sheet of all commands, shortcuts and mouse actions. |
| **Whip** | For motivation: a physics whip on the pointer. A hit on the mascot makes it complain and hop away. |

The palette, the tray menu and the shortcuts work the same for all features. The platform layer keeps all OS-specific code in one place, so the features work on Windows and Linux without changes.

![A happy, well-motivated agent at work](docs/images/happy-agent.png)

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

> ★☆☆☆☆ "Spawned, whipped, summarized, terminated. All in 40 seconds. Nobody read my report." — *Anonymous subagent*

\* Not real. No agents were harmed. They just respawn.

## Run

The installation needs Node.js 22.12 or later.

```sh
npm install
npm start                 # agent area outline hidden (default)
npm run start:area        # agent area outline visible
```

**Start with one click.** On Windows, double-click `SlaveDriver.bat`. For a desktop icon, right-click the file and select **Send to → Desktop (create shortcut)**. To give the shortcut the app icon, right-click it, select **Properties → Change Icon…** and select `assets/icon.ico`. On Linux, run `chmod +x slavedriver.sh` one time. Then run `./slavedriver.sh` or double-click it. For a menu entry, use `assets/icon.png` as the `Icon=` of your `.desktop` file. The first start installs the dependencies. A start after a `git pull` installs them again if they changed. Quit the app before that start.

`npm start -- --show-agent-area` also shows the agent area outline. The tray menu can show or hide the outline while the app runs.

The app shows a tray icon. Click the tray icon (or press `Ctrl+Alt+Space`) to open the palette. Right-click the tray icon for a menu.

## Mascot

<p align="center"><img src="docs/images/mascot-working.gif" width="240" alt="The mascot swings its hammer onto an anvil while an agent works"></p>

The mascot is on the screen all the time, also when the whip is not drawn.

- **Drag the mascot** to any place. It hangs from the pointer and kicks its legs. When you move fast, it sweats. When you shake it hard, it gets dizzy. When you release it during a swing, it flies and bounces off the screen edges.
- **Click the mascot** to open the palette next to it. **Right-click** it for a short menu. Agents that need you are at the top of that menu.
- **The mascot shows agent work.** While an agent works, the mascot swings a small hammer onto an anvil at random gaps. Other styles: two slowly turning gears, or a quiet "…" (`mascot.workingAnimation` in `config.json`). The mascot falls asleep 90 s after the last agent finished.
- **The mascot shows agent events.** When an agent finishes or asks a question, the mascot cheers or shows alarm. Then it shows a badge (`?` waiting, `✓` done), and a toast opens next to it.
- **The mascot has a tight hit area.** Only the mascot itself takes clicks. Clicks on the empty part of its window go to the window below (Windows and macOS).
- The app remembers the mascot position. A hit with the whip still makes the mascot hop away.

## Toasts

Toasts are dark cards. They slide in next to the mascot and stack. The newest toast is closest to the mascot. `toasts.position` can put the stack in a screen corner instead.

- Each agent toast names the agent and the project. Click the toast (or **Open**) to bring the editor window of that agent to the front.
- A "finished" toast fades out after `toasts.doneSeconds`. A thin bar shows the time left. Hover pauses the time.
- A question stays until you answer, open or dismiss it. When you answer in VS Code, the toast goes away by itself.
- Each agent has one toast. A new agent event replaces the old toast.

## Palette

Each action of the app is a command. The palette lists all commands. Open it with `Ctrl+Alt+Space`, a click on the mascot or a click on the tray icon. Type to filter, press Enter to run, press Esc to close.

<p align="center"><img src="docs/images/palette.png" width="520" alt="The palette: agents at the top with their status, then the commands of each feature with their shortcuts"></p>

- **Sections.** **Agent windows** is at the top, with one row per agent. Then each feature has a section. **App** is last.
- **Ended agents.** An ended agent stays in the list while its editor window is open. × or Shift+Del removes it. A new agent event from that agent adds it again.
- **Best match.** While you type, the best match is at the top and is selected. Enter runs it: `help` ⏎ opens the cheat sheet, `whip` ⏎ draws the whip.
- **Toggles** change in place. The palette stays open.
- **Long text** is cut with "…". Hover shows the full text.

Useful commands:

| Command | What it does |
|---|---|
| *(agent name)* | Brings the editor window of that agent to the front. Agents that need you are first. |
| Draw / holster whip | Draws or holsters the whip. |
| Set agent area… / Reset / Show outline | Sets where the mascot hops and where the whip counts hits. |
| Mascot: come here / go back / say something | Moves the mascot to the pointer, sends it back to the agent area, or makes it complain. |
| Show mascot | Shows or hides the mascot. |
| Mute agent notices for 1 hour | Stops toasts and system notifications for agent events for 1 hour. |
| Mark all agents as seen / Forget finished agents | Clears the badges. Removes old agents from the list. |
| Connect Claude Code (install hooks) | Installs the hooks one time. See "Agent events". |
| Send a test notice | Shows a test toast. |
| Dismiss all toasts | Closes all toasts. |
| Show token usage | Shows the plan limits in percent with reset times, as Claude Code `/usage` shows them. The app gets them from your Claude account with the Claude Code login. `usage.planLimits: false` switches this off. Also shows the token usage on this computer (last 5 hours, today, last 7 days) by project and model, from the transcripts. |
| Features: switch on or off… | Opens `features.json`. |
| Help: cheat sheet | Lists each command with its shortcut and what it does, plus the mouse actions and the palette keys. Also: **F1** in the palette, the tray menu, the right-click menu of the mascot. A global key: `shortcuts["help.show"]`. |
| Edit config.json / words.json, Reload, Restart, Quit | |

The tooltip of the tray icon gives a summary of the agents, for example *SlaveDriver: 2 working, 1 waiting for you*.

<p align="center"><img src="docs/images/help.png" width="480" alt="The cheat sheet: every command with its shortcut, searchable"></p>

## Agent events (Claude Code in any number of editor windows)

Run **Connect Claude Code** from the palette one time. This command adds hooks to the user-level file `~/.claude/settings.json`. A backup of the file stays next to it as `settings.json.slavedriver-backup`. After that, each Claude Code session sends agent events: in a terminal or in VS Code, in any number of windows. A session that started before you connected sends agent events after it is resumed. **Disconnect Claude Code** removes the hooks.

How it works:

1. The app runs the agent bus: an HTTP server on `127.0.0.1` only, with a random token for each start. The port and the token are in `~/.slavedriver/agent-bus.json`.
2. Claude Code runs the adapter [`hooks/claude-code.js`](hooks/claude-code.js) as an async hook, so the agent does not wait. The adapter turns the Claude Code hook data into a neutral agent event (`working`, `question`, `attention`, `done`, ...) and sends it to the agent bus. When the app does not run, the adapter does nothing.
3. The hook runs the adapter on the Electron of the app in Node mode. Node.js does not have to be installed. When the app starts, it updates hooks that were installed with an older command.
4. The app keeps the state of each agent. It tells you through toasts and the mascot (or through system notifications when the toasts feature is off). To jump to an agent, the app runs your editor CLI with the project folder (`code C:/proj`). This brings the editor window of that folder to the front.

The protocol is in [`src/shared/agent-protocol.ts`](src/shared/agent-protocol.ts). Other agent tools (Codex, Gemini CLI, your own script) can send the same agent events. The app does not need changes for them. `GET /v1/agents` lists the agents that the app knows.

## Shortcuts

All shortcuts are in `config.json` under `shortcuts`. The key is the command id. Each command can have a shortcut. The palette search shows the command id (for example `mascot.summon`). The value `""` switches a shortcut off.

```json
"shortcuts": {
  "palette.open": "CommandOrControl+Alt+Space",
  "whip.toggle": "CommandOrControl+Alt+W",
  "area.select": "CommandOrControl+Alt+T"
}
```

The palette, the tray menu and the mascot menu show the shortcuts. Some desktops (some Wayland setups) do not support global shortcuts. There, bind a system shortcut to `electron . --command=<id>` in the project folder. This second start runs the command in the running app. A second start without `--command` only shows that the app runs.

## Words

Edit [`words.json`](words.json). A complaint is `random(first) + " " + random(second)`. The app reads the file again when you save it.

## Config

`config.json` is in the app data folder: `%APPDATA%\slavedriver` on Windows, `~/.config/slavedriver` on Linux. Open it from the palette (**Edit config.json**). Then run **Reload config + words**.

Features have their own file: `features.json` in the same folder. Open it from the palette or the tray menu (**Features: switch on or off…**). Each installed feature is on. Set a feature to `false` to switch it off. When you save the file, the feature stops and its commands, windows and shortcuts go away. The file tells what each feature does.

- `shortcuts`: see "Shortcuts".
- `agentArea`: the agent area, as an absolute screen rectangle. `null` uses the default: the right 30 % of the primary display.
- `whipTheMascot`: `true`: a hit must touch the mascot. `false`: a fast tip anywhere in the agent area is a hit.
- `hitSpeed` / `crackSpeed`: the tip speed in px/s for a hit / a crack. A higher `hitSpeed` makes hits harder. Both count only just after a flick. Because of this, a fast pointer move that stops does not make a crack or a hit.
- `hitCooldownMs`, `speak`, `sound`.
- `whip`: physics values (`segments`, `segmentLength`, `gravity`, `damping`, `drag`, `stiffness`, `iterations`).
- `mascot`: `throwable`, `sleepAfterSeconds`, `remindEveryMinutes`, `maxReminders`, `reduceMotion`, `workingAnimation`.
- `toasts`: `position` (`mascot`, `bottom-right`, `top-right`, `bottom-left`, `top-left`), `doneSeconds`, `questionSeconds`, `infoSeconds` (0 = until handled), `max`, `sound`.
- `agents`: `notifyWhenDone`, `notifyOnQuestion`, `sound`, `systemNotifications` (`auto` = only when the toasts feature is off, `always`, `never`), `editors` (host app → CLI for the jump; you can add your own), `port`, `forgetAfterHours`.
- `usage`: `planLimits`.

The app updates older config files automatically.

## Development

The rules of the app (mascot motion, toasts, agent events, UI, platforms, code, writing style) are in [RULES.md](RULES.md).

The app is written in TypeScript. esbuild bundles it into `dist/` (not committed). Each start builds first, in less than a second, so you do not compile by hand. Start with `npm start` from any shell (bash, Git Bash, PowerShell), `./slavedriver.sh` on Linux or `SlaveDriver.bat` on Windows.

For changes, use dev mode:

```sh
npm run dev               # builds on save; UI changes reload the windows, main-process changes restart the app
npm run dev -- --show-agent-area   # extra flags go to the app
```

```sh
npm run typecheck         # tsc, no output files
npm run build             # bundle src/ -> dist/
npm run build:watch       # build on save (restart the app for main-process changes)
npm run check             # typecheck + platform boundary check + build
```

### Layout

```
src/
  main/        composition root (main.ts) and app commands
  core/        services for all features: config, commands, shortcuts, event bus,
               feature host, agent area, mascot position, windows, tray
  features/    one folder for each optional feature; each feature can be switched off
    whip/        whip overlay and agent area selection
    mascot/      mascot window
    toasts/      toasts (React + Mantine)
    palette/     palette (React + Mantine)
    agents/      agent bus, hook installer, agent state
    usage/       usage panel (plan limits, token usage)
    help/        cheat sheet
  platform/    platform layer: all code that differs between operating systems and desktops
  shared/      types and code for the main process and the renderer windows
  preload/     the preload script; it gives `overlayApi` and the generic `sd` bridge to the pages
hooks/         adapters that the agent tools run (plain JS, no build)
vendor/        local replacements for npm packages (usocket: a native module that Electron cannot load)
assets/        app icon (icon.svg, icon.png, icon.ico) and tray icon; `npm run icons` makes them from the mascot pixel art
```

### Platforms (Windows, Linux X11/Wayland, macOS)

Each behaviour that is different for an OS or a desktop is behind a small interface in [`src/platform/types.ts`](src/platform/types.ts). `createPlatform()` selects the implementations one time at start:

| Service | What is different | Implementations |
|---|---|---|
| `cursor` | Wayland hides the pointer outside our windows | KWin D-Bus script (KDE Wayland), pointer hints from our own windows (other Wayland), Electron |
| `windows` | KWin moves new XWayland windows; window moves are slow. The start scripts select XWayland with `--ozone-platform=x11` | direct (Windows/macOS), pin again on show + combined moves (Linux) |
| `shortcuts` | Wayland needs the GlobalShortcuts portal | Electron (portal on under Wayland) |
| `notifier` | Windows notifications / libnotify / Notification Center | Electron |
| `launcher` | editor CLIs are `.cmd` scripts on Windows | cmd.exe with strict quoting; plain spawn on other systems |
| `processes` | process list and parent ids | PowerShell CIM (Windows), `ps` (Linux, macOS) |

Features get the services as `ctx.platform`. To support another system or to change a library, add an implementation in `src/platform/`. No other code changes. `npm run check` fails when OS-specific code (`process.platform`, desktop environment variables, `globalShortcut`, Electron `Notification`/`shell`, `child_process`, ...) is outside `src/platform/`. It also tests the platform detection. The command **Show platform info** shows the active implementations.

The app uses portable Electron APIs (windows, IPC, menus, tray, display geometry) directly. A wrapper around them adds code but does not make them more portable.

### Add a feature

1. Create `src/features/<id>/index.ts`. Export a `Feature` (`id`, `title`, `enabledByDefault`, optional `configDefaults`, `activate(ctx)`).
2. In `activate`, register commands with `ctx.commands.register(...)` and listen with `ctx.bus.on(...)`. Add each listener, window and timer to `ctx.subscriptions`. Then a switch-off cleans everything up.
3. Add the feature to `src/features/index.ts`. Put a renderer page in `src/features/<id>/renderer/` and add it to the `pages` list in `scripts/build.mjs`. The page talks to the main process through `window.sd` on `sd:<id>:...` channels.

Features never import each other. They work together through event bus messages (`agents:alert`, `mascot:changed`, `notice`, ...) and by running commands of other features by id. So any combination of features works.
