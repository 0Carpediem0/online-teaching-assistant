import type { AnalysisSession } from './analysis';
import type { GeneratedSummary } from './report-summary';

export const REPORT_KEY = 'latestLessonReport';

export type ReportStatus = '' | 'answered' | 'follow-up';
export interface ReportItem {
  lastTime?: string;
  id: string;
  text: string;
  messages: { text: string; time: string }[];
}
export interface LessonReport {
  bbb?: boolean;
  id: string;
  startedAt: string;
  endedAt: number;
  timeZone: string;
  collected: number;
  analyzed: number;
  processingUntil?: number;
  error: string;
  questions: ReportItem[];
  technicalIssues: ReportItem[];
}
export interface ReportEdits {
  summary?: string;
  nextSteps?: string;
  statuses: Record<string, ReportStatus>;
}
export type ReportNarrative =
  | { phase: 'running'; expiresAt: number }
  | { phase: 'ready'; result: GeneratedSummary }
  | { phase: 'failed' };
export type StoredReport = { report: LessonReport; edits: ReportEdits; narrative?: ReportNarrative } | { deletedAt: number };

export function buildLessonReport(
  session: AnalysisSession, endedAt: number, processingUntil: number | undefined, error: string
): LessonReport {
  const events = session.getEvents();
  const byId = new Map(events.map(event => [event.eventId, event]));
  const sources = (ids: string[]) => ids.flatMap(id => {
    const event = byId.get(id);
    return event?.processingStatus === 'analyzed'
      ? [{ text: event.text, time: event.platformTime.minuteOfDay === null ? '' : event.platformTime.raw }]
      : [];
  });
  const questions = session.getDisplayQuestions().map(group => ({
    id: group.questionId, text: group.text, lastTime: group.lastTime, messages: sources(group.eventIds)
  }));
  const technicalIssues: ReportItem[] = [];
  for (const result of session.getResults()) {
    for (const group of result.compiledTechnicalIssues) {
      technicalIssues.push({
        id: result.analysisId + ':issue:' + group.issueId,
        text: group.text,
        messages: sources(group.eventIds)
      });
    }
  }

  return {
    id: session.sessionId, startedAt: session.startedAt, endedAt, timeZone: session.timeZone,
    collected: events.length, analyzed: events.filter(event => event.processingStatus === 'analyzed').length,
    processingUntil, error, questions: questions.filter(item => item.messages.length), technicalIssues: technicalIssues.filter(item => item.messages.length)
  };
}

export function updateStoredReport(current: StoredReport | undefined, report: LessonReport): StoredReport {
  if (current && 'deletedAt' in current && report.endedAt <= current.deletedAt) return current;
  if (current && 'report' in current) {
    if (current.report.id === report.id) {
      return {
        report, edits: current.edits,
        ...(current.narrative && current.report.analyzed === report.analyzed ? { narrative: current.narrative } : {})
      };
    }
    if (current.report.endedAt > report.endedAt) return current;
  }
  return { report, edits: { statuses: {} } };
}
