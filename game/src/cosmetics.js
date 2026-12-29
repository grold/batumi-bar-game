import * as THREE from 'three';

function makeWoolTexture() {
  if (typeof document === 'undefined' || !document.createElement) {
    const data = new Uint8Array([56, 46, 39, 255]);
    const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#2d241e';
    ctx.fillRect(0, 0, 256, 128);

    // Deterministic curly Caucasus fleece tufts (rich dark umber + silver-brown tips)
    for (let i = 0; i < 420; i++) {
      const x = (i * 53 + (i % 7) * 11) % 256;
      const y = (i * 37 + (i % 5) * 9) % 128;
      const r = 3 + (i % 5);
      const tone = i % 9 === 0 ? '#6e5c4c' : i % 3 === 0 ? '#4d3e33' : '#1f1814';
      ctx.strokeStyle = tone;
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.arc(x, y, r, (i % 6) * 0.5, (i % 6) * 0.5 + Math.PI * 1.45);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1.4);
  tex.needsUpdate = true;
  return tex;
}

function findHeadMount(actor) {
  const root = actor?.root;
  if (!root) return null;

  let headBone = null;
  root.traverse((obj) => {
    if (headBone) return;
    const n = (obj.name || '').toLowerCase();
    if (n === 'head' || n === 'def-head' || n === 'mixamorighead') {
      headBone = obj;
    }
  });
  if (headBone) {
    return { parent: headBone, boneName: headBone.name, isFallback: false };
  }
  if (actor.parts?.headGroup) {
    return { parent: actor.parts.headGroup, boneName: 'headGroup', isFallback: true };
  }
  return { parent: root, boneName: 'root', isFallback: Boolean(actor.isFallback) };
}

function buildSunglasses(frontSign, isFallback) {
  const group = new THREE.Group();
  group.name = 'Cosmetic_BatumiSunglasses';

  // Rest geometry in player.glb Head bone local space:
  // Head origin is (0, 1.505, 0), eyes ~ +0.125 Y, face surface ~ +0.112 Z (+Z forward).
  const eyeY = isFallback ? 0.022 : 0.126;
  const lensZ = (isFallback ? 0.13 : 0.112) * frontSign;
  const earZ = (isFallback ? 0.0 : 0.008) * frontSign;
  const templeX = isFallback ? 0.088 : 0.09;
  const lensOffsetX = isFallback ? 0.038 : 0.036;

  const brassMat = new THREE.MeshStandardMaterial({
    color: '#d9ab4d',
    metalness: 0.88,
    roughness: 0.24,
  });
  const lensMat = new THREE.MeshStandardMaterial({
    color: '#0b1520',
    emissive: '#0c273b',
    emissiveIntensity: 0.35,
    metalness: 0.82,
    roughness: 0.1,
  });
  const nosePadMat = new THREE.MeshStandardMaterial({
    color: '#221c16',
    roughness: 0.5,
  });

  const lensGeo = new THREE.BoxGeometry(0.052, 0.033, 0.009);
  const rimGeo = new THREE.BoxGeometry(0.057, 0.038, 0.007);
  const browGeo = new THREE.BoxGeometry(0.134, 0.0055, 0.01);
  const bridgeGeo = new THREE.BoxGeometry(0.02, 0.006, 0.009);
  const templeLen = Math.hypot(templeX - 0.064, lensZ - earZ);
  const templeGeo = new THREE.BoxGeometry(0.0055, 0.007, templeLen);

  for (const side of [-1, 1]) {
    const rim = new THREE.Mesh(rimGeo, brassMat);
    rim.position.set(side * lensOffsetX, eyeY, lensZ);
    group.add(rim);

    const lens = new THREE.Mesh(lensGeo, lensMat);
    lens.position.set(side * lensOffsetX, eyeY, lensZ + 0.002 * frontSign);
    group.add(lens);

    const temple = new THREE.Mesh(templeGeo, brassMat);
    temple.position.set(
      side * ((0.064 + templeX) * 0.5),
      eyeY + 0.005,
      (lensZ + earZ) * 0.5
    );
    temple.rotation.y = side * Math.atan2(templeX - 0.064, Math.abs(lensZ - earZ)) * frontSign;
    group.add(temple);
  }

  const brow = new THREE.Mesh(browGeo, brassMat);
  brow.position.set(0, eyeY + 0.019, lensZ + 0.002 * frontSign);
  group.add(brow);

  const bridge = new THREE.Mesh(bridgeGeo, nosePadMat);
  bridge.position.set(0, eyeY + 0.003, lensZ + 0.003 * frontSign);
  group.add(bridge);

  group.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = false;
    }
  });

  return { group, mats: [brassMat, lensMat, nosePadMat], geos: [lensGeo, rimGeo, browGeo, bridgeGeo, templeGeo] };
}

