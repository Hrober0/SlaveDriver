# App rules

This file gives the rules for how the app behaves and for how to change it. Each rule has an id.
Code comments refer to a rule by its id (for example `// RULES.md M2`). To change behaviour, change
the rule here first. Then change the code.

The main idea: **the app stays next to your work.** The app is easy to ignore. When it has news, it
says the news one time, clearly. Then it is quiet again.

## Glossary

Comments, docs and replies use these terms with these meanings only.

| Term | Meaning |
|---|---|
| **app** | SlaveDriver, the Electron program in this repo. The user calls it "the driver". |
| **agent** | One session of a coding agent, for example one Claude Code conversation. |
| **agent event** | One message of the Agent Event Protocol (`src/shared/agent-protocol.ts`). |
| **agent bus** | The local HTTP server in the app that receives agent events. |
| **event bus** | The typed message channel inside the app (`src/core/event-bus.ts`). Features talk through it. |
| **hook** | A command that Claude Code runs on its own events. Our hook runs the adapter. |
| **adapter** | A script that turns the hook data of one agent tool into agent events (`hooks/claude-code.js`). |
| **editor window** | The VS Code (or Cursor, Windsurf) window that an agent runs in. |
| **editor process** | The main process of the editor app. One editor process has many editor windows. Field: `host.pid`. |
| **window process** | The process that lives as long as one editor window. In VS Code, it is the extension host. Field: `windowPid`. |
| **feature** | One optional part of the app, in `src/features/<id>/`. |
| **command** | One action with an id. The palette, the menus and the shortcuts run commands. |
| **shortcut** | A global key combination bound to a command id in `config.json` `shortcuts`. |
| **palette** | The command palette window. |
| **panel** | A popup window built on `PanelWindow`: the palette, the cheat sheet, the usage panel. |
| **cheat sheet** | The panel that lists every command, shortcut and mouse action. |
| **notice** | A short message for the user (event bus message `notice`). The app shows it as a toast, or as a system notification when the toasts feature is off. |
| **toast** | One card in the toasts window. It shows one notice. |
| **system notification** | A notification of the operating system. |
| **mascot** | The pixel critter in its own window. |
| **display window** | A frameless, transparent window that covers exactly one display (`src/core/display-window.ts`). |
| **overlay** | One click-through display window per display. The overlay draws the whip. |
| **agent area** | The screen rectangle of the agent UI. Config key: `agentArea`. |
| **handle, lash, tip** | The three parts of the whip, from the hand to the end. |
| **flick** | The hand changes direction quickly (out and back). |
| **crack** | The tip moves faster than `crackSpeed` just after a flick. |
| **hit** | The tip moves faster than `hitSpeed` just after a flick and touches the mascot (or the agent area). |
| **platform layer** | `src/platform/`. All code that differs between operating systems. |
| **token range** | One time range of the token usage (5 h, today, 7 days). Type: `UsageRange`. |
| **plan limits** | The usage limits of the Claude account, in percent. |
| **token usage** | Tokens counted from the transcripts on this computer. |
| **transcript** | The `.jsonl` log of one Claude Code session in `~/.claude/projects/`. |

## M: Mascot behaviour

The numbers for these rules are in [`src/features/mascot/behavior.ts`](src/features/mascot/behavior.ts).

- **M1. Still by default.** At rest, only the breathing moves. The legs move only when the mascot
  moves (a hop, a drag, a throw).
- **M2. Loops are slow and small.** A repeated motion is slower than about 0.25 Hz. It is smaller
  than a few pixels or percent. Example: breathing has a 4.2 s cycle and less than 2 % squash. The
  mascot does not bob. Badges do not bounce.
- **M3. Life comes from rare, random moments, not from rhythms.** Blinks come at random gaps of 4
  to 10 s. Some blinks are double blinks. A glance to the side comes every 25 to 70 s. No interval
  is fixed.
