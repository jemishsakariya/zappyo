import { describe, expect, it } from 'vitest';

import { FaqFormSchema, hasAnswer } from './faq-form';

describe('the FAQ question form', () => {
  it('takes an answer with text or a picture, not an empty one', () => {
    expect(hasAnswer('<p>Yes.</p>')).toBe(true);
    expect(hasAnswer('<p><img src="https://media.example.test/a.webp" alt="A map"></p>')).toBe(
      true,
    );
    expect(hasAnswer('')).toBe(false);
    expect(hasAnswer('<p></p>')).toBe(false);
    expect(hasAnswer('<p>&nbsp; </p>')).toBe(false);
  });

  it('names the empty question and the empty answer', () => {
    const result = FaqFormSchema.safeParse({
      question: '  ',
      answerHtml: '<p></p>',
      isVisible: true,
    });
    expect(result.success).toBe(false);
    const messages = result.error?.issues.map((issue) => [issue.path.join('.'), issue.message]);
    expect(messages).toEqual([
      ['question', 'Enter the question.'],
      ['answerHtml', 'Enter the answer.'],
    ]);
  });
});
