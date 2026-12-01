import { createRequire } from 'node:module';
import { build } from 'esbuild';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const bundle = (
  await build({
    loader: { '.html': 'text' },
    entryPoints: ['src/view.ts'],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'viewModule'
  })
).outputFiles[0].text;
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
try {
  const page = await browser.newPage();
  await page.setContent('<div id="app"></div>');
  await page.addScriptTag({ content: bundle });
  await page.evaluate(() => {
    window.testView = window.viewModule.createView(
      document.querySelector('#app'),
      { toggle() {}, start() {}, stop() {}, history() {}, pip() {}, analyze() {} },
      true
    );
    window.testState = {
      active: false,
      ended: false,
      shown: true,
      history: false,
      busy: false,
      chat: 'unavailable',
      error: '',
      pip: false,
      pipPreferred: false,
      supported: true,
      messages: []
    };
    window.testView.render(window.testState);
  });
  await page.locator('#open-diagnostics').click();
  for (const phase of ['idle', 'running', 'done', 'stale']) {
    await page.evaluate((phase) => {
      const check =
        phase === 'idle'
          ? { phase: 'idle' }
          : phase === 'running'
            ? { phase: 'running' }
            : {
                phase: 'done',
                checkedAt: Date.now(),
                stale: phase === 'stale',
                microphone: { tone: 'ok', text: 'Звук проверен' },
                camera: { tone: 'ok', text: 'Камера проверена' }
              };
      window.testView.render({ ...window.testState, deviceCheck: check });
    }, phase);
    assert.equal(await page.locator('#device-camera').isVisible(), true, phase + ' camera');
    assert.equal(await page.locator('#device-mic').isVisible(), true, phase + ' microphone');
    if (phase === 'stale') {
      assert.match(await page.locator('#device-camera').innerText(), /Камера проверена/);
      assert.match(await page.locator('#device-status').innerText(), /Прошлый замер/);
      assert.equal(await page.locator('#device-camera').getAttribute('data-tone'), 'unknown');
    }
  }
  console.log('Diagnostic cards visible: idle, running, done, stale; stale results retained and labelled.');
  await page.locator('#back-diagnostics').click();
  await page.evaluate(() => {
    window.testView.render({
      ...window.testState,
      ended: true,
      analysisPending: 1,
      analysisError: 'Ollama недоступна.',
      lessonTotals: { durationSeconds: 123, collected: 4, analyzed: 3, questions: 2, technicalIssues: 1 },
      compiledTechnicalIssues: [{ issueId: 'audio', text: 'Нет звука', eventIds: ['tech'] }],
      report: [{ label: '10:40–10:45', topics: [{ label: 'Сдача работы', questions: [{ text: 'Как сдать работу?', count: 2 }] }] }]
    });
  });
  assert.equal(await page.locator('#report').isVisible(), true);
  assert.match(await page.locator('#report-totals').innerText(), /2\s*мин.*3 сек.*Новых сообщений: 4.*Обработано: 3/);
  assert.match(await page.locator('#report-status').innerText(), /Отчёт неполный.*Без анализа: 1/);
  assert.match(await page.locator('#report-issues').innerText(), /Нет звука/);
  await page.locator('#report-intervals summary').click();
  assert.match(await page.locator('#report-intervals').innerText(), /Как сдать работу\?/);
  assert.equal(await page.locator('#analyze').isEnabled(), true);
  await page.evaluate(() => window.testView.render({ ...window.testState, active: true }));
  assert.equal(await page.locator('#report').isVisible(), false);
  console.log('Lesson report: duration, partial results, questions, issues, retry and reset verified.');
} finally {
  await browser.close();
}
