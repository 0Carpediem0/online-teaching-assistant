import assert from 'node:assert/strict';
import { build } from 'esbuild';

const mocks = {
  './devices': 'export const readDevices = () => ({}); export const checkDevices = async () => ({});',
  './adapter': `export class TelemostAdapter { observeChat(_status, onMessage) { globalThis.observeMessage = onMessage; return () => {}; } }`,
  './pip-view': 'export const createChatView = () => ({ render() {} });',
  './analysis': `export class AnalysisSession {
    constructor() { this.sessionId = 'test'; this.events = []; this.issues = []; }
    add(message) {
      if (message.origin !== 'observed' || this.events.some(event => event.eventId === message.eventId)) return null;
      const event = { ...message, processingStatus: 'pending', platformTime: { minuteOfDay: null } };
      this.events.push(event);
      return event;
    }
    hasPendingMessages() { return this.events.some(event => event.processingStatus === 'pending'); }
    prepareBatch() {
      const messages = this.events.filter(event => event.processingStatus === 'pending');
      for (const event of messages) event.processingStatus = 'in_flight';
      return messages.length ? { messages } : null;
    }
    serialize() { return { events: this.events }; }
    getEvents() { return this.events; }
    getDisplayQuestions() { return []; }
    getDisplayTechnicalIssues() { return this.issues; }
    getSummary() { return {}; }
    getReport() { return []; }
    getResults() { return []; }
    accept(request, response) {
      request.messages.forEach(event => event.processingStatus = 'analyzed');
      this.issues.push(...response.compiledTechnicalIssues);
    }
    retry(request) { request.messages.forEach(event => event.processingStatus = 'pending'); }
  }`
};
const output = await build({
  entryPoints: ['src/content.ts'],
  loader: { '.html': 'text' },
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  plugins: [
    {
      name: 'lifecycle-mocks',
      setup(api) {
        api.onResolve({ filter: /^\.\/(devices|adapter|pip-view|analysis)$/ }, (args) => ({
          path: args.path,
          namespace: 'mock'
        }));
        api.onLoad({ filter: /.*/, namespace: 'mock' }, (args) => ({
          contents: mocks[args.path],
          loader: 'js'
        }));
      }
    }
  ]
});
const callbacks = new Map();
let nextId = 0,
  analysisRequests = 0,
  command,
  openedWindows = 0,
  focusedWindows = 0,
  closeChat;
let lastDelay;
let providerResponse;
const reports = [];
globalThis.window = {
  setInterval: () => ++nextId,
  clearInterval() {},
  addEventListener() {},
  setTimeout: (callback, delay) => {

    if (delay === 0 || delay > 600) lastDelay = delay;
    const id = ++nextId;
    callbacks.set(id, callback);
    return id;
  },
  clearTimeout: (id) => callbacks.delete(id),
  documentPictureInPicture: {
    async requestWindow() {
      openedWindows++;
      return {
        document: {},
        focus() {
          focusedWindows++;
        },
        addEventListener(name, callback) {
          if (name === 'pagehide') closeChat = callback;
        },
        close() {
          closeChat?.();
        }
      };
    }
  }
};
globalThis.location = { origin: 'https://telemost.yandex.ru' };
globalThis.chrome = {
  runtime: {
    onMessage: {
      addListener: (listener) => {
        command = listener;
      }
    },
    sendMessage: async (message) => {
      if (message.type === 'teacher-technical') {
        assert.equal(message.request.messages.length, 3);
        return {ok:true, result:{signals:['sound','none','none']}};
      }
      if (message.type === 'teacher-save-report') reports.push(message.report);
      if (message.type !== 'teacher-run-analysis') return { ok: true };
      analysisRequests++;
      return providerResponse ? providerResponse(message.request) : { ok: false, error: 'service_unavailable' };
    }
  }
};
new Function(Buffer.from(output.outputFiles[0].contents).toString())();
const send = (name) => command({ type: 'teacher-command', command: name }, {}, () => {});
send('start');
observeMessage({ eventId: 'q1', text: 'Когда сдавать работу?', origin: 'observed' });
assert.equal(callbacks.size, 2, 'Планируются оба независимых анализа');
assert.ok(lastDelay >= 11_900 && lastDelay <= 12_000);
const pending = [...callbacks.values()][0];
send('stop');
assert.equal(callbacks.size, 0, 'Завершение занятия должно отменить таймер');
pending(); // Уже начатый анализ не должен дублироваться.
assert.equal(analysisRequests, 1, 'После завершения запускается анализ оставшихся сообщений');
await new Promise(resolve => setTimeout(resolve, 0));
send('analyze');
assert.equal(analysisRequests, 2, 'После ошибки анализ можно повторить');
console.log('Analysis lifecycle check passed');

