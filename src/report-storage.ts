import { REPORT_KEY, updateStoredReport, type LessonReport, type ReportEdits, type ReportNarrative, type StoredReport } from './lesson-report';
import { callAnalysisApi } from './analysis-api';
import { validGeneratedSummary } from './report-summary';

type ReportCommand =
  | { type: 'teacher-save-report'; report: LessonReport }
  | { type: 'teacher-edit-report'; id: string; edits: ReportEdits }
  | { type: 'teacher-delete-report'; id: string };

let queue = Promise.resolve();

function updateReport(change: (current: StoredReport | undefined) => StoredReport | undefined): Promise<boolean> {
  const result = queue.then(async () => {
    const values = await chrome.storage.local.get([REPORT_KEY]);
    const current = values[REPORT_KEY] as StoredReport | undefined;
    const next = change(current);
    if (!next || next === current) return false;
    await chrome.storage.local.set({ [REPORT_KEY]: next });
    return true;
  });
  queue = result.then(() => undefined, () => undefined);
  return result;
}

function writeReport(command: ReportCommand): Promise<boolean> {
  return updateReport(current => {
    if (command.type === 'teacher-save-report') return updateStoredReport(current, command.report);
    if (!current || !('report' in current) || current.report.id !== command.id) return;
    if (command.type === 'teacher-delete-report') return { deletedAt: current.report.endedAt };
    return { ...current, edits: command.edits };
  });
}

export async function generateStoredSummary(reportId: unknown) {
  if (typeof reportId !== 'string') return false;
  let source: LessonReport | undefined;
  const expiresAt = Date.now() + 130_000;
  await updateReport(current => {
    if (!current || !('report' in current) || current.report.id !== reportId) return;
    const { report, narrative } = current;
    if ((report.processingUntil ?? 0) > Date.now() || (!report.questions.length && !report.technicalIssues.length) ||
      narrative?.phase === 'ready' ||
      (narrative?.phase === 'running' && narrative.expiresAt > Date.now())) return;
    source = report;
    return { ...current, narrative: { phase: 'running', expiresAt } };
  });
  if (!source) return false;
  const { collected, analyzed } = source;
  const groups = (items: LessonReport['questions']) => [...items]
    .sort((a, b) => b.messages.length - a.messages.length)
    .slice(0, 24)
    .map(item => ({ text: item.text.trim().slice(0, 360), count: item.messages.length }))
    .filter(item => item.text);
  const response = await callAnalysisApi('/v1/report-summary', {
    collected, analyzed, questions: groups(source.questions), technicalIssues: groups(source.technicalIssues)
  });
  const narrative: ReportNarrative = response.ok && validGeneratedSummary(response.result)
    ? { phase: 'ready', result: response.result }
    : { phase: 'failed' };
  const saved = await updateReport(current => {
    if (!current || !('report' in current) || current.report.id !== reportId ||
      current.report.analyzed !== analyzed || current.narrative?.phase !== 'running' || current.narrative.expiresAt !== expiresAt) return;
    return { ...current, narrative };
  });
  return saved && narrative.phase === 'ready';
}

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (message.type !== 'teacher-save-report' && message.type !== 'teacher-edit-report' && message.type !== 'teacher-delete-report') return;
  void writeReport(message as unknown as ReportCommand).then(ok => reply({ ok }), () => reply({ ok: false }));
  return true;
});
