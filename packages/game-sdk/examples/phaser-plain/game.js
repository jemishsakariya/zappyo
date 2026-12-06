// Star Catcher, a Phaser game without the Zappyo Game SDK.
//
// Move the basket with the mouse, a finger or the arrow keys and catch the falling stars. Three missed
// stars end the round. P pauses. The player shows the game once the page has loaded; the same game with
// the SDK is in ../phaser-sdk.
'use strict';

const WIDTH = 480;
const HEIGHT = 320;
const MISSES_ALLOWED = 3;
const SECONDS_BETWEEN_STARS = 0.8;
const BASKET_SPEED = 360;

/** The game's state, also on the page as `data-game-state` so anyone can see it. */
function showState(state) {
  document.documentElement.dataset.gameState = state;
}

class StarCatcher extends Phaser.Scene {
  constructor() {
    super('star-catcher');
    this.gameState = 'loading';
    this.score = 0;
    this.best = 0;
    this.misses = 0;
    this.secondsToNextStar = 0;
  }

  preload() {
    showState('loading');
    this.load.svg('star', 'assets/star.svg');
    this.load.svg('basket', 'assets/basket.svg');
  }

  create() {
    this.stars = this.add.group();
    this.basket = this.add.image(WIDTH / 2, HEIGHT - 20, 'basket');
    this.scoreText = this.add.text(12, 10, '', { fontFamily: 'sans-serif', fontSize: '16px' });
    this.livesText = this.add
      .text(WIDTH - 12, 10, '', { fontFamily: 'sans-serif', fontSize: '16px' })
      .setOrigin(1, 0);
    this.message = this.add
      .text(WIDTH / 2, HEIGHT / 2, '', {
        fontFamily: 'sans-serif',
        fontSize: '22px',
        fontStyle: 'bold',
        align: 'center',
      })
      .setOrigin(0.5);
    this.keys = this.input.keyboard.createCursorKeys();

    this.input.on('pointermove', (pointer) => {
      this.basket.x = Phaser.Math.Clamp(pointer.x, 32, WIDTH - 32);
    });
    this.input.on('pointerdown', () => this.act());
    this.input.keyboard.on('keydown-SPACE', () => this.act());
    this.input.keyboard.on('keydown-ENTER', () => this.act());
    this.input.keyboard.on('keydown-P', () => this.togglePause());

    this.changeState('ready');
  }

  changeState(state) {
    this.gameState = state;
    showState(state);
    const messages = {
      ready: 'Star Catcher\nClick or press Space to start',
      over: `Game over: ${String(this.score)}\nClick or press Space to play again`,
      paused: 'Paused: press P',
    };
    this.message.setText(messages[state] ?? '');
    this.drawScore();
  }

  drawScore() {
    this.scoreText.setText(`Score ${String(this.score)}   Best ${String(this.best)}`);
    this.livesText.setText('♥'.repeat(MISSES_ALLOWED - this.misses));
  }

  act() {
    if (this.gameState === 'ready') {
      this.startRound();
    } else if (this.gameState === 'over') {
      this.startRound();
    }
  }

  startRound() {
    this.score = 0;
    this.misses = 0;
    this.secondsToNextStar = 0;
    this.stars.clear(true, true);
    this.changeState('playing');
  }

  endRound() {
    this.best = Math.max(this.best, this.score);
    this.changeState('over');
  }

  togglePause() {
    if (this.gameState === 'playing') {
      this.changeState('paused');
    } else if (this.gameState === 'paused') {
      this.changeState('playing');
    }
  }

  update(_time, delta) {
    if (this.gameState !== 'playing') {
      return;
    }
    const seconds = Math.min(0.1, delta / 1000);
    if (this.keys.left.isDown) {
      this.basket.x -= BASKET_SPEED * seconds;
    }
    if (this.keys.right.isDown) {
      this.basket.x += BASKET_SPEED * seconds;
    }
    this.basket.x = Phaser.Math.Clamp(this.basket.x, 32, WIDTH - 32);

    this.secondsToNextStar -= seconds;
    if (this.secondsToNextStar <= 0) {
      this.secondsToNextStar = SECONDS_BETWEEN_STARS;
      const star = this.add.image(Phaser.Math.Between(16, WIDTH - 16), -16, 'star');
      star.setData('speed', Phaser.Math.Between(120, 200));
      this.stars.add(star);
    }

    const basketBounds = this.basket.getBounds();
    for (const star of this.stars.getChildren().slice()) {
      star.y += star.getData('speed') * seconds;
      if (Phaser.Geom.Intersects.RectangleToRectangle(star.getBounds(), basketBounds)) {
        this.score += 1;
        star.destroy();
      } else if (star.y > HEIGHT + 16) {
        this.misses += 1;
        star.destroy();
      }
    }
    this.drawScore();
    if (this.misses >= MISSES_ALLOWED) {
      this.endRound();
    }
  }
}

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: WIDTH,
  height: HEIGHT,
  backgroundColor: '#0b1020',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  // A game frame may not take the focus on its own; the visitor's first click gives it.
  autoFocus: false,
  scene: [StarCatcher],
});
