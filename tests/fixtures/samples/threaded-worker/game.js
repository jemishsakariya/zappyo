// A threaded game of ours for the cross-origin isolation tests (kyp/testing.md section 5): the page and a
// worker share memory through a SharedArrayBuffer and Atomics, as a multithreaded WebAssembly build does.
// It reports on <html> and in the page:
//   data-cross-origin-isolated  "true" or "false" (self.crossOriginIsolated)
//   data-shared-memory          the number the worker wrote into shared memory, or why there is none:
//                               "unavailable" (no SharedArrayBuffer here), "worker-error" or "timeout"
// and once more as a request to its own host, `report?crossOriginIsolated=…&sharedMemory=…`, which a test
// can see even where it cannot look inside the frame (Playwright's Firefox, in an isolated page).
'use strict';

/** Cell 0 says whose turn it is, cell 1 holds the page's number, cell 2 the worker's answer. */
const TURN = 0;
const INPUT = 1;
const ANSWER = 2;
const PAGE_WROTE = 1;
const WORKER_WROTE = 2;
/** The page's number; the worker doubles it. */
const NUMBER = 21;
const TIMEOUT_MS = 10000;

const root = document.documentElement;

function report(isolated, sharedMemory) {
  root.dataset.crossOriginIsolated = String(isolated);
  root.dataset.sharedMemory = String(sharedMemory);
  document.getElementById('isolation').textContent = 'Cross-origin isolated: ' + String(isolated);
  document.getElementById('shared-memory').textContent = 'Shared memory: ' + String(sharedMemory);
  document.title = 'Shared Counter: ' + String(sharedMemory);
  const query = new URLSearchParams({
    crossOriginIsolated: String(isolated),
    sharedMemory: String(sharedMemory),
  });
  // The answer does not matter (the build has no such file): the request is the report.
  fetch('report?' + query.toString()).catch(() => undefined);
}

function start() {
  const isolated = self.crossOriginIsolated === true;
  if (typeof SharedArrayBuffer !== 'function') {
    report(isolated, 'unavailable');
    return;
  }
  let cells;
  try {
    cells = new Int32Array(new SharedArrayBuffer(3 * Int32Array.BYTES_PER_ELEMENT));
  } catch {
    report(isolated, 'unavailable');
    return;
  }
  const worker = new Worker('worker.js');
  const startedAt = Date.now();
  let finished = false;
  worker.addEventListener('error', () => {
    finished = true;
    report(isolated, 'worker-error');
  });
  // The worker waits (Atomics.wait) until the page has written its number; posting a SharedArrayBuffer
  // shares it, so both threads read and write the same memory.
  try {
    worker.postMessage(cells.buffer);
  } catch {
    report(isolated, 'unavailable');
    return;
  }
  Atomics.store(cells, INPUT, NUMBER);
  Atomics.store(cells, TURN, PAGE_WROTE);
  Atomics.notify(cells, TURN);
  // The page's own thread may not block, so it looks at the shared cell until the worker has answered.
  function check() {
    if (finished) {
      return;
    }
    if (Atomics.load(cells, TURN) === WORKER_WROTE) {
      finished = true;
      report(isolated, Atomics.load(cells, ANSWER));
      return;
    }
    if (Date.now() - startedAt > TIMEOUT_MS) {
      finished = true;
      report(isolated, 'timeout');
      return;
    }
    setTimeout(check, 20);
  }
  check();
}

start();
