import { applyTheme } from './theme';
import pipTemplate from './templates/pip.html';
import type { ChatState, ObservedMessage } from './adapter';
import { pipStyles } from './pip-styles';

export type PipMode = 'chat' | 'ai';

type Group = { lastTime?: string; text: string; eventIds: string[] };
type PipState = {
  bbb?: boolean;
  active: boolean;
  ended?: boolean;
  history: boolean;
  chat: ChatState;
  alerts?: { text: string; urgent: boolean }[];
  messages: ObservedMessage[];
  compiledQuestions?: Group[];
  compiledTechnicalIssues?: Group[];
  analysisBusy?: boolean;
  analysisError?: string;
  analysisPending?: number;
};

export function createChatView(
  doc: Document,
  initialMode: PipMode = 'chat',
  onModeChange?: (mode: PipMode) => void
) {
  doc.body.innerHTML = pipTemplate;
  const style = doc.createElement('style');
  style.textContent = pipStyles;
  doc.body.prepend(style);

  const get = <T extends HTMLElement = HTMLElement>(id: string) => doc.getElementById(id) as T;
  const chatFeed = get('feed');
  const aiFeed = get('ai-feed');
  const chatList = get('chat-messages');
  const aiStatus = get('ai-status');
  const headerStatus = get('status');
  const chatButton = get<HTMLButtonElement>('mode-chat');
  const aiButton = get<HTMLButtonElement>('mode-ai');

  let mode = initialMode;
  let latest: PipState | undefined;
  let displayedMessages: ObservedMessage[] = [];
  let messageKey = '';
  let questionsKey = '';
  let issuesKey = '';

  function renderChat(state: PipState) {
    const messages = state.messages.filter(message => state.history || message.origin === 'observed');
    get('empty').hidden = messages.length > 0;
    const key = JSON.stringify(messages);
    if (key === messageKey) return;

    const atBottom = chatFeed.scrollHeight - chatFeed.scrollTop - chatFeed.clientHeight < 32;
    const append = displayedMessages.length <= messages.length &&
      messageKey === JSON.stringify(messages.slice(0, displayedMessages.length));
    if (!append) chatList.replaceChildren();
    for (const message of messages.slice(append ? displayedMessages.length : 0)) {
      const row = doc.createElement('li');
      const text = doc.createElement('p');
      text.textContent = message.text;
      if (message.origin !== 'observed') {
        const label = doc.createElement('small');
        label.textContent = 'Доступная история';
        row.append(label);
      }
      row.append(text);
      if (message.platformTime) {
        const time = doc.createElement('span');
        time.className = 'time';
        time.textContent = message.platformTime;
        row.append(time);
      }
      chatList.append(row);
    }
    displayedMessages = messages;
    messageKey = key;
    if (atBottom) chatFeed.scrollTop = chatFeed.scrollHeight;
  }

  function renderGroups(sectionId: string, listId: string, groups: Group[], previous: string) {
    get(sectionId).hidden = groups.length === 0;
    const key = JSON.stringify(groups);
    if (key === previous) return key;
    get(listId).replaceChildren(...[...groups].reverse().map(group => {
      const row = doc.createElement('li');
      const title = doc.createElement('span');
      title.textContent = group.lastTime ? group.text + ' · ' + group.lastTime : group.text;
      const count = doc.createElement('span');
      count.className = 'group-count';
      count.textContent = String(group.eventIds.length);
      count.setAttribute('aria-label', `Число сообщений в группе: ${group.eventIds.length}`);
      row.append(title, count);
      return row;
    }));
    return key;
  }

  function renderAi(state: PipState) {
    const questions = state.compiledQuestions ?? [];
    const issues = state.compiledTechnicalIssues ?? [];
    questionsKey = renderGroups('question-section', 'ai-questions', questions, questionsKey);
    issuesKey = renderGroups('issue-section', 'ai-issues', issues, issuesKey);
    let status = '';
    if (state.analysisError) {
      status = 'Анализ не удался. Повторите в расширении.';
    } else if (state.analysisBusy) {
      status = 'Анализируем новые сообщения…';
    } else if (state.analysisPending) {
      status = 'Сообщения в очереди на анализ.';
    } else if (!questions.length && !issues.length && !state.alerts?.length) {
      status = 'Групп вопросов и жалоб пока нет.';
    }
    if (aiStatus.textContent !== status) aiStatus.textContent = status;
    aiStatus.hidden = !status;
    aiStatus.classList.toggle('has-error', Boolean(state.analysisError));
  }

  function renderMode() {
    const chat = mode === 'chat';
    chatButton.setAttribute('aria-pressed', String(chat));
    aiButton.setAttribute('aria-pressed', String(!chat));
    chatFeed.hidden = !chat;
    aiFeed.hidden = chat;
    get('chat-footnote').hidden = !chat;
    if (latest) {
      if (chat) renderChat(latest);
      else renderAi(latest);
    }
  }

  function select(next: PipMode) {
    if (mode === next) return;
    mode = next;
    renderMode();
    onModeChange?.(next);
  }

  chatButton.onclick = () => select('chat');
  aiButton.onclick = () => select('ai');
  renderMode();

  return {
    render(state: PipState) {
      applyTheme(doc, state.bbb);
      latest = state;
      const banner = get('alerts');
      const alerts = state.alerts ?? [];
      const text = alerts.map(alert => alert.text).join('\n');
      if (banner.textContent !== text) banner.textContent = text;
      banner.hidden = !alerts.length;
      banner.classList.toggle('urgent', alerts.some(alert => alert.urgent));
      const status = state.ended ? 'Пара завершена'
        : !state.active ? 'Пара не началась'
        : state.chat === 'available' ? 'Чат открыт'
        : state.chat === 'opening' ? 'Открываем чат'
        : 'Чат недоступен';
      if (headerStatus.textContent !== status) headerStatus.textContent = status;
      if (mode === 'chat') renderChat(state);
      else renderAi(state);
    }
  };
}
