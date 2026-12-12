import { describe, expect, it } from 'vitest';

import { BIN_TOASTS, deleteForeverConfirm, moveToBinConfirm } from './game-bin';

describe('the words of the bin', () => {
  it('asks before a move to the bin in the danger colour, without typing', () => {
    expect(moveToBinConfirm('Car Racing')).toEqual({
      title: "Move 'Car Racing' to the bin?",
      description: 'It leaves the website at once. You can restore it from the bin.',
      confirmLabel: 'Move to bin',
      tone: 'danger',
    });
  });

  it('makes the admin type the exact title before deleting forever', () => {
    const confirm = deleteForeverConfirm('Car Racing');
    expect(confirm).toMatchObject({
      title: "Delete 'Car Racing' forever?",
      confirmLabel: 'Delete forever',
      tone: 'danger',
      typedConfirmation: 'Car Racing',
    });
    expect(confirm.description).toContain('This cannot be undone.');
  });

  it('names the game in each toast', () => {
    expect(BIN_TOASTS.moved('Car Racing')).toBe("'Car Racing' moved to the bin");
    expect(BIN_TOASTS.restored('Car Racing')).toBe("'Car Racing' restored");
    expect(BIN_TOASTS.deletedForever('Car Racing')).toBe("'Car Racing' deleted forever");
    expect(BIN_TOASTS.duplicated('Car Racing (copy)')).toBe("Copy created: 'Car Racing (copy)'");
  });
});
