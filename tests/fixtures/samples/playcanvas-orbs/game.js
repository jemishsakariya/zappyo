// Orb Catch: move the yellow paddle (arrow keys, or touch either half of the screen) to catch the falling
// orbs. A small test game for Zappyo's fixtures, made with the PlayCanvas engine (the global `pc`).
const canvas = document.getElementById('game');
const app = new pc.Application(canvas, {
  keyboard: new pc.Keyboard(window),
  touch: new pc.TouchDevice(canvas),
});
app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
app.setCanvasResolution(pc.RESOLUTION_AUTO);
window.addEventListener('resize', () => app.resizeCanvas());

const camera = new pc.Entity('camera');
camera.addComponent('camera', { clearColor: new pc.Color(0.07, 0.04, 0.14) });
camera.setPosition(0, 0, 12);
app.root.addChild(camera);

const light = new pc.Entity('light');
light.addComponent('light', { type: 'directional' });
light.setEulerAngles(45, 30, 0);
app.root.addChild(light);

function material(red, green, blue) {
  const result = new pc.StandardMaterial();
  result.diffuse = new pc.Color(red, green, blue);
  result.update();
  return result;
}

const paddle = new pc.Entity('paddle');
paddle.addComponent('render', { type: 'box', material: material(1, 0.78, 0.24) });
paddle.setLocalScale(2.5, 0.4, 1);
paddle.setPosition(0, -4, 0);
app.root.addChild(paddle);

const orbs = Array.from({ length: 4 }, (_, index) => {
  const orb = new pc.Entity(`orb-${String(index)}`);
  orb.addComponent('render', { type: 'sphere', material: material(0.55, 0.36, 0.96) });
  orb.setPosition(index * 2 - 3, 5 + index * 2.5, 0);
  app.root.addChild(orb);
  return orb;
});

let steer = 0;
canvas.addEventListener('pointerdown', (event) => {
  steer = event.clientX < window.innerWidth / 2 ? -1 : 1;
});
canvas.addEventListener('pointerup', () => {
  steer = 0;
});

// The frames drawn so far, on <body data-frames>: the tests read it to see the game running.
let frames = 0;
app.on('update', (seconds) => {
  frames += 1;
  document.body.dataset.frames = String(frames);
  const keys = app.keyboard;
  let direction = steer;
  if (keys.isPressed(pc.KEY_LEFT)) direction = -1;
  if (keys.isPressed(pc.KEY_RIGHT)) direction = 1;
  const position = paddle.getPosition();
  paddle.setPosition(pc.math.clamp(position.x + direction * 8 * seconds, -5, 5), position.y, 0);
  for (const orb of orbs) {
    const place = orb.getPosition();
    const fallen =
      place.y < -6 || (Math.abs(place.x - position.x) < 1.4 && Math.abs(place.y + 4) < 0.5);
    orb.setPosition(
      fallen ? Math.random() * 10 - 5 : place.x,
      fallen ? 6 : place.y - 3 * seconds,
      0,
    );
  }
});

app.start();
