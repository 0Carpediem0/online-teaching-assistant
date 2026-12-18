import { REPORT_KEY, type ReportEdits, type StoredReport } from '../../../src/lesson-report';

function fixture(): StoredReport {
  return {
    report: {
      id: 'preview-lesson', startedAt: '2026-12-11T05:30:00Z',
      endedAt: Date.parse('2026-12-11T06:15:00Z'), timeZone: 'Asia/Yekaterinburg',
      collected: 12, analyzed: 12, error: '',
      questions: [
        { id: 'join', text: 'Чем JOIN отличается от UNION?', messages: [
          { time: '10:42', text: 'Можно ещё раз объяснить разницу между JOIN и UNION?' },
          { time: '10:43', text: 'Когда объединяем строки, а когда добавляем столбцы из второй таблицы?' },
          { time: '10:48', text: 'В примере с заказами нужен JOIN или UNION?' }
        ] },
        { id: 'materials', text: 'Где скачать презентацию и примеры запросов?', messages: [
          { time: '11:02', text: 'Будут ли где-то слайды после пары?' },
          { time: '11:03', text: 'Подскажите, где взять примеры SQL-запросов.' }
        ] },
        { id: 'deadline', text: 'Когда сдавать задание по SQL?', messages: [
          { time: '11:08', text: 'До какого дня нужно загрузить задание в курс?' }
        ] }
      ],
      technicalIssues: [
        { id: 'audio', text: 'Преподавателя было плохо слышно', messages: [
          { time: '10:44', text: 'Плохо слышно последние несколько минут.' },
          { time: '10:45', text: 'У меня тоже очень тихий звук.' }
        ] }
      ]
    },
    edits: { statuses: { join: 'follow-up' } },
    narrative: {
      phase: 'ready',
      result: {
        summary: 'Чаще всего студенты уточняли разницу между JOIN и UNION. Также спрашивали, где найти материалы и к какому сроку сдавать задание. Два сообщения касались тихого звука.',
        nextSteps: [
          'Показать на одном наборе данных, как отличаются результаты JOIN и UNION.',
          'Дать ссылку на презентацию и примеры запросов.',
          'Напомнить срок сдачи задания в начале следующей пары.'
        ]
      }
    }
  };
}

type Listener = (changes: Record<string, { newValue: StoredReport }>, area: string) => void;

export function createDemoReportChrome() {
  let stored = fixture();
  const listeners: Listener[] = [];

  return {
    storage: {
      local: { get: async () => ({ [REPORT_KEY]: stored }) },
      onChanged: { addListener: (listener: Listener) => listeners.push(listener) }
    },
    runtime: {
      sendMessage: async (message: { type: string; id: string; edits?: ReportEdits }) => {
        if (!('report' in stored) || message.id !== stored.report.id) return { ok: false };
        if (message.type === 'teacher-edit-report' && message.edits) {
          stored = { ...stored, edits: message.edits };
        } else if (message.type === 'teacher-delete-report') {
          stored = { deletedAt: stored.report.endedAt };
        } else {
          return { ok: false };
        }
        for (const listener of listeners) listener({ [REPORT_KEY]: { newValue: stored } }, 'local');
        return { ok: true };
      }
    }
  };
}