function buildPapakha(frontSign, isFallback) {
  const group = new THREE.Group();
  group.name = 'Cosmetic_GeorgianPapakha';

  const baseY = isFallback ? 0.042 : 0.152;
  const woolTex = makeWoolTexture();
  const fleeceMat = new THREE.MeshStandardMaterial({
    map: woolTex,
    color: '#ffffff',
    roughness: 0.96,
    metalness: 0.02,
  });
  const fleeceDarkMat = new THREE.MeshStandardMaterial({
    map: woolTex,
    color: '#c7b8a8',
    roughness: 0.98,
    metalness: 0.01,
  });
  const bandMat = new THREE.MeshStandardMaterial({
    color: '#1b1410',
    roughness: 0.88,
  });
  const crownVelvetMat = new THREE.MeshStandardMaterial({
    color: '#6f1d28',
    roughness: 0.82,
  });

  const geos = [];
  const trackGeo = (g) => {
    geos.push(g);
    return g;
  };

  // Seated snugly over the hairline & upper hair crown so there is zero floating gap
  const hatPivot = new THREE.Group();
  hatPivot.position.set(0, baseY, -0.008 * frontSign);
  hatPivot.rotation.x = -0.11 * frontSign;
  group.add(hatPivot);

  // Inner dark felt sweatband hugging skull and covering hair sides cleanly
  const band = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.116, 0.114, 0.046, 24)), bandMat);
  band.position.y = 0.018;
  band.scale.set(1.0, 1.0, 1.13);
  hatPivot.add(band);

  // Sculpted plush Georgian papakha profile (slight natural flare & rounded lambskin lip)
  const profile = [
    new THREE.Vector2(0.104, 0.0),
    new THREE.Vector2(0.128, 0.012),
    new THREE.Vector2(0.136, 0.048),
    new THREE.Vector2(0.141, 0.098),
    new THREE.Vector2(0.147, 0.148),
    new THREE.Vector2(0.143, 0.178),
    new THREE.Vector2(0.126, 0.194),
    new THREE.Vector2(0.102, 0.188),
  ];
  const shell = new THREE.Mesh(trackGeo(new THREE.LatheGeometry(profile, 28)), fleeceMat);
  shell.scale.set(1.0, 1.0, 1.1);
  hatPivot.add(shell);

  // Crimson Georgian velvet crown cap tucked slightly inside the fleece rim
  const crown = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.114, 0.022, 22)), crownVelvetMat);
  crown.position.y = 0.184;
  crown.scale.set(1.0, 1.0, 1.08);
  hatPivot.add(crown);

  // Subtle closely-seated wool curl texture lobes blended right into the fleece shell
  const puffGeo = trackGeo(new THREE.SphereGeometry(0.023, 8, 7));
  const rimCount = 18;
  for (let i = 0; i < rimCount; i++) {
    const a = (i / rimCount) * Math.PI * 2;
    const puffLow = new THREE.Mesh(puffGeo, i % 2 === 0 ? fleeceMat : fleeceDarkMat);
    puffLow.position.set(
      Math.cos(a) * 0.128,
      0.032 + (i % 3) * 0.008,
      Math.sin(a) * 0.141
    );
    puffLow.scale.set(1.12, 0.88, 1.12);
    hatPivot.add(puffLow);

    const puffMid = new THREE.Mesh(puffGeo, i % 3 === 0 ? fleeceDarkMat : fleeceMat);
    puffMid.position.set(
      Math.cos(a + 0.18) * 0.135,
      0.102 + ((i + 1) % 3) * 0.014,
      Math.sin(a + 0.18) * 0.149
    );
    puffMid.scale.set(1.06, 0.9, 1.06);
    hatPivot.add(puffMid);

    const puffHigh = new THREE.Mesh(puffGeo, i % 2 === 0 ? fleeceDarkMat : fleeceMat);
    puffHigh.position.set(
      Math.cos(a + 0.09) * 0.138,
      0.168 + (i % 2) * 0.006,
      Math.sin(a + 0.09) * 0.151
    );
    puffHigh.scale.set(1.08, 0.86, 1.08);
    hatPivot.add(puffHigh);
  }

  group.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  return {
    group,
    mats: [fleeceMat, fleeceDarkMat, bandMat, crownVelvetMat],
    geos,
    texs: [woolTex],
  };
}

