import { formatChatTime } from './report-format';
import type { ObservedMessage } from './adapter';

export type MessageKind = 'question' | 'technical_issue' | 'other' | 'uncertain';
export type ProcessingStatus = 'pending' | 'in_flight' | 'analyzed';
export interface ChatEvent {
  schemaVersion: '1.0';
  eventId: string;
  sessionId: string;
  type: 'chat.message';
  revision: number;
  text: string;
  platformTime: { raw: string; minuteOfDay: number | null };
  observedAt: string;
  processingStatus: ProcessingStatus;
  sourceId?: string;
  sequence?: number;
  author?: string;
  authorEvidence?: ObservedMessage['authorEvidence'];
  own?: boolean;
}
export const GROUP_LIMIT = 12;
export const TEXT_LIMIT = 160;
type ContextGroup = { id: string; text: string; examples: string[] };
export interface AnalysisRequest {
  existingGroups?: ContextGroup[];
  schemaVersion: '1.0';
  analysisId: string;
  session: { sessionId: string; startedAt: string; timeZone: string };
  task: { type: 'classify_and_group_messages'; timeBucketMinutes: 5 };
  messages: { eventId: string; revision: number; text: string; platformTime: string }[];
}
export interface AnalysisResponse {
  schemaVersion: '1.0';
  analysisId: string;
  messageResults: {
    eventId: string;
    revision: number;
    kind: MessageKind;
    topicId: string | null;
    confidence: number;
  }[];
  compiledQuestions: { existing_group_id?: string | null; new_group?: string | null; questionId: string; text: string; eventIds: string[]; topicId: string | null }[];
  compiledTechnicalIssues: { issueId: string; text: string; eventIds: string[]; topicId: string | null }[];
  topics: { topicId: string; label: string; kind: 'question' | 'technical_issue'; eventIds: string[] }[];
}
export interface AnalysisClient {
  analyze(request: AnalysisRequest): Promise<AnalysisResponse>;
}
export interface ReportInterval { label: string; topics: { label: string; questions: { text: string; count: number }[] }[] }
export interface QuestionBucket {
  from: string;
  to: string;
  questionCount: number;
}
export interface AnalysisSummary {
  questionCount: number;
  technicalIssueCount: number;
  uncertainCount: number;
  questionBuckets: QuestionBucket[];
}

export function parsePlatformTime(raw: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(raw.trim());
  if (!match) return null;
  const hour = Number(match[1]),
    minute = Number(match[2]);
  return hour < 24 && minute < 60 ? hour * 60 + minute : null;
}

export function normalizeMessage(message: ObservedMessage, sessionId: string): ChatEvent | null {
  if (message.origin !== 'observed' || !message.text.trim()) return null;
  const raw = formatChatTime(message.platformTime?.trim() ?? '');
  return {
    schemaVersion: '1.0',
    eventId: message.eventId,
    sessionId,
    type: 'chat.message',
    revision: 1,
    text: message.text.trim(),
    platformTime: { raw, minuteOfDay: parsePlatformTime(raw) },
    observedAt: message.observedAt,
    sourceId: message.sourceId,
    sequence: message.sequence,
    author: message.author,
    authorEvidence: message.authorEvidence,
    own: message.own,
    processingStatus: 'pending'
  };
}

export type SessionGroup = {
  questionId: string;
  text: string;
  eventIds: string[];
  count: number;
  updatedAt: string;
  lastTime: string;
  topic: string;
};

export interface SessionState {
  sessionId: string;
  startedAt: string;
  events: ChatEvent[];
  results: AnalysisResponse[];
  groups: SessionGroup[];
}

export class AnalysisSession {
  readonly sessionId: string;
  readonly startedAt: string;
  private groups = new Map<string, SessionGroup>();

  constructor(saved?: SessionState) {
    this.sessionId = saved?.sessionId ?? crypto.randomUUID();
    this.startedAt = saved?.startedAt ?? new Date().toISOString();
    if (!saved) return;
    for (const event of saved.events) {
      if (event.processingStatus === 'in_flight') event.processingStatus = 'pending';
      this.events.set(event.eventId, event);
    }
    for (const result of saved.results) this.results.set(result.analysisId, result);
    for (const group of saved.groups) this.groups.set(group.questionId, group);
  }

  serialize(): SessionState {
    return {
      sessionId: this.sessionId, startedAt: this.startedAt, events: this.getEvents(),
      results: this.getResults(), groups: this.getDisplayQuestions()
    };
  }

  private context(): ContextGroup[] {
    return this.getDisplayQuestions().slice(-GROUP_LIMIT).reverse().map(group => ({
      id: group.questionId,
      text: group.text.slice(0, TEXT_LIMIT),
      examples: group.eventIds.slice(-2).map(id => this.events.get(id)!.text.slice(0, TEXT_LIMIT))
    }));
  }

  readonly timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  private events = new Map<string, ChatEvent>();
  private results = new Map<string, AnalysisResponse>();

