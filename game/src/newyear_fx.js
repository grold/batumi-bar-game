import * as THREE from 'three';

const BURST_COUNT = 5;
const PARTICLES_PER_BURST = 72;
const BURST_LIFE_SEC = 1.85;
const COLORS = [0xffd27a, 0xff6b6b, 0x7dffb3, 0x8ec8ff, 0xfff4d2, 0xff9ad5];

const LAUNCH_SITES = [
  { x: -10.5, z: 44.0 },
  { x: -3.2, z: 49.5 },
  { x: 4.8, z: 46.2 },
  { x: 11.4, z: 51.0 },
  { x: 0.6, z: 41.5 },
];

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createNewYearFireworks(scene) {
  const group = new THREE.Group();
  group.name = 'NewYearFireworks';
  const bursts = [];
  const rng = mulberry32(20261231);

  for (let i = 0; i < BURST_COUNT; i++) {
    const positions = new Float32Array(PARTICLES_PER_BURST * 3);
    const velocities = new Float32Array(PARTICLES_PER_BURST * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: COLORS[i % COLORS.length],
      size: 0.92,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    group.add(points);
    bursts.push({
      points,
      positions,
      velocities,
      age: 99,
      delay: 0.35 + i * 0.72,
      origin: LAUNCH_SITES[i],
    });
  }

  if (scene) scene.add(group);

  function explode(burst, time) {
    const apexY = 13.2 + (Math.abs(burst.origin.x) % 3) * 0.7;
    for (let i = 0; i < PARTICLES_PER_BURST; i++) {
      const i3 = i * 3;
      burst.positions[i3] = burst.origin.x;
      burst.positions[i3 + 1] = apexY;
      burst.positions[i3 + 2] = burst.origin.z;
      const theta = rng() * Math.PI * 2;
      const phi = rng() * Math.PI;
      const speed = 3.4 + rng() * 4.6;
      burst.velocities[i3] = Math.sin(phi) * Math.cos(theta) * speed;
      burst.velocities[i3 + 1] = Math.cos(phi) * speed * 0.72 + 1.1;
      burst.velocities[i3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;
    }
    burst.age = 0;
    burst.points.material.color.setHex(COLORS[Math.floor(rng() * COLORS.length)]);
    burst.points.material.opacity = 1;
    burst.points.geometry.attributes.position.needsUpdate = true;
    burst.delay = 1.15 + rng() * 1.35 + (time % 0.2);
  }

  function update(dt, { active = false, time = 0 } = {}) {
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0.016;
    group.visible = Boolean(active) || bursts.some((b) => b.age < BURST_LIFE_SEC);
    if (!group.visible) return;

    for (const burst of bursts) {
      if (active) {
        burst.delay -= step;
        if (burst.delay <= 0 && burst.age >= BURST_LIFE_SEC) {
          explode(burst, time);
        }
      }
      if (burst.age >= BURST_LIFE_SEC) {
        burst.points.material.opacity = 0;
        continue;
      }
      burst.age += step;
      const fade = Math.max(0, 1 - burst.age / BURST_LIFE_SEC);
      burst.points.material.opacity = fade;
      for (let i = 0; i < PARTICLES_PER_BURST; i++) {
        const i3 = i * 3;
        burst.velocities[i3 + 1] -= 4.8 * step;
        burst.positions[i3] += burst.velocities[i3] * step;
        burst.positions[i3 + 1] += burst.velocities[i3 + 1] * step;
        burst.positions[i3 + 2] += burst.velocities[i3 + 2] * step;
      }
      burst.points.geometry.attributes.position.needsUpdate = true;
    }
  }

  function reset() {
    for (const burst of bursts) {
      burst.age = 99;
      burst.delay = 0.2;
      burst.points.material.opacity = 0;
    }
    group.visible = false;
  }

  reset();

  return { group, update, reset };
}
