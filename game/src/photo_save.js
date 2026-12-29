import * as THREE from 'three';

export const PHOTO_WALL_CAP = 4;
export const PHOTO_FILE_PREFIX = 'pinta-bar-batumi';

const THUMB_W = 600;
const THUMB_H = 400;
const PRINT_W = 0.51;
const PRINT_H = 0.34;
const FRAME_W = 0.57;
const FRAME_H = 0.4;
const FRAME_DEPTH = 0.03;

// Brick face of Wall_West_Upper is x = -7.0. The Hero Booth #2 poster fills z 1.46..2.14 above the
// rail (top y = 1.42), so prints hang two on each side of it, inside the booth (z 0.71..2.89).
export const PHOTO_WALL_X = -7.0;
export const PHOTO_WALL_SLOTS = [
  { y: 1.68, z: 1.1 },
  { y: 1.68, z: 2.5 },
  { y: 2.13, z: 1.1 },
  { y: 2.13, z: 2.5 },
];

export function photoFileName(date = new Date(), shot = 1) {
  const pad = (n) => String(n).padStart(2, '0');
  const night = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return `${PHOTO_FILE_PREFIX}-${night}-${pad(shot)}.png`;
}

/** True when RGBA pixels hold no picture: fully transparent, or one flat colour. */
export function isBlankPixels(rgba, tolerance = 2) {
  if (!rgba || rgba.length < 4) return true;
  const min = [255, 255, 255];
  const max = [0, 0, 0];
  let opaque = false;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] > 0) opaque = true;
    for (let c = 0; c < 3; c++) {
      min[c] = Math.min(min[c], rgba[i + c]);
      max[c] = Math.max(max[c], rgba[i + c]);
    }
  }
  return !opaque || max.every((v, c) => v - min[c] <= tolerance);
}

function makeCanvas(width, height, options) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', options);
  if (!ctx) throw new Error('2D canvas unavailable');
  return { canvas, ctx };
}

