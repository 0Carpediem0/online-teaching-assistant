import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const token = 'test-token-0123456789-0123456789-abcdef';
let calls = 0;
let summaryCalls = 0;
const narrative = { summary: 'Вопросы касались материалов.', nextSteps: ['Показать, где лежат материалы.'] };
const mock = createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const { messages } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const request = JSON.parse(messages[1].content);
  if ('questions' in request) {
    summaryCalls++;
    res.setHeader('content-type', 'application/json');
    const result = summaryCalls === 1 ? narrative : { summary: '', nextSteps: [] };
    res.end(JSON.stringify({ message: { content: JSON.stringify(result) } }));
    return;
  }
  if (request.analysisId === 'follow-up') {
    assert.equal(request.existingGroups[0].examples[0], 'Почему снижение на четверть?');
    assert.match(messages[0].content, /existing_group_id/);
    const result = {
      schemaVersion: '1.0', analysisId: request.analysisId,
      messageResults: [{ eventId: 'event-1', revision: 1, kind: 'question', topicId: null, confidence: 1 }],
      compiledQuestions: [{
        questionId: 'q1', topicId: null, eventIds: ['event-1'], text: 'Как считать снижение?',
        existing_group_id: request.existingGroups[0].id, new_group: null
      }],
      compiledTechnicalIssues: [], topics: []
    };
    res.end(JSON.stringify({ message: { content: JSON.stringify(result) } }));
    return;
  }
  calls++;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ message: { content: JSON.stringify({
    schemaVersion: '1.0', analysisId: request.analysisId,
    messageResults: calls === 1 ? [] : [{ eventId: 'event-1', revision: 1, kind: 'other', topicId: null, confidence: 1 }],
    compiledQuestions: [], compiledTechnicalIssues: [], topics: []
  }) } }));
});
mock.listen(0, '127.0.0.1');
await once(mock, 'listening');
const mockPort = mock.address().port;
const probe = createServer();
probe.listen(0, '127.0.0.1');
await once(probe, 'listening');
const port = probe.address().port;
await new Promise(resolve => probe.close(resolve));

const child = spawn(process.execPath, ['dist-server/index.js'], {
  env: { ...process.env, ANALYSIS_HOST: '127.0.0.1', ANALYSIS_PORT: String(port),
    ANALYSIS_PROVIDER: 'ollama', ANALYSIS_MODEL: 'test-model',
    ANALYSIS_API_TOKEN: token, OLLAMA_URL: `http://127.0.0.1:${mockPort}` },
  stdio: ['ignore', 'pipe', 'pipe']
});
let stderr = '';
child.stderr.on('data', chunk => { stderr += chunk; });
const base = `http://127.0.0.1:${port}`;
try {
  let ready = false;
  for (let attempt = 0; attempt < 50; attempt++) {
    if (child.exitCode !== null) throw new Error(`Backend exited early: ${stderr}`);
    try {
      const response = await fetch(`${base}/healthz`);
      ready = response.ok;
      if (ready) break;
    } catch { /* waiting for the backend to listen */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(ready, `Backend did not start: ${stderr}`);

  const post = (body, authorization = `Bearer ${token}`) => fetch(`${base}/v1/analyze`, {
    method: 'POST', headers: { authorization, 'content-type': 'application/json' }, body
  });
  const unauthorized = await post('{}', 'Bearer wrong');
  assert.equal(unauthorized.status, 401);
  assert.equal((await unauthorized.json()).error, 'unauthorized');
  const malformed = await post('{');
  assert.equal(malformed.status, 400);
  assert.equal((await malformed.json()).error, 'invalid_request');
  const oversized = await post('я'.repeat(260_000));
  assert.equal(oversized.status, 413);
  assert.equal((await oversized.json()).error, 'request_too_large');

  const request = { schemaVersion: '1.0', analysisId: 'analysis-1',
    session: { sessionId: 'session-1', startedAt: '2026-01-01T00:00:00Z', timeZone: 'UTC' },
    task: { type: 'classify_and_group_messages', timeBucketMinutes: 5 },
    messages: [{ eventId: 'event-1', revision: 1, text: 'Привет', platformTime: '12:00' }] };
  const response = await post(JSON.stringify(request));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).analysisId, request.analysisId);
  assert.equal(calls, 2, 'Некорректный ответ модели должен вызвать повторный запрос');
  const followUp = {
    ...request, analysisId: 'follow-up',
    messages: [{ ...request.messages[0], text: 'Я про брак выше, пункт или четверть?' }],
    existingGroups: [{ id: 'group-1', text: 'Снижение брака', examples: ['Почему снижение на четверть?'] }]
  };
  const linked = await post(JSON.stringify(followUp));
  assert.equal((await linked.json()).compiledQuestions[0].existing_group_id, 'group-1');
  followUp.existingGroups[0].text = 'я'.repeat(161);
  assert.equal((await post(JSON.stringify(followUp))).status, 400);
  const summarize = (body, authorization = `Bearer ${token}`) => fetch(`${base}/v1/report-summary`, {
    method: 'POST', headers: { authorization, 'content-type': 'application/json' }, body: JSON.stringify(body)
  });
  const grouped = { collected: 4, analyzed: 3, questions: [{ text: 'Где материалы?', count: 2 }], technicalIssues: [] };
  assert.equal((await summarize(grouped, 'Bearer wrong')).status, 401);
  assert.equal((await summarize({ ...grouped, analyzed: 0 })).status, 400);
  const generated = await summarize(grouped);
  assert.equal(generated.status, 200);
  assert.deepEqual(await generated.json(), narrative);
  const invalidSummary = await summarize(grouped);
  assert.equal(invalidSummary.status, 502);
  assert.equal((await invalidSummary.json()).error, 'invalid_model_response');
  assert.equal(summaryCalls, 2);
  console.log('Backend smoke check passed: health, auth, input limits, analysis and report generation');
} finally {
  child.kill('SIGTERM');
  await Promise.race([once(child, 'exit'), new Promise(resolve => setTimeout(resolve, 5000))]);
  await new Promise(resolve => mock.close(resolve));
}
