import { renderGroups, renderArchive, type MoveGroup } from './groups-view';
import { formatChatTime } from './report-format';
import { applyTheme } from './theme';
import panelTemplate from './templates/panel.html';
import type { ChatState, ObservedMessage } from './adapter';
import { styles } from './styles';
import { attachSpeakerTest } from './speaker-test';
import { createNotice } from './notice';
import type { AnalysisSummary, ReportInterval } from './analysis';
import type { DeviceCheck } from './device-types';

export type ViewState = {
  bbb?: boolean;
  participants?: string | null;
  deviceCheck?: DeviceCheck;
  active: boolean;
  ended: boolean;
  shown: boolean;
  history: boolean;
  busy: boolean;
  chat: ChatState;
  error: string;
  pip: boolean;
  pipPreferred: boolean;
  supported: boolean;
  messages: ObservedMessage[];
  analysisBusy?: boolean;
  alerts?: { text: string; urgent: boolean }[];
  startedAt?: string;
  updatedAt?: number;
  analysisError?: string;
  analysisPending?: number;
  compiledQuestions?: { archived?: boolean; lastTime?: string; questionId: string; text: string; eventIds: string[] }[];
  compiledTechnicalIssues?: { archived?: boolean; lastTime?: string; issueId: string; text: string; eventIds: string[] }[];
  analysisDueAt?: number;
  analysisSummary?: AnalysisSummary; report?: ReportInterval[];
};
type Actions = {
  moveGroup?: MoveGroup;
  toggle(): void;
  start(): void;
  stop(): void;
  history(v: boolean): void;
  pip(v: boolean): void;
  analyze(): void;
  checkDevices?(): void;
  openChat(): void;
};

