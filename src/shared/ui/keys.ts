/** Splits an accelerator into key names: "CommandOrControl+Alt+W" -> ["Ctrl", "Alt", "W"] (Cmd on macOS). */
export const keys = (accel: string): string[] => {
  const mac = navigator.platform.toLowerCase().startsWith('mac');
  return accel.split('+').map((k) =>
    /^(CommandOrControl|CmdOrCtrl)$/i.test(k) ? (mac ? 'Cmd' : 'Ctrl') : /^Control$/i.test(k) ? 'Ctrl' : k);
};
