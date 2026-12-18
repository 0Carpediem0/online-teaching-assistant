import { formatChatTime, formatSteps } from './report-format';
import { applyTheme } from './theme';
import { REPORT_KEY, type LessonReport, type ReportEdits, type ReportItem, type ReportStatus, type StoredReport } from './lesson-report';

type VisibleReport = Extract<StoredReport, { report: LessonReport }>;

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const actions = get('actions');
const article = get('report');
const editor = get<HTMLFormElement>('editor');
const notice = get('notice');
const summaryInput = get<HTMLTextAreaElement>('summary-input');
const nextInput = get<HTMLTextAreaElement>('next-input');
const saveButton = get<HTMLButtonElement>('save');
let current: VisibleReport | undefined;
let editing: VisibleReport | undefined;
let refreshTimer: number | undefined;

const statusLabels: Record<ReportStatus, string> = {
  '': 'Без отметки',
  answered: 'Ответили',
  'follow-up': 'Вернуться позже'
};

function textElement(tag: string, value: string, className = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = value;
  return node;
}

function byFrequency(items: ReportItem[]) {
  return [...items].sort((a, b) => b.messages.length - a.messages.length);
}

function defaultSummary({ report, narrative }: VisibleReport) {
  if (narrative?.phase === 'ready') return narrative.result.summary;
  if (!report.analyzed) return 'Короткий итог появится после обработки сообщений.';
  return [
    `Групп вопросов: ${report.questions.length}. Групп сообщений о технических проблемах: ${report.technicalIssues.length}.`,
    report.questions.length ? `Первый вопрос в списке по числу реплик: ${byFrequency(report.questions)[0].text}` : ''
  ].filter(Boolean).join(' ');
}

function defaultNextSteps({ report, edits, narrative }: VisibleReport) {
  if (narrative?.phase === 'ready' && narrative.result.nextSteps.length) {
    return narrative.result.nextSteps.join('\n');
  }
  const followUp = byFrequency(report.questions)
    .filter(item => edits.statuses[item.id] !== 'answered')
    .sort((a, b) => Number(edits.statuses[b.id] === 'follow-up') - Number(edits.statuses[a.id] === 'follow-up'))
    .slice(0, 3);
  return followUp.length
    ? followUp.map(item => `Проверить, нужно ли вернуться к вопросу: ${item.text}`).join('\n')
    : 'Можно добавить заметку о том, к чему вернуться на следующей паре.';
}

function groupList(container: HTMLElement, items: ReportItem[], statuses: ReportEdits['statuses'], emptyText: string) {
  if (!items.length) {
    container.replaceChildren(textElement('p', emptyText, 'muted'));
    return;
  }
  container.replaceChildren(...byFrequency(items).map(item => {
    const row = textElement('div', '', 'item');
    const times = [...new Set(item.messages.map(message => formatChatTime(message.time)).filter(Boolean))];
    const mark = statuses[item.id];
    const parts = [`Реплик: ${item.messages.length}`, item.lastTime ? 'Последняя реплика: ' + formatChatTime(item.lastTime) : times.length > 1 ? times[0] + ' - ' + times[times.length - 1] : times[0], mark && statusLabels[mark]].filter(Boolean);
    const details = document.createElement('details');
    details.append(textElement('summary', 'Исходные сообщения'));
    const list = document.createElement('ul');
    for (const message of item.messages) {
      list.append(textElement('li', [formatChatTime(message.time), message.text].filter(Boolean).join(' · ')));
    }
    details.append(list);
    row.append(textElement('p', item.text, 'item-title'), textElement('p', parts.join(' · '), 'item-meta'), details);
    return row;
  }));
}

function formatDate(report: LessonReport) {
  const day = new Intl.DateTimeFormat('ru', { dateStyle: 'long', timeZone: report.timeZone });
  const hour = new Intl.DateTimeFormat('ru', { timeStyle: 'short', timeZone: report.timeZone });
  const start = new Date(report.startedAt);
  const end = new Date(report.endedAt);
  const closingTime = day.format(start) === day.format(end)
    ? hour.format(end)
    : `${day.format(end)}, ${hour.format(end)}`;
  return `${day.format(start)}, ${hour.format(start)} → ${closingTime}`;
}