  add(message: ObservedMessage): ChatEvent | null {
    const event = normalizeMessage(message, this.sessionId);
    if (!event || this.events.has(event.eventId)) return null;
    this.events.set(event.eventId, event);
    return event;
  }
  hasPendingMessages(): boolean {
    for (const event of this.events.values()) {
      if (event.processingStatus === 'pending') return true;
    }
    return false;
  }
  getEvents(): ChatEvent[] {
    return [...this.events.values()].map((event) => ({ ...event, platformTime: { ...event.platformTime } }));
  }
  getResults(): AnalysisResponse[] {
    return [...this.results.values()];
  }
  getDisplayQuestions(): SessionGroup[] {
    return [...this.groups.values()];
  }
  getDisplayTechnicalIssues(): AnalysisResponse['compiledTechnicalIssues'] {
    return this.getResults().flatMap((response) => response.compiledTechnicalIssues);
  }
  getReport(): ReportInterval[] {
    const intervals = new Map<number | null, Map<string, Map<string, number>>>();
    for (const question of this.groups.values()) {
      const topic = question.topic;
      for (const id of question.eventIds) {
        const event = this.events.get(id);
        if (!event) continue;
        const minute = event.platformTime.minuteOfDay;
        const bucket = minute === null ? null : Math.floor(minute / 5) * 5;
        if (!intervals.has(bucket)) intervals.set(bucket, new Map());
        const topics = intervals.get(bucket)!;
        if (!topics.has(topic)) topics.set(topic, new Map());
        const questions = topics.get(topic)!;
        questions.set(question.text, (questions.get(question.text) ?? 0) + 1);
      }
    }
    const time = (minute: number) => `${String(Math.floor(minute / 60) % 24).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
    return [...intervals].sort(([a], [b]) => a === null ? 1 : b === null ? -1 : a - b).map(([minute, topics]) => ({
      label: minute === null ? 'Время не указано' : `${time(minute)}–${time(minute + 5)}`,
      topics: [...topics].map(([label, questions]) => ({ label, questions: [...questions].map(([text, count]) => ({ text, count })) }))
    }));
  }
  getSummary(): AnalysisSummary {
    const kinds = new Map(
      this.getResults()
        .flatMap((response) => response.messageResults)
        .map((result) => [result.eventId, result.kind])
    );
    const questionBuckets = new Map<number, number>();
    let questionCount = 0,
      technicalIssueCount = 0,
      uncertainCount = 0;
    for (const event of this.events.values()) {
      const kind = kinds.get(event.eventId);
      if (kind === 'question') {
        questionCount++;
        const minute = event.platformTime.minuteOfDay;
        if (minute !== null) {
          const from = Math.floor(minute / 5) * 5;
          questionBuckets.set(from, (questionBuckets.get(from) ?? 0) + 1);
        }
      } else if (kind === 'technical_issue') {
        technicalIssueCount++;
      } else if (kind === 'uncertain') uncertainCount++;
    }
    const time = (minute: number) =>
      `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
    return {
      questionCount,
      technicalIssueCount,
      uncertainCount,
      questionBuckets: [...questionBuckets]
        .sort(([a], [b]) => a - b)
        .map(([minute, count]) => ({
          from: time(minute),
          to: time(minute + 5),
          questionCount: count
        }))
    };
  }
  prepareBatch(): AnalysisRequest | null {
    const pending: ChatEvent[] = [];
    let characters = 0;
    for (const event of this.events.values()) {
      if (event.processingStatus !== 'pending') continue;
      if (pending.length >= 50 || (pending.length && characters + event.text.length > 12000)) break;
      pending.push(event);
      characters += event.text.length;
    }
    if (!pending.length) return null;
    for (const event of pending) event.processingStatus = 'in_flight';
    return {
      schemaVersion: '1.0',
      analysisId: crypto.randomUUID(),
      session: { sessionId: this.sessionId, startedAt: this.startedAt, timeZone: this.timeZone },
      task: { type: 'classify_and_group_messages', timeBucketMinutes: 5 },
      existingGroups: this.context(),
      messages: pending.map((event) => ({
        eventId: event.eventId,
        revision: event.revision,
        text: event.text,
        platformTime: event.platformTime.raw
      }))
    };
  }
  accept(request: AnalysisRequest, response: AnalysisResponse): void {
    validateResponse(request, response);
    if (request.session.sessionId !== this.sessionId) throw new Error('Чужая сессия');
    if (this.results.has(request.analysisId)) return;
    const allowed = new Set(request.existingGroups?.map(group => group.id));
    for (const question of response.compiledQuestions) {
      const ref = question.existing_group_id;
      const previous = ref && allowed.has(ref) ? this.groups.get(ref) : undefined;
      if (ref != null && !previous) console.warn('Неизвестный existing_group_id, создана новая группа');
      const questionId = previous?.questionId ?? crypto.randomUUID();
      const ids = new Set(question.eventIds);
      const eventIds = [...(previous?.eventIds ?? []), ...request.messages.filter(m => ids.has(m.eventId)).map(m => m.eventId)];
      const last = this.events.get(eventIds[eventIds.length - 1])!;
      const topic = response.topics.find(t => t.topicId === question.topicId && t.kind === 'question');
      this.groups.delete(questionId);
      this.groups.set(questionId, {
        questionId, eventIds, count: eventIds.length, updatedAt: last.observedAt,
        lastTime: last.platformTime.raw || last.observedAt.slice(11, 16) + ' UTC',
        text: previous?.text ?? (question.new_group?.trim() || question.text.trim()),
        topic: previous?.topic ?? (topic?.label.trim() || 'Без указанной темы')
      });
    }
    for (const message of request.messages) this.events.get(message.eventId)!.processingStatus = 'analyzed';
    this.results.set(request.analysisId, response);
  }
  retry(request: AnalysisRequest): void {
    for (const message of request.messages) {
      const event = this.events.get(message.eventId);
      if (event?.processingStatus === 'in_flight') event.processingStatus = 'pending';
    }
  }
}