export function createView(root: ShadowRoot | HTMLElement, actions: Actions, detached = false) {
  const doc = root.ownerDocument;
  root.innerHTML = panelTemplate;
  const style = doc.createElement('style');
  style.textContent = styles;
  root.prepend(style);
  const get = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>('#' + id)!;
  get('diagnostic-body').append(get('device-check'));
  const micCard = doc.createElement('div');
  micCard.className = 'diagnostic-card';
  const micTitle = doc.createElement('h2');
  micTitle.textContent = 'Микрофон';
  micCard.append(micTitle);
  micCard.append(get('mic-level'), get('mic-level-label'));
  get('diagnostic-body').insertBefore(micCard, get('device-check'));
  get('diagnostic-body').prepend(get('device-check').querySelector('.device-check-heading')!);
  const label = root.querySelector('label[for="mic-level"]');
  label?.remove();
  get('mic-level').setAttribute('aria-label', 'Уровень микрофона');
  micCard.insertBefore(get('device-mic'), get('mic-level'));
  for (const [id, title] of [['device-camera', 'Камера']]) {
    const card = doc.createElement('div');
    card.className = 'diagnostic-card';
    const heading = doc.createElement('h2');
    heading.textContent = title;
    card.append(heading, get(id));
    get('device-results').prepend(card);
  }
  const speakerCard = doc.createElement('div');
  speakerCard.className = 'diagnostic-card';
  speakerCard.append(get('speaker-test'), get('speaker-status'));
  get('diagnostic-body').append(speakerCard);

  get('open-diagnostics').onclick = () => {
    get('main-screen').hidden = true;
    get('diagnostic-screen').hidden = false;
    get('back-diagnostics').focus();
  };
  get('back-diagnostics').onclick = () => {
    get('main-screen').hidden = false;
    get('diagnostic-screen').hidden = true;
    get('open-diagnostics').focus();
  };
  const notice = createNotice(root, 'error');
  const setText = (id: string, value: string) => {
    if (get(id).textContent !== value) get(id).textContent = value;
  };
  get('launcher').onclick = actions.toggle;
  get('hide').onclick = actions.toggle;
  get('start').onclick = actions.start;
  get('stop').onclick = actions.stop;
  get('analyze').onclick = actions.analyze;
  attachSpeakerTest(get<HTMLButtonElement>('speaker-test'), get('speaker-status'));
  get('run-device-check').onclick = () => actions.checkDevices?.();
  get('history').onclick = () => actions.history(get('history').getAttribute('aria-checked') !== 'true');
  get('pip').onclick = () => actions.pip(get('pip').getAttribute('aria-checked') !== 'true');
  get('open-chat').onclick = () => {
    if (get('open-chat').dataset.supported === 'true') actions.openChat();
    else {
      get('main-screen').hidden = true;
      get('chat-screen').hidden = false;
      get('back-chat').focus();
    }
  };
  get('back-chat').onclick = () => {
    get('chat-screen').hidden = true;
    get('main-screen').hidden = false;
    get('open-chat').focus();
  };
  let messageKey = '';

  return {
    render(state: ViewState) {
      applyTheme(doc, state.bbb);
      get('platform').textContent = state.bbb
        ? 'BigBlueButton' + (state.participants ? ' · ' + state.participants + ' уч.' : '')
        : 'Яндекс Телемост';
      get('device-check').hidden = false;
      const check = state.deviceCheck;
      const checking = check?.phase === 'running';
      const volume = checking && check?.level !== undefined ? Math.min(100, Math.sqrt(check.level) * 100) : 0;
      get('mic-fill').style.transform = `scaleX(${volume / 100})`;
      get('mic-level').setAttribute('aria-valuenow', String(Math.round(volume)));
      get('device-mic').hidden = false;
      setText(
        'mic-level-label',
        checking
          ? check?.level === undefined
            ? 'Уровень недоступен'
            : 'Текущий сигнал'
          : check?.phase === 'done'
            ? 'Замер завершён'
            : 'Нажмите проверку'
      );
      const checkButton = get<HTMLButtonElement>('run-device-check');
      checkButton.disabled = checking;
      checkButton.classList.toggle('checking', checking);
      checkButton.setAttribute(
        'aria-label',
        check?.phase === 'done' ? 'Повторить проверку звука и видео' : 'Проверить звук и видео'
      );
      get('device-check').setAttribute('aria-busy', String(checking));
      setText(
        'device-status',
        checking
          ? 'Говорите 5 секунд…'
          : check?.stale
            ? 'Прошлый замер · ' +
              new Date(check.checkedAt!).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) +
              ' · повторите проверку'
            : check?.phase === 'done'
              ? 'Проверено в ' +
                new Date(check.checkedAt!).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              : 'Проверить перед парой'
      );
      get('device-results').hidden = false;
      for (const [id, result] of [
        ['device-mic', check?.microphone],
        ['device-camera', check?.camera]
      ] as const) {
        setText(
          id,
          result
            ? (result.tone === 'ok' ? '✓ ' : result.tone === 'warning' ? '! ' : '· ') + result.text
            : checking
              ? 'Проверяем…'
              : 'Ещё не проверено'
        );
        get(id).dataset.tone = check?.stale ? 'unknown' : (result?.tone ?? 'unknown');
      }
      setText(
        'device-detail',
        check?.details ||
          'Проверьте устройства во встрече и повторите проверку. Приём у студентов не проверяется.'
      );
      get('launcher').hidden = detached || state.shown;
      get('panel').hidden = !state.shown;
      get('hide').hidden = detached;
      get('launcher').setAttribute('aria-expanded', String(state.shown));
      const elapsed = state.active && state.startedAt ? Math.max(0, Math.floor((Date.now() - Date.parse(state.startedAt)) / 1000)) : 0;
      get('elapsed').hidden = !state.active;
      setText('elapsed', [Math.floor(elapsed / 3600), Math.floor(elapsed / 60) % 60, elapsed % 60].map(n => String(n).padStart(2, '0')).join(':'));
      setText('lesson', state.active ? 'Пара идёт' : state.ended ? 'Пара завершена' : 'До начала пары');
      setText(
        'chat',
        !state.active
          ? 'Сбор выключен'
          : state.chat === 'available'
            ? 'Сбор включён'
            : state.chat === 'opening'
              ? 'Открываем чат…'
              : 'Чат недоступен'
      );
      get('chat').dataset.tone = !state.active
        ? 'neutral'
        : state.chat === 'available'
          ? 'success'
          : 'warning';
      setText(
        'hint',
        state.active
          ? state.chat === 'available'
            ? 'Сбор сообщений включён.'
            : 'Откройте общий чат вручную, чтобы получать сообщения.'
          : state.ended
            ? 'Сообщения доступны до обновления вкладки. Новое занятие очистит этот список.'
            : 'Начните сбор, когда будете готовы.'
      );
      get('start').hidden = state.active;
      get('stop').hidden = !state.active;
      setText('start', state.ended ? 'Начать новую пару ↗' : 'Начать пару ↗');
      get('pip').setAttribute('aria-checked', String(state.pipPreferred));
      get<HTMLButtonElement>('pip').disabled = state.busy || !state.supported;
      setText(
        'pip-note',
        !state.supported
          ? 'Недоступно в этом браузере'
          : state.busy
            ? 'Открываем окно…'
            : state.active
              ? state.pip
                ? 'Окно открыто · можно закрыть переключателем'
                : 'Открыть отдельное окно чата'
              : 'Открыть отдельное окно чата при старте'
      );
      notice.render(
        state.error
          ? {
              key: `pip:${state.error}`,
              tone: 'warning',
              title: 'Не получилось открыть окно чата',
              message: 'Нажмите «Показать чат здесь», чтобы открыть переписку.'
            }
          : state.active && state.chat === 'unavailable'
            ? {
                key: 'chat-unavailable',
                tone: 'info',
                title: 'Чат пока недоступен',
                message: 'Откройте общий чат вручную, чтобы продолжить получать сообщения.'
              }
            : undefined
      );
      get('history').setAttribute('aria-checked', String(state.history));
      get('open-chat').dataset.supported = String(state.supported && !state.error);
      get<HTMLButtonElement>('open-chat').disabled = state.busy;
      setText(
        'open-chat',
        state.busy
          ? 'Открываем…'
          : state.pip
            ? 'Перейти к чату ↗'
            : state.supported && !state.error
              ? 'Открыть чат ↗'
              : 'Показать чат здесь'
      );
      setText('count', `Новых за занятие: ${state.messages.filter((m) => m.origin === 'observed').length}`);
      get<HTMLButtonElement>('analyze').disabled =
        (!state.active && !state.ended) || !state.analysisPending || Boolean(state.analysisBusy);
      setText(
        'analyze',
        state.analysisBusy ? 'Анализируем…' : `Анализировать сейчас (${state.analysisPending ?? 0})`
      );
      setText(
        'analysis-status',
        (state.analysisError ? state.analysisError + (state.active && state.chat === 'available' ? ' Сбор чата продолжается.' : '') : '') ||
          (state.analysisBusy
            ? 'Идёт анализ сообщений'
            : state.analysisDueAt
              ? `Следующий анализ через ${Math.max(0, Math.ceil((state.analysisDueAt - Date.now()) / 1000))} с`
              : state.updatedAt ? 'Результаты обновлены в ' + new Date(state.updatedAt).toLocaleTimeString('ru', {hour:'2-digit', minute:'2-digit'})
            : state.compiledQuestions?.length
                ? `Обобщённых вопросов: ${state.compiledQuestions.length}`
                : state.compiledTechnicalIssues?.length
                  ? `Технических проблем: ${state.compiledTechnicalIssues.length}`
                  : state.updatedAt ? 'Анализ завершён' : 'Результатов анализа пока нет')
      );
    get('report').hidden = !state.ended;
    setText('report-status', state.analysisBusy ? 'Анализируем оставшиеся сообщения…' : state.analysisError ? `Отчёт неполный: ${state.analysisError}` : state.analysisPending ? `Не обработано сообщений: ${state.analysisPending}. Повторите анализ ниже.` : state.report?.length ? `Вопросов в сообщениях: ${state.analysisSummary?.questionCount ?? 0}` : 'В обработанных сообщениях вопросов не найдено.');
    const report = get('report-intervals');
    const reportKey = JSON.stringify(state.report ?? []);
    if (report.dataset.key !== reportKey) {
      report.dataset.key = reportKey;
      report.replaceChildren(...(state.report ?? []).map(interval => {
        const details = doc.createElement('details');
        const summary = doc.createElement('summary');
        const count = interval.topics.reduce((total, topic) => total + topic.questions.reduce((n, question) => n + question.count, 0), 0);
        summary.textContent = `${interval.label} · вопросов: ${count}`;
        details.append(summary);
        for (const topic of interval.topics) {
          const heading = doc.createElement('h3'); heading.textContent = topic.label; details.append(heading);
          const list = doc.createElement('ul');
          for (const question of topic.questions) {
            const item = doc.createElement('li'); item.textContent = `${question.text}${question.count > 1 ? ` · ${question.count}` : ''}`; list.append(item);
          }
          details.append(list);
        }
        return details;
      }));
    }

      const questions = state.compiledQuestions ?? [];
      const issues = state.compiledTechnicalIssues ?? [];
      renderGroups(get('questions'), questions.filter(g => !g.archived), actions.moveGroup);
      renderGroups(get('technical-issues'), issues.filter(g => !g.archived), actions.moveGroup);
      renderArchive(get('group-archive'), [...questions, ...issues], actions.moveGroup);
      const buckets = get('question-buckets');
      const bucketKey = JSON.stringify(state.analysisSummary?.questionBuckets ?? []);
      if (buckets.dataset.key !== bucketKey) {
        buckets.dataset.key = bucketKey;
        buckets.replaceChildren(
          ...(state.analysisSummary?.questionBuckets ?? []).map((bucket) => {
            const item = doc.createElement('li');
            item.textContent = `${bucket.from}–${bucket.to}: ${bucket.questionCount}`;
            return item;
          })
        );
      }
      setText('live-alerts', (state.alerts ?? []).map(alert => alert.text).join(' · '));
      const visible = state.messages.filter((m) => state.history || m.origin === 'observed');
      setText(
        'empty',
        visible.length
          ? ''
          : state.active
            ? 'Новых сообщений пока нет'
            : state.ended
              ? 'Во время занятия новых сообщений не обнаружено'
              : 'Здесь появятся сообщения занятия'
      );
      get('empty').hidden = visible.length > 0;
      get('history-note').hidden = !state.history || !visible.some((m) => m.origin !== 'observed');
      get('limit').hidden = visible.length <= 100;
      const tail = visible.slice(-100),
        key = JSON.stringify(tail);
      if (key === messageKey) return;
      messageKey = key;
      const list = get('messages');
      const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 32,
        scrollTop = list.scrollTop;
      list.replaceChildren(
        ...tail.map((message) => {
          const li = doc.createElement('li'),
            meta = doc.createElement('div');
          meta.className = 'message-meta';
          const origin = doc.createElement('span');
          origin.textContent =
            message.origin !== 'observed'
              ? 'Доступная история'
              : message.own
                ? 'Ваше сообщение'
                : 'Новое сообщение';
          origin.className = message.origin !== 'observed' ? 'origin' : message.own ? 'own' : '';
          const time = doc.createElement('span');
          time.textContent = formatChatTime(message.platformTime ?? 'Время не указано');
          meta.append(origin, time);
          const text = doc.createElement('p');
          text.className = 'message-text';
          text.textContent = message.text;
          li.append(meta, text);
          return li;
        })
      );
      list.scrollTop = atBottom ? list.scrollHeight : scrollTop;
    }
  };
}
