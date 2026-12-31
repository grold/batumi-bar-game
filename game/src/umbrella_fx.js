import * as THREE from 'three';
import {
  COAT_CHECK_COLLIDER,
  COAT_CHECK_INTERACTABLE,
  COAT_CHECK_WORLD,
  coatCheckLabel,
} from './umbrella.js';

function makeUmbrellaMesh() {
  const group = new THREE.Group();
  group.name = 'HeldUmbrella';
  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
    new THREE.MeshStandardMaterial({ color: 0x1f4f78, roughness: 0.55, metalness: 0.08, side: THREE.DoubleSide })
  );
  canopy.position.y = 0.18;
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.012, 0.92, 8),
    new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.7 })
  );
  pole.position.y = -0.28;
  const hook = new THREE.Mesh(
    new THREE.TorusGeometry(0.045, 0.01, 8, 12, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x2a2118, roughness: 0.65 })
  );
  hook.position.set(0.04, -0.74, 0);
  hook.rotation.z = Math.PI / 2;
  group.add(canopy, pole, hook);
  group.visible = false;
  return group;
}

export function buildCoatCheckUmbrella(scene, playerRoot = null) {
  const group = new THREE.Group();
  group.name = 'CoatCheckStand';
  group.position.set(COAT_CHECK_WORLD.x, 0, COAT_CHECK_WORLD.z);

  const stand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.18, 0.08, 12),
    new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.8 })
  );
  stand.position.y = 0.04;
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.03, 1.15, 8),
    new THREE.MeshStandardMaterial({ color: 0x5a4634, roughness: 0.72 })
  );
  pole.position.y = 0.62;
  const hook = new THREE.Mesh(
    new THREE.TorusGeometry(0.07, 0.012, 8, 14, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xc9a15a, metalness: 0.45, roughness: 0.4 })
  );
  hook.position.set(0.08, 1.12, 0);
  const spare = makeUmbrellaMesh();
  spare.visible = true;
  spare.scale.setScalar(0.72);
  spare.position.set(-0.08, 0.92, 0.02);
  spare.rotation.z = 0.18;
  group.add(stand, pole, hook, spare);
  if (scene) scene.add(group);

  const held = makeUmbrellaMesh();
  if (scene) scene.add(held);
  const handWorld = new THREE.Vector3();
  let handBone = null;

  function resolveHandBone() {
    if (handBone || !playerRoot) return handBone;
    playerRoot.traverse((obj) => {
      if (handBone || !obj?.isBone) return;
      const name = String(obj.name || '');
      if (name === 'Hand.L' || name === 'DEF-hand.L' || name === 'LeftHand' || name === 'hand_l') {
        handBone = obj;
      }
    });
    return handBone;
  }

  const interactable = { ...COAT_CHECK_INTERACTABLE };

  function update(_t, { holding = false, raining = false } = {}) {
    held.visible = Boolean(holding);
    spare.visible = !holding;
    interactable.label = coatCheckLabel({ raining, holding });
    if (!held.visible || !playerRoot) return;
    const hand = resolveHandBone();
    if (hand) {
      hand.getWorldPosition(handWorld);
      held.position.copy(handWorld);
      held.position.y += 0.08;
    } else {
      held.position.set(playerRoot.position.x - 0.28, playerRoot.position.y + 1.28, playerRoot.position.z);
    }
    held.rotation.set(0, playerRoot.rotation.y, 0);
  }

  return {
    group,
    held,
    colliders: [COAT_CHECK_COLLIDER],
    interactables: [interactable],
    update,
  };
}
