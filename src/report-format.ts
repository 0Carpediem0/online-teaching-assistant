export function formatChatTime(value: string) {
  const match = /^(\d{1,2}:\d{2})\s*(\d{1,2}:\d{2})$/.exec(value.trim());
  if (!match) return value;
  return match[1] === match[2] ? match[1] : match[1] + ' - ' + match[2];
}

export function formatSteps(value: string) {
  const lines = value.split(/\r?\n/);
  if (lines.filter(line => line.trim()).length < 2) return value;
  return lines.map(line => !line.trim() || /^\s*(?:[-•*]|\d+[.)])\s/.test(line) ? line : '- ' + line).join('\n');
}
