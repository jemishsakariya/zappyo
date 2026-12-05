import { describe, expect, it } from 'vitest';

import { checkCommitMessage } from './commit-message.js';

describe('checkCommitMessage', () => {
  it('accepts type(scope): summary', () => {
    expect(checkCommitMessage('feat(api): add build rollback endpoint (P2-BE-07)')).toEqual({
      isValid: true,
    });
  });

  it('accepts a type without a scope and a breaking-change mark', () => {
    expect(checkCommitMessage('chore: update lockfile').isValid).toBe(true);
    expect(checkCommitMessage('feat(api)!: remove the old route').isValid).toBe(true);
  });

  it('ignores git comment lines and reads a body after the header', () => {
    const message =
      '# Please enter the commit message\n\nfix(web): keep the theme on reload\n\nLonger text.';
    expect(checkCommitMessage(message).isValid).toBe(true);
  });

  it('refuses a message without a type', () => {
    expect(checkCommitMessage('add rollback').isValid).toBe(false);
  });

  it('refuses an unknown type', () => {
    expect(checkCommitMessage('feature(api): add rollback').isValid).toBe(false);
  });

  it('refuses an uppercase scope and a missing space after the colon', () => {
    expect(checkCommitMessage('feat(API): add rollback').isValid).toBe(false);
    expect(checkCommitMessage('feat(api):add rollback').isValid).toBe(false);
  });

  it('refuses an empty message', () => {
    expect(checkCommitMessage('\n# only a comment\n').isValid).toBe(false);
  });

  it('refuses a first line longer than 100 characters', () => {
    expect(checkCommitMessage(`docs(kyp): ${'x'.repeat(100)}`).isValid).toBe(false);
  });

  it('accepts merge and revert messages written by git', () => {
    expect(checkCommitMessage("Merge branch 'main' into feature/x").isValid).toBe(true);
    expect(checkCommitMessage('Revert "feat(api): add rollback"').isValid).toBe(true);
  });
});