function buildGoldTrim(targetBox) {
  const trim = new THREE.Group();
  trim.name = 'Cosmetic_GoldenMugTrim';
  trim.userData.isGoldenTrim = true;

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  targetBox.getSize(size);
  targetBox.getCenter(center);

  const radius = Math.max(0.032, Math.min(size.x, size.z) * 0.52);
  const height = Math.max(0.09, size.y);

  const goldMat = new THREE.MeshStandardMaterial({
    color: '#f2c14e',
    emissive: '#4a2f00',
    emissiveIntensity: 0.35,
    metalness: 0.94,
    roughness: 0.16,
  });

  const rimGeo = new THREE.TorusGeometry(radius, Math.max(0.004, radius * 0.09), 10, 24);
  const rimTop = new THREE.Mesh(rimGeo, goldMat);
  rimTop.rotation.x = Math.PI / 2;
  rimTop.position.set(center.x, targetBox.max.y - height * 0.08, center.z);
  trim.add(rimTop);

  const footGeo = new THREE.TorusGeometry(radius * 0.86, Math.max(0.005, radius * 0.11), 10, 24);
  const foot = new THREE.Mesh(footGeo, goldMat);
  foot.rotation.x = Math.PI / 2;
  foot.position.set(center.x, targetBox.min.y + height * 0.06, center.z);
  trim.add(foot);

  const handleGeo = new THREE.TorusGeometry(height * 0.24, Math.max(0.0045, radius * 0.11), 8, 18, Math.PI * 1.15);
  const handle = new THREE.Mesh(handleGeo, goldMat);
  handle.position.set(center.x + radius * 0.94, center.y - height * 0.02, center.z);
  handle.rotation.z = -Math.PI * 0.58;
  trim.add(handle);

  trim.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = false;
    }
  });

  trim.userData.dispose = () => {
    rimGeo.dispose();
    footGeo.dispose();
    handleGeo.dispose();
    goldMat.dispose();
  };

  return trim;
}

