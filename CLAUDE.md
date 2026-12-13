# SlaveDriver ("the driver")

SlaveDriver is an Electron desktop overlay. It has a mascot, a physics whip, a command palette and
toasts for coding agents in any number of VS Code windows.

- Read [RULES.md](RULES.md) before you change behaviour, motion, toasts or structure. Cite the rule
  id in a code comment when a value implements a rule.
- Write comments, docs and replies in the style of RULES.md T4. Use the terms of the RULES.md
  glossary.
- The layout and the steps to add a feature are in README.md, section "Development".
- Run `npm run check` before you call work done.
- Do not run tests that move the mouse, click or type without an OK from the user (RULES.md T1).
