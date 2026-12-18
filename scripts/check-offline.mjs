import assert from 'node:assert/strict';
import { build } from 'esbuild';

const built = await build({
  entryPoints: ['./src/analysis.ts'],
  bundle: true,
  write: false,
  platform: 'node',
  format: 'esm',
  target: 'node22'
});
const { AnalysisSession, validateResponse } = await import(
  `data:text/javascript;base64,${Buffer.from(built.outputFiles[0].contents).toString('base64')}`
);
const session = new AnalysisSession();
const message = (eventId, text, platformTime, origin = 'observed') => ({
  eventId,
  text,
  platformTime,
  origin,
  observedAt: new Date().toISOString(),
  own: false,
  authorEvidence: 'unknown'
});
assert.equal(session.add(message('history', 'Старое сообщение', '10:39', 'initial')), null);
session.add(message('q1', 'Как сдать работу?', '10:42'));
session.add(message('q2', 'Куда отправлять работу?', '10:44'));
session.add(message('tech', 'Не слышно', '10:47'));
const request = session.prepareBatch();
assert.ok(request);
assert.deepEqual(
  request.messages.map((item) => item.eventId),
  ['q1', 'q2', 'tech']
);
assert.equal(session.prepareBatch(), null);
const response = {
  schemaVersion: '1.0',
  analysisId: request.analysisId,
  messageResults: [
    { eventId: 'q1', revision: 1, kind: 'question', topicId: 'homework', confidence: 0.9 },
    { eventId: 'q2', revision: 1, kind: 'question', topicId: 'homework', confidence: 0.9 },
    { eventId: 'tech', revision: 1, kind: 'technical_issue', topicId: 'audio', confidence: 0.9 }
  ],
  compiledQuestions: [
    {
      questionId: 'question-homework',
      text: 'Как сдать работу?',
      eventIds: ['q1', 'q2'],
      topicId: 'homework'
    }
  ],
  compiledTechnicalIssues: [{ issueId: 'audio', text: 'Нет звука', eventIds: ['tech'], topicId: 'audio' }],
  topics: [
    { topicId: 'homework', label: 'Сдача работы', kind: 'question', eventIds: ['q1', 'q2'] },
    { topicId: 'audio', label: 'Звук', kind: 'technical_issue', eventIds: ['tech'] }
  ]
};
assert.throws(() => validateResponse(request, { ...response, analysisId: 'wrong' }));
assert.throws(() =>
  validateResponse(request, {
    ...response,
    compiledQuestions: [{ ...response.compiledQuestions[0], eventIds: ['unknown'] }]
  })
);
session.accept(request, response);
assert.equal(session.getDisplayQuestions().length, 1);
assert.deepEqual(
  session.getDisplayTechnicalIssues().map((issue) => issue.text),
  ['Нет звука']
);
assert.deepEqual(session.getSummary(), {
  questionCount: 2,
  technicalIssueCount: 1,
  uncertainCount: 0,
  questionBuckets: [{ from: '10:40', to: '10:45', questionCount: 2 }]
});
session.add(message('later', 'Ещё вопрос', '10:51'));
const next = session.prepareBatch();
assert.ok(next);
session.retry(next);
assert.deepEqual(
  session.prepareBatch().messages.map((item) => item.eventId),
  ['later']
);
const fallback = new AnalysisSession();
fallback.add(message('single-question', 'Что делать с заданием?', '10:52'));
const fallbackRequest = fallback.prepareBatch();
assert.ok(fallbackRequest);
const singleResponse = {
  schemaVersion: '1.0',
  analysisId: fallbackRequest.analysisId,
  messageResults: [
    { eventId: 'single-question', revision: 1, kind: 'question', topicId: null, confidence: 0.8 }
  ],
  compiledQuestions: [],
  compiledTechnicalIssues: [],
  topics: []
};
assert.throws(() => fallback.accept(fallbackRequest, singleResponse));
fallback.accept(fallbackRequest, {
  ...singleResponse,
  compiledQuestions: [
    {
      questionId: 'single-summary',
      text: 'Что делать с заданием?',
      eventIds: ['single-question'],
      topicId: null
    }
  ]
});
assert.deepEqual(
  fallback.getDisplayQuestions().map((question) => question.text),
  ['Что делать с заданием?']
);
console.log('Offline analysis contract check passed');

