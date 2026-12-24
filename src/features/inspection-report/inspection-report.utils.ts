import type { ReportCategory, ReportQuestion } from './inspection-report.types';

export function firstQuestionNumbers(categories: readonly ReportCategory[]): number[] {
  let next = 1;
  return categories.map((category) => {
    const first = next;
    next += category.questions.length;
    return first;
  });
}

export function countAnswers(category: ReportCategory, answer: ReportQuestion['answer']): number {
  return category.questions.filter((question) => question.answer === answer).length;
}
