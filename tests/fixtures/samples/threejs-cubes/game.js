// Cube Steer: steer the yellow cube left and right (arrow keys, or touch either half of the screen) past
// the purple cubes. A small test game for Zappyo's fixtures, made with Three.js.
import * as THREE from './lib/three.module.js';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x120a24);
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 4, 8);
camera.lookAt(0, 0, -4);
scene.add(new THREE.AmbientLight(0xffffff, 0.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.2);
sun.position.set(3, 6, 4);
scene.add(sun);

const player = new THREE.Mesh(
  new THREE.BoxGeometry(1, 1, 1),
  new THREE.MeshStandardMaterial({ color: 0xffc83d }),
);
scene.add(player);

const obstacleShape = new THREE.BoxGeometry(1, 1, 1);
const obstacleColour = new THREE.MeshStandardMaterial({ color: 0x8b5cf6 });
const obstacles = Array.from({ length: 6 }, (_, index) => {
  const cube = new THREE.Mesh(obstacleShape, obstacleColour);
  cube.position.set((index % 3) * 2 - 2, 0, -6 - index * 4);
  scene.add(cube);
  return cube;
});

let steer = 0;
window.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowLeft') steer = -1;
  if (event.key === 'ArrowRight') steer = 1;
});
window.addEventListener('keyup', () => {
  steer = 0;
});
window.addEventListener('pointerdown', (event) => {
  steer = event.clientX < window.innerWidth / 2 ? -1 : 1;
});
window.addEventListener('pointerup', () => {
  steer = 0;
});
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// The frames drawn so far, on <body data-frames>: the tests read it to see the game running.
let frames = 0;
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const seconds = Math.min(clock.getDelta(), 0.1);
  player.position.x = THREE.MathUtils.clamp(player.position.x + steer * 6 * seconds, -3, 3);
  player.rotation.y += seconds;
  for (const cube of obstacles) {
    cube.position.z += 5 * seconds;
    cube.rotation.x += seconds;
    if (cube.position.z > 4) {
      cube.position.z = -20;
      cube.position.x = Math.round(Math.random() * 6 - 3);
    }
    if (cube.position.distanceTo(player.position) < 1) {
      cube.position.z = -20;
    }
  }
  renderer.render(scene, camera);
  frames += 1;
  document.body.dataset.frames = String(frames);
});
