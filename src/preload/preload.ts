// Sandboxed preload. It is bundled into one file, so it can import shared code.
import { contextBridge, ipcRenderer } from 'electron';
import { IPC, SD_PREFIX, type SdBridge, type WhipApi } from '../shared/ipc';

const listen = <T>(channel: string) => (cb: (v: T) => void) => {
  ipcRenderer.on(channel, (_e, v: T) => cb(v));
};

const whipApi: WhipApi = {
  onState: listen(IPC.state),
  onCursor: listen(IPC.cursor),
  onMascot: listen(IPC.mascot),
  onDrag: listen(IPC.drag),
  setTarget: (rect) => ipcRenderer.send(IPC.setTarget, rect),
  cancelTarget: () => ipcRenderer.send(IPC.cancelTarget),
  dragUpdate: (rect) => ipcRenderer.send(IPC.dragUpdate, rect),
  mascotHit: () => ipcRenderer.send(IPC.mascotHit),
};

const checked = (channel: string): string => {
  if (!channel.startsWith(SD_PREFIX)) throw new Error(`Channel must start with ${SD_PREFIX}: ${channel}`);
  return channel;
};

const sd: SdBridge = {
  send: (channel, payload) => ipcRenderer.send(checked(channel), payload),
  on: (channel, cb) => {
    ipcRenderer.on(checked(channel), (_e, v) => cb(v));
  },
};

contextBridge.exposeInMainWorld('whipApi', whipApi);
contextBridge.exposeInMainWorld('sd', sd);
