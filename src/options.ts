const form = document.querySelector<HTMLFormElement>('#settings')!;
const endpointField = document.querySelector<HTMLInputElement>('#endpoint')!;
const tokenField = document.querySelector<HTMLInputElement>('#token')!;
const statusMessage = document.querySelector<HTMLElement>('#status')!;

endpointField.value = new URL(__ANALYSIS_API_URL__).origin;
void chrome.storage.local.get(['analysisToken']).then(settings => {
  tokenField.value = typeof settings.analysisToken === 'string' ? settings.analysisToken : '';
});

form.addEventListener('submit', event => {
  event.preventDefault();
  void (async () => {
    try {
      await chrome.storage.local.set({ analysisToken: tokenField.value.trim() });
      statusMessage.textContent = 'Настройки сохранены.';
    } catch {
      statusMessage.textContent = 'Не удалось сохранить настройки.';
    }
  })();
});
