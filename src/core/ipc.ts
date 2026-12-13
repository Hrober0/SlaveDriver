import { ipcMain, type IpcMainEvent } from 'electron';
import type { Disposable } from './disposable';

/** An ipcMain.on listener that the feature can dispose. */
export function onIpc<T = unknown>(channel: string, fn: (e: IpcMainEvent, payload: T) => void): Disposable {
  const h = (e: IpcMainEvent, payload: T) => fn(e, payload);
  ipcMain.on(channel, h);
  return { dispose: () => ipcMain.removeListener(channel, h) };
}