const request = (name, value) =>
  new Promise((resolve) => command({ type: 'teacher-command', command: name, value }, {}, resolve));
let state = await request('chat');
assert.equal(state.active, false, 'Открытие чата не начинает новую пару');
assert.equal(state.ended, true);
assert.equal(state.messages.length, 1, 'Собранные сообщения сохраняются');
assert.equal(state.pip, true);
assert.equal(state.pipPreferred, false, 'Разовое открытие сохраняет настройку');
assert.equal(openedWindows, 1);
state = await request('chat');
assert.equal(openedWindows, 1, 'Повторное открытие использует существующее окно');
assert.equal(focusedWindows, 1);
state = await request('history', true);
assert.equal(state.history, true);
assert.equal(state.pip, true, 'История не закрывает чат');
closeChat();
state = await request('state');
assert.equal(state.pip, false);
assert.equal(state.pipPreferred, false);
assert.equal(state.ended, true, 'Закрытие чата не меняет состояние пары');
assert.equal(state.history, true);
console.log('Chat command check passed: retained messages, focus, independent history and close lifecycle.');

await request('pip', true);
await request('start');
closeChat();
state = await request('state');
assert.equal(state.active, true);
assert.equal(state.pipPreferred, true, 'Крестик не меняет настройку запуска');

const originalNow = Date.now;
let now = 100_000;
Date.now = () => now;
try {
  const submitted = [];
  let release;
  providerResponse = batch => {
    submitted.push(batch.messages.map(event => event.eventId));
    if (submitted.length === 1) return new Promise(resolve => { release = resolve; });
    return { ok: true, result: { compiledTechnicalIssues: [] } };
  };

  observeMessage({ eventId: 'live-1', text: 'Не слышно преподавателя', origin: 'observed' });
  assert.equal(lastDelay, 12_000);
  state = await request('state');
  assert.equal(state.compiledTechnicalIssues.length, 0, 'Классификация зависит от модели');
  now += 4_000;
  observeMessage({ eventId: 'live-2', text: 'Где скачать материалы?', origin: 'observed' });
  observeMessage({ eventId: 'live-2', text: 'Где скачать материалы?', origin: 'observed' });
  assert.equal((await request('state')).analysisDueAt, 112_000, 'Входящие сообщения не сдвигают дедлайн');
  now += 8_000;
  [...callbacks.values()][0]();
  assert.deepEqual(submitted, [['live-1', 'live-2']]);

  observeMessage({ eventId: 'live-3', text: 'Есть ли пример?', origin: 'observed' });
  assert.equal(callbacks.size, 1, 'Остался только таймер быстрых уведомлений');
  const [fastId, fast] = [...callbacks.entries()][0];
  callbacks.delete(fastId);
  fast();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.match((await request('state')).alerts[0].text, /Звук/);
  now += 12_500;
  release({ ok: true, result: { compiledTechnicalIssues: [{
    issueId: 'sound', text: 'Преподавателя не слышно', eventIds: ['live-1'], topicId: null
  }] } });
  await new Promise(resolve => setTimeout(resolve, 0));
  state = await request('state');
  assert.equal(state.compiledTechnicalIssues[0].issueId, 'sound');
  assert.match(state.alerts[0].text, /Звук/);
  assert.equal(lastDelay, 0, 'Готовый пакет отправляется сразу после текущего запроса');
  [...callbacks.values()].at(-1)();
  assert.deepEqual(submitted, [['live-1', 'live-2'], ['live-3']]);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(callbacks.size, 1, 'Остался только таймер скрытия уведомления');
  console.log('Short batches and model-only technical classification passed');
} finally {
  Date.now = originalNow;
}

let finishPrevious;
providerResponse = () => new Promise(resolve => { finishPrevious = resolve; });
observeMessage({ eventId: 'late', text: 'Как сдавать?', origin: 'observed' });
await request('stop');
const previous = reports.at(-1);
assert.ok(previous.processingUntil);
await request('start');
finishPrevious({ ok: true, result: { compiledTechnicalIssues: [] } });
await new Promise(resolve => setImmediate(resolve));
assert.equal(reports.at(-1).analyzed, previous.collected);
assert.equal(reports.at(-1).processingUntil, undefined);
assert.equal((await request('state')).messages.length, 0);

let failLate;
providerResponse = () => new Promise(resolve => { failLate = resolve; });
observeMessage({ eventId: 'failed', text: 'Почему?', origin: 'observed' });
await request('stop');
await request('start');
failLate({ ok: false, error: 'service_unavailable' });
await new Promise(resolve => setImmediate(resolve));
assert.equal(reports.at(-1).analyzed, 0);
assert.ok(reports.at(-1).error);
assert.equal(reports.at(-1).processingUntil, undefined);
assert.equal((await request('state')).analysisError, '');
console.log('Проверено завершение предыдущей пары при успехе и отказе сервера');
