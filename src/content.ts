import { checkDevices, readDevices } from './devices';
import { buildLessonReport } from './lesson-report';
import type { DeviceCheck } from './device-types';
import { BBBAdapter, isBBB, participantCount } from './bbb';
import { TelemostAdapter, type ObservedMessage, type ChatState } from './adapter';
import { createChatView, type PipMode } from './pip-view';
import { AnalysisSession, type AnalysisResponse } from './analysis';

const ANALYSIS_BATCH_WAIT_MS = 12_000;

function describeAnalysisError(code: string): string {
  switch (code) {
    case 'unauthorized': return 'Не принят ключ доступа к серверу. Проверьте параметры расширения.';
    case 'model_provider_http_error': return 'API модели вернул ошибку. Проверьте ключ, баланс и выбранную модель.';
    case 'model_provider_unavailable': return 'Не удалось связаться с API модели. Проверьте сеть и журналы backend.';
    case 'invalid_request':
      return 'Сервис отклонил пакет сообщений (400).';
    case 'invalid_model_json':
    case 'invalid_model_response':
      return 'Модель вернула ответ не по схеме. Повторите анализ.';
    case 'model_timeout':
    case 'request_timeout':
      return 'Модель не ответила за 2 минуты. Повторите анализ меньшим пакетом.';
    case 'ollama_unavailable':
    case 'ollama_http_error':
      return 'Ollama недоступна или не нашла модель. Проверьте терминал сервиса.';
    default:
      return 'Локальный сервис недоступен или ответ не принят. Проверьте терминал и повторите.';
  }
}