function render() {
  applyTheme(document, (editing ?? current)?.report.bbb);
  window.clearTimeout(refreshTimer);
  const showReport = Boolean(current && !editing);
  article.hidden = !showReport;
  actions.hidden = !showReport;
  editor.hidden = !editing;
  if (editing) {
    notice.textContent = current?.report.id === editing.report.id ? '' : 'Открытый отчёт уже заменён или удалён.';
    saveButton.disabled = current?.report.id !== editing.report.id;
    return;
  }
  if (!current) {
    notice.textContent = 'Сохранённого отчёта пока нет. Он появится после завершения занятия.';
    return;
  }
  const { report, edits, narrative } = current;
  const remaining = report.collected - report.analyzed;
  const timeLeft = (report.processingUntil ?? 0) - Date.now();
  const processing = timeLeft > 0;
  const generationTimeLeft = narrative?.phase === 'running' ? narrative.expiresAt - Date.now() : 0;
  const waiting = [timeLeft, generationTimeLeft].filter(delay => delay > 0);
  if (waiting.length) refreshTimer = window.setTimeout(render, Math.min(...waiting) + 1);
  const generate = get<HTMLButtonElement>('generate');
  generate.hidden = processing || generationTimeLeft > 0 || narrative?.phase === 'ready' ||
    (!report.questions.length && !report.technicalIssues.length);
  const failed = narrative?.phase === 'failed' || (narrative?.phase === 'running' && generationTimeLeft <= 0);
  generate.textContent = failed ? 'Повторить генерацию' : 'Составить итог с ИИ';
  get('summary-note').textContent = generationTimeLeft > 0 ? 'ИИ составляет итог…'
    : failed ? 'Не удалось получить текст от модели. Показан отчёт по данным чата.'
    : narrative?.phase === 'ready' && edits.summary === undefined ? 'Короткий итог составлен ИИ.' : '';
  notice.textContent = processing
    ? 'Анализируем оставшиеся сообщения. Отчёт обновится автоматически.'
    : remaining
      ? ['Отчёт неполный.', report.error || 'Повторить анализ можно в расширении, пока открыта вкладка этого занятия.'].join(' ')
      : '';
  get('date').textContent = (report.bbb ? 'BigBlueButton УрФУ' : 'Яндекс Телемост') + ' · ' + formatDate(report);
  const seconds = Math.max(0, Math.round((report.endedAt - Date.parse(report.startedAt)) / 1000));
  const duration = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  get('coverage').replaceChildren(...[
    ['Длительность, мин:сек', duration], ['Собрано реплик', String(report.collected)],
    ['Обработано', String(report.analyzed)], ['Без анализа', String(remaining)]
  ].map(([label, value]) => {
    const card = document.createElement('div');
    card.append(textElement('strong', value), textElement('span', label));
    return card;
  }));
  get('coverage').classList.toggle('partial', remaining > 0);
  get('summary-note').classList.toggle('failure', failed);
  get('summary').textContent = edits.summary ?? defaultSummary(current);
  get('next-steps').textContent = formatSteps(edits.nextSteps ?? defaultNextSteps(current));
  const evidenceMissing = report.analyzed ? '' : 'Обработанных сообщений пока нет.';
  groupList(get('questions'), report.questions, edits.statuses, evidenceMissing || 'В обработанных сообщениях учебных вопросов не найдено.');
  groupList(get('issues'), report.technicalIssues, {}, evidenceMissing || 'В обработанных сообщениях технических жалоб не найдено.');
  get<HTMLButtonElement>('print').disabled = processing;
}

function applyStored(value: unknown) {
  const stored = value as StoredReport | undefined;
  current = stored && 'report' in stored ? stored : undefined;
  render();
}

get('edit').onclick = () => {
  if (!current) return;
  editing = current;
  const { report, edits } = editing;
  summaryInput.value = edits.summary ?? defaultSummary(editing);
  nextInput.value = edits.nextSteps ?? defaultNextSteps(editing);
  get('marks').replaceChildren(...byFrequency(report.questions).map(item => {
    const label = textElement('label', item.text);
    const select = document.createElement('select');
    select.dataset.questionId = item.id;
    for (const [value, display] of Object.entries(statusLabels)) select.add(new Option(display, value));
    select.value = edits.statuses[item.id] ?? '';
    label.append(select);
    return label;
  }));
  if (!report.questions.length) get('marks').textContent = 'Вопросов для отметок пока нет.';
  render();
  summaryInput.focus();
};

get('cancel').onclick = () => {
  editing = undefined;
  render();
  get('edit').focus();
};

editor.onsubmit = async event => {
  event.preventDefault();
  if (!editing) return;
  const id = editing.report.id;
  const statuses: ReportEdits['statuses'] = { ...editing.edits.statuses };
  for (const select of editor.querySelectorAll<HTMLSelectElement>('select[data-question-id]')) {
    statuses[select.dataset.questionId!] = select.value as ReportStatus;
  }
  const edits: ReportEdits = { statuses };
  if (editing.edits.summary !== undefined || summaryInput.value !== defaultSummary(editing)) edits.summary = summaryInput.value;
  if (editing.edits.nextSteps !== undefined || nextInput.value !== defaultNextSteps(editing)) edits.nextSteps = nextInput.value;
  saveButton.disabled = true;
  const response = await chrome.runtime.sendMessage({ type: 'teacher-edit-report', id, edits }).catch(() => undefined);
  if (!response?.ok) {
    saveButton.disabled = current?.report.id !== id;
    notice.textContent = 'Не удалось сохранить изменения.';
    return;
  }
  editing = undefined;
  if (current?.report.id === id) current = { ...current, edits };
  render();
  get('edit').focus();
};

get<HTMLButtonElement>('generate').onclick = async () => {
  if (!current) return;
  const button = get<HTMLButtonElement>('generate');
  button.disabled = true;
  try {
    await chrome.runtime.sendMessage({ type: 'teacher-generate-summary', reportId: current.report.id });
  } catch {
    get('summary-note').textContent = 'Не удалось запустить генерацию.';
  } finally {
    button.disabled = false;
  }
};

get('print').onclick = () => window.print();
get('delete').onclick = async () => {
  if (!current || !window.confirm('Удалить последний отчёт с этого компьютера?')) return;
  const response = await chrome.runtime.sendMessage({ type: 'teacher-delete-report', id: current.report.id }).catch(() => undefined);
  if (!response?.ok) notice.textContent = 'Не удалось удалить отчёт.';
};

let changed = false;
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes[REPORT_KEY]) return;
  changed = true;
  applyStored(changes[REPORT_KEY].newValue);
});
void chrome.storage.local.get([REPORT_KEY]).then(values => {
  if (!changed) applyStored(values[REPORT_KEY]);
}, () => { if (!changed) notice.textContent = 'Не удалось открыть сохранённый отчёт.'; });
