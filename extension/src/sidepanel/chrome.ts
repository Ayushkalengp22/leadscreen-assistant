import type { ClickResult, FromContent, HighlightItem, ScanResult, ToContent } from '../messages';
import type { PageAdapter, Store } from './controller';

export const chromeStore: Store = {
  async get<T>(key: string, fallback: T): Promise<T> {
    const r = await chrome.storage.local.get(key);
    return (r[key] as T | undefined) ?? fallback;
  },
  async set<T>(key: string, value: T): Promise<void> {
    await chrome.storage.local.set({ [key]: value });
  },
};

/** Talks to the content script in one tab: the active tab when Preview or Capture starts. */
export class ChromePage implements PageAdapter {
  tabId: number | null = null;

  async bind(): Promise<void> {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    this.tabId = tab?.id ?? null;
  }

  private send<T>(msg: ToContent): Promise<T> {
    if (this.tabId === null) return Promise.reject(new Error('No tab'));
    return chrome.tabs.sendMessage(this.tabId, msg) as Promise<T>;
  }

  scan(): Promise<ScanResult> {
    return this.send<ScanResult>({ type: 'SCAN' });
  }
  async highlight(items: HighlightItem[]): Promise<void> {
    await this.send({ type: 'HIGHLIGHT', items });
  }
  click(key: string, fingerprint: string): Promise<ClickResult> {
    return this.send<ClickResult>({ type: 'CLICK', key, fingerprint });
  }
  async sample(): Promise<string> {
    if (this.tabId === null) await this.bind();
    return this.send<string>({ type: 'SAMPLE' });
  }

  /** Page-change notifications from the bound tab only. */
  onPageChanged(cb: () => void): () => void {
    const listener = (msg: FromContent, sender: chrome.runtime.MessageSender) => {
      if (msg?.type === 'PAGE_CHANGED' && sender.tab?.id === this.tabId) cb();
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }
}
