import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const bundle = await build({
  entryPoints: ['src/content.ts'], loader: { '.html': 'text' }, bundle: true, write: false
});
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const bbb of [true, false]) {
    const page = await browser.newPage();
    const url = bbb ? 'https://lmsbbb7.dit.urfu.ru/html5client/?sessionToken=first-room' : 'https://telemost.yandex.ru/j/123';
    const row = bbb
      ? '<div data-test="chatMessageItem" data-message-type="default" data-sequence="5"><div role="listitem"><div><span>Анна</span><span>10:23</span></div></div><div class="chat-message-content" data-chat-message-id="msg5"><div data-test="messageContent">Как сдавать?</div></div></div>'
      : '<div class="yamb-message-row"><div class="yamb-message-text"><span class="text">Как сдавать?</span></div></div>';
    let saved;
    const reports = [];
    let release;
    await page.exposeFunction('bridge', message => {
      if (message.type === 'lesson-save') { saved = message.request; return true; }
      if (message.type === 'lesson-load') return saved;
      if (message.type === 'teacher-save-report') reports.push(message.report);
      if (message.type === 'teacher-run-analysis') {
        const { analysisId, messages } = message.request;
        assert.equal(messages.length, 1);
        assert.equal(messages[0].author, undefined);
        const {eventId, revision} = messages[0];
        return new Promise(resolve => {
          release = () => resolve({ok: true, result: {
            analysisId, schemaVersion: '1.0', topics: [], compiledTechnicalIssues: [],
            messageResults: [{eventId, revision, kind: 'question', confidence: 1, topicId: null}],
            compiledQuestions: [{questionId:'q', topicId:null, text:'Как сдавать?', eventIds:[eventId]}]
          }});
        });
      }
      return {ok:true};
    });
    await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: bbb
      ? '<div data-test="chatTitle"><button data-test="hidePublicChat"></button></div><div data-test="chatMessages" id="chat"></div>'
      : '<aside class="yamb-aside"><div class="yamb-chat" id="chat" style="min-height:40px"></div></aside>' }));
    await page.addInitScript(() => {
      window.chrome.storage = {};
      window.chrome.runtime = {
        sendMessage: window.bridge,
        onMessage: { addListener(fn) {
          window.command = command => new Promise(resolve => fn({ type: 'teacher-command', command }, {}, resolve));
        } }
      };
    });
    const mount = () => page.addScriptTag({content:bundle.outputFiles[0].text});
    const command = name => page.evaluate(name => window.command(name), name);
    const add = (html = row) => page.locator('#chat').evaluate((el, html) => el.insertAdjacentHTML('beforeend', html), html);
    await page.goto(url);
    await mount();
    await command('start');
    if (bbb) {
      const five = Array.from({length: 5}, (_, i) =>
        row.replace('msg5', 'msg' + i).replace('sequence="5"', 'sequence="' + i + '"')).join('');
      await add(five);
      await page.waitForFunction(async () => (await window.command('state')).analysisPending === 5);
      await page.reload();
      await add(five);
      await mount();
      await page.waitForFunction(async () => (await window.command('state')).active);
      const state = await command('state');
      assert.equal(state.messages.length, 5);
      assert.equal(state.messages[0].author, 'Анна');
      assert.equal(state.analysisPending, 5);
      assert.ok(!JSON.stringify(saved).includes('first-room'));
      await page.goto(url.replace('first-room','second-room'));
      await page.reload();
      await mount();
      await page.waitForTimeout(300);
      assert.equal((await command('state')).active, false);
      assert.equal((await command('state')).messages.length, 0);
      await command('start');
    } else await page.waitForTimeout(2600);
    await add();
    await command('stop');
    assert.equal(reports.at(-1).collected, 1);
    await command('start');
    release();
    for (let i=0; i<50 && reports.at(-1).analyzed !== 1; i++) await page.waitForTimeout(30);
    assert.equal(reports.at(-1).analyzed, 1);
    assert.equal(reports.at(-1).questions[0].messages.length, 1);
    assert.equal((await command('state')).analysisPending, 0);
    console.log(bbb ? 'BBB OK' : 'Telemost OK');
    await page.close();
  }
} finally {
  await browser.close();
}