const context = window as Window & { teacherAssistantStarted?: boolean };
const bbb = isBBB();
if (!context.teacherAssistantStarted && (bbb || location.origin === 'https://telemost.yandex.ru')) {
  context.teacherAssistantStarted = true;
  let active = false,
    shown = false,
    history = false,
    busy = false,
    ended = false,
    error = '',
    pipPreferred = false;
  let chat: ChatState = 'unavailable',
    messages: ObservedMessage[] = [],
    stop: (() => void) | undefined;
  let analysisSession: AnalysisSession | undefined;
  let endedAt: number | undefined;
  let analysisDeadline: number | undefined;
  let analysisBusy = false,
    analysisError = '';
  let analysisTimer: number | undefined, analysisDueAt: number | undefined;
  let deviceCheck: DeviceCheck = { phase: 'idle' };
  let deviceState = JSON.stringify(readDevices());
  const deviceTimer = window.setInterval(() => {
    const next = JSON.stringify(readDevices());
    if (
      deviceCheck.phase === 'done' &&
      (next !== deviceState || Date.now() - (deviceCheck.checkedAt || 0) > 30000)
    )
      deviceCheck.stale = true;
    deviceState = next;
  }, 500);
  window.addEventListener('message', (event) => {
    if (event.origin !== location.origin || event.data?.type !== 'teacher-device-changed') return;
    if (deviceCheck.phase === 'done') deviceCheck.stale = true;
  });
  window.addEventListener('pagehide', () => clearInterval(deviceTimer), { once: true });
  let pipMode: PipMode = 'chat';
  let pip: Window | undefined, pipView: ReturnType<typeof createChatView> | undefined;
  const api = (
    window as Window & {
      documentPictureInPicture?: { requestWindow(o: { width: number; height: number }): Promise<Window> };
    }
  ).documentPictureInPicture;
  let openingCancelled = false;
  function persistLesson() {
    if (!chrome.storage) return;
    void chrome.runtime.sendMessage({
      type: 'lesson-save', request: active ? analysisSession?.serialize() : null
    }).then(ok => {
      if (!ok) console.warn('Не удалось сохранить состояние пары');
    }).catch(() => console.warn('Хранилище пары недоступно'));
  }
  const actions = {
    toggle: () => {
      shown = !shown;
      render();
    },
    start: (restored?: AnalysisSession) => {
      if (active) return;
      clearAnalysisTimer();
      messages = restored?.getEvents().map(event => ({
        eventId: event.eventId, observedAt: event.observedAt, text: event.text,
        platformTime: event.platformTime.raw, own: false, origin: 'observed', authorEvidence: 'unknown'
      })) ?? [];
      analysisSession = restored ?? new AnalysisSession();
      analysisBusy = false;
      analysisDeadline = undefined;
      analysisError = '';
      error = '';
      active = true;
      persistLesson();
      if (analysisSession.hasPendingMessages()) scheduleAnalysis();
      ended = false;
      endedAt = undefined;
      stop = (bbb ? new BBBAdapter() : new TelemostAdapter()).observeChat(
        (chatState) => {
          chat = chatState;
          render();
        },
        (message) => {
          messages.push(message);
          if (analysisSession?.add(message)) {
            persistLesson();
            scheduleAnalysis();
          }
          render();
        }
      );
      render();
    },
    stop: () => {
      if (!active) return;
      clearAnalysisTimer();
      stop?.();
      stop = undefined;
      active = false;
      ended = true;
      persistLesson();
      endedAt = Date.now();
      render();
      if (!analysisBusy) runAnalysis();
    },
    history: (v: boolean) => {
      history = v;
      render();
    },
    pip: async (v: boolean) => {
      if (!v) {
        openingCancelled = true;
        error = '';
        pip?.close();
        render();
        return;
      }
      if (busy || pip || !api) return;
      openingCancelled = false;
      busy = true;
      error = '';
      render();
      try {
        const opened = await api.requestWindow({ width: 320, height: 420 });
        if (openingCancelled) {
          opened.close();
          return;
        }
        pip = opened;
        pip.document.title = 'Чат занятия';
        pipView = createChatView(pip.document, pipMode, mode => { pipMode = mode; });
        pip.addEventListener(
          'pagehide',
          () => {
            pip = undefined;
            pipView = undefined;
            render();
          },
          { once: true }
        );
      } catch {
        error = 'Не удалось открыть окно. Вернитесь во встречу и попробуйте ещё раз.';
      } finally {
        busy = false;
        render();
      }
    }
  };
  function clearAnalysisTimer() {
    if (analysisTimer !== undefined) window.clearTimeout(analysisTimer);
    analysisTimer = undefined;
    analysisDueAt = undefined;
  }
  function scheduleAnalysis() {
    if (!active || analysisError) return;
    analysisDueAt ??= Date.now() + ANALYSIS_BATCH_WAIT_MS;
    if (analysisBusy || analysisTimer !== undefined) return;

    const timer = window.setTimeout(() => {
      if (analysisTimer !== timer) return;
      clearAnalysisTimer();
      runAnalysis();
    }, Math.max(0, analysisDueAt - Date.now()));
    analysisTimer = timer;
  }
  async function saveReport() {
    if (endedAt === undefined || !analysisSession) return false;
    const report = buildLessonReport(analysisSession, endedAt, analysisDeadline, analysisError);
    if (bbb) report.bbb = true;
    try {
      const saved = (await chrome.runtime.sendMessage({ type: 'teacher-save-report', report }))?.ok === true;
      if (saved && !report.processingUntil && (report.questions.length || report.technicalIssues.length)) {
        void chrome.runtime.sendMessage({ type: 'teacher-generate-summary', reportId: report.id }).catch(() => undefined);
      }
      return saved;
    } catch {
      return false;
    }
  }
  function runAnalysis(reply?: (value: unknown) => void) {
    if ((!active && !ended) || analysisBusy || !analysisSession) {
      reply?.(snapshot());
      return;
    }
    const session = analysisSession,
      request = session.prepareBatch();
    if (!request) {
      reply?.(snapshot());
      return;
    }
    clearAnalysisTimer();
    if (active && session.hasPendingMessages()) analysisDueAt = Date.now();
    analysisBusy = true;
    analysisDeadline = Date.now() + 130_000;
    analysisError = '';
    render();
    if (ended && reply) void saveReport();
    void chrome.runtime
      .sendMessage({ type: 'teacher-run-analysis', request })
      .then((response: { ok: boolean; result?: AnalysisResponse; error?: string }) => {
        if (!response.ok || !response.result) throw new Error(response.error);
        session.accept(request, response.result);
        if (active && analysisSession === session) persistLesson();
      })
      .catch((failure: Error) => {
        session.retry(request);
        if (analysisSession === session) {
          analysisError = describeAnalysisError(failure.message);
        }
      })
      .finally(() => {
        if (analysisSession === session) {
          analysisBusy = false;
          analysisDeadline = undefined;
          if (analysisError) {
            clearAnalysisTimer();
          } else if (session.hasPendingMessages()) {
            if (ended) runAnalysis();
            else scheduleAnalysis();
          }
          render();
          if (ended) void saveReport();
        }
        reply?.(snapshot());
      });
  }
  function snapshot() {
    return {
      bbb,
      participants: bbb ? participantCount() : undefined,
      deviceCheck,
      active,
      ended,
      shown: true,
      history,
      busy,
      chat,
      error,
      pip: Boolean(pip),
      pipPreferred,
      supported: Boolean(api),
      messages,
      analysisBusy,
      analysisError,
      analysisPending:
        analysisSession?.getEvents().filter((e) => e.processingStatus === 'pending').length ?? 0,
      compiledQuestions: analysisSession?.getDisplayQuestions() ?? [],
      compiledTechnicalIssues: analysisSession?.getDisplayTechnicalIssues() ?? [],
      analysisDueAt,
      report: analysisSession?.getReport(),
      analysisSummary: analysisSession?.getSummary()
    };
  }
  function render() {
    pipView?.render(snapshot());
  }
  if (chrome.storage && performance.getEntriesByType('navigation').some(entry =>
    (entry as PerformanceNavigationTiming).type === 'reload'
  )) {
    void chrome.runtime.sendMessage({ type: 'lesson-load' }).then(saved => {
      if (saved && !analysisSession) actions.start(new AnalysisSession(saved));
    });
  }
  chrome.runtime.onMessage.addListener((m, _sender, reply) => {
    if (m.type === 'teacher-analysis-snapshot') {
      reply({
        schemaVersion: '1.0',
        sessionId: analysisSession?.sessionId ?? null,
        events: analysisSession?.getEvents() ?? []
      });
      return;
    }
    if (m.type !== 'teacher-command') return;
    if (m.command === 'check-devices') {
      if (deviceCheck.phase !== 'running') {
        deviceCheck = { phase: 'running' };
        void checkDevices((level) => {
          if (deviceCheck.phase === 'running') deviceCheck.level = level;
        })
          .then((result) => {
            deviceState = JSON.stringify(readDevices());
            deviceCheck = result;
          })
          .catch(() => {
            deviceCheck = {
              phase: 'done',
              checkedAt: Date.now(),
              microphone: { tone: 'unknown', text: 'Проверка недоступна. Обновите страницу встречи' },
              camera: { tone: 'unknown', text: 'Данные камеры недоступны' }
            };
          });
      }
      reply(snapshot());
      return;
    }
    if (m.command === 'analyze') {
      runAnalysis(reply);
      return true;
    }
    if (m.command === 'start' && !active) {
      const opening = pipPreferred ? actions.pip(true) : Promise.resolve();
      actions.start();
      void opening.then(() => reply(snapshot()));
      return true;
    }
    if (m.command === 'stop') {
      if (!active) {
        reply(snapshot());
        return;
      }
      actions.stop();
      void saveReport().then(reportSaved => reply({ ...snapshot(), reportSaved }));
      return true;
    }
    if (m.command === 'history') actions.history(m.value === true);
    if (m.command === 'chat') {
      if (pip) {
        pip.focus();
        reply(snapshot());
        return;
      }
      if (!api) {
        error = 'Окно чата недоступно в этом браузере.';
        reply(snapshot());
        return;
      }
      void actions.pip(true).then(() => reply(snapshot()));
      return true;
    }
    if (m.command === 'pip') {
      pipPreferred = m.value === true;
      if (active || (!pipPreferred && (pip || busy))) {
        void actions.pip(pipPreferred).then(() => reply(snapshot()));
        return true;
      }
    }
    reply(snapshot());
  });
  window.addEventListener('pagehide', () => {
    clearAnalysisTimer();
    stop?.();
    pip?.close();
  });
  render();
}