export function validateResponse(
  request: AnalysisRequest,
  value: unknown
): asserts value is AnalysisResponse {
  if (!value || typeof value !== 'object') throw new Error('Некорректный ответ анализатора');
  const response = value as AnalysisResponse;
  if (
    response.schemaVersion !== '1.0' ||
    response.analysisId !== request.analysisId ||
    !Array.isArray(response.messageResults) ||
    !Array.isArray(response.compiledQuestions) ||
    !Array.isArray(response.compiledTechnicalIssues) ||
    !Array.isArray(response.topics)
  )
    throw new Error('Неверная структура или идентификатор анализа');
  const ids = new Map(request.messages.map((message) => [message.eventId, message.revision]));
  const seen = new Set<string>();
  for (const result of response.messageResults) {
    if (
      !result ||
      ids.get(result.eventId) !== result.revision ||
      seen.has(result.eventId) ||
      !['question', 'technical_issue', 'other', 'uncertain'].includes(result.kind) ||
      typeof result.confidence !== 'number' ||
      result.confidence < 0 ||
      result.confidence > 1 ||
      !(result.topicId === null || typeof result.topicId === 'string')
    )
      throw new Error('Некорректная классификация');
    seen.add(result.eventId);
  }
  if (seen.size !== ids.size) throw new Error('Анализатор пропустил сообщения');
  const topics = new Set<string>();
  for (const topic of response.topics) {
    if (
      !topic ||
      typeof topic.topicId !== 'string' ||
      !topic.topicId ||
      topics.has(topic.topicId) ||
      typeof topic.label !== 'string' ||
      !['question', 'technical_issue'].includes(topic.kind) ||
      !Array.isArray(topic.eventIds) ||
      topic.eventIds.some((id) => !ids.has(id))
    )
      throw new Error('Некорректная тема');
    topics.add(topic.topicId);
  }
  for (const result of response.messageResults)
    if (result.topicId !== null && !topics.has(result.topicId)) throw new Error('Неизвестная тема');
  const questions = new Set<string>();
  const grouped = new Set<string>();
  for (const question of response.compiledQuestions) {
    if (
      !question ||
      typeof question.questionId !== 'string' ||
      !question.questionId ||
      (question.existing_group_id != null && typeof question.existing_group_id !== 'string') ||
      (question.new_group != null && (typeof question.new_group !== 'string' || !question.new_group.trim())) ||
      (question.existing_group_id != null && question.new_group != null) ||
      questions.has(question.questionId) ||
      typeof question.text !== 'string' ||
      !question.text.trim() ||
      !Array.isArray(question.eventIds) ||
      !question.eventIds.length ||
      !(question.topicId === null || topics.has(question.topicId))
    )
      throw new Error('Некорректный сводный вопрос');
    questions.add(question.questionId);
    for (const id of question.eventIds) {
      if (
        grouped.has(id) ||
        response.messageResults.find((result) => result.eventId === id)?.kind !== 'question'
      )
        throw new Error('Некорректная ссылка на вопрос');
      grouped.add(id);
    }
  }
  const expectedQuestions = new Set(
    response.messageResults.filter((result) => result.kind === 'question').map((result) => result.eventId)
  );
  if (grouped.size !== expectedQuestions.size) throw new Error('Не все вопросы сведены');
  const issues = new Set<string>();
  const groupedIssues = new Set<string>();
  for (const issue of response.compiledTechnicalIssues) {
    if (
      !issue ||
      typeof issue.issueId !== 'string' ||
      !issue.issueId ||
      issues.has(issue.issueId) ||
      typeof issue.text !== 'string' ||
      !issue.text.trim() ||
      !Array.isArray(issue.eventIds) ||
      !issue.eventIds.length ||
      !(issue.topicId === null || topics.has(issue.topicId))
    )
      throw new Error('Некорректная сводка технической проблемы');
    issues.add(issue.issueId);
    for (const id of issue.eventIds) {
      if (
        groupedIssues.has(id) ||
        response.messageResults.find((result) => result.eventId === id)?.kind !== 'technical_issue'
      )
        throw new Error('Некорректная ссылка на техническую проблему');
      groupedIssues.add(id);
    }
  }
  const expectedIssues = new Set(
    response.messageResults
      .filter((result) => result.kind === 'technical_issue')
      .map((result) => result.eventId)
  );
  if (groupedIssues.size !== expectedIssues.size) throw new Error('Не все технические проблемы сведены');
}
