export async function callAnalysisApi(path: '/v1/technical' | '/v1/analyze' | '/v1/report-summary', payload: unknown) {
  try {
    const settings = await chrome.storage.local.get(['analysisEndpoint', 'analysisToken']);
    const endpoint = typeof settings.analysisEndpoint === 'string'
      ? settings.analysisEndpoint : __ANALYSIS_API_URL__.replace(/\/v1\/analyze$/, '');
    const token = typeof settings.analysisToken === 'string' ? settings.analysisToken : '';
    const response = await fetch(endpoint.replace(/\/$/, '') + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      credentials: 'omit',
      redirect: 'error',
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(path === '/v1/technical' ? 8000 : 125_000)
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({})) as { error?: string };
      return { ok: false as const, error: result.error ?? `http_${response.status}` };
    }
    return { ok: true as const, result: await response.json() as unknown };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error && error.name === 'TimeoutError' ? 'request_timeout' : 'service_unavailable' };
  }
}
