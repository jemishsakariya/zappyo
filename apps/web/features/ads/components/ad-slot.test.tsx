import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AdSlot } from './ad-slot';

const config = vi.hoisted(() => ({ adPlaceholders: true }));

vi.mock('@/lib/config', () => ({ getConfig: () => config }));

afterEach(() => {
  config.adPlaceholders = true;
});

describe('AdSlot', () => {
  it('draws the labelled placeholder with the name and size for each device', () => {
    render(<AdSlot placement="game_below_player" />);
    expect(screen.getByText('Advertisement')).toBeTruthy();
    const box = screen.getByTestId('ad-box');
    expect(box.className).toContain('h-25 max-w-80 tablet:h-22.5 tablet:max-w-182');
    expect(box.className).toContain('ad-placeholder');
    const [phone, desktop] = Array.from(box.children);
    expect(phone?.textContent).toBe('game_below_player · 320×100');
    expect(phone?.className).toBe('tablet:hidden');
    expect(desktop?.textContent).toBe('game_below_player · 728×90');
    expect(desktop?.className).toBe('hidden tablet:inline');
  });

  it('fills the side column for the sidebar slot instead of centring', () => {
    render(<AdSlot placement="game_sidebar" />);
    const box = screen.getByTestId('ad-box');
    expect(box.className).toContain('aspect-[6/5] max-h-65');
    expect(box.parentElement?.className).not.toContain('items-center');
  });

  it('draws nothing at all when placeholders are off', () => {
    config.adPlaceholders = false;
    const { container } = render(<AdSlot placement="home_leaderboard" />);
    expect(container.innerHTML).toBe('');
  });

  it('draws nothing for a placement it does not know', () => {
    const { container } = render(<AdSlot placement="home_skyscraper" />);
    expect(container.innerHTML).toBe('');
  });
});
