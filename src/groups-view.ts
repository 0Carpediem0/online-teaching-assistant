import { formatChatTime } from './report-format';

type Group = { groupKey?: string; text: string; eventIds: string[]; lastTime?: string; archived?: boolean };
export type MoveGroup = (id: string, archive: boolean) => void;

export function renderGroups(list: HTMLElement, groups: Group[], move?: MoveGroup) {
  const key = JSON.stringify(groups);
  if (list.dataset.groups === key) return;
  list.dataset.groups = key;
  const doc = list.ownerDocument;
  const plural = new Intl.PluralRules('ru');
  list.replaceChildren(...groups.slice().reverse().map(group => {
    const row = doc.createElement('li');
    row.className = 'lesson-group';
    const n = group.eventIds.length;
    const label = plural.select(n);
    const unit = label === 'one' ? 'реплика' : label === 'few' ? 'реплики' : 'реплик';
    const count = doc.createElement('span');
    count.className = 'group-count';
    count.textContent = n + ' ' + unit + (group.lastTime ? ' · ' + formatChatTime(group.lastTime) : '');
    const key = group.groupKey;
    if (move && key) {
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'move-group';
      button.title = group.archived ? 'Вернуть в активные' : 'Отметить решённым и убрать в архив';
      button.setAttribute('aria-label', button.title + ': ' + group.text);
      button.textContent = group.archived ? '↶' : '✓';
      button.onclick = () => move(key, !group.archived);
      row.append(button);
    }
    const title = doc.createElement('span');
    title.textContent = group.text;
    row.append(title, count);
    return row;
  }));
}

export function renderArchive(details: HTMLElement, groups: Group[], move?: MoveGroup) {
  const archived = groups.filter(group => group.archived);
  details.hidden = !archived.length;
  const summary = details.querySelector('summary')!;
  const label = 'Архив (' + archived.length + ')';
  if (summary.textContent !== label) summary.textContent = label;
  renderGroups(details.querySelector('ul')!, archived, move);
}

export const groupStyles = `
#panel .analysis-feed li.lesson-group, #ai-feed li.lesson-group {
  position:relative; padding-right:48px; min-height:32px; overflow-wrap:anywhere;
}
.lesson-group .group-count { display:block; font-size:11px; margin-top:4px; color:var(--muted) }
#panel .lesson-group button.move-group, #ai-feed .lesson-group button.move-group {
  position:absolute; right:8px; top:8px; width:32px; height:32px; min-height:0;
  display:grid; place-items:center; padding:0; margin:0; border-radius:50%;
  font:600 17px/1 system-ui; color:var(--link); background:var(--paper,white);
  border:1px solid currentColor; cursor:pointer;
}
#panel .lesson-group button.move-group:is(:hover,:focus-visible),
#ai-feed .lesson-group button.move-group:is(:hover,:focus-visible) {
  color:white; background:#12694e; outline:2px solid #12694e; outline-offset:1px;
}
#group-archive { grid-column:1/-1; margin:12px 0; font-size:13px }
#group-archive summary { cursor:pointer; padding:7px 0; font-weight:600; color:var(--link) }
`;
