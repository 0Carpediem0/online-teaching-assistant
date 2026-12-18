export const batchLimit = 12;
export const categories = {
  sound: 'Звук',
  screen: 'Демонстрация экрана',
  video: 'Камера',
  network: 'Соединение',
  other: 'Другая техническая проблема'
};

type Category = keyof typeof categories;
export type Signal = 'none' | Category | `ok_${Category}`;
export function validSignals(value: unknown, length: number): value is Signal[] {
  return Array.isArray(value) && value.length === length && value.every(item =>
    typeof item === 'string' && (item === 'none' ||
      Object.hasOwn(categories, item.startsWith('ok_') ? item.slice(3) : item)));
}
