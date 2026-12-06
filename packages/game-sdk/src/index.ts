/**
 * The Zappyo Game SDK and its `postMessage` protocol (kyp/frontend/game-player.md sections 9 and 10):
 * `messages.ts` is the protocol both sides share (P2-FE-01); `sdk.ts` is the SDK a game calls (P2-FE-11).
 * The one-file script for games without a bundler is built from `script.ts` (decision FE-0018).
 */
export * from './messages.js';
export * from './sdk.js';
