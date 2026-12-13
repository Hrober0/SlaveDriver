import { ipcMain, type IpcMainEvent } from 'electron';
import type { Disposable } from './disposable';

/** ipcMain.on that can be disposed with the feature. */
export function onIpc<T = unknown>(channel: string, fn: (e: IpcMainEvent, payload: T) => void): Disposable {
  const h = (e: IpcMainEvent, payload: T) => fn(e, payload);
  ipcMain.on(channel, h);
  return { dispose: () => ipcMain.removeListener(channel, h) };
}
