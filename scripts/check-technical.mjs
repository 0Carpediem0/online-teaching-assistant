import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { setTimeout as wait } from 'node:timers/promises';

const bundle = await build({ entryPoints: ['src/technical-alerts.ts'], bundle: true, write: false, format: 'esm' });
const { TechnicalAlerts } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
globalThis.window = globalThis;
const requests = [];
let reply;
globalThis.chrome = { runtime: { sendMessage: async message => {
  requests.push(message.request);
  return reply();
} } };
const channel = new TechnicalAlerts(() => {});
const add = (author, text) => channel.add({ author, text, origin: 'observed' });
const respond = (...signals) => ({ ok: true, result: { signals } });
try {
  channel.add({ origin: 'initial', text: 'История' });
  let release;
  reply = () => new Promise(resolve => { release = resolve; });
  add('Анна', 'Голос как у робота');
  add('Анна', 'Снова обрывает');
  add('Вера', 'Какова скорость звука?');
  await wait(450);
  assert.equal(requests.length, 0);
  await wait(300);
  assert.deepEqual(requests, [{ messages: ['Голос как у робота', 'Снова обрывает', 'Какова скорость звука?'] }]);
  add('Олег', 'Губы двигаются, а тишина');
  await wait(650);
  assert.equal(requests.length, 1);
  reply = () => respond('sound');
  release(respond('sound', 'sound', 'none'));
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(channel.snapshot()[0].urgent, false);
  await wait(30);
  assert.equal(channel.snapshot().length, 1);
  assert.equal(channel.snapshot()[0].urgent, true);
  reply = () => respond('ok_sound');
  add('Анна', 'Слышу снова');
  await wait(700);
  assert.doesNotMatch(channel.snapshot()[0].text, /восстановлении/);
  add('Олег', 'Звук появился');
  await wait(700);
  assert.match(channel.snapshot()[0].text, /восстановлении/);
  reply = () => respond('bad');
  add('Анна', 'Проверка');
  await wait(700);
  assert.match(channel.snapshot().at(-1).text, /недоступны/);
  reply = () => new Promise(resolve => { release = resolve; });
  add('Олег', 'Экран завис');
  await wait(700);
  channel.stop();
  release(respond('screen'));
  await wait(10);
  assert.deepEqual(channel.snapshot(), []);
} finally {
  channel.stop();
}
console.log('Очередь, анонимный пакет, повторы, приоритет, восстановление и поздний ответ проверены');

const mock = `
globalThis.fetch = async (_, options) => {
  const texts = JSON.parse(JSON.parse(options.body).messages[1].content);
  const signals = texts.length === 2 ? ['sound','none'] : ['wrong'];
  return Response.json({choices:[{message:{content:JSON.stringify({signals})}}]});
};`;
for (const provider of ['deepseek', 'ollama']) {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const child = spawn(process.execPath, ['--import', 'data:text/javascript;base64,' + Buffer.from(mock).toString('base64'), 'dist-server/index.js'], {
    env: { ...process.env, ANALYSIS_PORT: String(port), ANALYSIS_HOST: '127.0.0.1',
      ANALYSIS_PROVIDER: provider, ANALYSIS_API_TOKEN: 'test', DEEPSEEK_API_KEY: 'mock', FAST_TECHNICAL_ALERTS: '1' }
  });
  const post = (messages, token = 'test') => fetch('http://127.0.0.1:' + port + '/v1/technical', {
    method: 'POST', headers: { authorization: 'Bearer ' + token }, body: JSON.stringify({ messages })
  });
  try {
    await once(child.stdout, 'data', {signal: AbortSignal.timeout(5000)});
    assert.equal((await post(['test'], 'invalid')).status, 401);
    const response = await post(['Не слышно', 'Какова скорость звука?']);
    if (provider === 'ollama') assert.deepEqual(await response.json(), { enabled: false });
    else {
      assert.deepEqual(await response.json(), { enabled: true, signals: ['sound','none'] });
      assert.equal((await post([])).status, 400);
      assert.equal((await post(['test'])).status, 502);
    }
    console.log(provider, 'OK');
  } finally {
    child.kill();
  }
}

const { parseHTML } = await import('linkedom');
const pip = await build({ entryPoints: ['src/pip-view.ts'], loader: { '.html': 'text' }, bundle: true, write: false, format: 'esm' });
const { createChatView } = await import('data:text/javascript;base64,' + Buffer.from(pip.outputFiles[0].contents).toString('base64'));
for (const bbb of [true, false]) {
  const { document } = parseHTML('<html><body></body></html>');
  const view = createChatView(document, 'chat', () => {});
  const state = { bbb, active: true, messages: [], alerts: [{ text: 'Звук', urgent: true }] };
  view.render(state);
  const banner = document.getElementById('alerts');
  assert.equal(banner.hidden, false);
  assert.equal(banner.textContent, 'Звук');
  assert.ok(banner.classList.contains('urgent'));
  document.getElementById('mode-ai').click();
  assert.equal(document.getElementById('ai-feed').hidden, false);
  assert.equal(banner.hidden, false);
  view.render({ ...state, alerts: [] });
  assert.equal(banner.hidden, true);
}
console.log('PiP, оба режима и обе темы проверены');
