export interface SummaryGroup {
  text: string;
  count: number;
}
export interface SummaryRequest {
  collected: number;
  analyzed: number;
  questions: SummaryGroup[];
  technicalIssues: SummaryGroup[];
}
export interface GeneratedSummary {
  summary: string;
  nextSteps: string[];
}

export const summaryFormat = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'nextSteps'],
  properties: {
    summary: { type: 'string' },
    nextSteps: { type: 'array', items: { type: 'string' } }
  }
};

function validText(value: unknown, limit: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= limit;
}

export function validSummaryRequest(value: unknown): value is SummaryRequest {
  if (!value || typeof value !== 'object') return false;
  const { collected, analyzed, questions, technicalIssues } = value as SummaryRequest;
  const validGroups = (groups: SummaryGroup[]) => Array.isArray(groups) && groups.length <= 24 &&
    groups.every(group => group && validText(group.text, 360) &&
      Number.isSafeInteger(group.count) && group.count > 0 && group.count <= analyzed);
  return Number.isSafeInteger(collected) && Number.isSafeInteger(analyzed) &&
    analyzed > 0 && analyzed <= collected && validGroups(questions) && validGroups(technicalIssues) &&
    questions.length + technicalIssues.length > 0;
}

export function validGeneratedSummary(value: unknown): value is GeneratedSummary {
  if (!value || typeof value !== 'object') return false;
  const { summary, nextSteps } = value as GeneratedSummary;
  return validText(summary, 1200) && Array.isArray(nextSteps) &&
    nextSteps.length <= 3 && nextSteps.every(step => validText(step, 350));
}
