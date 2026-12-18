import { generateStoredSummary } from './report-storage';
import { callAnalysisApi } from './analysis-api';

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (message.type === 'lesson-save' || message.type === 'lesson-load') {
    const sender = _sender as { tab?: { id?: number }; url?: string };
    const id = sender.tab?.id;
    if (id === undefined || !sender.url) return;
    const meeting = new URL(sender.url).pathname;
    const key = 'lesson:' + id;
    const storage = chrome.storage.session;
    if (message.type === 'lesson-load') {
      void storage.get([key]).then(values => {
        const saved = values[key] as { meeting: string; state: unknown } | undefined;
        reply(saved?.meeting === meeting ? saved.state : null);
      }, () => reply(null));
    } else {
      const save = message.request ? storage.set({ [key]: { meeting, state: message.request } }) : storage.remove(key);
      void save.then(() => reply(true), () => reply(false));
    }
    return true;
  }
  if (message.type === 'teacher-generate-summary') {
    void generateStoredSummary(message.reportId).then(ok => reply({ ok }), () => reply({ ok: false }));
    return true;
  }
  if (message.type === 'teacher-technical') {
    void callAnalysisApi('/v1/technical', message.request).then(reply);
    return true;
  }
  if (message.type !== 'teacher-run-analysis') return;
  void callAnalysisApi('/v1/analyze', message.request).then(reply);
  return true;
});
chrome.tabs.onRemoved.addListener(id => void chrome.storage.session.remove('lesson:' + id));
