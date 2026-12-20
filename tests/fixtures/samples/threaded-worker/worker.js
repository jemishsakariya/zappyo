// The worker of the threaded test game (game.js): it blocks on the shared turn cell until the page has
// written its number, then writes double that number back into the same shared memory.
'use strict';

const TURN = 0;
const INPUT = 1;
const ANSWER = 2;
const PAGE_WROTE = 1;
const WORKER_WROTE = 2;
const WAIT_MS = 10000;

self.addEventListener('message', (event) => {
  const cells = new Int32Array(event.data);
  // Blocks this thread until the page notifies, unless the page already wrote (the value is not 0).
  Atomics.wait(cells, TURN, 0, WAIT_MS);
  if (Atomics.load(cells, TURN) !== PAGE_WROTE) {
    return;
  }
  Atomics.store(cells, ANSWER, Atomics.load(cells, INPUT) * 2);
  Atomics.store(cells, TURN, WORKER_WROTE);
  Atomics.notify(cells, TURN);
});