const reportBundle = await build({
  entryPoints: ['src/lesson-report.ts'], bundle: true, write: false, format: 'esm'
});
const { buildLessonReport } = await import(
  'data:text/javascript;base64,' + Buffer.from(reportBundle.outputFiles[0].contents).toString('base64')
);
let lesson = new AnalysisSession();
const mock = (batch, text, ref = null) => ({
  schemaVersion: '1.0', analysisId: batch.analysisId,
  messageResults: batch.messages.map(({eventId, revision}) => ({
    eventId, revision, kind: 'question', topicId: null, confidence: 1
  })),
  compiledQuestions: [{
    questionId: 'q1', text, topicId: null, eventIds: batch.messages.map(m => m.eventId),
    existing_group_id: ref, new_group: ref === null ? text : null
  }],
  topics: [], compiledTechnicalIssues: []
});
lesson.add(message('a', 'У нас доля брака упала с 4% до 3%. В выводе писать минус один или минус 25?', '10:01'));
lesson.add(message('b', 'Четыре процента стали тремя. Почему у вас снижение на четверть, а у меня на один пункт?', '10:02'));
const first = lesson.prepareBatch();
assert.deepEqual(first.existingGroups, []);
lesson.accept(first, mock(first, 'Как выразить снижение брака с 4% до 3%?'));
const original = lesson.getDisplayQuestions()[0];
lesson = new AnalysisSession(JSON.parse(JSON.stringify(lesson.serialize())));
lesson.add(message('c', 'Я про брак выше. Переход с четырёх процентов на три это пункт или четверть?', '10:09'));
const second = lesson.prepareBatch();
assert.deepEqual(second.existingGroups, [{
  id: original.questionId, text: original.text, examples: first.messages.map(m => m.text)
}]);
const repeat = mock(second, 'Пункт или четверть?', second.existingGroups[0].id);
lesson.accept(second, repeat);
lesson.accept(second, repeat);
const merged = lesson.getDisplayQuestions();
assert.equal(merged.length, 1);
assert.equal(merged[0].count, 3);
assert.deepEqual(merged[0].eventIds, ['a', 'b', 'c']);
assert.equal(merged[0].lastTime, '10:09');
const report = buildLessonReport(lesson, Date.now(), undefined, '');
assert.equal(report.questions.length, 1);
assert.equal(report.questions[0].id, original.questionId);
assert.equal(report.questions[0].messages.length, 3);
assert.equal(report.questions[0].lastTime, '10:09');
lesson.add(message('d', 'Что делать при нулевой базе?', '10:10'));
const fresh = lesson.prepareBatch();
lesson.accept(fresh, mock(fresh, 'Нулевая база'));
assert.equal(lesson.getDisplayQuestions().length, 2);
lesson.add(message('e', 'Когда защита?', '10:11'));
const invalid = lesson.prepareBatch();
const warn = console.warn;
let warnings = 0;
try {
  console.warn = () => warnings++;
  lesson.accept(invalid, mock(invalid, 'Когда защита?', 'missing'));
} finally {
  console.warn = warn;
}
assert.equal(warnings, 1);
assert.equal(lesson.getDisplayQuestions().length, 3);
for (let i = 0; i < 13; i++) {
  lesson.add(message('long' + i, 'а'.repeat(300), '10:15'));
  const batch = lesson.prepareBatch();
  lesson.accept(batch, mock(batch, String(i) + 'б'.repeat(300)));
}
lesson.add(message('last', 'Ещё вопрос', '10:16'));
const context = lesson.prepareBatch().existingGroups;
assert.equal(context.length, 12);
assert.ok(context[0].text.startsWith('12'));
assert.ok(context.every(g => g.text.length <= 160 && g.examples[0].length <= 160));
console.log('Группы пары: 2 + 1 = 3, восстановление, отчёт, новый вопрос, неизвестный ID и лимиты прошли');
