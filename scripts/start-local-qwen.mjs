import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

const child = spawn(process.execPath, [resolve('dist-server/index.js')], {
  stdio: 'inherit',
  env: { ...process.env, ANALYSIS_PROVIDER: 'ollama',
    ANALYSIS_MODEL: process.env.ANALYSIS_MODEL ?? 'qwen3.5:9b-q4_K_M',
    OLLAMA_URL: 'http://127.0.0.1:11434' }
});
child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
