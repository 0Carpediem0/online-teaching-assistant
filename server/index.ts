import technicalPrompt from './technical-prompt.txt';
import { batchLimit, validSignals } from '../src/technical-signals';
import analysisPrompt from './analysis-prompt.txt';
import reportPrompt from './report-prompt.txt';
import { summaryFormat, validGeneratedSummary, validSummaryRequest, type SummaryRequest } from '../src/report-summary';
import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import type { AnalysisRequest, AnalysisResponse } from '../src/analysis';
import { GROUP_LIMIT, TEXT_LIMIT, validateResponse } from '../src/analysis';

const host = process.env.ANALYSIS_HOST ?? '127.0.0.1';
const port = Number(process.env.ANALYSIS_PORT ?? 8787);
const provider = process.env.ANALYSIS_PROVIDER ?? 'ollama';
if (provider !== 'ollama' && provider !== 'deepseek') throw new Error('ANALYSIS_PROVIDER must be ollama or deepseek');
const model = process.env.ANALYSIS_MODEL ?? (provider === 'deepseek' ? 'deepseek-flash' : 'qwen3.5:9b-q4_K_M');
const ollamaUrl = process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434';
const apiToken = process.env.ANALYSIS_API_TOKEN ?? '';
const deepseekApiKey = process.env.DEEPSEEK_API_KEY ?? '';
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid ANALYSIS_PORT');
const isLoopback = host === '127.0.0.1' || host === 'localhost' || host === '::1';
if (!isLoopback && apiToken.length < 32) throw new Error('ANALYSIS_API_TOKEN must contain at least 32 characters when listening beyond loopback');
if (provider === 'deepseek' && !deepseekApiKey) throw new Error('DEEPSEEK_API_KEY is required when ANALYSIS_PROVIDER=deepseek');
const ollama = new URL(ollamaUrl);
if (ollama.hostname !== '127.0.0.1' && ollama.hostname !== 'localhost' && ollama.hostname !== '::1' && ollama.hostname !== 'ollama')
  throw new Error('OLLAMA_URL must point to a local service');

const format = {
  type: 'object', additionalProperties: false,
  required: ['schemaVersion', 'analysisId', 'messageResults', 'compiledQuestions', 'compiledTechnicalIssues', 'topics'],
  properties: {
    schemaVersion: { type: 'string', enum: ['1.0'] }, analysisId: { type: 'string' },
    messageResults: { type: 'array', items: { type: 'object', additionalProperties: false,
      required: ['eventId', 'revision', 'kind', 'topicId', 'confidence'], properties: {
        eventId: { type: 'string' }, revision: { type: 'integer' },
        kind: { type: 'string', enum: ['question', 'technical_issue', 'other', 'uncertain'] },
        topicId: { type: ['string', 'null'] }, confidence: { type: 'number', minimum: 0, maximum: 1 }
      } } },
    compiledQuestions: { type: 'array', items: { type: 'object', additionalProperties: false,
      required: ['questionId', 'text', 'eventIds', 'topicId', 'existing_group_id', 'new_group'], properties: {
        existing_group_id: { type: ['string', 'null'] }, new_group: { type: ['string', 'null'] },
        questionId: { type: 'string' }, text: { type: 'string' },
        eventIds: { type: 'array', items: { type: 'string' } }, topicId: { type: ['string', 'null'] }
      } } },
    compiledTechnicalIssues: { type: 'array', items: { type: 'object', additionalProperties: false,
      required: ['issueId', 'text', 'eventIds', 'topicId'], properties: {
        issueId: { type: 'string' }, text: { type: 'string' },
        eventIds: { type: 'array', items: { type: 'string' } }, topicId: { type: ['string', 'null'] }
      } } },
    topics: { type: 'array', items: { type: 'object', additionalProperties: false,
      required: ['topicId', 'label', 'kind', 'eventIds'], properties: {
        topicId: { type: 'string' }, label: { type: 'string' },
        kind: { type: 'string', enum: ['question', 'technical_issue'] },
        eventIds: { type: 'array', items: { type: 'string' } }
      } } }
  }
};

