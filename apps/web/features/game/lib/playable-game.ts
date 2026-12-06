import type { PlayableGame } from '@zappyo/game-adapters';
import type { PublicGame } from '@zappyo/validation';

/**
 * The player's game from the public game resource: `play` with the title and images beside it
 * (kyp/frontend/game-player.md section 2).
 */
export function toPlayableGame(game: PublicGame): PlayableGame {
  const page = { title: game.title, iconUrl: game.iconUrl, artworkUrl: game.artworkUrl };
  return game.play.integrationMethod === 'EXTERNAL_URL'
    ? { ...game.play, ...page }
    : { ...game.play, ...page };
}
