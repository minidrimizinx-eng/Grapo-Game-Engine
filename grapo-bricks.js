(function (root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) {
    root.GrapoBricks = api;
    root.UserAvatarData = api.UserAvatarData;
  }
})(typeof window !== "undefined" ? window : globalThis, function (root) {
  "use strict";

  const STORAGE_KEY = "grapo:bricks-mode";
  const AVATAR_STORAGE_KEY = "grapo:bricks-user-avatar";
  const CHARACTER_PREVIEW_ROOT = "assets/grapobrick/character-previews";
  const BODY_PARTS = ["head", "torso", "leftArm", "rightArm", "leftLeg", "rightLeg"];
  const R6_HEAD_SCALE = [1.5, 1.5, 1.5];
  const R6_HEAD_Y = 4.82;
  const R6_FACE_SCALE = [1.15, 1.1, .025];
  const R6_FACE_Y = R6_HEAD_Y;
  const R6_FACE_Z = .766;
  const R6_DIMENSIONS = Object.freeze({
    headScale: Object.freeze([...R6_HEAD_SCALE]),
    headY: R6_HEAD_Y,
    faceScale: Object.freeze([...R6_FACE_SCALE]),
    faceY: R6_FACE_Y,
    faceZ: R6_FACE_Z,
    hatTopScale: Object.freeze([1.65, .3, 1.65]),
    hatTopPosition: Object.freeze([0, 5.78, 0]),
    hatBrimScale: Object.freeze([1.9, .12, 1.9]),
    hatBrimPosition: Object.freeze([0, 5.59, .26])
  });
  const TRANSFORM_AXES = ["x", "y", "z"];
  const DEFAULT_PART_TRANSFORM = Object.freeze({
    position: Object.freeze([0, 0, 0]),
    rotation: Object.freeze([0, 0, 0]),
    scale: Object.freeze([1, 1, 1])
  });
  const DEFAULT_BODY_TRANSFORMS = Object.freeze(Object.fromEntries(BODY_PARTS.map((part) => [part, DEFAULT_PART_TRANSFORM])));
  const DEFAULT_AVATAR_DATA = Object.freeze({
    version: 2,
    bodyColors: Object.freeze({
      head: "#f7df32",
      torso: "#2474b5",
      leftArm: "#f7df32",
      rightArm: "#f7df32",
      leftLeg: "#3a9a61",
      rightLeg: "#3a9a61"
    }),
    bodyTransforms: DEFAULT_BODY_TRANSFORMS,
    clothes: Object.freeze({ tShirt: null, shirt: null, lower: null }),
    accessories: Object.freeze([]),
    face: null,
    character: null
  });
  const modelCache = new Map();
  const avatarListeners = new Set();

  function validColor(value, fallback) {
    return /^#[0-9a-f]{6}$/i.test(String(value || "")) ? String(value).toLowerCase() : fallback;
  }

  function clampNumber(value, minimum, maximum, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(minimum, Math.min(maximum, number)) : fallback;
  }

  function normalizePartTransform(value = {}) {
    const vector = (key, fallback, minimum, maximum) => {
      const source = Array.isArray(value?.[key]) ? value[key] : fallback;
      return TRANSFORM_AXES.map((_, index) => clampNumber(source[index], minimum, maximum, fallback[index]));
    };
    return {
      position: vector("position", DEFAULT_PART_TRANSFORM.position, -3, 3),
      rotation: vector("rotation", DEFAULT_PART_TRANSFORM.rotation, -180, 180),
      scale: vector("scale", DEFAULT_PART_TRANSFORM.scale, .35, 2.5)
    };
  }

  function normalizeBodyTransforms(value = {}) {
    return Object.fromEntries(BODY_PARTS.map((part) => [part, normalizePartTransform(value?.[part])]));
  }

  function normalizeAvatarData(value = {}) {
    const colors = value.bodyColors && typeof value.bodyColors === "object" ? value.bodyColors : {};
    return {
      version: 2,
      bodyColors: Object.fromEntries(BODY_PARTS.map((part) => [part, validColor(colors[part], DEFAULT_AVATAR_DATA.bodyColors[part])])),
      bodyTransforms: normalizeBodyTransforms(value.bodyTransforms),
      clothes: {
        tShirt: value.clothes?.tShirt == null ? null : String(value.clothes.tShirt),
        shirt: value.clothes?.shirt == null ? null : String(value.clothes.shirt),
        lower: value.clothes?.lower == null
          ? (value.clothes?.pants == null ? null : String(value.clothes.pants))
          : String(value.clothes.lower)
      },
      accessories: Array.isArray(value.accessories) ? value.accessories.slice(0, 32) : [],
      face: value.face == null ? null : String(value.face),
      character: value.character == null ? null : String(value.character)
    };
  }

  function loadAvatarData() {
    try {
      const saved = root?.localStorage?.getItem(AVATAR_STORAGE_KEY);
      return normalizeAvatarData(saved ? JSON.parse(saved) : {});
    } catch {
      return normalizeAvatarData();
    }
  }

  let currentAvatarData = loadAvatarData();

  function cloneAvatarData() {
    return JSON.parse(JSON.stringify(currentAvatarData));
  }

  function notifyAvatarChange() {
    const snapshot = cloneAvatarData();
    try { root?.localStorage?.setItem(AVATAR_STORAGE_KEY, JSON.stringify(snapshot)); } catch { /* armazenamento opcional */ }
    avatarListeners.forEach((listener) => listener(snapshot));
    if (root?.document && typeof root.CustomEvent === "function") {
      root.document.dispatchEvent(new root.CustomEvent("grapoavatarchange", { detail: snapshot }));
    }
    return snapshot;
  }

  const UserAvatarData = {
    STORAGE_KEY: AVATAR_STORAGE_KEY,
    BODY_PARTS: [...BODY_PARTS],
    get() {
      return cloneAvatarData();
    },
    update(value) {
      const next = value && typeof value === "object" ? value : {};
      currentAvatarData = normalizeAvatarData({
        ...currentAvatarData,
        ...next,
        bodyColors: { ...currentAvatarData.bodyColors, ...(next.bodyColors || {}) },
        bodyTransforms: { ...currentAvatarData.bodyTransforms, ...(next.bodyTransforms || {}) },
        clothes: { ...currentAvatarData.clothes, ...(next.clothes || {}) },
        accessories: Object.prototype.hasOwnProperty.call(next, "accessories") ? next.accessories : currentAvatarData.accessories,
        face: Object.prototype.hasOwnProperty.call(next, "face") ? next.face : currentAvatarData.face,
        character: Object.prototype.hasOwnProperty.call(next, "character") ? next.character : currentAvatarData.character
      });
      return notifyAvatarChange();
    },
    setBodyColor(part, color) {
      if (!BODY_PARTS.includes(part)) return cloneAvatarData();
      currentAvatarData = normalizeAvatarData({
        ...currentAvatarData,
        bodyColors: { ...currentAvatarData.bodyColors, [part]: validColor(color, currentAvatarData.bodyColors[part]) }
      });
      return notifyAvatarChange();
    },
    setBodyColorAll(color) {
      const safe = validColor(color, currentAvatarData.bodyColors.torso);
      currentAvatarData = normalizeAvatarData({
        ...currentAvatarData,
        bodyColors: Object.fromEntries(BODY_PARTS.map((part) => [part, safe]))
      });
      return notifyAvatarChange();
    },
    setBodyTransform(part, kind, axis, value) {
      const axisIndex = TRANSFORM_AXES.indexOf(axis);
      if (!BODY_PARTS.includes(part) || !["position", "rotation", "scale"].includes(kind) || axisIndex < 0) return cloneAvatarData();
      const transform = normalizePartTransform(currentAvatarData.bodyTransforms?.[part]);
      const nextVector = [...transform[kind]];
      const limits = kind === "position" ? [-3, 3] : kind === "rotation" ? [-180, 180] : [.35, 2.5];
      nextVector[axisIndex] = clampNumber(value, limits[0], limits[1], nextVector[axisIndex]);
      currentAvatarData = normalizeAvatarData({
        ...currentAvatarData,
        bodyTransforms: {
          ...currentAvatarData.bodyTransforms,
          [part]: { ...transform, [kind]: nextVector }
        }
      });
      return notifyAvatarChange();
    },
    resetBodyTransform(part) {
      if (!BODY_PARTS.includes(part)) return cloneAvatarData();
      currentAvatarData = normalizeAvatarData({
        ...currentAvatarData,
        bodyTransforms: { ...currentAvatarData.bodyTransforms, [part]: DEFAULT_PART_TRANSFORM }
      });
      return notifyAvatarChange();
    },
    subscribe(listener) {
      if (typeof listener !== "function") return () => {};
      avatarListeners.add(listener);
      return () => avatarListeners.delete(listener);
    },
    reload() {
      currentAvatarData = loadAvatarData();
      return notifyAvatarChange();
    },
    applyToSprite(sprite) {
      if (!isAvatarSprite(sprite)) return sprite;
      const palette = root?.GrapoBricksCatalog?.appearancePalette?.(currentAvatarData) || normalizePalette({
        ...currentAvatarData.bodyColors,
        bodyTransforms: currentAvatarData.bodyTransforms
      });
      sprite.grapoBrickEquippedModels = (Array.isArray(palette.equippedModels) ? palette.equippedModels : []).slice(0, 8).map((item) => ({
        id: String(item?.id || "accessory"),
        category: item?.category === "Hats" ? "Hats" : "Accessories",
        modelSrc: String(item?.modelSrc || ""),
        modelFormat: item?.modelFormat === "gltf" ? "gltf" : "glb",
        placement: {
          attachment: ["Head", "Face", "Torso", "Back", "LeftHand", "RightHand", "Waist"].includes(item?.placement?.attachment) ? item.placement.attachment : "Head",
          position: [0, 1, 2].map((index) => Number(item?.placement?.position?.[index]) || 0),
          rotation: [0, 1, 2].map((index) => Number(item?.placement?.rotation?.[index]) || 0),
          scale: [0, 1, 2].map((index) => Math.max(.01, Number(item?.placement?.scale?.[index]) || 1)),
          autoFit: item?.placement?.autoFit !== false,
          shadows: item?.placement?.shadows !== false
        }
      })).filter((item) => /^data:(?:model\/|application\/)/i.test(item.modelSrc));
      const source = createR6ModelSource(palette);
      const preview = avatarPreview(sprite.name || "Meu Avatar GrapoBrick", palette);
      sprite.threeD = { ...(sprite.threeD || {}), modelSrc: source, modelId: "grapobrick-user-avatar", modelName: "grapobrick-user-avatar.gltf", modelFormat: "gltf" };
      const costume = sprite.costumes?.[Number(sprite.costumeIndex) || 0] || sprite.costumes?.[0];
      if (costume) {
        costume.src = preview;
        costume.modelSrc = source;
        costume.modelId = "grapobrick-user-avatar";
        costume.modelFormat = "gltf";
        costume.kind = "model3d";
        costume.embeddedAnimationNames = ["Idle", "Walk", "Jump", "Fall", "Land"];
        costume.disabledEmbeddedAnimations = [];
        if (!String(costume.activeAnimationId || "").startsWith("embedded:")) costume.activeAnimationId = "embedded:0";
        costume.animationPlaying = true;
        costume.animationLoop = true;
      }
      return sprite;
    }
  };

  function normalizePalette(value = {}) {
    const fallback = DEFAULT_AVATAR_DATA.bodyColors;
    const imageSource = (source) => {
      const candidate = String(source || "");
      if (/^data:image\/(png|jpeg|webp);base64,/i.test(candidate)) return candidate;
      if (/^(?:\.\/|\/)?assets\/grapobrick\/[a-z0-9_./-]+\.(png|jpe?g|webp)$/i.test(candidate)) {
        try { return root?.location?.href ? new URL(candidate, root.location.href).href : candidate; } catch { return candidate; }
      }
      return null;
    };
    const facePlacementSource = value.facePlacement && typeof value.facePlacement === "object" ? value.facePlacement : {};
    const placementVector = (key, fallback, minimum, maximum) => {
      const source = Array.isArray(facePlacementSource[key]) ? facePlacementSource[key] : fallback;
      return TRANSFORM_AXES.map((_, index) => clampNumber(source[index], minimum, maximum, fallback[index]));
    };
    return {
      head: validColor(value.head || value.skin, fallback.head),
      torso: validColor(value.torso, fallback.torso),
      leftArm: validColor(value.leftArm || value.skin, fallback.leftArm),
      rightArm: validColor(value.rightArm || value.skin, fallback.rightArm),
      leftLeg: validColor(value.leftLeg || value.legs, fallback.leftLeg),
      rightLeg: validColor(value.rightLeg || value.legs, fallback.rightLeg),
      detail: validColor(value.detail, "#6d28d9"),
      face: validColor(value.faceColor, "#171717"),
      faceTexture: imageSource(value.faceTexture) || "assets/grapobrick/faces/classic-smile.png",
      facePlacement: {
        position: placementVector("position", [0, 0, 0], -10, 10),
        rotation: placementVector("rotation", [0, 0, 0], -180, 180),
        scale: placementVector("scale", [1, 1, 1], .01, 20)
      },
      hasShirt: Boolean(value.hasShirt || value.shirtTexture),
      shirtColor: validColor(value.shirtColor, value.torso || fallback.torso),
      shirtSecondary: validColor(value.shirtSecondary, value.shirtColor || value.torso || fallback.torso),
      hasTShirt: Boolean(value.hasTShirt),
      hatColor: value.hatColor ? validColor(value.hatColor, "#c53030") : null,
      accessoryColor: value.accessoryColor ? validColor(value.accessoryColor, "#7c3aed") : null,
      shirtTexture: imageSource(value.shirtTexture),
      tShirtTexture: imageSource(value.tShirtTexture),
      hasLower: Boolean(value.hasLower || value.lowerTexture || value.lowerKind),
      lowerColor: validColor(value.lowerColor || value.shortsColor, value.leftLeg || value.legs || fallback.leftLeg),
      lowerSecondary: validColor(value.lowerSecondary, value.lowerColor || value.shortsColor || value.rightLeg || value.legs || fallback.rightLeg),
      lowerTexture: imageSource(value.lowerTexture),
      lowerKind: value.lowerKind === "Shorts" ? "Shorts" : value.lowerKind === "Pants" ? "Pants" : null,
      shortsColor: value.shortsColor ? validColor(value.shortsColor, "#315caa") : null,
      bodyTransforms: normalizeBodyTransforms(value.bodyTransforms)
    };
  }

  function bytesToBase64(bytes) {
    if (typeof Buffer !== "undefined") return Buffer.from(bytes).toString("base64");
    let binary = "";
    const chunk = 0x8000;
    for (let index = 0; index < bytes.length; index += chunk) {
      binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
    }
    return btoa(binary);
  }

  function textToBase64(text) {
    if (typeof Buffer !== "undefined") return Buffer.from(text, "utf8").toString("base64");
    return bytesToBase64(new TextEncoder().encode(text));
  }

  function createBinaryBuilder() {
    const chunks = [];
    let length = 0;
    const views = [];
    const append = (typedArray, target) => {
      const padding = (4 - (length % 4)) % 4;
      if (padding) {
        chunks.push(new Uint8Array(padding));
        length += padding;
      }
      const bytes = new Uint8Array(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
      const view = { buffer: 0, byteOffset: length, byteLength: bytes.byteLength };
      if (target) view.target = target;
      views.push(view);
      chunks.push(new Uint8Array(bytes));
      length += bytes.byteLength;
      return views.length - 1;
    };
    const finish = () => {
      const output = new Uint8Array(length);
      let offset = 0;
      chunks.forEach((chunk) => { output.set(chunk, offset); offset += chunk.length; });
      return output;
    };
    return { append, finish, views, get length() { return length; } };
  }

  function quaternionFromEulerDegrees(xDegrees = 0, yDegrees = 0, zDegrees = 0) {
    const x = xDegrees * Math.PI / 180 / 2;
    const y = yDegrees * Math.PI / 180 / 2;
    const z = zDegrees * Math.PI / 180 / 2;
    const sx = Math.sin(x), cx = Math.cos(x);
    const sy = Math.sin(y), cy = Math.cos(y);
    const sz = Math.sin(z), cz = Math.cos(z);
    return [
      sx * cy * cz + cx * sy * sz,
      cx * sy * cz - sx * cy * sz,
      cx * cy * sz + sx * sy * cz,
      cx * cy * cz - sx * sy * sz
    ];
  }

  function rotateVectorByQuaternion(vector, quaternion) {
    const [x, y, z] = vector;
    const [qx, qy, qz, qw] = quaternion;
    const ix = qw * x + qy * z - qz * y;
    const iy = qw * y + qz * x - qx * z;
    const iz = qw * z + qx * y - qy * x;
    const iw = -qx * x - qy * y - qz * z;
    return [
      ix * qw + iw * -qx + iy * -qz - iz * -qy,
      iy * qw + iw * -qy + iz * -qx - ix * -qz,
      iz * qw + iw * -qz + ix * -qy - iy * -qx
    ];
  }

  function multiplyQuaternions(left, right) {
    const [ax, ay, az, aw] = left;
    const [bx, by, bz, bw] = right;
    return [
      aw * bx + ax * bw + ay * bz - az * by,
      aw * by - ax * bz + ay * bw + az * bx,
      aw * bz + ax * by - ay * bx + az * bw,
      aw * bw - ax * bx - ay * by - az * bz
    ];
  }

  function flatten(values) {
    return values.reduce((output, item) => output.concat(item), []);
  }

  function createR6ModelSource(palette) {
    const resolvedPalette = normalizePalette(palette);
    const cacheKey = JSON.stringify(resolvedPalette);
    if (modelCache.has(cacheKey)) return modelCache.get(cacheKey);
    const transformed = (part, baseTranslation, baseScale, center = baseTranslation) => {
      const transform = resolvedPalette.bodyTransforms[part];
      const quaternion = quaternionFromEulerDegrees(...transform.rotation);
      const local = baseTranslation.map((value, index) => (value - center[index]) * transform.scale[index]);
      const rotated = rotateVectorByQuaternion(local, quaternion);
      return {
        translation: center.map((value, index) => value + transform.position[index] + rotated[index]),
        scale: baseScale.map((value, index) => value * transform.scale[index]),
        rotation: quaternion
      };
    };
    const binary = createBinaryBuilder();
    const accessors = [];
    const positions = new Float32Array([
      .5, .5, .5, .5, .5, -.5, .5, -.5, .5, .5, -.5, -.5,
      -.5, .5, -.5, -.5, .5, .5, -.5, -.5, -.5, -.5, -.5, .5,
      -.5, .5, -.5, .5, .5, -.5, -.5, .5, .5, .5, .5, .5,
      -.5, -.5, .5, .5, -.5, .5, -.5, -.5, -.5, .5, -.5, -.5,
      -.5, .5, .5, .5, .5, .5, -.5, -.5, .5, .5, -.5, .5,
      .5, .5, -.5, -.5, .5, -.5, .5, -.5, -.5, -.5, -.5, -.5
    ]);
    const indices = new Uint16Array([
      0, 2, 1, 2, 3, 1, 4, 6, 5, 6, 7, 5,
      8, 10, 9, 10, 11, 9, 12, 14, 13, 14, 15, 13,
      16, 18, 17, 18, 19, 17, 20, 22, 21, 22, 23, 21
    ]);
    const textureCoordinates = new Float32Array([
      0, 0, 1, 0, 0, 1, 1, 1,
      0, 0, 1, 0, 0, 1, 1, 1,
      0, 0, 1, 0, 0, 1, 1, 1,
      0, 0, 1, 0, 0, 1, 1, 1,
      0, 0, 1, 0, 0, 1, 1, 1,
      0, 0, 1, 0, 0, 1, 1, 1
    ]);
    const normals = new Float32Array([
      1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0,
      -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0,
      0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0,
      0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0,
      0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1,
      0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1
    ]);
    const positionView = binary.append(positions, 34962);
    const indexView = binary.append(indices, 34963);
    const textureView = binary.append(textureCoordinates, 34962);
    const normalView = binary.append(normals, 34962);
    accessors.push({ bufferView: positionView, componentType: 5126, count: 24, type: "VEC3", min: [-.5, -.5, -.5], max: [.5, .5, .5] });
    accessors.push({ bufferView: indexView, componentType: 5123, count: 36, type: "SCALAR", min: [0], max: [23] });
    accessors.push({ bufferView: textureView, componentType: 5126, count: 24, type: "VEC2", min: [0, 0], max: [1, 1] });
    accessors.push({ bufferView: normalView, componentType: 5126, count: 24, type: "VEC3", min: [-1, -1, -1], max: [1, 1, 1] });
    const cubeFaceAccessors = Array.from({ length: 6 }, (_, faceIndex) => accessors.push({
      bufferView: indexView,
      byteOffset: faceIndex * 6 * Uint16Array.BYTES_PER_ELEMENT,
      componentType: 5123,
	      count: 6,
	      type: "SCALAR",
	      min: [0],
	      max: [23]
	    }) - 1);
    const colors = [
      resolvedPalette.head,
      resolvedPalette.torso,
      resolvedPalette.leftArm,
      resolvedPalette.rightArm,
      resolvedPalette.leftLeg,
      resolvedPalette.rightLeg,
      resolvedPalette.detail,
      resolvedPalette.face
    ];
    const rgba = (hex) => {
      const value = String(hex).replace("#", "");
      return [parseInt(value.slice(0, 2), 16) / 255, parseInt(value.slice(2, 4), 16) / 255, parseInt(value.slice(4, 6), 16) / 255, 1];
    };
    const materials = colors.map((color, index) => ({
      name: ["Head", "Torso", "LeftArm", "RightArm", "LeftLeg", "RightLeg", "TShirtGraphic", "Face"][index],
      pbrMetallicRoughness: { baseColorFactor: rgba(color), metallicFactor: 0, roughnessFactor: .84 }
    }));
    const primitiveFor = (material) => ({ attributes: { POSITION: 0, TEXCOORD_0: 2, NORMAL: 3 }, indices: 1, material });
    const meshes = materials.map((_, material) => ({ primitives: [primitiveFor(material)] }));
    meshes[0].name = "ClassicCubeHead";
    const images = [];
    const textures = [];
    const textureIndexes = new Map();
    const textureIndex = (source) => {
      if (!source) return null;
      if (textureIndexes.has(source)) return textureIndexes.get(source);
      images.push({ uri: source });
      textures.push({ sampler: 0, source: images.length - 1 });
      const index = textures.length - 1;
      textureIndexes.set(source, index);
      return index;
    };
    const clothingRegions = {
      torsoFront: [256, 160, 256, 256],
      torsoBack: [640, 160, 256, 256],
      torsoUp: [256, 40, 256, 120],
      torsoRight: [128, 160, 128, 256],
      torsoLeft: [512, 160, 128, 256],
      torsoDown: [256, 416, 256, 120],
      art: [256, 160, 256, 256],
      rightArm: [64, 610, 192, 300],
      leftArm: [288, 610, 192, 300],
      leftLeg: [544, 610, 192, 350],
      rightLeg: [768, 610, 192, 350],
      full: [0, 0, 1024, 1024]
    };
    const applyTexture = (materialIndex, source, regionName) => {
      const index = textureIndex(source);
      if (index == null) return;
      const [x, y, width, height] = clothingRegions[regionName];
      materials[materialIndex].pbrMetallicRoughness.baseColorFactor = [1, 1, 1, 1];
      materials[materialIndex].pbrMetallicRoughness.metallicFactor = 0;
      materials[materialIndex].pbrMetallicRoughness.roughnessFactor = .8;
      materials[materialIndex].pbrMetallicRoughness.baseColorTexture = {
        index,
        extensions: { KHR_texture_transform: { offset: [x / 1024, y / 1024], scale: [width / 1024, height / 1024] } }
      };
    };
    applyTexture(6, resolvedPalette.tShirtTexture, "art");
    applyTexture(7, resolvedPalette.faceTexture, "full");
    materials[7].alphaMode = "BLEND";
    materials[7].doubleSided = true;
    const addColorMesh = (name, color) => {
      const material = materials.push({
        name,
        pbrMetallicRoughness: { baseColorFactor: rgba(color), metallicFactor: 0, roughnessFactor: .8 }
      }) - 1;
      meshes.push({ name, primitives: [primitiveFor(material)] });
      return meshes.length - 1;
    };
    const addClothingMesh = (name, color, source, regionName) => {
      const mesh = addColorMesh(name, color);
      applyTexture(meshes[mesh].primitives[0].material, source, regionName);
      return mesh;
    };
    const addShirtTorsoMesh = () => {
      // BoxGeometry/BoxBufferGeometry face order: +X, -X, +Y, -Y, +Z, -Z.
      // The playable R6 faces -Z, hence the semantic left/right and front/back swap.
      const faceRegions = ["torsoLeft", "torsoRight", "torsoUp", "torsoDown", "torsoBack", "torsoFront"];
      const torsoMaterials = faceRegions.map((regionName, faceIndex) => {
        const material = materials.push({
          name: `EquippedShirtTorsoFace${faceIndex}`,
          pbrMetallicRoughness: { baseColorFactor: rgba(resolvedPalette.shirtColor), metallicFactor: 0, roughnessFactor: .8 }
        }) - 1;
        applyTexture(material, resolvedPalette.shirtTexture, regionName);
        return material;
      });
      meshes.push({
        name: "EquippedShirtTorso",
        primitives: cubeFaceAccessors.map((indicesAccessor, faceIndex) => ({
          ...primitiveFor(torsoMaterials[faceIndex]),
          indices: indicesAccessor
        }))
      });
      return meshes.length - 1;
    };
    const nodes = [];
    const addNode = (node) => { nodes.push(node); return nodes.length - 1; };
    const headMesh = addNode({ name: "HeadMesh", mesh: 0, ...transformed("head", [0, 0, 0], R6_HEAD_SCALE, [0, 0, 0]) });
    const head = addNode({ name: "Head", translation: [0, R6_HEAD_Y, 0], children: [headMesh] });
    const torso = addNode({ name: "Torso", mesh: 1, ...transformed("torso", [0, 3, 0], [2, 2, 1]) });
    const leftArmMesh = addNode({ name: "LeftArmMesh", mesh: 2, ...transformed("leftArm", [0, -1, 0], [1, 2, 1], [0, -1, 0]) });
    const rightArmMesh = addNode({ name: "RightArmMesh", mesh: 3, ...transformed("rightArm", [0, -1, 0], [1, 2, 1], [0, -1, 0]) });
    const leftLegMesh = addNode({ name: "LeftLegMesh", mesh: 4, ...transformed("leftLeg", [0, -1, 0], [1, 2, 1], [0, -1, 0]) });
    const rightLegMesh = addNode({ name: "RightLegMesh", mesh: 5, ...transformed("rightLeg", [0, -1, 0], [1, 2, 1], [0, -1, 0]) });
    const leftArm = addNode({ name: "LeftArm", translation: [-1.5, 4, 0], children: [leftArmMesh] });
    const rightArm = addNode({ name: "RightArm", translation: [1.5, 4, 0], children: [rightArmMesh] });
    const leftLeg = addNode({ name: "LeftLeg", translation: [-.5, 2, 0], children: [leftLegMesh] });
    const rightLeg = addNode({ name: "RightLeg", translation: [.5, 2, 0], children: [rightLegMesh] });
    const facePlacement = resolvedPalette.facePlacement;
    const faceTransform = transformed(
      "head",
      [facePlacement.position[0], facePlacement.position[1], -R6_FACE_Z - facePlacement.position[2]],
      R6_FACE_SCALE.map((value, index) => value * facePlacement.scale[index]),
      [0, 0, 0]
    );
    faceTransform.rotation = multiplyQuaternions(faceTransform.rotation, quaternionFromEulerDegrees(...facePlacement.rotation));
    const face = addNode({ name: "FacePng", mesh: 7, ...faceTransform });
    nodes[head].children.push(face);
    const shirtGraphic = resolvedPalette.hasTShirt
      ? addNode({ name: "EquippedTShirt", mesh: 6, ...transformed("torso", [0, 3, -.516], [1.55, 1.05, .025], [0, 3, 0]) })
      : null;
    const equippedNodes = [];
    if (resolvedPalette.hasShirt) {
      const shirtTorsoMesh = addShirtTorsoMesh();
      const leftSleeveMesh = addClothingMesh("EquippedShirtLeftSleeve", resolvedPalette.shirtColor, resolvedPalette.shirtTexture, "rightArm");
      const rightSleeveMesh = addClothingMesh("EquippedShirtRightSleeve", resolvedPalette.shirtColor, resolvedPalette.shirtTexture, "leftArm");
      equippedNodes.push(addNode({ name: "EquippedShirtTorso", mesh: shirtTorsoMesh, ...transformed("torso", [0, 3, 0], [2.06, 2.06, 1.06]) }));
      const leftSleeve = addNode({ name: "EquippedShirtLeftSleeve", mesh: leftSleeveMesh, ...transformed("leftArm", [0, -.55, 0], [1.06, 1.1, 1.06], [0, -1, 0]) });
      const rightSleeve = addNode({ name: "EquippedShirtRightSleeve", mesh: rightSleeveMesh, ...transformed("rightArm", [0, -.55, 0], [1.06, 1.1, 1.06], [0, -1, 0]) });
      nodes[leftArm].children.push(leftSleeve);
      nodes[rightArm].children.push(rightSleeve);
    }
    if (resolvedPalette.hasLower && resolvedPalette.lowerKind) {
      const isShorts = resolvedPalette.lowerKind === "Shorts";
      const leftLowerMesh = addClothingMesh(`Equipped${resolvedPalette.lowerKind}Left`, resolvedPalette.lowerColor, resolvedPalette.lowerTexture, "rightLeg");
      const rightLowerMesh = addClothingMesh(`Equipped${resolvedPalette.lowerKind}Right`, resolvedPalette.lowerColor, resolvedPalette.lowerTexture, "leftLeg");
      const height = isShorts ? 1 : 2.06;
      const y = isShorts ? -.5 : -1;
      const leftLower = addNode({ name: `Equipped${resolvedPalette.lowerKind}Left`, mesh: leftLowerMesh, ...transformed("leftLeg", [0, y, 0], [1.06, height, 1.06], [0, -1, 0]) });
      const rightLower = addNode({ name: `Equipped${resolvedPalette.lowerKind}Right`, mesh: rightLowerMesh, ...transformed("rightLeg", [0, y, 0], [1.06, height, 1.06], [0, -1, 0]) });
      nodes[leftLeg].children.push(leftLower);
      nodes[rightLeg].children.push(rightLower);
    }
    if (resolvedPalette.hatColor) {
      const hatMesh = addColorMesh("EquippedHat", resolvedPalette.hatColor);
      const hatTop = addNode({ name: "EquippedHatTop", mesh: hatMesh, ...transformed("head", [0, R6_DIMENSIONS.hatTopPosition[1] - R6_HEAD_Y, 0], R6_DIMENSIONS.hatTopScale, [0, 0, 0]) });
      const hatBrim = addNode({ name: "EquippedHatBrim", mesh: hatMesh, ...transformed("head", [0, R6_DIMENSIONS.hatBrimPosition[1] - R6_HEAD_Y, -R6_DIMENSIONS.hatBrimPosition[2]], R6_DIMENSIONS.hatBrimScale, [0, 0, 0]) });
      nodes[head].children.push(hatTop, hatBrim);
    }
    if (resolvedPalette.accessoryColor) {
      const accessoryMesh = addColorMesh("EquippedAccessory", resolvedPalette.accessoryColor);
      equippedNodes.push(addNode({ name: "EquippedAccessory", mesh: accessoryMesh, ...transformed("torso", [0, 3, .72], [1.75, 1.4, .4], [0, 3, 0]) }));
    }
    const rootNode = addNode({ name: "GrapoBrickR6", children: [head, torso, leftArm, rightArm, leftLeg, rightLeg, ...(shirtGraphic == null ? [] : [shirtGraphic]), ...equippedNodes] });

    const animations = [];
    const addAnimation = (name, times, tracks) => {
      const timeArray = new Float32Array(times);
      const timeView = binary.append(timeArray);
      const timeAccessor = accessors.push({ bufferView: timeView, componentType: 5126, count: times.length, type: "SCALAR", min: [times[0]], max: [times[times.length - 1]] }) - 1;
      const samplers = [];
      const channels = [];
      tracks.forEach((track) => {
        const frames = track.frames || track.degrees.map((degrees) => [degrees, 0, 0]);
        const values = new Float32Array(flatten(frames.map((frame) => quaternionFromEulerDegrees(frame[0], frame[1], frame[2]))));
        const valueView = binary.append(values);
        const outputAccessor = accessors.push({ bufferView: valueView, componentType: 5126, count: frames.length, type: "VEC4" }) - 1;
        samplers.push({ input: timeAccessor, output: outputAccessor, interpolation: "LINEAR" });
        channels.push({ sampler: samplers.length - 1, target: { node: track.node, path: "rotation" } });
      });
      animations.push({ name, samplers, channels });
    };
    addAnimation("Idle", [0, .5, 1, 1.5, 2], [
      { node: leftArm, degrees: [-2, 1.5, 2, 1.5, -2] },
      { node: rightArm, degrees: [2, -1.5, -2, -1.5, 2] },
      { node: head, frames: [[0, -1, 0], [0, 0, 0], [0, 1, 0], [0, 0, 0], [0, -1, 0]] }
    ]);
    addAnimation("Walk", [0, .125, .25, .375, .5, .625, .75, .875, 1], [
      { node: leftArm, degrees: [42, 30, 0, -30, -42, -30, 0, 30, 42] },
      { node: rightArm, degrees: [-42, -30, 0, 30, 42, 30, 0, -30, -42] },
      { node: leftLeg, degrees: [-36, -25, 0, 25, 36, 25, 0, -25, -36] },
      { node: rightLeg, degrees: [36, 25, 0, -25, -36, -25, 0, 25, 36] },
      { node: head, frames: [[0, 1, 0], [0, .5, 0], [0, 0, 0], [0, -.5, 0], [0, -1, 0], [0, -.5, 0], [0, 0, 0], [0, .5, 0], [0, 1, 0]] }
    ]);
    addAnimation("Jump", [0, .1, .22, .34, .48], [
      { node: leftArm, degrees: [0, -45, -88, -118, -126] },
      { node: rightArm, degrees: [0, -45, -88, -118, -126] },
      { node: leftLeg, degrees: [0, 8, 20, 28, 26] },
      { node: rightLeg, degrees: [0, -6, -18, -24, -22] },
      { node: head, frames: [[0, 0, 0], [2, 0, 0], [5, 0, 0], [7, 0, 0], [8, 0, 0]] }
    ]);
    addAnimation("Fall", [0, .3, .6], [
      { node: leftArm, degrees: [-110, -118, -110] },
      { node: rightArm, degrees: [-110, -118, -110] },
      { node: leftLeg, degrees: [22, 27, 22] },
      { node: rightLeg, degrees: [-18, -24, -18] },
      { node: head, frames: [[7, 0, 0], [9, 0, 0], [7, 0, 0]] }
    ]);
    addAnimation("Land", [0, .08, .16, .26, .38], [
      { node: leftArm, degrees: [-100, -55, -12, 5, 0] },
      { node: rightArm, degrees: [-100, -55, -12, 5, 0] },
      { node: leftLeg, degrees: [20, 32, 36, 10, 0] },
      { node: rightLeg, degrees: [-16, 24, 32, 9, 0] },
      { node: head, frames: [[6, 0, 0], [10, 0, 0], [12, 0, 0], [3, 0, 0], [0, 0, 0]] }
    ]);

    const bytes = binary.finish();
    const gltf = {
      asset: { version: "2.0", generator: "GrapoBrick R6 Generator" },
      scene: 0,
      scenes: [{ name: "GrapoBrick Classic R6", nodes: [rootNode] }],
      nodes,
      meshes,
      materials,
      animations,
      accessors,
      bufferViews: binary.views,
      buffers: [{ byteLength: bytes.length, uri: `data:application/octet-stream;base64,${bytesToBase64(bytes)}` }]
    };
    if (textures.length) {
      gltf.images = images;
      gltf.textures = textures;
      gltf.samplers = [{ magFilter: 9729, minFilter: 9729, wrapS: 33071, wrapT: 33071 }];
      gltf.extensionsUsed = ["KHR_texture_transform"];
    }
    const source = `data:model/gltf+json;base64,${textToBase64(JSON.stringify(gltf))}`;
    modelCache.set(cacheKey, source);
    return source;
  }

  function avatarPreview(name, palette) {
    const colors = normalizePalette(palette);
    const label = String(name).replace(/[<>&]/g, "");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="420" viewBox="0 0 420 420"><defs><linearGradient id="b" x2="0" y2="1"><stop stop-color="#d8eefb"/><stop offset="1" stop-color="#8ab3cb"/></linearGradient></defs><rect width="420" height="420" fill="url(#b)"/><path d="M0 340h420v80H0z" fill="#82b85b"/><g stroke="#273746" stroke-width="5" stroke-linejoin="round"><rect x="160" y="126" width="100" height="108" fill="${colors.torso}"/><rect x="172" y="48" width="76" height="76" fill="${colors.head}"/><rect x="108" y="126" width="50" height="108" fill="${colors.leftArm}"/><rect x="262" y="126" width="50" height="108" fill="${colors.rightArm}"/><rect x="160" y="236" width="49" height="106" fill="${colors.leftLeg}"/><rect x="211" y="236" width="49" height="106" fill="${colors.rightLeg}"/></g><image href="${colors.faceTexture}" x="181" y="59" width="58" height="54" preserveAspectRatio="xMidYMid meet"/><text x="210" y="400" text-anchor="middle" font-family="Verdana" font-weight="bold" font-size="18" fill="#263746">${label}</text></svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  function characters() {
    return [
      { id: "classic", name: "GrapoBrick Classic R6", palette: { skin: "#f7df32", torso: "#2474b5", legs: "#3a9a61", detail: "#6d28d9" } },
      { id: "builder", name: "GrapoBrick Builder R6", palette: { skin: "#f7df32", torso: "#d34b35", legs: "#315caa", detail: "#f59e0b" } },
      { id: "explorer", name: "GrapoBrick Explorer R6", palette: { skin: "#e7b57e", torso: "#3f7f57", legs: "#594b3f", detail: "#7c3aed" } }
    ].map((character) => ({
      ...character,
      preview: `${CHARACTER_PREVIEW_ROOT}/${character.id}.png`,
      previewFallback: avatarPreview(character.name, character.palette),
      modelSrc: createR6ModelSource(character.palette),
      animations: ["Idle", "Walk", "Jump", "Fall", "Land"]
    }));
  }

  function isAvatarSprite(sprite) {
    if (!sprite || typeof sprite !== "object") return false;
    const costume = sprite.costumes?.[Number(sprite.costumeIndex) || 0] || sprite.costumes?.[0];
    const modelId = String(sprite.threeD?.modelId || costume?.modelId || "");
    const isBuildAsset = sprite.grapoBrickAsset === true
      || Boolean(sprite.grapoBrickAssetId)
      || modelId.startsWith("grapobrick-asset-");
    if (isBuildAsset) return false;
    if (sprite.grapoBrickAvatar === true) return true;
    return [
      "grapobrick-user-avatar",
      "grapobrick-classic",
      "grapobrick-builder",
      "grapobrick-explorer"
    ].includes(modelId);
  }

  function loadScript(source) {
    if (!root?.document) return Promise.reject(new Error("Documento indisponivel"));
    const existing = [...root.document.scripts].find((script) => script.src.endsWith(source));
    if (existing?.dataset.loaded === "true") return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = existing || root.document.createElement("script");
      const done = () => { script.dataset.loaded = "true"; resolve(); };
      script.addEventListener("load", done, { once: true });
      script.addEventListener("error", () => reject(new Error(`Falha ao carregar ${source}`)), { once: true });
      if (!existing) {
        script.src = source;
        script.defer = true;
        root.document.head.appendChild(script);
      } else if (root.THREE) done();
    });
  }

  function createPreviewAvatar(THREE, data) {
    const avatar = new THREE.Group();
    avatar.name = "GrapoBrickAvatar";
    const BoxGeometry = THREE.BoxBufferGeometry || THREE.BoxGeometry;
    const geometry = new BoxGeometry(1, 1, 1);
    const parts = {
      Head: { key: "head", size: R6_HEAD_SCALE, position: [0, R6_HEAD_Y, 0] },
      Torso: { key: "torso", size: [2, 2, 1], position: [0, 3, 0] },
      LeftArm: { key: "leftArm", size: [1, 2, 1], position: [-1.5, 3, 0] },
      RightArm: { key: "rightArm", size: [1, 2, 1], position: [1.5, 3, 0] },
      LeftLeg: { key: "leftLeg", size: [1, 2, 1], position: [-.5, 1, 0] },
      RightLeg: { key: "rightLeg", size: [1, 2, 1], position: [.5, 1, 0] }
    };
    Object.entries(parts).forEach(([name, definition]) => {
      const material = new THREE.MeshStandardMaterial({ color: data.bodyColors[definition.key], roughness: .82, metalness: 0 });
      const mesh = new THREE.Mesh(definition.geometry || geometry, material);
      mesh.name = name;
      mesh.scale.set(...definition.size);
      mesh.position.set(...definition.position);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.avatarColorKey = definition.key;
      mesh.userData.avatarPart = definition.key;
      mesh.userData.avatarBasePosition = [...definition.position];
      mesh.userData.avatarBaseScale = [...definition.size];
      avatar.add(mesh);
    });
    return avatar;
  }

  function applyPreviewBodyTransforms(avatar, data) {
    const transforms = normalizeBodyTransforms(data?.bodyTransforms);
    avatar.traverse((child) => {
      const part = child.userData?.avatarPart;
      const basePosition = child.userData?.avatarBasePosition;
      const baseScale = child.userData?.avatarBaseScale;
      if (!part || !basePosition || !baseScale) return;
      const transform = transforms[part];
      child.position.set(...basePosition.map((value, index) => value + transform.position[index]));
      child.scale.set(...baseScale.map((value, index) => value * transform.scale[index]));
      child.rotation.set(...transform.rotation.map((value) => value * Math.PI / 180));
    });
  }

  const avatarPreviewControllers = new Map();

  async function mountAvatarPreview(canvasOrId = "grapoBricksAvatarCanvas") {
    if (!root?.document) return null;
    const canvas = typeof canvasOrId === "string" ? root.document.getElementById(canvasOrId) : canvasOrId;
    if (!canvas) return null;
    if (avatarPreviewControllers.has(canvas)) {
      const controller = avatarPreviewControllers.get(canvas);
      controller.resize();
      return controller;
    }
    if (!root.THREE?.WebGLRenderer) await loadScript("assets/vendor/three-r124.min.js");
    const THREE = root.THREE;
    if (!THREE?.WebGLRenderer) throw new Error("Visualizacao 3D indisponivel");
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(root.devicePixelRatio || 1, 2));
    renderer.setClearColor(0xc4d9e8, 1);
    renderer.shadowMap.enabled = true;
    if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xc4d9e8, 20, 34);
    const camera = new THREE.PerspectiveCamera(35, 1, .1, 100);
    let distance = 10.5;
    camera.position.set(0, 2.8, distance);
    camera.lookAt(0, 2.65, 0);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x53764b, 1.35));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.15);
    keyLight.position.set(-6, 11, 9);
    keyLight.castShadow = true;
    scene.add(keyLight);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(28, 28),
      new THREE.MeshStandardMaterial({ color: 0x78aa55, roughness: .96 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -.02;
    floor.receiveShadow = true;
    scene.add(floor);
    const grid = new THREE.GridHelper(28, 28, 0x4d7437, 0x86b764);
    grid.position.y = 0;
    scene.add(grid);
    const avatar = createPreviewAvatar(THREE, currentAvatarData);
    avatar.rotation.y = -.2;
    scene.add(avatar);
    const render = () => renderer.render(scene, camera);
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width || 520));
      const height = Math.max(1, Math.round(rect.height || 520));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      render();
    };
    const updateColors = (data) => {
      avatar.traverse((child) => {
        const key = child.userData?.avatarColorKey;
        if (key && child.material?.color) child.material.color.set(data.bodyColors[key]);
      });
      applyPreviewBodyTransforms(avatar, data);
      root?.GrapoBricksCatalog?.applyPreviewAppearance?.(THREE, avatar, data, render);
      render();
    };
    let drag = null;
    canvas.addEventListener("pointerdown", (event) => {
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, moved: false };
      canvas.setPointerCapture?.(event.pointerId);
    });
    canvas.addEventListener("pointermove", (event) => {
      if (!drag || drag.id !== event.pointerId) return;
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 4) drag.moved = true;
      avatar.rotation.y += (event.clientX - drag.x) * .012;
      avatar.rotation.x = Math.max(-.28, Math.min(.28, avatar.rotation.x + (event.clientY - drag.y) * .006));
      drag.x = event.clientX;
      drag.y = event.clientY;
      render();
    });
    const selectPartAtPointer = (event) => {
      const rect = canvas.getBoundingClientRect();
      const pointer = new THREE.Vector2(
        ((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
        -((event.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1
      );
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObject(avatar, true).find((entry) => entry.object?.userData?.avatarPart);
      const part = hit?.object?.userData?.avatarPart;
      if (part && typeof root.CustomEvent === "function") root.document.dispatchEvent(new root.CustomEvent("grapoavatarpartselect", { detail: { part } }));
    };
    const endDrag = (event) => {
      if (drag?.id !== event.pointerId) return;
      const wasClick = !drag.moved;
      drag = null;
      if (wasClick) selectPartAtPointer(event);
    };
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);
    canvas.addEventListener("wheel", (event) => {
      event.preventDefault();
      distance = Math.max(7, Math.min(18, distance + Math.sign(event.deltaY) * .7));
      camera.position.z = distance;
      render();
    }, { passive: false });
    const unsubscribe = UserAvatarData.subscribe(updateColors);
    const resizeObserver = typeof root.ResizeObserver === "function" ? new root.ResizeObserver(resize) : null;
    resizeObserver?.observe(canvas);
    const selectPart = (part) => {
      avatar.traverse((child) => {
        if (!child.userData?.avatarPart || !child.material?.emissive) return;
        child.material.emissive.set(child.userData.avatarPart === part ? 0x19354a : 0x000000);
        child.material.emissiveIntensity = child.userData.avatarPart === part ? .18 : 0;
      });
      render();
    };
    const controller = { canvas, renderer, scene, camera, avatar, resize, updateColors, selectPart, unsubscribe, resizeObserver };
    avatarPreviewControllers.set(canvas, controller);
    updateColors(currentAvatarData);
    resize();
    const activePart = root.document.querySelector("#communityAvatarPanel [data-grapo-avatar-part].active")?.dataset.grapoAvatarPart;
    if (activePart) selectPart(activePart);
    return controller;
  }

  function initAvatarControls() {
    if (!root?.document) return;
    const panel = root.document.getElementById("communityAvatarPanel");
    if (!panel || panel.dataset.avatarReady === "true") return;
    panel.dataset.avatarReady = "true";
    let selectedPart = "head";
    const transformInputs = [...panel.querySelectorAll("[data-grapo-avatar-transform]")];
    const syncTransformInputs = (data) => {
      const transform = normalizePartTransform(data.bodyTransforms?.[selectedPart]);
      transformInputs.forEach((input) => {
        const [kind, axis] = String(input.dataset.grapoAvatarTransform || "").split(":");
        const axisIndex = TRANSFORM_AXES.indexOf(axis);
        if (!transform[kind] || axisIndex < 0) return;
        const next = String(Math.round(transform[kind][axisIndex] * 100) / 100);
        if (input.value !== next) input.value = next;
      });
    };
    const selectPart = (part, data = UserAvatarData.get()) => {
      if (!BODY_PARTS.includes(part)) return;
      selectedPart = part;
      panel.querySelectorAll("[data-grapo-avatar-part]").forEach((button) => button.classList.toggle("active", button.dataset.grapoAvatarPart === part));
      const activeButton = panel.querySelector(`[data-grapo-avatar-part="${part}"]`);
      const label = root.document.getElementById("grapoBricksSelectedPartLabel");
      if (label) label.textContent = activeButton?.textContent || part;
      syncTransformInputs(data);
      avatarPreviewControllers.get(root.document.getElementById("grapoBricksAvatarCanvas"))?.selectPart?.(part);
    };
    const syncInputs = (data) => {
      panel.querySelectorAll("[data-grapo-avatar-color]").forEach((input) => {
        const part = input.dataset.grapoAvatarColor;
        if (data.bodyColors[part] && input.value !== data.bodyColors[part]) input.value = data.bodyColors[part];
      });
      const swatch = root.document.getElementById("grapoBricksBodyColorSwatch");
      if (swatch) swatch.style.background = data.bodyColors.torso;
      const allInput = root.document.getElementById("grapoBricksBodyColorInput");
      if (allInput && allInput.value !== data.bodyColors.torso) allInput.value = data.bodyColors.torso;
      syncTransformInputs(data);
    };
    panel.querySelectorAll("[data-grapo-avatar-color]").forEach((input) => {
      input.addEventListener("input", () => UserAvatarData.setBodyColor(input.dataset.grapoAvatarColor, input.value));
    });
    const allInput = root.document.getElementById("grapoBricksBodyColorInput");
    root.document.getElementById("grapoBricksBodyColorBtn")?.addEventListener("click", () => allInput?.click());
    allInput?.addEventListener("input", () => UserAvatarData.setBodyColorAll(allInput.value));
    panel.querySelectorAll("[data-grapo-avatar-part]").forEach((button) => {
      button.addEventListener("click", () => selectPart(button.dataset.grapoAvatarPart));
    });
    transformInputs.forEach((input) => {
      input.addEventListener("input", () => {
        const [kind, axis] = String(input.dataset.grapoAvatarTransform || "").split(":");
        UserAvatarData.setBodyTransform(selectedPart, kind, axis, input.value);
      });
    });
    root.document.getElementById("grapoBricksResetPartBtn")?.addEventListener("click", () => UserAvatarData.resetBodyTransform(selectedPart));
    root.document.addEventListener("grapoavatarpartselect", (event) => selectPart(event.detail?.part));
    UserAvatarData.subscribe(syncInputs);
    syncInputs(currentAvatarData);
    selectPart(selectedPart, currentAvatarData);
  }

  function isEnabled() {
    return root?.document?.documentElement?.dataset.grapoBricks === "true";
  }

  function setEnabled(enabled, options = {}) {
    if (!root?.document) return false;
    const active = Boolean(enabled);
    root.document.documentElement.dataset.grapoBricks = active ? "true" : "false";
    const button = root.document.getElementById("grapoBricksModeBtn");
    if (button) {
      button.setAttribute("aria-pressed", String(active));
      button.textContent = active ? "Sair do GrapoBricks" : "GrapoBricks";
    }
    if (options.persist !== false) {
      try { root.localStorage.setItem(STORAGE_KEY, active ? "1" : "0"); } catch { /* armazenamento opcional */ }
    }
    root.document.dispatchEvent(new CustomEvent("grapobrickschange", { detail: { enabled: active } }));
    return active;
  }

  function init() {
    if (!root?.document) return;
    initAvatarControls();
    const button = root.document.getElementById("grapoBricksModeBtn");
    button?.addEventListener("click", () => setEnabled(!isEnabled()));
    ["grapoBricksMastheadCreateBtn", "grapoBricksCreateBtn"].forEach((id) => {
      root.document.getElementById(id)?.addEventListener("click", () => root.document.getElementById("communityEditorBtn")?.click());
    });
    root.document.getElementById("grapoBricksLoginBtn")?.addEventListener("click", () => root.document.getElementById("communityLoginTabBtn")?.click());
    root.document.getElementById("grapoBricksSignupBtn")?.addEventListener("click", () => root.document.getElementById("communityLoginTabBtn")?.click());
    let saved = false;
    try { saved = root.localStorage.getItem(STORAGE_KEY) === "1"; } catch { /* armazenamento opcional */ }
    try {
      const requested = new URLSearchParams(root.location.search).get("grapobricks");
      if (requested === "1") saved = true;
      if (requested === "0") saved = false;
    } catch { /* URL opcional em ambientes de teste */ }
    setEnabled(saved, { persist: false });
  }

  if (root?.document) {
    if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", init, { once: true });
    else init();
  }

  return {
    STORAGE_KEY,
    AVATAR_STORAGE_KEY,
    R6_DIMENSIONS,
    UserAvatarData,
    characters,
    isAvatarSprite,
    createR6ModelSource,
    avatarPreview,
    mountAvatarPreview,
    isEnabled,
    setEnabled,
    init
  };
});
