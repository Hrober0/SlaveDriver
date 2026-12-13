import { Notification } from 'electron';
import type { PlatformInfo } from './info';
import type { NoticeOptions, Notifier } from './types';

/** System notifications: Windows toast notifications, macOS Notification Center, libnotify on Linux. */
class ElectronNotifier implements Notifier {
  constructor(readonly name: string) {}

  get supported(): boolean {
    return Notification.isSupported();
  }

  show(n: NoticeOptions): void {
    if (!this.supported) {
      console.log(`[notice] ${n.title}: ${n.body}`);
      return;
    }
    const note = new Notification({ title: n.title, body: n.body, silent: n.silent });
    if (n.onClick) note.on('click', n.onClick);
    note.show();
  }
}

export const createNotifier = (info: PlatformInfo): Notifier =>
  new ElectronNotifier(info.os === 'linux' ? 'libnotify' : info.os === 'windows' ? 'windows toast' : 'native');
