// Protocol between a panel window (palette, usage, ...) and its PanelWindow in main.
// It exists to make panels open without flashing (RULES.md U2):
//  - closing: the renderer first paints an empty frame (`cleared`), only then main hides the window,
//    so the frame shown at the next open is empty instead of the old content;
//  - opening: main shows the (empty) window and sends `open`; the renderer lays out the new content
//    invisibly and reports its height (`painted`); main sizes the window and answers `sized`; only
//    then the content fades in.
export const panelChannels = (id: string) => ({
  // main -> window
  open: `sd:${id}:open`,
  close: `sd:${id}:close`,
  sized: `sd:${id}:sized`,
  // window -> main
  ready: `sd:${id}:ready`,
  painted: `sd:${id}:painted`,
  height: `sd:${id}:height`,
  cleared: `sd:${id}:cleared`,
  dismiss: `sd:${id}:dismiss`,
});

export type PanelChannels = ReturnType<typeof panelChannels>;