function validRequest(value: unknown): value is AnalysisRequest {
  if (!value || typeof value !== 'object') return false;
  const request = value as AnalysisRequest;
  return request.schemaVersion === '1.0' && typeof request.analysisId === 'string' &&
    !!request.session && typeof request.session.sessionId === 'string' &&
    typeof request.session.startedAt === 'string' && typeof request.session.timeZone === 'string' &&
    request.task?.type === 'classify_and_group_messages' && request.task.timeBucketMinutes === 5 &&
    (request.existingGroups === undefined || (Array.isArray(request.existingGroups) &&
      request.existingGroups.length <= GROUP_LIMIT && request.existingGroups.every(group =>
        group && typeof group.id === 'string' && group.id.length > 0 && group.id.length <= 64 &&
        typeof group.text === 'string' && group.text.length <= TEXT_LIMIT &&
        Array.isArray(group.examples) && group.examples.length >= 1 && group.examples.length <= 2 &&
        group.examples.every(example => typeof example === 'string' && example.length <= TEXT_LIMIT)))) &&
    Array.isArray(request.messages) && request.messages.length > 0 && request.messages.length <= 100 &&
    request.messages.every(message => message && typeof message.eventId === 'string' && !!message.eventId &&
      Number.isInteger(message.revision) && message.revision > 0 && typeof message.text === 'string' &&
      message.text.length > 0 && message.text.length <= 4000 && typeof message.platformTime === 'string') &&
    new Set(request.messages.map(message => message.eventId)).size === request.messages.length;
}

async function requestModel(
  messages: { role: string; content: string }[], outputFormat: object, timeoutMs: number, maxTokens: number
): Promise<string> {
  const started = Date.now();
  let response: Response;
  try {
    response = await fetch(provider === 'deepseek' ? 'https://api.deepseek.com/chat/completions' : new URL('/api/chat', ollama), {
      method: 'POST', headers: { 'content-type': 'application/json',
        ...(provider === 'deepseek' ? { authorization: `Bearer ${deepseekApiKey}` } : {}) },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify(provider === 'deepseek'
        ? { model, messages, stream: false, thinking: { type: 'disabled' }, response_format: { type: 'json_object' }, max_tokens: maxTokens }
        : { model, stream: false, think: false, format: outputFormat, options: { temperature: 0, num_ctx: 8192, ...(maxTokens < 4096 ? { num_predict: maxTokens } : {}) }, messages })
    });
  } catch (error) {
    process.stderr.write(`Model provider connection failed (${error instanceof Error ? error.name : 'unknown'})\n`);
    if (error instanceof Error && error.name === 'TimeoutError') throw new Error('model_timeout');
    throw new Error('model_provider_unavailable');
  }
  if (!response.ok) throw new Error(`Model HTTP ${response.status}`);
  const payload = provider === 'deepseek'
    ? await response.json() as { choices?: { message?: { content?: string | null } }[] }
    : await response.json() as { message?: { content?: string } };
  if (provider === 'deepseek' && process.env.ANALYSIS_METRICS === '1') {
    const usage = (payload as {usage?: Record<string, number>}).usage;
    console.info(JSON.stringify({
      channel: maxTokens === 160 ? 'technical' : maxTokens === 850 ? 'summary' : 'analysis',
      elapsedMs: Date.now() - started, input: usage?.prompt_tokens,
      cached: usage?.prompt_cache_hit_tokens, output: usage?.completion_tokens
    }));
  }
  const content = provider === 'deepseek'
    ? payload.choices?.[0]?.message?.content
    : payload.message?.content;
  if (typeof content !== 'string' || !content.trim()) throw new Error('Model returned no content');
  return content;
}

async function generateSummary(request: SummaryRequest) {
  const content = await requestModel([
    { role: 'system', content: reportPrompt.trim() + ' ' + JSON.stringify(summaryFormat) },
    { role: 'user', content: JSON.stringify(request) }
  ], summaryFormat, 110_000, 850);
  const result: unknown = JSON.parse(content);
  if (!validGeneratedSummary(result)) throw new Error('invalid_model_response');
  return result;
}

