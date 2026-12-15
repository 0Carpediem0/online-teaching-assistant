import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const require = createRequire(import.meta.url);
const { build } = require(process.argv[2] ? resolve(process.argv[2]) : 'esbuild');
const previewDir = 'artifacts/design-preview/iteration-03-v0.1.0';
const options = { loader: { '.html': 'text' }, bundle: true, format: 'iife', target: 'chrome120', write: false };
const safeScript = value => value.replace(/<\/script/gi, '<\\/script');

await mkdir('dist-preview', { recursive: true });
const [demo, report, fixture, html, reportHtml, reportCss, manifest] = await Promise.all([
  build({ ...options, entryPoints: [previewDir + '/demo.ts'] }),
  build({ ...options, entryPoints: ['src/report-page.ts'] }),
  build({ ...options, entryPoints: [previewDir + '/report-demo.ts'], globalName: 'reportPreview' }),
  readFile(previewDir + '/index.html', 'utf8'),
  readFile('report.html', 'utf8'),
  readFile('report.css', 'utf8'),
  readFile('manifest.json', 'utf8')
]);

const version = JSON.parse(manifest).version_name ?? JSON.parse(manifest).version;
const reportScript = [
  fixture.outputFiles[0].text,
  '((chrome) => {',
  report.outputFiles[0].text,
  '})(reportPreview.createDemoReportChrome());'
].join('\n');
const demoReport = reportHtml
  .replace('<title>Итог занятия</title>', '<title>Итог занятия | Демонстрация</title>')
  .replace('<p class="eyebrow">Ассистент преподавателя</p>', '<p class="eyebrow">Ассистент преподавателя · Демонстрационные данные</p>')
  .replace('<link rel="stylesheet" href="report.css">', () => '<style>' + reportCss + '</style>')
  .replace('<script src="report.js"></script>', () => '<script>' + safeScript(reportScript) + '</script>');

const dashboard = html
  .replaceAll('__PREVIEW_VERSION__', version)
  .replace('<!-- DEMO_SCRIPT -->', () => '<script>' + safeScript(
    'document.querySelector("#report-preview").srcdoc = ' + JSON.stringify(demoReport) + ';\n' +
    demo.outputFiles[0].text
  ) + '</script>');
await Promise.all([
  writeFile('dist-preview/index.html', dashboard),
  writeFile('dist-preview/report-demo.html', demoReport)
]);
console.log('Built dist-preview/index.html and dist-preview/report-demo.html');
