import { renderHook } from '@testing-library/react';
import { useForm } from 'react-hook-form';
import { describe, expect, it } from 'vitest';

import { ApiError, isApiError } from '@/services/api-error';

import {
  applyServerErrors,
  conflictAsFieldError,
  changesAsText,
  fieldId,
  fromLocalInputValue,
  readableValue,
  toLocalInputValue,
} from './form-helpers';

describe('applyServerErrors', () => {
  function sampleForm() {
    return renderHook(() => useForm({ defaultValues: { title: '', seo: { title: '' } } })).result
      .current;
  }

  it('puts body field errors on their fields, nested ones too', () => {
    const form = sampleForm();
    const placed = applyServerErrors(form, [
      { path: 'body.title', message: 'This title is taken.' },
      { path: 'body.seo.title', message: 'Too long.' },
    ]);
    expect(placed).toBe(true);
    expect(form.getFieldState('title').error?.message).toBe('This title is taken.');
    expect(form.getFieldState('seo.title').error?.message).toBe('Too long.');
  });

  it('answers false when no issue belongs to the form, or the details are not issues', () => {
    const form = sampleForm();
    expect(applyServerErrors(form, [{ path: 'query.page', message: 'Bad.' }])).toBe(false);
    expect(applyServerErrors(form, 'not a list')).toBe(false);
    expect(applyServerErrors(form, undefined)).toBe(false);
  });
});

describe('readableValue and changesAsText', () => {
  it.each([
    ['', '(empty)'],
    [null, '(empty)'],
    [true, 'Yes'],
    [false, 'No'],
    [12, '12'],
    [['ios', 'android'], 'ios, android'],
    [[], '(empty)'],
    ['Car Racing', 'Car Racing'],
    [
      {
        id: '01900000-0000-7000-8000-000000000001',
        kind: 'IMAGE',
        status: 'READY',
        url: 'https://assets.example.test/a.webp',
        width: 10,
        height: 10,
        altText: 'A red car',
      },
      'Image: A red car',
    ],
    [
      {
        id: '01900000-0000-7000-8000-000000000001',
        kind: 'IMAGE',
        status: 'READY',
        url: null,
        width: null,
        height: null,
        altText: '',
      },
      'An image',
    ],
    [[{ id: 'a', slug: 'puzzle', name: 'Puzzle' }], 'Puzzle'],
    [{ other: 1 }, '{"other":1}'],
  ])('shows %j as %j', (value, text) => {
    expect(readableValue(value)).toBe(text);
  });

  it('writes one "Label: value" line per change', () => {
    expect(
      changesAsText([
        { label: 'Title', value: 'Car Racing' },
        { label: 'Featured', value: 'Yes' },
      ]),
    ).toBe('Title: Car Racing\nFeatured: Yes');
  });
});

describe('the date-time input value', () => {
  it('goes from the API time to the local input and back to the same minute', () => {
    const iso = '2026-12-24T18:30:00.000Z';
    const local = toLocalInputValue(iso);
    expect(local).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(fromLocalInputValue(local)).toBe(iso);
  });

  it('is empty for no time or a broken one, and null for an empty input', () => {
    expect(toLocalInputValue(null)).toBe('');
    expect(toLocalInputValue('not a date')).toBe('');
    expect(fromLocalInputValue('')).toBeNull();
    expect(fromLocalInputValue('nonsense')).toBeNull();
  });
});

describe('fieldId', () => {
  it('makes an id from a field name', () => {
    expect(fieldId('title')).toBe('field-title');
    expect(fieldId('seo.title')).toBe('field-seo-title');
  });
});

describe('conflictAsFieldError', () => {
  it('turns "already exists" into an error on the named field, keeping the request id', () => {
    const taken = new ApiError({
      status: 409,
      code: 'ALREADY_EXISTS',
      message: 'A role with this name already exists.',
      requestId: 'req-3',
    });
    const converted = conflictAsFieldError(taken, 'name');
    expect(isApiError(converted, 'VALIDATION_ERROR')).toBe(true);
    expect(converted).toMatchObject({
      requestId: 'req-3',
      details: [{ path: 'body.name', message: 'A role with this name already exists.' }],
    });
  });

  it('leaves any other error alone', () => {
    const other = new Error('network');
    expect(conflictAsFieldError(other, 'name')).toBe(other);
  });

  it('takes another conflict code, such as SLUG_TAKEN, and then leaves ALREADY_EXISTS alone', () => {
    const taken = new ApiError({
      status: 409,
      code: 'SLUG_TAKEN',
      message: 'Another category already uses this slug.',
      requestId: 'req-4',
    });
    expect(conflictAsFieldError(taken, 'slug', 'SLUG_TAKEN')).toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ path: 'body.slug', message: 'Another category already uses this slug.' }],
    });
    expect(conflictAsFieldError(taken, 'slug')).toBe(taken);
    const exists = new ApiError({
      status: 409,
      code: 'ALREADY_EXISTS',
      message: 'Taken.',
      requestId: 'req-5',
    });
    expect(conflictAsFieldError(exists, 'slug', 'SLUG_TAKEN')).toBe(exists);
  });
});
