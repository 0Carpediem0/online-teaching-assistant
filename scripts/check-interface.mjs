import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const folder = 'artifacts/screenshots';
const capture = async (target, name) => {
  if (process.argv.includes('--screenshots')) {
    await mkdir(folder, {recursive:true});
    await target.screenshot({path: folder + '/' + name + '.png', fullPage:true});
  }
};

try {
  const context = await browser.newContext();
  context.setDefaultTimeout(5000);
  const errors = [];
  context.on('page', p => p.on('pageerror', e => errors.push(e.message)));
  const meeting = await context.newPage();
  const panel = await context.newPage();
  await panel.setViewportSize({width:666, height:460});
  const url = 'https://telemost.yandex.ru/j/123';
  let saved, report, opened;
  await context.route('**/*', async route => {
    const path = new URL(route.request().url()).pathname.slice(1);
    if (path === 'j/123') return route.fulfill({ contentType:'text/html',
      body:'<aside class="yamb-aside"><div class="yamb-chat" id="chat" style="min-height:40px"></div></aside>' });
    if (/^(popup|report)\.(js|css|html)$/.test(path)) return route.fulfill({path:'dist/' + path});
    return route.abort();
  });
  await meeting.exposeFunction('bridge', ({type, request, report: result}) => {
    if (type === 'lesson-save') saved = request;
    if (type === 'lesson-load') return saved;
    if (type === 'teacher-save-report') report = result;
    if (type === 'teacher-technical') return {ok:true, result:{enabled:false}};
    if (type !== 'teacher-run-analysis') return {ok:true};
    const { analysisId, messages, existingGroups } = request;
    const ids = messages.map(m => m.eventId);
    return {ok:true, result:{
      analysisId, schemaVersion:'1.0', topics:[],
      messageResults:messages.map(({eventId,revision}, i) => ({
        eventId,revision,kind:i < 2 ? 'question' : 'technical_issue',confidence:1,topicId:null
      })),
      compiledQuestions:[{questionId:'q', topicId:null, text:'Как объяснить снижение доли брака с 4% до 3%?',
        eventIds:ids.slice(0,2), existing_group_id:existingGroups?.[0]?.id ?? null}],
      compiledTechnicalIssues:ids.length > 2 ? [{issueId:'s',topicId:null,text:'Пропал звук при показе экрана',eventIds:ids.slice(2)}] : []
    }};
  });
  await meeting.addInitScript(() => {
    Object.defineProperty(window,'documentPictureInPicture',{value:{requestWindow:async () => {
      const frame = document.createElement('iframe');
      frame.width = '320';
      frame.height = '420';
      frame.style.border = 'none';
      document.body.append(frame);
      return frame.contentWindow;
    }}});
    window.chrome.storage = {};
    window.chrome.runtime = {sendMessage:window.bridge, onMessage:{addListener(fn) {
      window.command = m => new Promise(resolve => fn(m,{},resolve));
    }}};
  });
  const mount = async () => {
    if (meeting.url() === url) await meeting.reload();
    else await meeting.goto(url);
    await meeting.addScriptTag({content:await readFile('dist/content.js','utf8')});
    await meeting.waitForTimeout(2600);
  };
  await mount();
  await panel.exposeFunction('send', m => meeting.evaluate(m => window.command(m),m));
  await panel.exposeFunction('openTab', o => { opened = o.url; });
  await panel.addInitScript(() => {
    window.chrome.runtime = {getURL:path => path};
    window.chrome.tabs = {query:async () => [{id:1}],sendMessage:(_,m) => window.send(m),create:window.openTab};
  });
  await panel.goto('https://extension.test/popup.html');
  assert.equal(await panel.locator('#server-state').count(),0);
  await panel.click('#open-diagnostics');
  await panel.click('#back-diagnostics');
  await panel.click('#history');
  await panel.click('#history');
  await panel.click('#pip');
  await panel.click('#start');
  await meeting.waitForTimeout(2600);
  const pip = meeting.frameLocator('iframe');
  await pip.locator('#mode-ai').click();
  const submit = async rows => {
    await meeting.locator('#chat').evaluate((chat,rows) => {
      for (const [time,text] of rows) chat.insertAdjacentHTML('beforeend',
        '<div class="yamb-message-row"><div class="yamb-message-text"><span class="text">'+text+
        '</span></div><span class="yamb-message-info__time">'+time+'</span></div>');
    },rows);
    await panel.click('#analyze');
    await panel.locator('#questions li').waitFor();
  };
  await submit([['10:1210:12','С четырёх процентов до трёх. Как описать разницу?'],
    ['10:13','Почему снижение на четверть, если разница в один пункт?'],
    ['10:1410:14','Перестал слышать, когда открыли слайды'],['10:15','Звук пропал и у меня']]);
  assert.match(await pip.locator('#ai-issues').innerText(),/10:14 - 10:15/);
  await pip.locator('#mode-chat').click();
  assert.equal(await pip.locator('.time').first().innerText(),'10:12');
  await pip.locator('#mode-ai').click();
  await capture(panel,'teacher-panel');
  if (process.argv.includes('--screenshots')) await meeting.locator('iframe').screenshot({path:folder+'/teacher-pip.png'});
  await pip.locator('#ai-issues button').click();
  await pip.locator('#group-archive summary').click();
  if (process.argv.includes('--screenshots')) await meeting.locator('iframe').screenshot({path:folder+'/teacher-archive.png'});
  await pip.locator('#group-archive summary').click();
  await panel.click('#questions button');
  await pip.locator('#group-archive summary').click();
  assert.equal(await pip.locator('#group-archive li').count(),2);
  assert.equal(await panel.locator('#technical-issues li').count(),0);
  assert.equal(saved.archived.length,2);
  await mount();
  await panel.click('#group-archive summary');
  assert.equal(await panel.locator('#group-archive li').count(),2);
  await panel.locator('#group-archive li').filter({hasText:'звук'}).locator('button').click();
  await panel.locator('#technical-issues li').waitFor();
  await submit([['10:17','Я про брак выше, это пункт или четверть?']]);
  assert.match(await panel.locator('#questions').innerText(),/3 реплики/);
  await panel.click('#technical-issues button');
  await panel.locator('#technical-issues li').waitFor({state:'detached'});
  await panel.click('#stop');
  await panel.click('.open-saved-report');
  assert.equal(opened,'report.html');
  assert.equal(report.questions[0].messages.length,3);
  assert.equal(report.technicalIssues.length,1);
  const page = await context.newPage();
  await page.addInitScript(report => {
    window.chrome.storage = {local:{get:async () => ({latestLessonReport:{report, edits:{statuses:{}}}})},onChanged:{addListener(){}}};
  },report);
  await page.goto('https://extension.test/report.html');
  assert.match(await page.locator('#issues').innerText(),/10:14 - 10:15/);
  await page.click('#questions summary');
  assert.equal(await page.locator('#questions details li').count(),3);
  await page.click('#questions summary');
  await page.click('#edit');
  await page.click('#cancel');
  await capture(page,'teacher-report');
  await page.emulateMedia({media:'print'});
  assert.ok((await page.pdf()).length > 1000);
  await panel.click('#start');
  await panel.locator('#stop').waitFor();
  await panel.locator('#group-archive li').waitFor({state:'detached'});
  assert.equal(saved.archived.length,0);
  assert.deepEqual(errors,[]);
  console.log('Панель, PiP, архив, восстановление, повторный вопрос и отчёт проверены');
} finally {
  await browser.close();
}
