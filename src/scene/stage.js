// The 2.5D stage: a fixed-angle orthographic ("isometric") camera over real 3D, with pan, zoom and 90-degree
// snap-rotate. Pure helpers are exported for tests; createStage() is the only part that touches the DOM.
import * as THREE from 'three';
import { createTweens } from './tween.js';
// (groundTarget below is used by the room view to centre the camera on things at a given height)

export const ELEVATION = 35; // degrees
export const YAWS = [45, 135, 225, 315];
const BASE_VIEW_HEIGHT = 10; // metres visible vertically at zoom 1
const ZOOM_MIN = 0.3;
const ZOOM_MAX = 4;
const rad = (d) => (d * Math.PI) / 180;
const norm = (yaw) => ((yaw % 360) + 360) % 360;

/** Next snapped yaw for a turn of one step (dir 1 or -1), wrapping around. Unwrapped input is normalised first. */
export function nextYaw(yaw, dir) {
  const y = norm(yaw);
  let nearest = 0;
  YAWS.forEach((v, i) => { if (Math.abs(v - y) < Math.abs(YAWS[nearest] - y)) nearest = i; });
  return YAWS[(nearest + dir + YAWS.length) % YAWS.length];
}

/** Camera position/target for a view. Yaw 0 looks from +z (the front of the room); yaw 45 from the front-right. */
export function cameraPose({ cx, cz, yaw }, dist = 60) {
  const el = rad(ELEVATION);
  const y = rad(yaw);
  return {
    target: { x: cx, y: 0, z: cz },
    position: {
      x: cx + dist * Math.cos(el) * Math.sin(y),
      y: dist * Math.sin(el),
      z: cz + dist * Math.cos(el) * Math.cos(y),
    },
  };
}

/** Camera target (cx, cz) that puts a world point, including its height, in the middle of the screen. */
export function groundTarget(point, yaw) {
  const s = point.y / Math.tan(rad(ELEVATION)); // an elevated point appears higher; look further along the ground
  return { cx: point.x - Math.sin(rad(yaw)) * s, cz: point.z - Math.cos(rad(yaw)) * s };
}

/** A tiled floor of w x d metres with its back-left corner at the origin and grid lines every `tile` metres. */
export function makeFloor(w, d, tile = 0.5) {
  const group = new THREE.Group();
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(w / 2, 0, d / 2),
    new THREE.MeshToonMaterial({ color: 0xf7f9fb }),
  );
  plane.receiveShadow = false;
  group.add(plane);
  const pts = [];
  for (let i = 0; i <= Math.round(w / tile); i++) pts.push(i * tile, 0.002, 0, i * tile, 0.002, d);
  for (let j = 0; j <= Math.round(d / tile); j++) pts.push(0, 0.002, j * tile, w, 0.002, j * tile);
  const grid = new THREE.BufferGeometry();
  grid.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  group.add(new THREE.LineSegments(grid, new THREE.LineBasicMaterial({ color: 0xd5dce3 })));
  return group;
}

export function createStage(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0xeef1f4);
  const scene = new THREE.Scene();
  const root = new THREE.Group();
  scene.add(root);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb8c2cc, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(6, 12, 8);
  scene.add(sun);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  const view = { cx: 0, cz: 0, zoom: 1, yaw: 45 };
  let reducedFlag = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', (e) => { reducedFlag = e.matches; });
  const tweens = createTweens({ reduced: () => reducedFlag });
  const frameFns = [];
  let dirty = true;
  let lastRender = 0;
  let last = performance.now();

  function applyView() {
    const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    const h = BASE_VIEW_HEIGHT / view.zoom / 2;
    camera.left = -h * aspect; camera.right = h * aspect; camera.top = h; camera.bottom = -h;
    camera.updateProjectionMatrix();
    const { position, target } = cameraPose(view);
    camera.position.set(position.x, position.y, position.z);
    camera.lookAt(target.x, target.y, target.z);
    dirty = true;
  }

  function resize() {
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    applyView();
  }
  new ResizeObserver(resize).observe(canvas);

  function glideTo(partial, ms = 600) {
    const from = { ...view };
    const to = { ...view, ...partial };
    return tweens.add({
      duration: ms, from: 0, to: 1,
      onUpdate: (t) => {
        for (const k of Object.keys(view)) view[k] = from[k] + (to[k] - from[k]) * t;
        applyView();
      },
    });
  }

  function snapRotate(dir) {
    const delta = ((nextYaw(view.yaw, dir) - view.yaw + 540) % 360) - 180; // shortest signed turn to the next snap
    return glideTo({ yaw: view.yaw + (dir > 0 ? Math.abs(delta) : -Math.abs(delta)) }, 450);
  }

  // pan (drag), zoom (wheel), rotate (Q/E)
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || stage.panFilter?.(e) === false) return; // the room view can claim a press (dragging equipment)
    drag = { x: e.clientX, y: e.clientY, moved: false };
    try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer already ended */ }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
    drag.x = e.clientX; drag.y = e.clientY;
    const perPixel = BASE_VIEW_HEIGHT / view.zoom / canvas.clientHeight;
    const y = rad(view.yaw);
    const right = { x: Math.cos(y), z: -Math.sin(y) };
    const forward = { x: -Math.sin(y), z: -Math.cos(y) };
    const k = perPixel / Math.sin(rad(ELEVATION)); // the ground is foreshortened vertically
    view.cx += -right.x * dx * perPixel + forward.x * dy * k;
    view.cz += -right.z * dx * perPixel + forward.z * dy * k;
    applyView();
  });
  const endDrag = () => { stage.justDragged = drag?.moved ?? false; drag = null; setTimeout(() => { stage.justDragged = false; }, 0); };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    view.zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, view.zoom * Math.exp(-e.deltaY * 0.001)));
    applyView();
  }, { passive: false });
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.key === 'q' || e.key === 'Q') snapRotate(-1);
    else if (e.key === 'e' || e.key === 'E') snapRotate(1);
  });

  const raycaster = new THREE.Raycaster();
  function pick(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), camera);
    return raycaster.intersectObjects(root.children, true)[0]?.object ?? null;
  }

  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  /** The floor point (x, z in metres) under a screen position, or null. */
  function groundPoint(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), camera);
    const p = raycaster.ray.intersectPlane(floorPlane, new THREE.Vector3());
    return p ? { x: p.x, z: p.z } : null;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden) { last = now; return; }
    const dt = Math.min(now - last, 100);
    last = now;
    let busy = tweens.active();
    tweens.update(dt);
    for (const fn of frameFns) if (fn(dt, now) === true) busy = true;
    if (busy || dirty || now - lastRender > 100) { // idle scenes redraw at about 10 fps
      renderer.render(scene, camera);
      lastRender = now;
      dirty = false;
      stage.frames++;
    }
  }

  const stage = {
    scene, root, tweens, camera, renderer, frames: 0, justDragged: false,
    view: () => ({ ...view }),
    aspect: () => canvas.clientWidth / Math.max(1, canvas.clientHeight),
    glideTo, snapRotate, pick, groundPoint, resize,
    panFilter: null,
    /** Register a per-frame callback; it may return true to say "something is animating". Returns an unsubscribe. */
    onFrame: (fn) => {
      frameFns.push(fn);
      return () => { const i = frameFns.indexOf(fn); if (i >= 0) frameFns.splice(i, 1); };
    },
    setReducedMotion: (b) => { reducedFlag = b; },
    reduced: () => reducedFlag,
    markDirty: () => { dirty = true; },
  };
  resize();
  requestAnimationFrame(frame);
  return stage;
}