function makeThumbnail(source) {
  const { canvas, ctx } = makeCanvas(THUMB_W, THUMB_H);
  const scale = Math.max(THUMB_W / source.width, THUMB_H / source.height);
  const w = source.width * scale;
  const h = source.height * scale;
  ctx.drawImage(source, (THUMB_W - w) / 2, (THUMB_H - h) / 2, w, h);
  return canvas;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Copies the live 3D view into a 2D canvas. HUD and menus are DOM, so they are never in it. */
export function createFrameGrabber({ renderer, scene, camera }) {
  return function grabFrame() {
    if (renderer.getContext().isContextLost()) throw new Error('WebGL context lost');
    // The drawing buffer is only readable in the task that rendered it, so draw and copy together.
    // This keeps preserveDrawingBuffer off and costs nothing until a photo is taken.
    renderer.render(scene, camera);
    const source = renderer.domElement;
    const { canvas, ctx } = makeCanvas(source.width, source.height);
    ctx.drawImage(source, 0, 0);

    const probe = makeCanvas(32, 18, { willReadFrequently: true });
    probe.ctx.drawImage(canvas, 0, 0, 32, 18);
    if (isBlankPixels(probe.ctx.getImageData(0, 0, 32, 18).data)) throw new Error('Captured frame is blank');
    return canvas;
  };
}

/** Framed prints on the Hero Booth #2 wall. Lives in memory only and holds at most `cap` textures. */
export function createPhotoWall(scene, { cap = PHOTO_WALL_CAP } = {}) {
  const limit = Math.min(cap, PHOTO_WALL_SLOTS.length);
  const group = new THREE.Group();
  group.name = 'BoothPhotoWall';

  const frameGeo = new THREE.BoxGeometry(FRAME_W, FRAME_H, FRAME_DEPTH);
  const printGeo = new THREE.PlaneGeometry(PRINT_W, PRINT_H);
  const frameMat = new THREE.MeshStandardMaterial({ color: '#8a6230', roughness: 0.42, metalness: 0.45 });

  const slots = PHOTO_WALL_SLOTS.slice(0, limit).map(({ y, z }, i) => {
    const holder = new THREE.Group();
    holder.name = `BoothPhoto_${i}`;
    holder.position.set(PHOTO_WALL_X + FRAME_DEPTH / 2, y, z);
    holder.rotation.y = Math.PI / 2;
    holder.visible = false;
    // The capture is already tone mapped, so show it unlit and untouched, slightly dimmed as a print.
    const printMat = new THREE.MeshBasicMaterial({ color: '#d8d0c4', toneMapped: false });
    const print = new THREE.Mesh(printGeo, printMat);
    print.position.z = FRAME_DEPTH / 2 + 0.003;
    holder.add(new THREE.Mesh(frameGeo, frameMat), print);
    group.add(holder);
    return { holder, printMat };
  });
  scene?.add?.(group);

  let total = 0;

  function setPrint(slot, texture) {
    slot.printMat.map?.dispose();
    slot.printMat.map = texture;
    slot.printMat.needsUpdate = true;
    slot.holder.visible = Boolean(texture);
  }

  function clear() {
    for (const slot of slots) setPrint(slot, null);
    total = 0;
  }

  return {
    group,
    /** Slots fill in order, then wrap, so a full wall always replaces its oldest print. */
    pin(canvas) {
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      setPrint(slots[total % limit], texture);
      total += 1;
      return Math.min(total, limit);
    },
    clear,
    getState: () => ({ count: Math.min(total, limit), cap: limit, pinned: total }),
    dispose() {
      clear();
      scene?.remove?.(group);
      frameGeo.dispose();
      printGeo.dispose();
      frameMat.dispose();
      for (const slot of slots) slot.printMat.dispose();
    },
  };
}

/**
 * Save and pin actions for Photo Mode. After a save, the same shot can be pinned until Photo Mode
 * closes; `visit` drops the offer when an encode finishes after the player already left.
 */
export function createPhotoBooth({ grabFrame, wall, hud, sound = null, download = downloadBlob, thumbnail = makeThumbnail }) {
  let active = false;
  let visit = 0;
  let saving = false;
  let shots = 0;
  let pinShot = null;

  function setPinShot(canvas) {
    pinShot = canvas;
    hud.setPhotoPinOffer(Boolean(canvas));
  }

  function notify(text, kind) {
    if (active) hud.showPhotoToast(text, kind);
    else hud.pushToast(text, kind, 2.6);
  }

  function fail(err) {
    console.warn('[PINTA BAR] Photo capture failed:', err);
    notify("COULDN'T SAVE PHOTO • TRY AGAIN", 'danger');
  }

  return {
    setActive(next) {
      if (active === Boolean(next)) return;
      active = Boolean(next);
      visit += 1;
      setPinShot(null);
    },

    save() {
      if (!active || saving) return false;
      const startedVisit = visit;
      setPinShot(null);
      try {
        const frame = grabFrame();
        saving = true;
        frame.toBlob((blob) => {
          saving = false;
          try {
            if (!blob?.size) throw new Error('PNG encoding returned no data');
            download(blob, photoFileName(new Date(), shots + 1));
            shots += 1;
            if (visit === startedVisit) setPinShot(thumbnail(frame));
            sound?.playUiTick?.();
            notify('PHOTO SAVED', 'success');
          } catch (err) {
            fail(err);
          }
        }, 'image/png');
        return true;
      } catch (err) {
        saving = false;
        fail(err);
        return false;
      }
    },

    pin() {
      if (!active || !pinShot) return false;
      const count = wall.pin(pinShot);
      setPinShot(null);
      sound?.playUiTick?.();
      notify(`PINNED TO BOOTH #2 • ${count}/${wall.getState().cap}`, 'success');
      return true;
    },

    clearWall: () => wall.clear(),
    getState: () => ({ saving, shots, canPin: Boolean(pinShot), wall: wall.getState() }),
  };
}
