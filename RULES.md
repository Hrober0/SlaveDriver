# Driver rules

How the driver (SlaveDriver) behaves, and the rules for changing it. Each rule has an id so code
can point at it (e.g. `// RULES.md M2`). Change a rule here first, then the code.

The guiding idea: **the driver lives next to your work.** It should be easy to ignore until it has
something to say, then say it once, clearly, and go quiet again.

## M: Mascot behaviour

Numbers live in [`src/features/mascot/behavior.ts`](src/features/mascot/behavior.ts).

- **M1. Still by default.** At rest nothing moves except breathing. Legs move only when the mascot
  actually moves (hop, being carried, being thrown).
- **M2. Loops are slow and small.** Anything that repeats on its own is slower than ~0.25 Hz and
  smaller than a few pixels/percent (breathing: 4.2 s cycle, under 2 % squash). No bobbing, no
  bouncing badges.
- **M3. Life comes from rare, random moments, not rhythms.** Blinks every 4 to 10 s at random,
  sometimes a double blink. A glance to the side every 25 to 70 s. Never a fixed interval.
- **M4. It falls asleep.** After `sleepAfterSeconds` (default 90) with no agent news and no touch it
  sleeps: eyes closed, slower breathing, a faint "z" now and then. It never sleeps while an agent
  works or waits for you; the countdown starts when the last one finished. Hover, drag or agent
  news wake it.
- **M5. Reactions are one-shot.** Agent news gets one short reaction (cheer: 1 hop, alarm: 2 small
  hops, a "!" for about a second), then calm. Ongoing state is shown with still badges (`?`, `✓`),
  not motion. While an agent waits, a reminder hop at most every `remindEveryMinutes` (default 5),
  at most `maxReminders` times (default 3).
- **M6. User-driven motion can be big.** When you drag, shake or throw it, it may dangle, kick,
  sweat, get dizzy. You started it, so it is not a distraction.
- **M7. Draw only as often as needed.** 60 fps only while something moves, ~15 fps calm, ~6 fps
  asleep. An idle mascot must cost next to no CPU.
- **M8. Respect reduced motion.** With the OS "reduce motion" / "show animations: off" setting (or
  `mascot.reduceMotion: "always"`) there is no breathing, glancing, hopping or swinging. Expressions
  (eyes, marks, badges) still change. "Show mascot" off hides it entirely (WCAG 2.2.2).
- **M9. Working is shown quietly.** While an agent works, the mascot keeps its eyes on the work and
  shows it with `mascot.workingAnimation`: `hammer` (default: its arm swings a hammer onto a tiny
  anvil at random 1.8 to 3.6 s gaps; the only working style that briefly needs full frame rate),
  `gears` (two small gears turning slowly, one turn per 6 s), `dots` (a quiet "…") or `none`.
  Reduced motion: drawn still.

## N: Notifications (toasts)

- **N1. One card per agent.** Newer news about an agent replaces its card.
- **N2. Cards say who.** Tool, editor and project are on every agent card, and clicking it (or
  **Open**) brings that agent's window to the front. When that fails, show why; never fail silently.
- **N3. Questions stay; news fades.** Questions and permission requests stay until handled (opened,
  dismissed, or answered in the editor, which removes the card by itself). "Finished" fades after
  `doneSeconds`; the time left is visible and pauses on hover.
- **N4. Stack near the mascot, newest closest.** At most `max` cards; the oldest goes first.
- **N5. Calm motion.** In: about 250 ms (grow, slide, fade, a slight overshoot). Out: about 200 ms
  (slide aside, fade, close the gap). Sound only for agent news, once per card.
- **N6. Fallback.** Without the toasts feature, the same news goes to system notifications.

## A: Agent events

- **A1. Agents never wait for the driver.** Hooks run async, time out fast, and exit 0 whatever
  happens. If the driver is not running, nothing happens. (The hook may wait up to a few seconds
  for the reply, once per session, while the driver looks up its window; it runs async, so Claude
  Code never waits.)
- **A2. One neutral protocol.** The app understands only the Agent Event Protocol
  ([`src/shared/agent-protocol.ts`](src/shared/agent-protocol.ts)). Each agent tool gets a small
  adapter in `hooks/`; supporting a new agent never changes the app.
- **A3. What needs you.** `question` (the agent asked something or wants a plan approved) and
  `attention` (a permission prompt) mean "needs you". `done` means it finished its turn. `working`
  clears the attention state. Claude Code's 60 s `idle_prompt` re-notification is ignored after a
  `done`, because you were already told.
- **A4. Local only.** The bus listens on 127.0.0.1 with a fresh token at every start. Agents send
  short excerpts (a few hundred characters), never whole transcripts.
- **A5. Events never carry commands.** An event names its host app (`vscode`, `cursor`, ...); which
  command opens that app comes from `config.json` (`agents.editors`), never from the event.
- **A6. Forget quietly, but not too soon.** An ended session stays listed (as *ended*) while its
  editor window is open (the window's process is looked up once per session, see
  `Processes.childOnPath`), or until the user removes it with ×. Without a known window it goes
  after `forgetAfterHours` without news. Any new event from a removed session brings it back.

## U: UI

- **U1. Dark everywhere.** Palette and toasts use the Mantine dark theme with the orange accent.
- **U2. No flashes.** A window is shown only after its new content has been painted at its final
  size, and it fades in. Hiding is instant. Popup panels get this from `PanelWindow`
  (src/core/panel-window.ts): the page clears itself before the window hides, so the next show
  starts from an empty frame and the content fades in once sized.
- **U3. Short, eased motion.** UI transitions are 120 to 300 ms and ease out. Nothing loops in the UI.
- **U4. Keyboard first.** Everything in the palette works with the keyboard; Esc always closes.

## P: Platforms

- **P1. OS differences live in `src/platform/`.** Nothing else checks `process.platform` or desktop
  env variables or uses OS-specific APIs; `npm run check` enforces it.
- **P2. Add an implementation, not an `if`.** New system or new library: a new implementation of a
  platform interface, picked in `createPlatform()`.
- **P3. Run external tools by full path, check their exit code.** (Windows `.cmd` scripts break when
  started by bare name.)

## F: Features and code

- **F1. Features are optional and independent.** Each lives in `src/features/<id>/`, is on once
  installed, can be switched off in `features.json` (then it is gone: no commands, windows or
  shortcuts), and never imports another feature. They meet through bus events and command ids.
- **F2. Everything is a command.** Any action the user can take is a command, so the palette,
  menus and shortcuts all reach it. All shortcuts are in `config.json` `shortcuts`.
- **F3. Clean up on switch-off.** Every listener, window and timer goes into `ctx.subscriptions`.
- **F4. Settings in one place.** Feature on/off in `features.json`; user settings in `config.json`
  (one section per feature, defaults in the feature); remembered state (mascot position, hidden) in
  `state.json`.
- **F5. Enter runs the best match.** While typing in the palette, the best-matching command is the
  top row and selected; on/off settings of features are not palette rows.

## T: Working on the driver (for people and coding agents)

- **T1. Ask before taking over the mouse or keyboard.** Tests that move the pointer, click or type
  on the user's machine need an explicit OK every time. Passive checks are fine: typecheck, build,
  launching the app, calling the agent bus, piping events into hooks, screenshots.
- **T2. `npm run check` passes** (typecheck, platform boundary, build) before calling work done.
- **T3. Use `npm run dev`** while changing it: UI changes reload the windows, main-process
  changes restart the app.
