/*
 * Whether an answer is right (docs/COURSES.md). Plain and shared: the editor
 * asks it in the preview and to see that a question can be answered right at
 * all, and a learner's try is to be marked with the very same.
 */
import { needsPerson } from './progress.ts';
import type { Answer, Question } from './words.ts';

/** As people type it: big or small letters, spaces and a full stop at the end. */
export const plainAnswer = (text: string): string =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/(?<=.)[.!?。।]+$/u, '')
    .trim();

/**
 * "3,5", " 3.5 " or "1 000"; none when it's no number. "1,000" is a thousand
 * for some and one for others, so it's read both ways.
 */
export function typedNumbers(text: string): number[] {
  const plain = text
    .normalize('NFKC')
    .replace(/[−–]/g, '-')
    .replace(/[\s'’_]/g, '');
  // With both marks the last one is the decimal: 1,000.5 and 1.000,5.
  const decimal = plain.lastIndexOf(',') > plain.lastIndexOf('.') ? ',' : '.';
  const clean = plain
    .split(decimal === ',' ? '.' : ',')
    .join('')
    .replace(decimal, '.');
  return [
    ...(/^[-+]?(\d+\.?\d*|\.\d+)$/.test(clean) ? [Number(clean)] : []),
    ...(/^[-+]?\d{1,3}([.,])\d{3}(\1\d{3})*$/.test(plain)
      ? [Number(plain.replace(/[.,]/g, ''))]
      : []),
  ];
}

/** Null: a person has to read it, or nobody said what is right. */
export function isRight(
  question: Pick<Question, 'type' | 'right'>,
  answer: Answer | null
): boolean | null {
  const { type, right } = question;
  if (needsPerson(question) || right === undefined) return null;
  if (answer === null) return false;
  switch (type) {
    case 'one_answer':
    case 'true_false':
      return answer === right;
    case 'several_answers': {
      const wanted = new Set(right as string[]);
      const given = new Set(Array.isArray(answer) ? answer : [answer]);
      return (
        wanted.size === given.size && [...wanted].every((one) => given.has(one))
      );
    }
    case 'short_text': {
      const given = typeof answer === 'string' ? plainAnswer(answer) : '';
      return (
        given !== '' &&
        (right as string[]).some((one) => plainAnswer(one) === given)
      );
    }
    case 'number': {
      const { value, within } = right as { value: number; within: number };
      const given =
        typeof answer === 'string' ? typedNumbers(answer) : [Number(answer)];
      // A hair more, or 0.3 would be outside 0.1 within 0.2.
      const most =
        within + Number.EPSILON * Math.max(1, Math.abs(value), within) * 4;
      return given.some((one) => Math.abs(one - value) <= most);
    }
    default:
      return null;
  }
}

export type QuestionTrouble =
  | 'no-right-answer'
  /** Only one thing to pick. */
  | 'one-option'
  /** Two options read the same, so nobody can tell which is right. */
  | 'same-options'
  /** Nothing typed counts as the answer: only spaces or marks. */
  | 'cannot-be-typed';

/** Why nobody could answer it right, or null when it can be. */
export function questionTrouble(
  question: Pick<Question, 'type' | 'right' | 'options'>
): QuestionTrouble | null {
  const { type, right, options = [] } = question;
  if (type === 'one_answer' || type === 'several_answers') {
    if (options.length < 2) return 'one-option';
    const read = options.map(
      (one) => `${plainAnswer(one.text)} ${one.picture}`
    );
    if (new Set(read).size !== read.length) return 'same-options';
  }
  if (needsPerson(question)) return null;
  if (right === undefined || (Array.isArray(right) && !right.length))
    return 'no-right-answer';
  const best: Answer =
    type === 'short_text'
      ? ((right as string[]).find((one) => plainAnswer(one)) ?? '')
      : type === 'number'
        ? (right as { value: number }).value
        : (right as Answer);
  return isRight(question, best) ? null : 'cannot-be-typed';
}
