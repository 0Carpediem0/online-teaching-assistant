import type { ChatState, ObservedMessage, PlatformAdapter } from './adapter';

export function isBBB() {
  return /^lmsbbb\d*\.dit\.urfu\.ru$/i.test(location.hostname) &&
    location.pathname.startsWith('/html5client/');
}

export async function bbbSessionKey(): Promise<string | undefined> {
  try {
    const token = new URLSearchParams(location.search).get('sessionToken') ||
      sessionStorage.getItem('BBB_sessionToken');
    if (!token) return;
    const bytes = new TextEncoder().encode(JSON.stringify([location.origin, token]));
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return;
  }
}

export function participantCount() {
  return document.querySelector('[data-test-users-count]')?.getAttribute('data-test-users-count');
}

const rowSelector = '[data-test="chatMessageItem"][data-message-type="default"]';
const contentSelector = '.chat-message-content[data-chat-message-id]';

function publicChat() {
  if (!document.querySelector('[data-test="chatTitle"] [data-test="hidePublicChat"]')) return null;
  return document.querySelector('[data-test="chatMessages"]');
}

function readRow(row: Element) {
  const content = row.querySelector(contentSelector);
  const id = content?.getAttribute('data-chat-message-id');
  const body = content?.querySelector('[data-test="messageContent"]');
  if (!id || !body || !content) return;
  const copy = body.cloneNode(true) as Element;
  copy.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
  copy.querySelectorAll('img[alt]').forEach(img => img.replaceWith(img.getAttribute('alt')!));
  const text = copy.textContent?.trim();
  if (!text) return;
  // BBB omits the header on consecutive messages from the same user.
  const header = row.querySelector('[role="listitem"]:not(.chat-message-content)')?.firstElementChild;
  const author = header?.firstElementChild?.textContent?.trim();
  const time = header?.lastElementChild ?? content.lastElementChild;
  const platformTime = time?.hasAttribute('data-chat-message-id') ? undefined
    : time?.textContent?.match(/\b\d{1,2}:\d{2}(?:\s?[AP]M)?\b/i)?.[0];
  return { id, text, author, platformTime };
}

export class BBBAdapter implements PlatformAdapter {
  constructor(private readonly restored: ObservedMessage[] = []) {}

  observeChat(listener: (state: ChatState) => void, onMessage?: (m: ObservedMessage) => void) {
    let chat: Element | null | undefined;
    let opened = false;
    let highWater = -1;
    let self = '';
    const seen = new Set<string>();
    const authors = new Map<number, string>();
    for (const message of this.restored) {
      if (message.sourceId) seen.add(message.sourceId);
      if (message.sequence !== undefined) {
        highWater = Math.max(highWater, message.sequence);
        if (message.author) authors.set(message.sequence, message.author);
      }
    }
    const scan = (rows: Iterable<Element>, origin: ObservedMessage['origin']) => {
      const previousMax = highWater;
      for (const row of rows) {
        const sequence = Number(row.getAttribute('data-sequence') ?? NaN);
        const id = row.querySelector(contentSelector)?.getAttribute('data-chat-message-id');
        if (id && seen.has(id)) continue;
        const data = readRow(row);
        if (!data) continue;
        seen.add(data.id);
        const author = data.author || authors.get(sequence - 1);
        if (Number.isFinite(sequence)) {
          highWater = Math.max(highWater, sequence);
          if (author) authors.set(sequence, author);
        }
        onMessage?.({
          sourceId: data.id, sequence: Number.isFinite(sequence) ? sequence : undefined,
          eventId: crypto.randomUUID(), text: data.text, platformTime: data.platformTime,
          author, own: !!self && author === self,
          authorEvidence: data.author ? 'explicit' : author ? 'inferred' : 'unknown',
          observedAt: new Date().toISOString(),
          origin: origin === 'observed' && sequence <= previousMax ? 'recovered' : origin
        });
      }
    };
    const observer = new MutationObserver(records => {
      if (!chat || publicChat() !== chat) return;
      const rows = new Set<Element>();
      for (const record of records) {
        const target = record.target instanceof Element ? record.target : record.target.parentElement;
        const parent = target?.closest(rowSelector);
        if (parent) rows.add(parent);
        for (const node of record.addedNodes) {
          if (!(node instanceof Element)) continue;
          if (node.matches(rowSelector)) rows.add(node);
          else node.querySelectorAll(rowSelector).forEach(row => rows.add(row));
        }
      }
      scan([...rows].filter(row => chat?.contains(row)), 'observed');
    });
    const inspect = () => {
      self = document.querySelector('[data-test="userListItemCurrent"]')?.getAttribute('aria-label') || self;
      const next = publicChat();
      if (chat === next) return;
      observer.disconnect();
      chat = next;
      listener(chat ? 'available' : 'unavailable');
      if (!chat) return;
      observer.observe(chat, { childList: true, subtree: true, characterData: true });
      scan(chat.querySelectorAll(rowSelector), opened ? 'recovered' : 'initial');
      opened = true;
    };
    inspect();
    const timer = window.setInterval(inspect, 800);
    return () => {
      if (chat && publicChat() === chat) scan(chat.querySelectorAll(rowSelector), 'observed');
      observer.disconnect();
      window.clearInterval(timer);
    };
  }
}
