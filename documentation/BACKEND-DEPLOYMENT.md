# Локальный backend через Docker Compose

Docker запускает backend и Ollama во внутренней сети Compose. На компьютере API доступен только на `127.0.0.1:8787`. Порт Ollama наружу не опубликован.

1. Скопируйте `.env.backend.example` в `.env`. Введите свой случайный `ANALYSIS_API_TOKEN` длиной от 32 символов. Например, ключ можно сгенерировать командой `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
2. Запустите контейнеры и загрузите модель:

   ```sh
   docker compose -f compose.backend.yaml up -d --build
   docker compose -f compose.backend.yaml exec ollama ollama pull qwen3.5:9b-q4_K_M
   ```

   Если изменили `ANALYSIS_MODEL`, скачайте именно этот тег.

3. Проверьте контейнеры через `docker compose -f compose.backend.yaml ps` и откройте `http://127.0.0.1:8787/healthz`. Затем сохраните тот же ключ в параметрах установленного расширения Chrome.
4. Для проверки модели задайте `ANALYSIS_API_TOKEN` в окружении терминала и выполните `npm run check:local-flow`.
5. Для остановки выполните `docker compose -f compose.backend.yaml down`. Скачанные веса остаются в томе `ollama-models`.

Compose запускает модель на CPU, пока администратор отдельно не настроит передачу GPU в контейнер. Для проверки ошибок используйте `docker compose -f compose.backend.yaml logs --tail=100 analysis-api ollama`. Если `/healthz` отвечает, а анализа нет, проверьте наличие модели и ключ доступа. Не сохраняйте текст чата в журналах.
