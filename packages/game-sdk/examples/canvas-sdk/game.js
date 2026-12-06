// Star Catcher, an HTML5 Canvas game in plain JavaScript that uses the Zappyo Game SDK.
//
// Move the basket with the mouse, a finger or the arrow keys and catch the falling stars. Three missed
// stars end the round. P pauses. The SDK calls are marked "SDK:"; the same game without them is in
// ../canvas-plain.
'use strict';

// SDK: zappyo-sdk.js puts the SDK on the window. Every call is safe outside Zappyo too.
const sdk = window.ZappyoGameSDK;

const canvas = document.getElementById('game');
const context = canvas.getContext('2d');
const WIDTH = canvas.width;
const HEIGHT = canvas.height;
const ASSETS = { star: 'assets/star.svg', basket: 'assets/basket.svg' };
const BASKET = { width: 64, height: 24, speed: 360 };
const MISSES_ALLOWED = 3;
const SECONDS_BETWEEN_STARS = 0.8;

const images = {};
const keysDown = new Set();
let features = [];
let state = 'loading';
let isHostPaused = false;
let isMuted = false;
let score = 0;
let best = 0;
let misses = 0;
let stars = [];
let basketX = (WIDTH - BASKET.width) / 2;
let secondsToNextStar = 0;
let lastTime = 0;

/** The game's state, also on the page as `data-game-state` so anyone can see it. */
function setState(next) {
  state = next;
  document.documentElement.dataset.gameState = next;
}

