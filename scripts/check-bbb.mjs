import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { build } from 'esbuild';

const { document, Element, MutationObserver } = parseHTML(`<html><body>
  <span data-test-users-count="74"></span>
  <div data-test="userListItemCurrent" aria-label="Преподаватель"></div>
  <div data-test="chatTitle"><button data-test="hidePublicChat"></button></div>
  <div data-test="chatMessages"></div>
  <button data-test="unmuteMicButton"></button><button data-test="joinVideo"></button>
</body></html>`);
let inspect;
Object.assign(globalThis, { document, Element, MutationObserver,
  location: new URL('https://lmsbbb7.dit.urfu.ru/html5client/'),
  window: { setInterval(fn) { inspect = fn; }, clearInterval() { inspect = null; } }
});
const { outputFiles } = await build({
  stdin: { contents: "export * from './src/bbb'; export {readDevices} from './src/devices'", resolveDir: process.cwd() },
  bundle: true, write: false, format: 'esm'
});
const { BBBAdapter, isBBB, readDevices, participantCount } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
);
assert.ok(isBBB());
assert.equal(participantCount(), '74');
for (const button of document.querySelectorAll('button')) button.getClientRects = () => [{}];
assert.deepEqual(readDevices(), { microphone: 'off', camera: 'off' });
const chat = document.querySelector('[data-test="chatMessages"]');
const append = (id, name, type = 'default') => {
  const row = document.createElement('div');
  row.setAttribute('data-test', 'chatMessageItem');
  row.setAttribute('data-message-type', type);
  row.setAttribute('data-sequence', id);
  row.innerHTML = (name ? `<div role="listitem"><div><span>${name}</span><span>12:34</span></div></div>` : '') +
    `<div role="listitem" class="chat-message-content" data-chat-message-id="m${id}">
      <div data-test="chatMessageReplied">Цитата</div>
      <div data-chat-message-id="m${id}"><div data-test="messageContent">Тест<br>123</div></div>
      ${name ? '' : '<div><span>12:35</span></div>'}
    </div>`;
  chat.append(row);
};
const flush = () => new Promise(resolve => setImmediate(resolve));
append(10, 'Преподаватель');
const messages = [], states = [];
const stop = new BBBAdapter().observeChat(s => states.push(s), m => messages.push(m));
assert.equal(messages[0].origin, 'initial');
assert.equal(messages[0].own, true);
append(11, 'Студент');
append(12);
append(13, 'Опрос', 'poll');
await flush();
assert.equal(messages[1].text, 'Тест\n123');
assert.equal(messages[1].platformTime, '12:34');
assert.equal(messages[2].author, 'Студент');
assert.equal(messages[2].authorEvidence, 'inferred');
assert.equal(messages[2].platformTime, '12:35');
append(11, 'Студент');
append(5, 'Архив');
await flush();
const toggle = document.querySelector('[data-test="hidePublicChat"]');
toggle.setAttribute('data-test', 'hidePrivateChat');
append(14, 'Личное');
await flush();
inspect();
chat.replaceChildren();
append(15, 'Вернулись');
toggle.setAttribute('data-test', 'hidePublicChat');
inspect();
stop();
append(16, 'После остановки');
await flush();
assert.deepEqual(states, ['available', 'unavailable', 'available']);
assert.deepEqual(messages.map(m => m.origin), ['initial', 'observed', 'observed', 'recovered', 'recovered']);
console.log('BBB checks passed');

chat.lastElementChild.remove();
const restored = [];
const resume = new BBBAdapter([messages[4]]).observeChat(() => {}, m => restored.push(m));
assert.equal(restored.length, 0);
append(16);
await flush();
assert.equal(restored.length, 1);
assert.equal(restored[0].author, 'Вернулись');
resume();
