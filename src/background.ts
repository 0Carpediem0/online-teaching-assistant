import type { AnalysisRequest } from './analysis';

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (message.type !== 'teacher-run-analysis') return;
  const request = message.request as AnalysisRequest;
  void chrome.storage.local.get(['analysisEndpoint', 'analysisToken']).then(async settings => {
    const endpoint = typeof settings.analysisEndpoint === 'string' ? settings.analysisEndpoint : __ANALYSIS_API_URL__.replace(/\/v1\/analyze$/, '');
    const token = typeof settings.analysisToken === 'string' ? settings.analysisToken : '';
    const response = await fetch(`${endpoint.replace(/\/$/, '')}/v1/analyze`, {
      method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      credentials: 'omit', redirect: 'error', body: JSON.stringify(request), signal: AbortSignal.timeout(125_000)
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({})) as { error?: string };
      reply({ ok: false, error: payload.error ?? `http_${response.status}` });
      return;
    }
    reply({ ok: true, result: await response.json() });
  }).catch(error => reply({ ok: false, error: error?.name === 'TimeoutError' ? 'request_timeout' : 'service_unavailable' }));
  return true;
});