- **M4. It falls asleep.** The mascot sleeps after `sleepAfterSeconds` (default 90) without agent
  events and without a touch. Asleep, it has closed eyes, slower breathing and a faint "z" at
  times. It does not sleep while an agent works or waits for you. The countdown starts when the
  last agent finished. Hover, drag and agent events wake it.
- **M5. Reactions are one-shot.** An agent event gets one short reaction: a cheer (1 hop) or an
  alarm (2 small hops and a "!" for about 1 s). Then the mascot is calm again. Still badges (`?`,
  `✓`) show the current state. While an agent waits, the mascot makes a reminder hop at most every
  `remindEveryMinutes` (default 5), and at most `maxReminders` times (default 3).
- **M6. Motion that you start can be big.** When you drag, shake or throw the mascot, it can dangle,
  kick, sweat and get dizzy. You started the motion, so it does not distract you.
- **M7. Draw only as often as necessary.** The mascot draws at 60 fps only while something moves.
  It draws at about 15 fps when calm and at about 6 fps when asleep. An idle mascot uses almost no
  CPU.
- **M8. Respect reduced motion.** The OS setting "reduce motion" (or "show animations: off") or
  `mascot.reduceMotion: "always"` stops breathing, glancing, hopping and swinging. Expressions (eyes,
  marks, badges) still change. "Show mascot" off hides the mascot fully (WCAG 2.2.2).
- **M9. Work is shown quietly.** While an agent works, the mascot looks at its work. The style is
  `mascot.workingAnimation`:
  - `hammer` (default): the arm swings a hammer onto a small anvil at random gaps of 1.8 to 3.6 s.
    Only this style needs full frame rate, and only during a swing.
  - `gears`: two small gears turn slowly (one turn per 6 s).
  - `dots`: a quiet "…".
  - `none`.

  With reduced motion, the style is drawn still.
- **M10. Only the mascot takes the pointer.** The mascot window is larger than the mascot. The hit
  area is the box of the sprite plus 5 px. Outside the hit area, clicks go through to the window
  below (Windows and macOS; Linux cannot do this).

## N: Toasts

- **N1. One toast per agent.** A new agent event replaces the toast of that agent.
- **N2. Toasts say who.** Each agent toast shows the tool, the editor and the project. A click on
  the toast (or on **Open**) brings the editor window of that agent to the front. If that fails,
  the app shows why. The app never fails silently.
- **N3. Questions stay. News fades.** A question or a permission request stays until you handle it:
  open it, dismiss it, or answer in the editor (then the toast goes away by itself). A "finished"
  toast fades after `doneSeconds`. The toast shows the time left. Hover pauses the time.
- **N4. The stack is near the mascot. The newest toast is closest.** The stack has at most `max`
  toasts. The oldest toast goes first.
- **N5. Calm motion.** In: about 250 ms (grow, slide, fade, a small overshoot). Out: about 200 ms
  (slide to the side, fade, close the gap). A sound plays only for an agent event, once per toast.
- **N6. Fallback.** When the toasts feature is off, the same news goes to system notifications.

## A: Agent events

- **A1. Agents never wait for the app.** Hooks run async. Hooks time out fast and always exit 0. If
  the app does not run, the hook does nothing. The hook can wait a few seconds for the reply, once
  per session, while the app finds the window process. Claude Code does not wait for it, because
  the hook runs async.
- **A2. One neutral protocol.** The app understands only the Agent Event Protocol
  ([`src/shared/agent-protocol.ts`](src/shared/agent-protocol.ts)). Each agent tool gets a small
  adapter in `hooks/`. Support for a new agent tool does not change the app.
- **A3. What needs you.** `question` (the agent asks something or wants a plan approved) and
  `attention` (a permission prompt) mean "needs you". `done` means that the agent finished its turn.
  `working` clears the "needs you" state. The adapter sends `working` after each tool too, so the
  state clears when you answer in the editor and do not click the mascot. The app ignores the 60 s
  `idle_prompt` reminder of Claude Code after a `done`, because you already got the news.