async function analyze(request: AnalysisRequest): Promise<AnalysisResponse> {
  const messages = [
    { role: 'system', content: `${analysisPrompt.trim()} ${JSON.stringify(format)}` },
    { role: 'user', content: JSON.stringify({ analysisId: request.analysisId, existingGroups: request.existingGroups ?? [], messages: request.messages }) }
  ];
  const deadline = Date.now() + 115_000;
  for (let attempt = 0; attempt < 2; attempt++) {
    const content = await requestModel(messages, format, Math.max(1, deadline - Date.now()), 4096);
  try {
    const result: unknown = JSON.parse(content);
    validateResponse(request, result);
    for (const question of result.compiledQuestions) {
      if (question.existing_group_id == null && !question.new_group) throw new Error('Укажите existing_group_id или new_group');
    }
    return result;
  } catch (error) {
    if (attempt === 1 || Date.now() >= deadline) throw error;
    const reason = error instanceof Error && !(error instanceof SyntaxError) ? error.message : 'Некорректный JSON';
    messages.push({ role: 'assistant', content });
    messages.push({ role: 'user', content: `Ответ не прошёл проверку: ${reason}. Исправь ответ целиком. В messageResults нужна запись для каждого eventId, включая other и uncertain. В compiledQuestions допускаются только question, в compiledTechnicalIssues только technical_issue. При сомнении не объединяй разные вопросы. Верни полный JSON.` });
  }
  }
  throw new Error('invalid_model_response');
}

const server = createServer(async (req, res) => {
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  if (req.method === 'GET' && req.url === '/healthz') {
    res.writeHead(200).end(JSON.stringify({ status: 'ok' })); return;
  }
  if (req.method !== 'POST' || (req.url !== '/v1/technical' && req.url !== '/v1/analyze' && req.url !== '/v1/report-summary')) {
    res.writeHead(404).end(JSON.stringify({ error: 'not_found' })); return;
  }
  if (apiToken) {
    const provided = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : '';
    const expectedBytes = Buffer.from(apiToken);
    const providedBytes = Buffer.from(provided);
    if (expectedBytes.length !== providedBytes.length || !timingSafeEqual(expectedBytes, providedBytes)) {
      res.writeHead(401).end(JSON.stringify({ error: 'unauthorized' })); return;
    }
  }
  const chunks: Buffer[] = [];
  let bodyBytes = 0;
  try {
    for await (const chunk of req) {
      bodyBytes += chunk.length;
      if (bodyBytes > 512_000) throw new Error('request_too_large');
      chunks.push(chunk);
    }
    let request: unknown;
    try {
      request = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      res.writeHead(400).end(JSON.stringify({ error: 'invalid_request' })); return;
    }
    if (req.url === '/v1/technical') {
      if (provider !== 'deepseek' || process.env.FAST_TECHNICAL_ALERTS === '0') {
        res.writeHead(200).end(JSON.stringify({ enabled: false }));
        return;
      }
      const texts = (request as { messages?: unknown } | null)?.messages;
      if (!Array.isArray(texts) || !texts.length || texts.length > batchLimit ||
          !texts.every(text => typeof text === 'string' && text.trim() && text.length <= 4000)) {
        res.writeHead(400).end(JSON.stringify({ error: 'invalid_request' }));
        return;
      }
      const content = await requestModel([
        { role: 'system', content: technicalPrompt.trim() },
        { role: 'user', content: JSON.stringify(texts) }
      ], {}, 6000, 160);
      const signals = JSON.parse(content)?.signals;
      if (!validSignals(signals, texts.length)) throw new Error('invalid_model_response');
      res.writeHead(200).end(JSON.stringify({ enabled: true, signals }));
      return;
    }
    if (req.url === '/v1/report-summary') {
      if (!validSummaryRequest(request)) {
        res.writeHead(400).end(JSON.stringify({ error: 'invalid_request' })); return;
      }
      const summary = await generateSummary(request);
      res.writeHead(200).end(JSON.stringify(summary));
      return;
    }
    if (!validRequest(request)) { res.writeHead(400).end(JSON.stringify({ error: 'invalid_request' })); return; }
    const result = await analyze(request);
    res.writeHead(200).end(JSON.stringify(result));
  } catch (error) {
    const code = error instanceof Error && error.message === 'request_too_large' ? 413 : 502;
    const reason = code === 413 ? 'request_too_large' :
      error instanceof Error && error.message === 'model_timeout' ? 'model_timeout' :
      error instanceof SyntaxError ? 'invalid_model_json' :
      error instanceof Error && error.message.startsWith('Model HTTP ') ? 'model_provider_http_error' :
      error instanceof Error && error.message === 'model_provider_unavailable' ? 'model_provider_unavailable' :
      'invalid_model_response';
    res.writeHead(code).end(JSON.stringify({ error: reason }));
  }
});
server.listen(port, host, () => process.stdout.write(`Analysis API listening on ${host}:${port}\n`));
process.once('SIGTERM', () => server.close());
process.once('SIGINT', () => server.close());