function loadImage(source) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load ${source}`));
    image.src = source;
  });
}

async function load() {
  setState('loading');
  // SDK: the handshake. Resolves with the features this game may use (none outside Zappyo).
  features = await sdk.initialize();
  const names = Object.keys(ASSETS);
  for (const [index, name] of names.entries()) {
    images[name] = await loadImage(ASSETS[name]);
    // SDK: real loading progress for the player's progress bar.
    sdk.loadingProgress(((index + 1) / names.length) * 100);
  }
  if (features.includes('PROGRESS')) {
    // SDK: the best score saved for this visitor, or null.
    const saved = await sdk.loadProgress();
    if (saved !== null && typeof saved.best === 'number') {
      best = saved.best;
    }
  }
  // SDK: the player pauses the game around an ad or while its tab is hidden.
  sdk.on('pause', () => {
    isHostPaused = true;
  });
  sdk.on('resume', () => {
    isHostPaused = false;
    lastTime = performance.now();
  });
  sdk.on('mute', ({ muted }) => {
    isMuted = muted;
  });
  setState('ready');
  // SDK: loading is over; the player shows the game.
  sdk.gameReady();
  requestAnimationFrame(frame);
}

function startRound() {
  score = 0;
  misses = 0;
  stars = [];
  secondsToNextStar = 0;
  lastTime = performance.now();
  setState('playing');
  // SDK: a round started.
  sdk.gameStarted();
}

function endRound() {
  setState('over');
  // SDK: a round ended, a natural break.
  sdk.gameOver(score);
  if (score > best) {
    best = score;
    if (features.includes('PROGRESS')) {
      // SDK: save the new best score. Resolves false when it could not be saved; the game goes on.
      void sdk.saveProgress({ best });
    }
  }
}

async function playAgain() {
  if (features.includes('ADS_INTERSTITIAL')) {
    setState('ad');
    // SDK: an ad at a natural break. It always resolves, also when no ad is shown.
    await sdk.requestAd('interstitial');
  }
  startRound();
}

function togglePause() {
  if (state === 'playing') {
    setState('paused');
    // SDK: the player paused the game itself.
    sdk.gamePaused();
  } else if (state === 'paused') {
    lastTime = performance.now();
    setState('playing');
    sdk.gameResumed();
  }
}

function act() {
  if (state === 'ready') {
    startRound();
  } else if (state === 'over') {
    void playAgain();
  }
}

function update(seconds) {
  if (keysDown.has('ArrowLeft')) {
    basketX -= BASKET.speed * seconds;
  }
  if (keysDown.has('ArrowRight')) {
    basketX += BASKET.speed * seconds;
  }
  basketX = Math.min(WIDTH - BASKET.width, Math.max(0, basketX));

  secondsToNextStar -= seconds;
  if (secondsToNextStar <= 0) {
    secondsToNextStar = SECONDS_BETWEEN_STARS;
    stars.push({ x: Math.random() * (WIDTH - 32), y: -32, speed: 120 + Math.random() * 80 });
  }

  const basketTop = HEIGHT - BASKET.height - 8;
  for (const star of stars) {
    star.y += star.speed * seconds;
  }
  const caught = stars.filter(
    (star) =>
      star.y + 32 >= basketTop &&
      star.y < basketTop + BASKET.height &&
      star.x + 32 > basketX &&
      star.x < basketX + BASKET.width,
  );
  const missed = stars.filter((star) => star.y > HEIGHT);
  score += caught.length;
  misses += missed.length;
  stars = stars.filter((star) => !caught.includes(star) && !missed.includes(star));
  if (misses >= MISSES_ALLOWED) {
    endRound();
  }
}

function drawText(text, y, size) {
  context.font = `bold ${String(size)}px sans-serif`;
  context.textAlign = 'center';
  context.fillStyle = '#ffffff';
  context.fillText(text, WIDTH / 2, y);
}

function draw() {
  context.fillStyle = '#0b1020';
  context.fillRect(0, 0, WIDTH, HEIGHT);
  for (const star of stars) {
    context.drawImage(images.star, star.x, star.y);
  }
  context.drawImage(images.basket, basketX, HEIGHT - BASKET.height - 8);

  context.font = '16px sans-serif';
  context.textAlign = 'left';
  context.fillStyle = '#ffffff';
  context.fillText(`Score ${String(score)}   Best ${String(best)}`, 12, 24);
  context.textAlign = 'right';
  context.fillText(
    `${'♥'.repeat(MISSES_ALLOWED - misses)}${isMuted ? '   sound off' : ''}`,
    WIDTH - 12,
    24,
  );

  if (state === 'ready') {
    drawText('Star Catcher', HEIGHT / 2 - 10, 32);
    drawText('Click or press Space to start', HEIGHT / 2 + 24, 16);
  } else if (state === 'over') {
    drawText(`Game over: ${String(score)}`, HEIGHT / 2 - 10, 32);
    drawText('Click or press Space to play again', HEIGHT / 2 + 24, 16);
  } else if (state === 'paused') {
    drawText('Paused: press P', HEIGHT / 2, 24);
  }
}

function frame(time) {
  const seconds = Math.min(0.1, (time - lastTime) / 1000);
  lastTime = time;
  if (state === 'playing' && !isHostPaused) {
    update(seconds);
  }
  draw();
  requestAnimationFrame(frame);
}

/** Where the pointer is on the canvas, which `object-fit: contain` may scale and centre. */
function canvasX(event) {
  const box = canvas.getBoundingClientRect();
  const scale = Math.min(box.width / WIDTH, box.height / HEIGHT);
  const left = box.left + (box.width - WIDTH * scale) / 2;
  return (event.clientX - left) / scale;
}

canvas.addEventListener('pointermove', (event) => {
  basketX = canvasX(event) - BASKET.width / 2;
});
canvas.addEventListener('pointerdown', act);
window.addEventListener('keydown', (event) => {
  keysDown.add(event.key);
  if (event.key === ' ' || event.key === 'Enter') {
    act();
  } else if (event.key === 'p' || event.key === 'P') {
    togglePause();
  }
});
window.addEventListener('keyup', (event) => {
  keysDown.delete(event.key);
});

load().catch((error) => {
  setState('error');
  // SDK: the game cannot go on; the player shows its error screen.
  sdk.fatalError(error.message);
});
