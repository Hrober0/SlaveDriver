// Protocol between a panel (palette, usage panel, and others) and its PanelWindow in main.
// The protocol makes panels open without a flash (RULES.md U2):
//  - Close: the renderer first paints an empty frame (`cleared`). Only then main hides the window.
//    So the next open shows an empty frame, not the old content.
//  - Open: main shows the (empty) window and sends `open`. The renderer lays out the new content
//    invisibly and reports its height (`painted`). Main sets the window size and answers `sized`.
//    Only then the content fades in.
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