- **A4. Local only.** The agent bus listens on 127.0.0.1. It gets a new token at each start. Agents
  send short excerpts (a few hundred characters), never full transcripts.
- **A5. Agent events never carry commands.** An agent event names its host app (`vscode`, `cursor`,
  ...). The command that opens that app comes from `config.json` (`agents.editors`), never from the
  agent event.
- **A6. Forget quietly, but not too soon.** An ended agent stays in the list (as *ended*) while its
  window process runs, or until you remove it with ×. The app finds the window process one time
  per session (`Processes.childOnPath`). Without a known window process, the app forgets an agent
  after `forgetAfterHours` without agent events. A new agent event from a removed agent adds it
  again.
- **A7. Hooks do not need Node.js.** The hook runs the adapter on the Electron of the app in Node
  mode (`ELECTRON_RUN_AS_NODE=1`). At start, the app rewrites installed hooks that use an old
  command.

## U: UI

- **U1. Dark everywhere.** The palette and the toasts use the Mantine dark theme with the orange
  accent.
- **U2. No flashes.** A window shows only after its new content is painted at its final size. Then
  the content fades in. Hiding is immediate. Panels get this from `PanelWindow`
  (`src/core/panel-window.ts`): the page clears itself before the window hides, so the next show
  starts from an empty frame.
- **U3. Short, eased motion.** UI transitions take 120 to 300 ms and ease out. Nothing in the UI
  loops.
- **U4. Keyboard first.** Everything in the palette works with the keyboard. Esc always closes.

## P: Platforms

- **P1. OS differences are in the platform layer.** No other code reads `process.platform` or
  desktop environment variables or uses OS-specific APIs. `npm run check` enforces this.
- **P2. Add an implementation, not an `if`.** For a new system or a new library, add a new
  implementation of a platform interface. `createPlatform()` selects it.
- **P3. Run external tools by full path. Check their exit code.** Windows `.cmd` scripts fail when
  started by bare name.

## F: Features and code

- **F1. Features are optional and independent.** Each feature is in `src/features/<id>/`. An
  installed feature is on. `features.json` can switch it off. A feature that is off has no
  commands, windows or shortcuts. A feature never imports another feature. Features talk through
  the event bus and command ids.
- **F2. Everything is a command.** Each user action is a command, so the palette, the menus and the
  shortcuts can all run it. All shortcuts are in `config.json` `shortcuts`.
- **F3. Clean up on switch-off.** Each listener, window and timer goes into `ctx.subscriptions`.
- **F4. One place for each kind of setting.** Feature on/off: `features.json`. User settings:
  `config.json`, one section per feature, defaults in the feature. Remembered state (mascot
  position, mascot hidden): `state.json`.
- **F5. Enter runs the best match.** While you type in the palette, the best match is the top row
  and is selected. Feature on/off is not a palette row.

## T: Work on the app (for people and coding agents)

- **T1. Ask before you use the mouse or the keyboard.** A test that moves the pointer, clicks or
  types on the user's computer needs an explicit OK each time. Passive checks need no OK: typecheck,
  build, start of the app, calls to the agent bus, agent events piped into the hook, screenshots.
- **T2. `npm run check` passes** (typecheck, platform boundary, build) before work is called done.
- **T3. Use `npm run dev`** for changes. UI changes reload the windows. Main-process changes restart
  the app.
- **T4. Writing style.** Comments, docs and replies use a relaxed Simplified Technical English
  (ATA 100 / ASD-STE100, about 60 % strict):
  - The subject comes first. Each sentence starts with what it is about.
  - One sentence gives one piece of information.
  - One concept has one word. Use the terms of the glossary. Do not use synonyms. Field names in
    contracts use the same words as the prose.
  - A new uncommon term goes into the glossary before it is used.
  - Language is plain and exact. No vague, decorative or marketing words.
