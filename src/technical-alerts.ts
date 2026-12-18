import type { ObservedMessage } from './adapter';
import { batchLimit, categories, validSignals, type Signal } from './technical-signals';

type Incident = {
  authors: Set<string>;
  count: number;
  expires: number;
  recovered: boolean;
};

const waitMs = 600;
const lifetime = 60_000;

export class TechnicalAlerts {
  private incidents = new Map<keyof typeof categories, Incident>();
  private queue: { message: ObservedMessage; received: number }[] = [];
  private timer?: number;
  private expiry?: number;
  private busy = false;
  private stopped = false;
  private unavailable = false;

  constructor(private render: () => void) {}

  add(message: ObservedMessage) {
    if (this.stopped || message.origin !== 'observed') return;
    this.queue.push({ message, received: Date.now() });
    this.schedule();
  }

  private schedule() {
    if (this.stopped || this.busy || this.timer !== undefined || !this.queue.length) return;
    this.timer = window.setTimeout(() => {
      this.timer = undefined;
      void this.flush();
    }, Math.max(0, this.queue[0].received + waitMs - Date.now()));
  }

  private async flush() {
    if (this.stopped) return;
    this.busy = true;
    const batch = this.queue.splice(0, batchLimit);
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'teacher-technical',
        request: { messages: batch.map(({ message }) => message.text.slice(0, 4000)) }
      });
      if (this.stopped) return;
      if (response?.ok && response.result?.enabled === false) {
        this.stop();
        return;
      }
      const signals = response?.result?.signals;
      if (!response?.ok || !validSignals(signals, batch.length)) throw new Error();
      this.unavailable = false;
      signals.forEach((signal, i) => this.apply(signal, batch[i].message));
      this.refresh();
      console.debug('Быстрый анализ', {
        messages: batch.length, elapsedMs: Date.now() - batch[0].received
      });
    } catch {
      if (!this.stopped) {
        this.unavailable = true;
        this.render();
      }
    } finally {
      this.busy = false;
      this.schedule();
    }
  }

  private apply(signal: Signal, message: ObservedMessage) {
    if (signal === 'none') return;
    const recovered = signal.startsWith('ok_');
    const key = (recovered ? signal.slice(3) : signal) as keyof typeof categories;
    const now = Date.now();
    let issue = this.incidents.get(key);
    const author = message.author?.trim();
    if (recovered) {
      if (!issue || issue.recovered || issue.expires <= now) return;
      if (author) issue.authors.delete(author);
      if (issue.authors.size) return;
      issue.recovered = true;
      issue.expires = now + 6000;
      return;
    }
    if (!issue || issue.recovered || issue.expires <= now) {
      issue = { authors: new Set(), count: 0, expires: 0, recovered: false };
      this.incidents.set(key, issue);
    }
    if (author) issue.authors.add(author);
    issue.count++;
    issue.expires = now + lifetime;
  }

  private refresh() {
    window.clearTimeout(this.expiry);
    const now = Date.now();
    for (const [key, issue] of this.incidents) {
      if (issue.expires <= now) this.incidents.delete(key);
    }
    if (this.incidents.size) {
      const next = Math.min(...Array.from(this.incidents.values(), item => item.expires));
      this.expiry = window.setTimeout(() => this.refresh(), next - now);
    }
    this.render();
  }

  snapshot() {
    const alerts: { key: string; urgent: boolean; text: string }[] = Array.from(this.incidents, ([key, issue]) => {
      const urgent = issue.authors.size >= 2 && !issue.recovered;
      const label = issue.recovered ? 'сообщили о восстановлении'
        : urgent ? 'жалобы от нескольких участников (' + issue.authors.size + ')'
        : 'жалоб: ' + issue.count;
      return { key, urgent, text: categories[key] + ' · ' + label };
    }).sort((a, b) => Number(b.urgent) - Number(a.urgent));
    if (this.unavailable) alerts.push({ key: 'status', urgent: false, text: 'Быстрые уведомления недоступны' });
    return alerts;
  }

  stop() {
    this.stopped = true;
    this.queue.length = 0;
    this.incidents.clear();
    this.unavailable = false;
    window.clearTimeout(this.timer);
    window.clearTimeout(this.expiry);
  }
}