export function createCosmeticsController(actor) {
  const mount = findHeadMount(actor);
  const frontSign = mount?.isFallback ? -1 : 1;

  const sunglasses = buildSunglasses(frontSign, Boolean(mount?.isFallback));
  const papakha = buildPapakha(frontSign, Boolean(mount?.isFallback));

  if (mount?.parent) {
    mount.parent.add(sunglasses.group);
    mount.parent.add(papakha.group);
  }

  sunglasses.group.visible = false;
  papakha.group.visible = false;

  const goldGlassMat = new THREE.MeshStandardMaterial({
    color: '#f7c954',
    emissive: '#472d00',
    emissiveIntensity: 0.35,
    metalness: 0.9,
    roughness: 0.16,
    transparent: true,
    opacity: 0.68,
  });

  const originalMaterials = new WeakMap();
  const equippedSet = new Set();

  function applyEquipped(equippedIds) {
    equippedSet.clear();
    if (Array.isArray(equippedIds)) {
      for (const id of equippedIds) equippedSet.add(id);
    }
    sunglasses.group.visible = equippedSet.has('sunglasses');
    papakha.group.visible = equippedSet.has('papakha');
  }

  function syncHeldDrink(drinkMesh, isFlight = false) {
    if (!drinkMesh || drinkMesh.userData?.skipGoldenMug) return;
    const goldEnabled = equippedSet.has('goldenMug');

    // Remove existing gold trim first when disabled or rebuilding
    const existingTrim = drinkMesh.children?.find((c) => c.userData?.isGoldenTrim) || null;
    if (!goldEnabled && existingTrim) {
      drinkMesh.remove(existingTrim);
      existingTrim.userData?.dispose?.();
    }

    drinkMesh.traverse((obj) => {
      if (!obj.isMesh || obj.userData?.isGoldenTrim) return;
      const parentTrim = obj.parent?.userData?.isGoldenTrim;
      if (parentTrim) return;
      const name = (obj.name || '').toLowerCase();
      const matName = (Array.isArray(obj.material) ? '' : obj.material?.name || '').toLowerCase();
      const isGlassOrCup =
        name.includes('glass') ||
        name.includes('mug') ||
        name.includes('cup') ||
        matName.includes('glass');
      if (!isGlassOrCup) return;

      if (goldEnabled) {
        if (!originalMaterials.has(obj)) {
          originalMaterials.set(obj, obj.material);
        }
        obj.material = goldGlassMat;
      } else if (originalMaterials.has(obj)) {
        obj.material = originalMaterials.get(obj);
        originalMaterials.delete(obj);
      }
    });

    if (goldEnabled && !isFlight && !existingTrim) {
      // Measure unrotated local bounding box relative to drinkMesh (handles nested nodes safely)
      const localBox = new THREE.Box3();
      const relMat = new THREE.Matrix4();
      const invRoot = new THREE.Matrix4();
      drinkMesh.updateMatrix();
      drinkMesh.updateMatrixWorld(true);
      invRoot.copy(drinkMesh.matrixWorld).invert();
      drinkMesh.traverse((obj) => {
        if (!obj.isMesh || obj.userData?.isGoldenTrim) return;
        obj.geometry?.computeBoundingBox?.();
        if (obj.geometry?.boundingBox) {
          const b = obj.geometry.boundingBox.clone();
          relMat.multiplyMatrices(invRoot, obj.matrixWorld);
          b.applyMatrix4(relMat);
          localBox.union(b);
        }
      });
      if (!localBox.isEmpty()) {
        const trim = buildGoldTrim(localBox);
        drinkMesh.add(trim);
      }
    }
  }

  function isEquipped(id) {
    return equippedSet.has(id);
  }

  function getStatus() {
    return {
      bone: mount?.boneName || null,
      equipped: Array.from(equippedSet),
      sunglassesVisible: sunglasses.group.visible,
      papakhaVisible: papakha.group.visible,
      goldenMugEnabled: equippedSet.has('goldenMug'),
    };
  }

  function dispose() {
    sunglasses.group.parent?.remove(sunglasses.group);
    papakha.group.parent?.remove(papakha.group);
    for (const part of [sunglasses, papakha]) {
      part.geos?.forEach((g) => g.dispose?.());
      part.mats?.forEach((m) => m.dispose?.());
      part.texs?.forEach((t) => t.dispose?.());
    }
    goldGlassMat.dispose();
  }

  return {
    applyEquipped,
    syncHeldDrink,
    isEquipped,
    getStatus,
    dispose,
  };
}
