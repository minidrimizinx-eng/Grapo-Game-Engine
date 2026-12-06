(() => {
  "use strict";

  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;
  const ROBLOX_BASEPLATE_COLOR = "#a3a3a3";
  const ROBLOX_BASEPLATE_GRID_MAJOR = 0xb5b5b5;
  const ROBLOX_BASEPLATE_GRID_MINOR = 0xd0d0d0;
  const ROBLOX_BASEPLATE_TEXTURE_SRC = "Baseplate.webp";
  const DEFAULT_SKY_COLOR = "#bde9ff";

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, Number(value) || 0));
  }

  function color(value, fallback = "#4c97ff") {
    return /^#[0-9a-f]{6}$/i.test(String(value || "")) ? value : fallback;
  }

  function sourceStamp(value) {
    const source = String(value || "");
    if (source.length <= 96) return source;
    return `${source.length}:${source.slice(0, 48)}:${source.slice(-48)}`;
  }

  function shade(hex, amount) {
    const safe = color(hex).slice(1);
    const parts = [0, 2, 4].map((i) => parseInt(safe.slice(i, i + 2), 16));
    const next = parts.map((part) => clamp(Math.round(part + amount), 0, 255));
    return `#${next.map((part) => part.toString(16).padStart(2, "0")).join("")}`;
  }

  function vec(x = 0, y = 0, z = 0) {
    return { x: Number(x) || 0, y: Number(y) || 0, z: Number(z) || 0 };
  }

  function sub(a, b) {
    return vec(a.x - b.x, a.y - b.y, a.z - b.z);
  }

  function dot(a, b) {
    return a.x * b.x + a.y * b.y + a.z * b.z;
  }

  function cross(a, b) {
    return vec(
      a.y * b.z - a.z * b.y,
      a.z * b.x - a.x * b.z,
      a.x * b.y - a.y * b.x
    );
  }

  function norm(a) {
    const length = Math.hypot(a.x, a.y, a.z) || 1;
    return vec(a.x / length, a.y / length, a.z / length);
  }

  function distanceToSegment2D(point, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSq = dx * dx + dy * dy;
    if (lengthSq <= 0.000001) return Math.hypot(point.x - a.x, point.y - a.y);
    const t = clamp(((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSq, 0, 1);
    return Math.hypot(point.x - (a.x + dx * t), point.y - (a.y + dy * t));
  }

  function screenAngleDegrees(point, center) {
    return Math.atan2(point.y - center.y, point.x - center.x) / DEG;
  }

  function angleDeltaDegrees(current, start) {
    let delta = (Number(current) || 0) - (Number(start) || 0);
    while (delta > 180) delta -= 360;
    while (delta < -180) delta += 360;
    return delta;
  }

  function isTransformMode(mode) {
    return mode === "translate" || mode === "rotate" || mode === "scale";
  }

  function rotateY(x, z, degrees) {
    const angle = ((Number(degrees) || 90) - 90) * DEG;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return { x: x * cos - z * sin, z: x * sin + z * cos };
  }

  function visualRotation(sprite, axis) {
    const base = Number(sprite?.[`_visualRotation${axis}`]);
    const runtime = Number(sprite?.[`_runtimeVisualRotation${axis}`]);
    return (Number.isFinite(base) ? base : 0) + (Number.isFinite(runtime) ? runtime : 0);
  }

  function eventPoint(canvas, event) {
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / (rect.width || 1)) * canvas.width;
    const y = ((event.clientY - rect.top) / (rect.height || 1)) * canvas.height;
    return { x, y };
  }

  function bytesFromDataUrl(source) {
    const match = String(source || "").match(/^data:[^,]*;base64,([\s\S]+)$/i);
    if (!match) return null;
    try {
      const binary = atob(match[1]);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
      return bytes;
    } catch {
      return null;
    }
  }

  function dataUrlFromBytes(bytes, mime = "application/octet-stream") {
    if (!bytes?.length) return "";
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
      binary += String.fromCharCode(...bytes.slice(offset, offset + 0x8000));
    }
    return `data:${mime || "application/octet-stream"};base64,${btoa(binary)}`;
  }

  function hexFromFactor(factor, fallback = "#dbeafe") {
    const values = Array.isArray(factor) ? factor : [1, 1, 1, 1];
    const rgb = [0, 1, 2].map((index) => clamp(Math.round((Number(values[index]) || 0) * 255), 0, 255));
    if (rgb.every((value) => value === 0) && !Array.isArray(factor)) return fallback;
    return `#${rgb.map((part) => part.toString(16).padStart(2, "0")).join("")}`;
  }

  function parseModelSource(source) {
    const bytes = bytesFromDataUrl(source);
    if (!bytes) return null;
    let json = null;
    let binary = null;
    try {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      if (bytes.byteLength >= 20 && view.getUint32(0, true) === 0x46546c67) {
        let offset = 12;
        while (offset + 8 <= bytes.byteLength) {
          const length = view.getUint32(offset, true);
          const type = view.getUint32(offset + 4, true);
          const chunk = bytes.slice(offset + 8, offset + 8 + length);
          if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(chunk));
          if (type === 0x004e4942) binary = chunk;
          offset += 8 + length;
        }
      } else {
        json = JSON.parse(new TextDecoder().decode(bytes));
      }
    } catch {
      return null;
    }
    if (!json?.accessors || !json?.bufferViews) return null;
    const buffers = (json.buffers || []).map((entry, index) => {
      if (index === 0 && binary) return binary;
      return bytesFromDataUrl(entry?.uri);
    });
    const typeComponents = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
    const componentBytes = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
    const bufferViewBytes = (bufferViewIndex) => {
      const bufferView = json.bufferViews?.[bufferViewIndex];
      const buffer = buffers[bufferView?.buffer];
      if (!bufferView || !buffer) return null;
      const start = bufferView.byteOffset || 0;
      const end = start + (bufferView.byteLength || 0);
      return buffer.slice(start, end);
    };
    const readComponent = (view, offset, type) => {
      if (type === 5126) return view.getFloat32(offset, true);
      if (type === 5125) return view.getUint32(offset, true);
      if (type === 5123) return view.getUint16(offset, true);
      if (type === 5122) return view.getInt16(offset, true);
      if (type === 5121) return view.getUint8(offset);
      if (type === 5120) return view.getInt8(offset);
      return 0;
    };
    const accessorValues = (accessorIndex) => {
      const accessor = json.accessors[accessorIndex];
      const bufferView = json.bufferViews[accessor?.bufferView];
      const buffer = buffers[bufferView?.buffer];
      const components = typeComponents[accessor?.type] || 1;
      const bytesPerComponent = componentBytes[accessor?.componentType];
      if (!accessor || !bufferView || !buffer || !bytesPerComponent) return null;
      const stride = bufferView.byteStride || components * bytesPerComponent;
      const base = (bufferView.byteOffset || 0) + (accessor.byteOffset || 0);
      const sourceView = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
      const values = [];
      for (let item = 0; item < accessor.count; item += 1) {
        const offset = base + item * stride;
        if (offset + components * bytesPerComponent > sourceView.byteLength) return null;
        for (let component = 0; component < components; component += 1) {
          let value = readComponent(sourceView, offset + component * bytesPerComponent, accessor.componentType);
          if (accessor.normalized && accessor.componentType !== 5126) {
            const divisors = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535, 5125: 4294967295 };
            value /= divisors[accessor.componentType] || 1;
            if (accessor.componentType === 5120 || accessor.componentType === 5122) value = Math.max(-1, value);
          }
          values.push(value);
        }
      }
      return values;
    };
    const images = (json.images || []).map((image) => {
      if (image?.uri) return { src: String(image.uri), name: String(image.name || "Textura") };
      const imageBytes = bufferViewBytes(image?.bufferView);
      const src = imageBytes ? dataUrlFromBytes(imageBytes, image.mimeType || "image/png") : "";
      return { src, name: String(image?.name || "Textura") };
    });
    const materials = (json.materials || []).map((material, index) => {
      const pbr = material?.pbrMetallicRoughness || {};
      const texture = json.textures?.[pbr.baseColorTexture?.index];
      const imageIndex = texture?.extensions?.EXT_texture_webp?.source ?? texture?.source;
      const image = images[imageIndex] || null;
      const factor = Array.isArray(pbr.baseColorFactor) ? pbr.baseColorFactor : [0.82, 0.9, 1, 1];
      return {
        name: String(material?.name || `Material ${index + 1}`),
        color: hexFromFactor(factor, "#dbeafe"),
        textureSrc: image?.src || "",
        textureTransform: pbr.baseColorTexture?.extensions?.KHR_texture_transform || null,
        opacity: clamp(Number(factor[3] ?? 1), 0, 1),
        alphaMode: String(material?.alphaMode || "OPAQUE").toUpperCase()
      };
    });
    if (!materials.length) materials.push({ name: "Material", color: "#dbeafe", textureSrc: "", opacity: 1, alphaMode: "OPAQUE" });
    const identity = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const multiplyMatrix = (a, b) => {
      const result = new Array(16).fill(0);
      for (let column = 0; column < 4; column += 1) for (let row = 0; row < 4; row += 1) {
        for (let index = 0; index < 4; index += 1) result[column * 4 + row] += a[index * 4 + row] * b[column * 4 + index];
      }
      return result;
    };
    const nodeMatrix = (node) => {
      if (Array.isArray(node?.matrix) && node.matrix.length === 16) return node.matrix.map(Number);
      const [x, y, z, w] = Array.isArray(node?.rotation) ? node.rotation.map(Number) : [0, 0, 0, 1];
      const [sx, sy, sz] = Array.isArray(node?.scale) ? node.scale.map(Number) : [1, 1, 1];
      const [tx, ty, tz] = Array.isArray(node?.translation) ? node.translation.map(Number) : [0, 0, 0];
      return [
        (1 - 2 * y * y - 2 * z * z) * sx, (2 * x * y + 2 * z * w) * sx, (2 * x * z - 2 * y * w) * sx, 0,
        (2 * x * y - 2 * z * w) * sy, (1 - 2 * x * x - 2 * z * z) * sy, (2 * y * z + 2 * x * w) * sy, 0,
        (2 * x * z + 2 * y * w) * sz, (2 * y * z - 2 * x * w) * sz, (1 - 2 * x * x - 2 * y * y) * sz, 0,
        tx, ty, tz, 1
      ];
    };
    const transformPoint = (matrix, x, y, z) => [
      matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12],
      matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13],
      matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14]
    ];
    const vertices = [];
    const uvs = [];
    const triangles = [];
    const faceMaterials = [];
    const meshBounds = [];
    const addMesh = (meshIndex, matrix) => (json.meshes?.[meshIndex]?.primitives || []).forEach((primitive) => {
      if (primitive.mode !== undefined && primitive.mode !== 4) return;
      const positions = accessorValues(primitive.attributes?.POSITION);
      if (!positions?.length) return;
      const textureCoordinates = accessorValues(primitive.attributes?.TEXCOORD_0);
      const offset = vertices.length / 3;
      const partBounds = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
      for (let index = 0; index < positions.length; index += 3) {
        const transformed = transformPoint(matrix, positions[index], positions[index + 1], positions[index + 2]);
        vertices.push(...transformed);
        partBounds.minX = Math.min(partBounds.minX, transformed[0]); partBounds.maxX = Math.max(partBounds.maxX, transformed[0]);
        partBounds.minY = Math.min(partBounds.minY, transformed[1]); partBounds.maxY = Math.max(partBounds.maxY, transformed[1]);
        partBounds.minZ = Math.min(partBounds.minZ, transformed[2]); partBounds.maxZ = Math.max(partBounds.maxZ, transformed[2]);
        const uvIndex = (index / 3) * 2;
        uvs.push(Number(textureCoordinates?.[uvIndex]) || 0, Number(textureCoordinates?.[uvIndex + 1]) || 0);
      }
      if (meshBounds.length < 2048 && [partBounds.minX, partBounds.maxX, partBounds.minY, partBounds.maxY, partBounds.minZ, partBounds.maxZ].every(Number.isFinite)) {
        meshBounds.push({
          ...partBounds,
          width: Math.max(0.0001, partBounds.maxX - partBounds.minX),
          height: Math.max(0.0001, partBounds.maxY - partBounds.minY),
          depth: Math.max(0.0001, partBounds.maxZ - partBounds.minZ)
        });
      }
      const indices = primitive.indices === undefined ? null : accessorValues(primitive.indices);
      const sequence = indices || Array.from({ length: positions.length / 3 }, (_, index) => index);
      for (let index = 0; index + 2 < sequence.length && triangles.length < 36000; index += 3) {
        triangles.push(offset + sequence[index], offset + sequence[index + 1], offset + sequence[index + 2]);
        faceMaterials.push(Math.max(0, Number(primitive.material) || 0));
      }
    });
    const nodes = json.nodes || [];
    const visitNode = (index, parentMatrix, visiting = new Set()) => {
      if (visiting.has(index) || !nodes[index]) return;
      const nextVisiting = new Set(visiting); nextVisiting.add(index);
      const matrix = multiplyMatrix(parentMatrix, nodeMatrix(nodes[index]));
      if (Number.isInteger(nodes[index].mesh)) addMesh(nodes[index].mesh, matrix);
      (nodes[index].children || []).forEach((child) => visitNode(child, matrix, nextVisiting));
    };
    const scene = json.scenes?.[Number.isInteger(json.scene) ? json.scene : 0];
    if (scene?.nodes?.length) scene.nodes.forEach((index) => visitNode(index, identity()));
    else if (nodes.length) {
      const children = new Set(nodes.flatMap((node) => node.children || []));
      nodes.forEach((node, index) => { if (!children.has(index)) visitNode(index, identity()); });
    } else (json.meshes || []).forEach((mesh, index) => addMesh(index, identity()));
    if (!vertices.length) return null;
    const bounds = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
    for (let index = 0; index < vertices.length; index += 3) {
      bounds.minX = Math.min(bounds.minX, vertices[index]); bounds.maxX = Math.max(bounds.maxX, vertices[index]);
      bounds.minY = Math.min(bounds.minY, vertices[index + 1]); bounds.maxY = Math.max(bounds.maxY, vertices[index + 1]);
      bounds.minZ = Math.min(bounds.minZ, vertices[index + 2]); bounds.maxZ = Math.max(bounds.maxZ, vertices[index + 2]);
    }
    return { vertices, uvs, triangles, faceMaterials, materials, bounds, meshBounds, animationNames: (json.animations || []).map((item, index) => item.name || `Animacao ${index + 1}`) };
  }

  class Realms3DStage {
    constructor(canvas, hooks = {}) {
      this.canvas = canvas;
      this.THREE = window.THREE?.WebGLRenderer && window.THREE?.GLTFLoader ? window.THREE : null;
      this.webgl = null;
      this.ctx = null;
      if (this.THREE) {
        try { this.initWebGL(); } catch (error) { console.warn("WebGL indisponivel; usando renderizador de compatibilidade.", error); this.webgl = null; }
      }
      if (!this.webgl) this.ctx = canvas.getContext("2d", { alpha: false });
      this.hooks = hooks;
      this.project = null;
      this.sprites = [];
      this.selectedSpriteId = "";
      this.colliderEditor = null;
      this.transformMode = "translate";
      this.transformControls = { axis: null };
      this.hitRegions = [];
      this.camera = null;
      this.pointer = { x: canvas.width / 2, y: canvas.height / 2 };
      this.modelNotified = new Map();
      this.modelCache = new Map();
      this.imageCache = new Map();
      this.patternCache = new Map();
      this.modelOffsets = new Map();
      this.bonePoses = new Map();
      this.animationStartedAt = performance.now();
      this.lastWebGLAnimationTime = performance.now();
      this.grapoBrickShatters = [];
      this.smoothFollowTarget = null;
      this.smoothFollowKey = "";
      this.drag = null;
      this.terrainDrag = null;
      this.dirty = true;
      this.renderQueued = false;
      this.renderForceQueued = false;
      this.renderVersion = 0;
      this.lastSyncSignature = "";

      canvas.addEventListener("pointermove", (event) => {
        this.pointer = eventPoint(canvas, event);
      }, { passive: true });
      canvas.addEventListener("pointerdown", (event) => {
        this.pointer = eventPoint(canvas, event);
        if (event.button === 0 && this.beginTerrainStroke(event)) {
          event.preventDefault();
          return;
        }
        const gizmoHit = this.webGLTransformGizmoHitAt(event);
        const hit = gizmoHit || this.spriteHitAt(event);
        const spriteId = hit?.userData?.spriteId || hit?.spriteId || "";
        if (spriteId) {
          this.selectedSpriteId = spriteId;
          this.hooks.onSelectSprite?.({ spriteId });
          this.dirty = true;
          if (this.canTransform()) {
            // Clicar no proprio objeto inicia uma manipulacao livre. As alcas
            // continuam disponiveis para restringir o movimento a um eixo.
            const direct = !gizmoHit || (gizmoHit.transformMode === "translate" && gizmoHit.axis === "all");
            this.beginTransform(event, { ...hit, spriteId, direct });
            event.preventDefault();
          }
        }
      });
      canvas.addEventListener("pointermove", (event) => {
        if (this.terrainDrag && event.pointerId === this.terrainDrag.pointerId) {
          this.pointer = eventPoint(canvas, event);
          this.moveTerrainStroke(event);
          event.preventDefault();
          return;
        }
        if (!this.drag || event.pointerId !== this.drag.pointerId) return;
        this.pointer = eventPoint(canvas, event);
        this.moveTransform(event);
        event.preventDefault();
      });
      const finishTransform = (event) => {
        if (this.terrainDrag && event.pointerId === this.terrainDrag.pointerId) {
          this.endTerrainStroke(event);
          return;
        }
        if (!this.drag || event.pointerId !== this.drag.pointerId) return;
        const finished = this.drag;
        this.transformControls.axis = null;
        this.drag = null;
        this.dirty = true;
        this.render(true);
        if (finished.started) this.hooks.onTransformEnd?.({ spriteId: finished.spriteId, mode: this.transformMode });
        try { canvas.releasePointerCapture(event.pointerId); } catch {}
      };
      canvas.addEventListener("pointerup", finishTransform);
      canvas.addEventListener("pointercancel", finishTransform);
    }

    initWebGL() {
      const THREE = this.THREE;
      this.webgl = {
        renderer: new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: false, powerPreference: "high-performance" }),
        scene: new THREE.Scene(),
        camera: new THREE.PerspectiveCamera(50, 1, 0.05, 100000),
        root: new THREE.Group(),
        objects: new Map(),
        raycaster: new THREE.Raycaster(),
        loader: new THREE.GLTFLoader(),
        textureLoader: new THREE.TextureLoader(),
        customTextureCache: new Map(),
        baseplateTexture: null,
        pixelRatio: 0,
        adaptivePixelRatio: 1,
        slowFrameCount: 0,
        fastFrameCount: 0,
        renderWidth: 0,
        renderHeight: 0,
        selectionBox: null,
        selectionTargetId: "",
        colliderSignature: "",
        ground: null
      };
      this.updateWebGLPixelRatio();
      this.webgl.renderer.outputEncoding = THREE.sRGBEncoding;
      this.webgl.renderer.shadowMap.enabled = true;
      this.webgl.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.webgl.renderer.setClearColor(DEFAULT_SKY_COLOR, 1);
      this.canvas.style.imageRendering = "auto";
      this.webgl.scene.add(this.webgl.root);
      this.webgl.deathEffectsRoot = new THREE.Group();
      this.webgl.deathEffectsRoot.name = "GrapoBrickDeathEffects";
      this.webgl.scene.add(this.webgl.deathEffectsRoot);
      this.webgl.lightingRoot = new THREE.Group();
      this.webgl.lightingRoot.name = "GrapoSceneLighting";
      this.webgl.scene.add(this.webgl.lightingRoot);
      this.webgl.sceneLights = new Map();
      this.webgl.lightingSignature = "";
      this.webgl.sunLight = null;
      this.webgl.sunTarget = null;
      this.webgl.ambientLight = null;
      const plane = new THREE.Mesh(new THREE.PlaneBufferGeometry(1, 1), new THREE.MeshStandardMaterial({ color: ROBLOX_BASEPLATE_COLOR, roughness: 0.92, metalness: 0, side: THREE.DoubleSide }));
      plane.rotation.x = -Math.PI / 2; plane.receiveShadow = true; this.webgl.scene.add(plane); this.webgl.ground = plane;
      this.webgl.baseplateTexture = this.createRobloxBaseplateTexture();
      this.loadRobloxBaseplateTextureAsset();
      const grid = new THREE.GridHelper(1, 10, ROBLOX_BASEPLATE_GRID_MAJOR, ROBLOX_BASEPLATE_GRID_MINOR);
      grid.position.y = -9.98; this.webgl.scene.add(grid); this.webgl.grid = grid;
      const sky = new THREE.Mesh(new THREE.SphereBufferGeometry(1, 48, 28), new THREE.MeshBasicMaterial({ color: DEFAULT_SKY_COLOR, side: THREE.BackSide, depthWrite: false, fog: false }));
      sky.visible = false; this.webgl.scene.add(sky); this.webgl.sky = sky;
      const selectionGeometrySource = new THREE.BoxBufferGeometry(1, 1, 1);
      const selectionBox = new THREE.LineSegments(
        new THREE.EdgesGeometry(selectionGeometrySource),
        new THREE.LineBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false })
      );
      selectionGeometrySource.dispose?.();
      selectionBox.visible = false;
      selectionBox.renderOrder = 1000;
      selectionBox.userData.editorOverlay = true;
      this.webgl.scene.add(selectionBox);
      this.webgl.selectionBox = selectionBox;
      this.webgl.transformGizmo = this.createWebGLTransformGizmo();
      this.webgl.scene.add(this.webgl.transformGizmo);
      this.webgl.terrainSignature = "";
      this.webgl.skySource = "";
      this.webgl.skySignature = "";
      this.webgl.skyConfig = null;
    }

    createRobloxBaseplateTexture() {
      const THREE = this.THREE;
      const canvas = document.createElement("canvas");
      canvas.width = 128;
      canvas.height = 128;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = ROBLOX_BASEPLATE_COLOR;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = "rgba(124, 124, 124, 0.45)";
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, 126, 126);
      ctx.strokeStyle = "rgba(218, 218, 218, 0.55)";
      ctx.lineWidth = 1;
      for (let offset = 32; offset < 128; offset += 32) {
        ctx.beginPath();
        ctx.moveTo(offset, 0);
        ctx.lineTo(offset, 128);
        ctx.moveTo(0, offset);
        ctx.lineTo(128, offset);
        ctx.stroke();
      }
      for (let y = 16; y < 128; y += 32) {
        for (let x = 16; x < 128; x += 32) {
          const gradient = ctx.createRadialGradient(x - 3, y - 4, 2, x, y, 10);
          gradient.addColorStop(0, "rgba(255,255,255,0.38)");
          gradient.addColorStop(0.62, "rgba(174,174,174,0.34)");
          gradient.addColorStop(1, "rgba(88,88,88,0.25)");
          ctx.fillStyle = gradient;
          ctx.beginPath();
          ctx.arc(x, y, 8, 0, TAU);
          ctx.fill();
        }
      }
      const texture = new THREE.CanvasTexture(canvas);
      texture.encoding = THREE.sRGBEncoding;
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = Math.min(this.webgl.renderer.capabilities.getMaxAnisotropy?.() || 1, 8);
      texture.needsUpdate = true;
      return texture;
    }

    createWebGLTransformGizmo() {
      const THREE = this.THREE;
      const gizmo = new THREE.Group();
      gizmo.name = "EditorTransformGizmo";
      gizmo.visible = false;
      gizmo.renderOrder = 1100;
      gizmo.userData.editorOverlay = true;

      const colors = { x: 0xef4444, y: 0x22c55e, z: 0x2563eb };
      const materials = {};
      Object.entries(colors).forEach(([axis, axisColor]) => {
        materials[axis] = new THREE.MeshBasicMaterial({ color: axisColor, transparent: true, opacity: 0.86, depthTest: false, depthWrite: false });
      });
      const centerMaterial = new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false });

      const orientAlongAxis = (object, axis) => {
        if (axis === "x") object.rotation.z = -Math.PI / 2;
        else if (axis === "z") object.rotation.x = Math.PI / 2;
      };
      const prepareHandle = (object, mode, axis) => {
        object.renderOrder = 1100;
        object.userData.editorOverlay = true;
        object.userData.transformMode = mode;
        object.userData.transformAxis = axis;
        return object;
      };
      const addAxisHandle = (group, mode, axis, endpoint) => {
        const shaft = prepareHandle(new THREE.Mesh(
          new THREE.CylinderBufferGeometry(0.052, 0.052, 0.76, 10),
          materials[axis]
        ), mode, axis);
        shaft.position[axis] = 0.36;
        orientAlongAxis(shaft, axis);
        group.add(shaft);

        const end = endpoint === "arrow"
          ? new THREE.Mesh(new THREE.ConeBufferGeometry(0.15, 0.34, 16), materials[axis])
          : new THREE.Mesh(new THREE.BoxBufferGeometry(0.24, 0.24, 0.24), materials[axis]);
        prepareHandle(end, mode, axis);
        end.position[axis] = endpoint === "arrow" ? 0.86 : 0.88;
        if (endpoint === "arrow") orientAlongAxis(end, axis);
        group.add(end);
      };

      const translate = new THREE.Group();
      translate.name = "translate";
      ["x", "y", "z"].forEach((axis) => addAxisHandle(translate, "translate", axis, "arrow"));
      const translateCenter = prepareHandle(new THREE.Mesh(new THREE.SphereBufferGeometry(0.13, 16, 10), centerMaterial), "translate", "all");
      translate.add(translateCenter);
      gizmo.add(translate);

      const rotate = new THREE.Group();
      rotate.name = "rotate";
      ["x", "y", "z"].forEach((axis) => {
        const ring = prepareHandle(new THREE.Mesh(new THREE.TorusBufferGeometry(0.76, 0.055, 10, 64), materials[axis]), "rotate", axis);
        if (axis === "x") ring.rotation.y = Math.PI / 2;
        else if (axis === "y") ring.rotation.x = Math.PI / 2;
        rotate.add(ring);
      });
      gizmo.add(rotate);

      const scale = new THREE.Group();
      scale.name = "scale";
      ["x", "y", "z"].forEach((axis) => addAxisHandle(scale, "scale", axis, "box"));
      const scaleCenter = prepareHandle(new THREE.Mesh(new THREE.BoxBufferGeometry(0.23, 0.23, 0.23), centerMaterial), "scale", "all");
      scale.add(scaleCenter);
      gizmo.add(scale);

      return gizmo;
    }

    updateWebGLTransformGizmo(entry, bounds) {
      const stage = this.webgl;
      const gizmo = stage?.transformGizmo;
      if (!gizmo) return;
      if (!entry?.group || !bounds || !this.canTransform() || !isTransformMode(this.transformMode)) {
        gizmo.visible = false;
        return;
      }
      entry.group.updateMatrixWorld?.(true);
      const anchor = new this.THREE.Vector3(Number(bounds.x) || 0, Number(bounds.y) || 0, Number(bounds.z) || 0);
      entry.group.localToWorld(anchor);
      gizmo.position.copy(anchor);
      const camera = stage.camera;
      const distance = Math.max(0.1, camera.position.distanceTo(anchor));
      const viewportHeight = Math.max(1, this.canvas.height || 360);
      const worldPerPixel = 2 * distance * Math.tan((Number(camera.fov) || 50) * DEG * 0.5) / viewportHeight;
      const size = clamp(worldPerPixel * 86, 0.25, 10000);
      gizmo.scale.setScalar(size);
      gizmo.children.forEach((modeGroup) => { modeGroup.visible = modeGroup.name === this.transformMode; });
      gizmo.visible = true;
    }

    loadRobloxBaseplateTextureAsset() {
      const stage = this.webgl;
      if (!stage?.textureLoader || stage.baseplateTextureAssetLoading) return;
      stage.baseplateTextureAssetLoading = true;
      stage.textureLoader.load(ROBLOX_BASEPLATE_TEXTURE_SRC, (texture) => {
        texture.encoding = this.THREE.sRGBEncoding;
        texture.wrapS = texture.wrapT = this.THREE.RepeatWrapping;
        texture.anisotropy = Math.min(stage.renderer.capabilities.getMaxAnisotropy?.() || 1, 16);
        texture.needsUpdate = true;
        const previous = stage.baseplateTexture;
        stage.baseplateTexture = texture;
        const terrain = this.project?.threeD?.terrain || {};
        if (!terrain.textureSrc && terrain.visualStyle !== "custom" && stage.ground?.material) {
          stage.ground.material.map = texture;
          stage.ground.material.color.set("#ffffff");
          this.configureWebGLBaseplateTexture(texture, terrain);
          stage.ground.material.needsUpdate = true;
        }
        if (previous && previous !== texture) previous.dispose?.();
        stage.baseplateTextureAssetLoading = false;
        this.dirty = true;
      }, undefined, () => {
        stage.baseplateTextureAssetLoading = false;
      });
    }

    updateWebGLPixelRatio() {
      if (!this.webgl?.renderer) return;
      const quality = String(this.project?.screenEffects?.quality || "normal").toLowerCase();
      const performanceSettings = this.runtimePerformanceSettings();
      const qualityMaximum = quality === "baixa" ? 1 : quality === "media" ? 1.5 : 2;
      const maximum = qualityMaximum * performanceSettings.renderScale;
      const adaptiveLimit = performanceSettings.dynamicQuality ? clamp(this.webgl.adaptivePixelRatio || 1, 0.5, 1) : 1;
      const next = Math.min(Math.max(window.devicePixelRatio || 1, 1), maximum * adaptiveLimit);
      if (Math.abs(next - this.webgl.pixelRatio) < 0.01) return;
      this.webgl.pixelRatio = next;
      this.webgl.renderer.setPixelRatio(next);
      this.webgl.renderWidth = 0;
      this.webgl.renderHeight = 0;
      this.dirty = true;
    }

    runtimePerformanceSettings() {
      const source = this.project?.runtime?.performance || {};
      return {
        targetFps: clamp(Number(source.targetFps) || 60, 20, 144),
        renderScale: clamp(Number(source.renderScale) || 1, 0.5, 1.5),
        viewDistance: clamp(Number(source.viewDistance) || 6000, 500, 50000),
        dynamicQuality: source.dynamicQuality !== false,
        cull3D: source.cull3D !== false,
        shadows: source.shadows !== false,
        shadowQuality: ["baixa", "media", "alta", "ultra"].includes(source.shadowQuality) ? source.shadowQuality : "alta",
        anisotropy: clamp(Math.round(Number(source.anisotropy) || 4), 1, 16)
      };
    }

    displayRenderSize() {
      const rect = this.canvas.getBoundingClientRect?.();
      let width = Math.max(1, Math.round(rect?.width || this.canvas.clientWidth || this.project?.screen?.width || this.canvas.width || 480));
      let height = Math.max(1, Math.round(rect?.height || this.canvas.clientHeight || this.project?.screen?.height || this.canvas.height || 360));
      const mainStage = this.canvas.id === "stage3DCanvas";
      const stretch = Boolean(this.canvas.classList?.contains("stretch-screen") || this.canvas.closest?.(".community-player-stage-mount.view-stretch"));
      if (!mainStage || stretch) return { width, height };

      const logicalWidth = Math.max(1, Number(this.project?.screen?.width) || 480);
      const logicalHeight = Math.max(1, Number(this.project?.screen?.height) || 360);
      const stageRatio = logicalWidth / logicalHeight;
      const boxRatio = width / height;
      if (!Number.isFinite(stageRatio) || stageRatio <= 0 || Math.abs(boxRatio - stageRatio) < 0.001) return { width, height };
      if (boxRatio > stageRatio) width = Math.max(1, Math.round(height * stageRatio));
      else height = Math.max(1, Math.round(width / stageRatio));
      return { width, height };
    }

    sync(project, sprites, selectedSpriteId = "", colliderEditor = null, force = false) {
      this.project = project || this.project || {};
      this.sprites = Array.isArray(sprites) ? sprites : [];
      this.selectedSpriteId = selectedSpriteId || "";
      this.colliderEditor = colliderEditor || null;
      this.camera = { ...(this.hooks.getCameraConfig?.() || this.project?.threeD?.camera || {}) };
      const camera = this.camera;
      const signature = [selectedSpriteId, camera.mode, camera.x, camera.y, camera.z, camera.targetX, camera.targetY, camera.targetZ, camera.yaw, camera.pitch, camera.distance, camera.fov,
        JSON.stringify(this.project?.lighting3D || null),
        ...this.sprites.filter((sprite) => sprite?.threeD?.type).map((sprite) => {
          const costume = sprite?.costumes?.[Number(sprite.costumeIndex) || 0];
          return [sprite.id, sprite.x, sprite.y, sprite.z, sprite.direction, sprite._visualRotationX, sprite._visualRotationZ, sprite._runtimeVisualRotationX, sprite._runtimeVisualRotationZ, sprite.size, sprite.scale3D?.x, sprite.scale3D?.y, sprite.scale3D?.z, sprite.visible, sprite.costumeIndex, sprite.threeD?.modelId, sourceStamp(this.modelSource(sprite)), sprite.threeD?.visible, sprite.threeD?.scale, sprite.threeD?.material?.opacity, sprite.threeD?.material?.color, sourceStamp(sprite.threeD?.material?.textureSrc), costume?.activeAnimationId, costume?.animationPlaying, costume?.animationLoop, costume?.animationPlayToken, this.grapoBrickEquipmentSignature(sprite)].join(":");
        })
      ].join("|");
      // Um GLB/textura pode terminar de carregar entre dois frames. Não
      // descarte esse redraw pendente apenas porque os dados do projeto não
      // mudaram desde o frame anterior.
      this.dirty = this.dirty || force || signature !== this.lastSyncSignature;
      this.lastSyncSignature = signature;
      if (this.webgl) this.syncWebGL();
      else this.notifyModelBounds();
    }

    sceneLightingConfig() {
      const source = this.project?.lighting3D;
      if (!source || typeof source !== "object") {
        return {
          enabled: true,
          sun: { enabled: true, color: "#ffffff", intensity: 0.85, height: 400, azimuth: 35, elevation: 55, castShadow: false },
          shadows: { enabled: false, quality: "media", distance: 800, softness: 2 },
          fog: { enabled: false, mode: "linear", color: "#c7d7df", density: 0.008, near: 100, far: 1200 },
          ambient: { enabled: true, color: "#e8f7ff", groundColor: "#60734d", intensity: 1.35 },
          lights: []
        };
      }
      return source;
    }

    disposeSceneLightRecord(record) {
      const root = this.webgl?.lightingRoot;
      if (!record || !root) return;
      if (record.light) root.remove(record.light);
      if (record.target) root.remove(record.target);
      record.light?.shadow?.map?.dispose?.();
    }

    createSceneLightRecord(type) {
      const THREE = this.THREE;
      const root = this.webgl?.lightingRoot;
      if (!root) return null;
      let light = null;
      let target = null;
      if (type === "spot") {
        light = new THREE.SpotLight(0xffffff, 1);
        target = new THREE.Object3D();
        light.target = target;
      } else if (type === "directional") {
        light = new THREE.DirectionalLight(0xffffff, 1);
        target = new THREE.Object3D();
        light.target = target;
      } else if (type === "area" && THREE.RectAreaLight) {
        light = new THREE.RectAreaLight(0xffffff, 1, 100, 100);
      } else {
        light = new THREE.PointLight(0xffffff, 1, 0, 2);
      }
      light.name = `GrapoSceneLight:${type}`;
      root.add(light);
      if (target) root.add(target);
      return { type, light, target };
    }

    configureSceneLightShadow(light, enabled, quality, distance, softness, range = 0) {
      if (!light?.shadow) return;
      light.castShadow = Boolean(enabled);
      const sizes = { baixa: 512, media: 1024, alta: 2048, ultra: 4096 };
      const mapSize = sizes[quality] || 1024;
      if (light.shadow.mapSize.width !== mapSize || light.shadow.mapSize.height !== mapSize) {
        light.shadow.mapSize.set(mapSize, mapSize);
        light.shadow.map?.dispose?.();
        light.shadow.map = null;
      }
      light.shadow.bias = -0.00035;
      if ("normalBias" in light.shadow) light.shadow.normalBias = 0.02;
      if ("radius" in light.shadow) light.shadow.radius = clamp(softness, 0, 10);
      const camera = light.shadow.camera;
      if (!camera) return;
      const shadowDistance = clamp(distance || 800, 10, 10000);
      camera.near = 0.1;
      camera.far = Math.max(20, Number(range) > 0 ? Math.min(Number(range), shadowDistance * 2) : shadowDistance * 2);
      if (light.isDirectionalLight) {
        camera.left = -shadowDistance;
        camera.right = shadowDistance;
        camera.top = shadowDistance;
        camera.bottom = -shadowDistance;
      }
      camera.updateProjectionMatrix?.();
    }

    syncWebGLLighting() {
      const stage = this.webgl;
      const THREE = this.THREE;
      if (!stage?.lightingRoot || !THREE) return;
      const lighting = this.sceneLightingConfig();
      const performanceSettings = this.runtimePerformanceSettings();
      const lightingSignature = JSON.stringify([lighting, performanceSettings.shadows, performanceSettings.shadowQuality]);
      if (stage.lightingSignature === lightingSignature) return;
      stage.lightingSignature = lightingSignature;
      const systemEnabled = lighting.enabled !== false;
      const shadows = lighting.shadows || {};
      const shadowsEnabled = systemEnabled && shadows.enabled !== false && performanceSettings.shadows;
      const requestedQuality = ["baixa", "media", "alta", "ultra"].includes(shadows.quality) ? shadows.quality : "media";
      const qualities = ["baixa", "media", "alta", "ultra"];
      const quality = qualities[Math.min(qualities.indexOf(requestedQuality), qualities.indexOf(performanceSettings.shadowQuality))];
      const shadowDistance = clamp(shadows.distance || 800, 10, 10000);
      const softness = clamp(shadows.softness || 0, 0, 10);
      stage.renderer.shadowMap.enabled = shadowsEnabled;
      stage.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      stage.renderer.shadowMap.autoUpdate = true;
      stage.renderer.shadowMap.needsUpdate = true;
      stage.lightingRoot.visible = systemEnabled;

      const ambient = lighting.ambient || {};
      if (!stage.ambientLight) {
        stage.ambientLight = new THREE.HemisphereLight(0xffffff, 0x475569, 1);
        stage.ambientLight.name = "GrapoAmbientLight";
        stage.lightingRoot.add(stage.ambientLight);
      }
      stage.ambientLight.visible = systemEnabled && ambient.enabled !== false;
      stage.ambientLight.color.set(color(ambient.color, "#ffffff"));
      stage.ambientLight.groundColor.set(color(ambient.groundColor, "#475569"));
      stage.ambientLight.intensity = clamp(ambient.intensity ?? 1, 0, 20);

      const sun = lighting.sun || {};
      if (!stage.sunLight) {
        stage.sunLight = new THREE.DirectionalLight(0xffffff, 1);
        stage.sunLight.name = "GrapoSun";
        stage.sunTarget = new THREE.Object3D();
        stage.sunTarget.name = "GrapoSunTarget";
        stage.sunLight.target = stage.sunTarget;
        stage.lightingRoot.add(stage.sunLight);
        stage.lightingRoot.add(stage.sunTarget);
      }
      stage.sunLight.visible = systemEnabled && sun.enabled !== false;
      stage.sunLight.color.set(color(sun.color, "#ffffff"));
      stage.sunLight.intensity = clamp(sun.intensity ?? 1, 0, 50);
      const sunRadius = clamp(sun.height || 140, 1, 5000);
      const sunAzimuth = clamp(sun.azimuth ?? 35, -180, 180) * DEG;
      const sunElevation = clamp(sun.elevation ?? 50, -10, 90) * DEG;
      const sunHorizontal = Math.cos(sunElevation) * sunRadius;
      stage.sunLight.position.set(Math.sin(sunAzimuth) * sunHorizontal, Math.sin(sunElevation) * sunRadius, Math.cos(sunAzimuth) * sunHorizontal);
      stage.sunTarget.position.set(0, 0, 0);
      this.configureSceneLightShadow(stage.sunLight, shadowsEnabled && sun.castShadow !== false && stage.sunLight.visible, quality, shadowDistance, softness);

      const seen = new Set();
      const lights = Array.isArray(lighting.lights) ? lighting.lights : [];
      lights.forEach((item, index) => {
        if (!item || typeof item !== "object") return;
        const id = String(item.id || `light_${index}`);
        const type = ["point", "spot", "directional", "area"].includes(item.type) ? item.type : "point";
        seen.add(id);
        let record = stage.sceneLights.get(id);
        if (!record || record.type !== type) {
          if (record) this.disposeSceneLightRecord(record);
          record = this.createSceneLightRecord(type);
          if (!record) return;
          stage.sceneLights.set(id, record);
        }
        const light = record.light;
        const enabled = systemEnabled && item.enabled !== false;
        light.visible = enabled;
        light.name = String(item.name || `GrapoSceneLight:${type}`);
        light.color.set(color(item.color, "#fff2c2"));
        light.intensity = clamp(item.intensity ?? 0, 0, 100);
        light.position.set(clamp(item.x ?? 0, -100000, 100000), clamp(item.y ?? 80, -100000, 100000), clamp(item.z ?? 0, -100000, 100000));
        const range = clamp(item.range ?? 200, 0, 100000);
        if (light.isPointLight || light.isSpotLight) {
          light.distance = range;
          light.decay = 2;
        }
        if (light.isSpotLight) {
          light.angle = clamp(item.angle ?? 35, 1, 89) * DEG;
          light.penumbra = clamp(item.penumbra ?? 0.35, 0, 1);
        }
        const targetX = clamp(item.targetX ?? 0, -100000, 100000);
        const targetY = clamp(item.targetY ?? 0, -100000, 100000);
        const targetZ = clamp(item.targetZ ?? 0, -100000, 100000);
        if (record.target) record.target.position.set(targetX, targetY, targetZ);
        if (light.isRectAreaLight) {
          light.width = clamp(item.width ?? 100, 0.1, 10000);
          light.height = clamp(item.height ?? 100, 0.1, 10000);
          light.lookAt(targetX, targetY, targetZ);
          light.castShadow = false;
        } else {
          this.configureSceneLightShadow(light, shadowsEnabled && enabled && item.castShadow === true, quality, shadowDistance, softness, range);
        }
      });
      stage.sceneLights.forEach((record, id) => {
        if (seen.has(id)) return;
        this.disposeSceneLightRecord(record);
        stage.sceneLights.delete(id);
      });

      const fog = lighting.fog || {};
      if (!systemEnabled || !fog.enabled) {
        stage.scene.fog = null;
      } else if (fog.mode === "exp" || fog.mode === "exp2") {
        const fogColor = color(fog.color, "#c7d7df");
        const density = clamp(fog.density || 0, 0, 1);
        if (!stage.scene.fog?.isFogExp2) stage.scene.fog = new THREE.FogExp2(fogColor, density);
        else { stage.scene.fog.color.set(fogColor); stage.scene.fog.density = density; }
      } else {
        const fogColor = color(fog.color, "#c7d7df");
        const near = clamp(fog.near || 0, 0, 100000);
        const far = Math.max(near + 1, clamp(fog.far || 1200, 1, 100000));
        if (!stage.scene.fog?.isFog) stage.scene.fog = new THREE.Fog(fogColor, near, far);
        else { stage.scene.fog.color.set(fogColor); stage.scene.fog.near = near; stage.scene.fog.far = far; }
      }
    }

    syncWebGL() {
      const THREE = this.THREE;
      const stage = this.webgl;
      const performanceSettings = this.runtimePerformanceSettings();
      const cameraView = this.viewState(this.canvas.width || 480, this.canvas.height || 360);
      const cameraPosition = cameraView?.eye || stage.camera?.position;
      this.syncWebGLLighting();
      this.syncWebGLTerrain();
      this.syncWebGLSkybox();
      const ids = new Set();
      this.sprites.filter((sprite) => sprite?.visible !== false && sprite?.threeD?.type && sprite.threeD.visible !== false).forEach((sprite) => {
        ids.add(sprite.id);
        const selected = sprite.id === this.selectedSpriteId;
        const distance = cameraPosition
          ? Math.hypot(
            (Number(sprite.x) || 0) - cameraPosition.x,
            (Number(sprite.y) || 0) - cameraPosition.y,
            (Number(sprite.z) || 0) - cameraPosition.z
          )
          : 0;
        const bounds = sprite.threeD?.bounds || {};
        const boundsMargin = Math.max(
          Number(bounds.width) || 0,
          Number(bounds.height) || 0,
          Number(bounds.depth) || 0,
          Number(sprite.size) || 0
        ) * 0.75;
        if (performanceSettings.cull3D && !selected && distance > performanceSettings.viewDistance + boundsMargin) {
          const hiddenEntry = stage.objects.get(sprite.id);
          if (hiddenEntry?.group) hiddenEntry.group.visible = false;
          return;
        }
        let entry = stage.objects.get(sprite.id);
        if (!entry) {
          entry = { group: new THREE.Group(), source: "", pendingSource: "", failedSource: "", loaded: false, materialSignature: "", placeholder: null, mixer: null, animationClips: [], animationSignature: "", activeAnimationAction: null, animationPlaying: false, animationSpeed: 1, animationWaiters: [], grapoBrickEquipmentSignature: "", grapoBrickEquipmentHolders: [] };
          stage.objects.set(sprite.id, entry); stage.root.add(entry.group);
        }
        entry.group.visible = true;
        entry.group.userData.spriteId = sprite.id;
        entry.group.position.set(Number(sprite.x) || 0, Number(sprite.y) || 0, Number(sprite.z) || 0);
        entry.group.rotation.set(visualRotation(sprite, "X") * DEG, ((Number(sprite.direction) || 90) - 90) * DEG, visualRotation(sprite, "Z") * DEG);
        if (sprite.threeD.type === "model") this.syncWebGLModel(sprite, entry);
        else this.syncWebGLShape(sprite, entry);
        this.applyWebGLShadowFlags(sprite, entry);
      });
      stage.objects.forEach((entry, id) => {
        if (ids.has(id)) return;
        this.detachWebGLSelectionBox(entry);
        this.removeWebGLColliderOverlay(entry);
        this.disposeWebGLAnimation(entry);
        this.disposeWebGLMirrorReflection(entry);
        stage.root.remove(entry.group); this.disposeWebGLObject(entry.group); stage.objects.delete(id);
      });
      this.updateWebGLSelectionOutline();
      this.syncWebGLColliderOverlay();
    }

    updateWebGLSelectionOutline() {
      const stage = this.webgl;
      const box = stage?.selectionBox;
      if (!box) return;
      const entry = this.selectedSpriteId && this.canTransform() ? stage.objects.get(this.selectedSpriteId) : null;
      const sprite = entry ? this.sprites.find((item) => item?.id === this.selectedSpriteId) : null;
      const bounds = this.webGLSelectionBounds(entry, sprite);
      if (!entry?.group?.children?.length || !bounds) {
        box.visible = false;
        this.updateWebGLTransformGizmo(null, null);
        stage.selectionTargetId = "";
        if (box.parent !== stage.scene) {
          box.parent?.remove?.(box);
          stage.scene.add(box);
        }
        return;
      }
      if (box.parent !== entry.group) {
        box.parent?.remove?.(box);
        entry.group.add(box);
      }
      box.position.set(bounds.x, bounds.y, bounds.z);
      box.scale.set(Math.max(0.01, bounds.width), Math.max(0.01, bounds.height), Math.max(0.01, bounds.depth));
      box.visible = true;
      this.updateWebGLTransformGizmo(entry, bounds);
      stage.selectionTargetId = this.selectedSpriteId;
    }

    detachWebGLSelectionBox(entry) {
      const stage = this.webgl;
      const box = stage?.selectionBox;
      if (!box || box.parent !== entry?.group) return;
      entry.group.remove(box);
      box.visible = false;
      stage.scene.add(box);
      stage.selectionTargetId = "";
    }

    webGLSelectionBounds(entry, sprite) {
      const modelBounds = entry?.renderBounds || sprite?.threeD?.bounds;
      if (modelBounds) return modelBounds;
      const placeholder = entry?.placeholder;
      if (!placeholder) return null;
      return {
        x: Number(placeholder.position?.x) || 0,
        y: Number(placeholder.position?.y) || 0,
        z: Number(placeholder.position?.z) || 0,
        width: Number(placeholder.scale?.x) || 1,
        height: Number(placeholder.scale?.y) || 1,
        depth: Number(placeholder.scale?.z) || 1
      };
    }

    syncWebGLTerrain() {
      const THREE = this.THREE;
      const stage = this.webgl;
      const terrain = this.project?.threeD?.terrain || {};
      const width = Math.max(480, Number(terrain.width) || this.project?.world?.width || 960);
      const depth = Math.max(480, Number(terrain.depth) || this.project?.world?.height || 720);
      const resolution = clamp(Math.round(Number(terrain.resolution) || 32), 2, 128);
      const heights = Array.isArray(terrain.heights) ? terrain.heights : [];
      const signature = [width, depth, resolution, terrain.revision, terrain.baseY, terrain.visualStyle, terrain.color, sourceStamp(terrain.textureSrc), terrain.textureMode, terrain.textureSize, terrain.textureRotation, terrain.textureOffsetX, terrain.textureOffsetY].join("|");
      stage.ground.visible = terrain.enabled !== false;
      stage.grid.visible = terrain.enabled !== false && !terrain.textureSrc && terrain.visualStyle === "custom";
      if (signature !== stage.terrainSignature) {
        stage.terrainSignature = signature;
        const previousGeometry = stage.ground.geometry;
        const geometry = new THREE.PlaneBufferGeometry(width, depth, resolution, resolution);
        const positions = geometry.attributes.position;
        for (let index = 0; index < positions.count; index += 1) positions.setZ(index, Number(heights[index]) || 0);
        positions.needsUpdate = true; geometry.computeVertexNormals();
        stage.ground.geometry = geometry; previousGeometry?.dispose?.();
        const baseY = Number.isFinite(Number(terrain.baseY)) ? Number(terrain.baseY) : -10;
        stage.ground.position.y = baseY;
        // Baseplate estilo Roblox por padrao; uma cor manual ainda e respeitada no modo customizado.
        const baseColor = terrain.visualStyle === "custom" ? color(terrain.color, ROBLOX_BASEPLATE_COLOR) : "#ffffff";
        stage.ground.material.color.set(baseColor);
        const cells = Math.max(8, Math.min(200, Math.round(Math.max(width, depth) / 40)));
        const previousGrid = stage.grid;
        const grid = new THREE.GridHelper(Math.max(width, depth), cells, ROBLOX_BASEPLATE_GRID_MAJOR, ROBLOX_BASEPLATE_GRID_MINOR);
        grid.scale.set(width / Math.max(width, depth), 1, depth / Math.max(width, depth));
        grid.position.y = baseY + 0.03;
        grid.visible = terrain.enabled !== false && !terrain.textureSrc && terrain.visualStyle === "custom";
        stage.scene.remove(previousGrid);
        previousGrid.geometry?.dispose?.();
        (Array.isArray(previousGrid.material) ? previousGrid.material : [previousGrid.material]).forEach((material) => material?.dispose?.());
        stage.scene.add(grid); stage.grid = grid;
        this.applyWebGLTerrainTexture(terrain);
      }
    }

    applyWebGLTerrainTexture(terrain) {
      const stage = this.webgl;
      const material = stage.ground.material;
      const source = String(terrain.textureSrc || "");
      if (!source) {
        stage.terrainTextureSource = "";
        const baseplateMap = terrain.visualStyle === "custom" ? null : stage.baseplateTexture;
        if (material.map && material.map !== baseplateMap && material.map !== stage.baseplateTexture) material.map.dispose?.();
        material.map = baseplateMap;
        if (baseplateMap) this.configureWebGLBaseplateTexture(baseplateMap, terrain);
        material.needsUpdate = true;
        return;
      }
      if (stage.terrainTextureSource === source && material.map) {
        this.configureWebGLTerrainTexture(material.map, terrain);
        return;
      }
      stage.terrainTextureSource = source;
      stage.textureLoader.load(source, (texture) => {
        if (stage.terrainTextureSource !== source) { texture.dispose?.(); return; }
        texture.encoding = this.THREE.sRGBEncoding;
        this.configureWebGLTerrainTexture(texture, terrain);
        const previous = material.map; material.map = texture; material.needsUpdate = true;
        if (previous && previous !== texture && previous !== stage.baseplateTexture) previous.dispose?.();
        this.dirty = true;
      }, undefined, () => {
        if (stage.terrainTextureSource === source) { stage.terrainTextureSource = ""; material.map = null; material.needsUpdate = true; this.dirty = true; }
      });
    }

    configureWebGLTerrainTexture(texture, terrain) {
      const THREE = this.THREE;
      const repeating = terrain.textureMode !== "stretch";
      texture.wrapS = texture.wrapT = repeating ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
      const size = Math.max(20, Number(terrain.textureSize) || 80);
      texture.repeat.set(repeating ? Math.max(1, (Number(terrain.width) || 960) / size) : 1, repeating ? Math.max(1, (Number(terrain.depth) || 720) / size) : 1);
      texture.offset.set((Number(terrain.textureOffsetX) || 0) / 100, (Number(terrain.textureOffsetY) || 0) / 100);
      texture.center.set(0.5, 0.5); texture.rotation = (Number(terrain.textureRotation) || 0) * DEG; texture.needsUpdate = true;
    }

    configureWebGLBaseplateTexture(texture, terrain) {
      const width = Number(terrain.width) || 960;
      const depth = Number(terrain.depth) || 720;
      texture.repeat.set(Math.max(1, width / 128), Math.max(1, depth / 128));
      texture.offset.set(0, 0);
      texture.center.set(0.5, 0.5);
      texture.rotation = 0;
      texture.needsUpdate = true;
    }

    activeSkybox() {
      for (const sprite of this.sprites) {
        const behavior = sprite?.behaviors?.find((item) => item?.id === "skybox3d" && item.enabled !== "nao");
        if (behavior?.imageSrc) return behavior;
      }
      return null;
    }

    syncWebGLSkybox() {
      const THREE = this.THREE;
      const stage = this.webgl;
      const config = this.activeSkybox();
      stage.skyConfig = config;
      const signature = config ? [
        config.imageSrc, config.size, config.stretchX, config.stretchY,
        config.rotationX, config.rotationY, config.rotationZ, config.cropWidth,
        config.cropHeight, config.cropX, config.cropY, config.zoom,
        config.textureRotation, config.opacity, config.positionMode
      ].join("|") : "none";
      if (stage.skySignature === signature) return;
      stage.skySignature = signature;
      if (!config) {
        stage.sky.visible = false;
        // A cor do backdrop 2D geralmente é branca; a vista 3D precisa de
        // um céu visível mesmo antes de o usuário configurar um panorama.
        stage.scene.background = new THREE.Color(DEFAULT_SKY_COLOR);
        return;
      }
      stage.sky.visible = true;
      stage.scene.background = null;
      stage.sky.scale.set(Math.max(50, Number(config.size) || 2000) * (Number(config.stretchX) || 1), Math.max(50, Number(config.size) || 2000) * (Number(config.stretchY) || 1), Math.max(50, Number(config.size) || 2000));
      stage.sky.rotation.set((Number(config.rotationX) || 0) * DEG, (Number(config.rotationY) || 0) * DEG, (Number(config.rotationZ) || 0) * DEG);
      const source = String(config.imageSrc || "");
      if (stage.skySource === source) {
        const texture = stage.sky.material.map;
        if (texture) {
          texture.repeat.set(Math.max(0.001, (Number(config.cropWidth) || 100) / 100 / Math.max(0.1, Number(config.zoom) || 1)), Math.max(0.001, (Number(config.cropHeight) || 100) / 100));
          texture.offset.set((Number(config.cropX) || 0) / 100, (Number(config.cropY) || 0) / 100);
          texture.rotation = (Number(config.textureRotation) || 0) * DEG;
          texture.needsUpdate = true;
        }
        stage.sky.material.opacity = clamp(Number(config.opacity) || 1, 0.05, 1);
        stage.sky.material.transparent = stage.sky.material.opacity < 1;
        return;
      }
      stage.skySource = source;
      stage.textureLoader.load(source, (texture) => {
        if (stage.skySource !== source) { texture.dispose?.(); return; }
        texture.encoding = THREE.sRGBEncoding;
        texture.wrapS = THREE.RepeatWrapping;
        texture.repeat.set(Math.max(0.001, (Number(config.cropWidth) || 100) / 100 / Math.max(0.1, Number(config.zoom) || 1)), Math.max(0.001, (Number(config.cropHeight) || 100) / 100));
        texture.offset.set((Number(config.cropX) || 0) / 100, (Number(config.cropY) || 0) / 100);
        texture.center.set(0.5, 0.5); texture.rotation = (Number(config.textureRotation) || 0) * DEG; texture.needsUpdate = true;
        const material = stage.sky.material; const previous = material.map;
        material.map = texture; material.color.set("#ffffff"); material.opacity = clamp(Number(config.opacity) || 1, 0.05, 1); material.transparent = material.opacity < 1; material.needsUpdate = true;
        if (previous && previous !== texture) previous.dispose?.();
        this.dirty = true;
      }, undefined, () => {
        if (stage.skySource === source) { stage.sky.material.map = null; stage.sky.material.color.set(DEFAULT_SKY_COLOR); this.dirty = true; }
      });
    }

    refreshWebGLHitRegions() {
      this.hitRegions = [];
      const view = this.viewState(this.canvas.width || 480, this.canvas.height || 360);
      const performanceSettings = this.runtimePerformanceSettings();
      this.sprites.filter((sprite) => sprite?.visible !== false && sprite?.threeD?.type && sprite.threeD.visible !== false).forEach((sprite) => {
        if (performanceSettings.cull3D) {
          const entry = this.webgl?.objects?.get(sprite.id);
          if (!entry || entry.group?.visible === false) return;
        }
        const point = this.projectPoint(vec(sprite.x, sprite.y, sprite.z), view);
        if (!point) return;
        const bounds = sprite.threeD?.bounds;
        const radius = Math.max(14, Math.max(Number(bounds?.width) || 0, Number(bounds?.height) || 0, Number(bounds?.depth) || 0, this.spriteSize(sprite)) * point.scale * 0.55);
        this.registerHit(sprite, point, radius);
      });
    }

    syncWebGLModel(sprite, entry) {
      this.disposeWebGLMirrorReflection(entry);
      const source = this.modelSource(sprite);
      if (!source) {
        if (!entry.loaded) this.syncWebGLModelPlaceholder(sprite, entry);
        return;
      }
      // Preserve o ultimo GLB valido enquanto a proxima troca de modelo é
      // lida. Assim nunca sobra apenas a fantasia/ícone 2D no palco.
      if (entry.source !== source && entry.pendingSource !== source && entry.failedSource !== source) {
        entry.pendingSource = source;
        if (!entry.loaded) this.syncWebGLModelPlaceholder(sprite, entry);
        const bytes = bytesFromDataUrl(source);
        if (!bytes) { entry.pendingSource = ""; entry.failedSource = source; entry.failedAt = performance.now?.() || Date.now(); this.hooks.onModelError?.({ spriteId: sprite.id, message: "Arquivo do modelo invalido." }); return; }
        const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        this.webgl.loader.parse(buffer, "", (gltf) => {
          if (entry.pendingSource !== source) return;
          this.prepareWebGLModel(gltf.scene);
          // Os limites pertencem ao arquivo importado. Medi-los depois de
          // anexar a cena ao grupo da entidade incluiria a posição/rotação
          // da entidade e aplicaria esse deslocamento outra vez no centramento.
          gltf.scene.updateMatrixWorld?.(true);
          const box = new this.THREE.Box3().setFromObject(gltf.scene);
          const size = box.getSize(new this.THREE.Vector3());
          const largest = Math.max(size.x, size.y, size.z, 0.0001);
          const rawBounds = { minX: box.min.x, maxX: box.max.x, minY: box.min.y, maxY: box.max.y, minZ: box.min.z, maxZ: box.max.z, width: size.x, height: size.y, depth: size.z, largest };
          const rawMeshBounds = this.captureWebGLMeshBounds(gltf.scene);
          // Normalize em um nó próprio; o nó raiz do GLTF pode carregar um
          // pivot, escala ou rotação que precisa continuar intacto.
          const modelRoot = new this.THREE.Group();
          modelRoot.add(gltf.scene);
          this.detachWebGLSelectionBox(entry);
          this.removeWebGLColliderOverlay(entry);
          this.disposeWebGLAnimation(entry);
          this.disposeWebGLObject(entry.group); entry.group.clear(); entry.group.add(modelRoot);
          entry.source = source; entry.pendingSource = ""; entry.failedSource = ""; entry.loaded = true; entry.modelRoot = modelRoot; entry.placeholder = null; entry.colliderOverlay = null; entry.colliderSignature = "";
          entry.grapoBrickEquipmentSignature = "";
          entry.grapoBrickEquipmentHolders = [];
          entry.animationRoot = gltf.scene;
          entry.animationClips = Array.isArray(gltf.animations) ? gltf.animations : [];
          entry.mixer = entry.animationClips.length ? new this.THREE.AnimationMixer(gltf.scene) : null;
          entry.animationSignature = "";
          entry.activeAnimationAction = null;
          entry.animationPlaying = false;
          entry.animationWaiters = [];
          if (entry.mixer) {
            entry.mixer.addEventListener("finished", (event) => {
              if (event.action !== entry.activeAnimationAction) return;
              entry.animationPlaying = false;
              this.resolveWebGLAnimationWaiters(entry);
              this.dirty = true;
              this.requestRender(true);
            });
          }
          entry.rawBounds = rawBounds;
          entry.rawMeshBounds = rawMeshBounds;
          const renderBounds = this.applyWebGLModelScale(sprite, entry);
          this.syncWebGLAnimation(sprite, entry, true);
          this.syncWebGLGrapoBrickEquipment(sprite, entry);
          this.dirty = true;
          this.applyWebGLMaterialIfNeeded(entry, sprite, true);
          this.applyWebGLShadowFlags(sprite, entry);
          this.hooks.onModelLoaded?.({ spriteId: sprite.id, bounds: renderBounds, meshBounds: entry.renderMeshBounds?.length ? entry.renderMeshBounds : [renderBounds], animationNames: (gltf.animations || []).map((clip, index) => clip.name || `Animacao ${index + 1}`) });
        }, (error) => {
          if (entry.pendingSource === source) {
            entry.pendingSource = ""; entry.failedSource = source;
            entry.failedAt = performance.now?.() || Date.now();
            this.hooks.onModelError?.({ spriteId: sprite.id, message: error?.message || "Nao foi possivel ler o GLB/GLTF." });
          }
        });
      } else if (!entry.loaded && entry.failedSource === source && (performance.now?.() || Date.now()) - (entry.failedAt || 0) > 1500) {
        entry.failedSource = "";
        entry.failedAt = 0;
        this.dirty = true;
      }
      if (entry.loaded) {
        this.applyWebGLModelScale(sprite, entry);
        this.applyWebGLMaterialIfNeeded(entry, sprite);
        this.syncWebGLAnimation(sprite, entry);
        this.syncWebGLGrapoBrickEquipment(sprite, entry);
      }
    }

    grapoBrickEquipment(sprite) {
      return (Array.isArray(sprite?.grapoBrickEquippedModels) ? sprite.grapoBrickEquippedModels : []).slice(0, 8).filter((item) => {
        return item && /^data:(?:model\/|application\/)/i.test(String(item.modelSrc || ""));
      });
    }

    grapoBrickEquipmentSignature(sprite) {
      return this.grapoBrickEquipment(sprite).map((item) => {
        const placement = item.placement || {};
        return [item.id, item.category, sourceStamp(item.modelSrc), placement.attachment,
          ...(placement.position || []), ...(placement.rotation || []), ...(placement.scale || []),
          placement.autoFit !== false, placement.shadows !== false].join(",");
      }).join(";");
    }

    clearWebGLGrapoBrickEquipment(entry) {
      (entry?.grapoBrickEquipmentHolders || []).forEach((holder) => {
        holder.parent?.remove?.(holder);
        this.disposeWebGLObject(holder);
      });
      if (entry) entry.grapoBrickEquipmentHolders = [];
    }

    syncWebGLGrapoBrickEquipment(sprite, entry) {
      if (!entry?.loaded || !entry.animationRoot) return;
      const items = this.grapoBrickEquipment(sprite);
      const signature = this.grapoBrickEquipmentSignature(sprite);
      if (entry.grapoBrickEquipmentSignature === signature) return;
      this.clearWebGLGrapoBrickEquipment(entry);
      entry.grapoBrickEquipmentSignature = signature;
      if (!items.length) return;

      const THREE = this.THREE;
      const baseSource = entry.source;
      const avatarRoot = entry.animationRoot;
      const named = (name) => avatarRoot.getObjectByName?.(name) || null;
      const anchors = {
        Head: { parent: named("Head") || avatarRoot, position: [0, .73, 0] },
        Face: { parent: named("Head") || avatarRoot, position: [0, 0, .82] },
        Torso: { parent: named("Torso") || avatarRoot, position: [0, 0, .62] },
        Back: { parent: named("Torso") || avatarRoot, position: [0, 0, -.72] },
        LeftHand: { parent: named("LeftArm") || avatarRoot, position: [0, -1.85, 0] },
        RightHand: { parent: named("RightArm") || avatarRoot, position: [0, -1.85, 0] },
        Waist: { parent: avatarRoot, position: [0, 1.95, 0] }
      };

      items.forEach((item) => {
        const bytes = bytesFromDataUrl(item.modelSrc);
        if (!bytes) return;
        const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        this.webgl.loader.parse(buffer, "", (gltf) => {
          if (entry.source !== baseSource || entry.grapoBrickEquipmentSignature !== signature) {
            if (gltf?.scene) this.disposeWebGLObject(gltf.scene);
            return;
          }
          const model = gltf?.scene || gltf?.scenes?.[0];
          if (!model) return;
          this.prepareWebGLModel(model);
          model.updateMatrixWorld?.(true);
          const placement = item.placement || {};
          const attachment = anchors[placement.attachment] ? placement.attachment : (item.category === "Hats" ? "Head" : "Torso");
          const anchor = anchors[attachment];
          const position = [0, 1, 2].map((index) => Number(placement.position?.[index]) || 0);
          const rotation = [0, 1, 2].map((index) => (Number(placement.rotation?.[index]) || 0) * DEG);
          const scale = [0, 1, 2].map((index) => Math.max(.01, Number(placement.scale?.[index]) || 1));
          const holder = new THREE.Group();
          holder.name = `EquippedCatalogModel-${String(item.id || "accessory")}`;
          holder.position.set(...anchor.position.map((value, index) => value + position[index]));
          holder.rotation.set(...rotation);
          holder.scale.set(...scale);

          if (placement.autoFit !== false) {
            const bounds = new THREE.Box3().setFromObject(model);
            const size = bounds.getSize(new THREE.Vector3());
            const center = bounds.getCenter(new THREE.Vector3());
            const maximum = Math.max(size.x, size.y, size.z, .0001);
            const fit = (item.category === "Hats" ? 2 : 1.65) / maximum;
            model.scale.setScalar(fit);
            model.position.set(-center.x * fit, -center.y * fit, -center.z * fit);
          }
          model.traverse((child) => {
            if (!child.isMesh) return;
            child.castShadow = placement.shadows !== false;
            child.receiveShadow = placement.shadows !== false;
          });
          holder.add(model);
          anchor.parent.add(holder);
          entry.grapoBrickEquipmentHolders.push(holder);
          this.applyWebGLMaterial(entry.group, sprite);
          this.dirty = true;
          this.requestRender(true);
        }, () => {
          // O avatar continua utilizável mesmo se apenas um acessório estiver corrompido.
        });
      });
    }

    animationCostume(sprite) {
      return sprite?.costumes?.[Number(sprite.costumeIndex) || 0] || null;
    }

    embeddedAnimationClip(entry, activeId) {
      if (!entry?.animationClips?.length) return null;
      const value = String(activeId || "");
      if (value === "primeira") return entry.animationClips[0] || null;
      if (value.startsWith("embedded:")) {
        const index = Number(value.slice("embedded:".length));
        return Number.isInteger(index) ? entry.animationClips[index] || null : null;
      }
      return entry.animationClips.find((clip) => clip?.name === value) || null;
    }

    syncWebGLAnimation(sprite, entry, force = false) {
      if (!entry?.mixer) return;
      const costume = this.animationCostume(sprite);
      const activeId = String(costume?.activeAnimationId || "");
      const playToken = Number(costume?.animationPlayToken) || 0;
      const playing = costume?.animationPlaying !== false && Boolean(activeId);
      const loop = costume?.animationLoop !== false;
      const signature = [activeId, playing, loop, playToken].join("|");
      if (!force && entry.animationSignature === signature) return;
      entry.animationSignature = signature;
      entry.animationPlayToken = playToken;

      const clip = playing ? this.embeddedAnimationClip(entry, activeId) : null;
      if (!clip) {
        entry.activeAnimationAction?.fadeOut?.(.1);
        entry.activeAnimationAction = null;
        entry.animationPlaying = false;
        this.resolveWebGLAnimationWaiters(entry);
        this.dirty = true;
        return;
      }

      const previous = entry.activeAnimationAction;
      const action = entry.mixer.clipAction(clip);
      action.enabled = true;
      action.clampWhenFinished = !loop;
      action.setLoop(loop ? this.THREE.LoopRepeat : this.THREE.LoopOnce, loop ? Infinity : 1);
      action.setEffectiveTimeScale(Number(entry.animationSpeed) || 1);
      action.setEffectiveWeight(1);
      action.reset();
      action.play();
      if (previous && previous !== action) {
        action.crossFadeFrom(previous, .14, true);
      }
      entry.activeAnimationAction = action;
      entry.animationPlaying = true;
      entry.activeAnimationId = activeId;
      this.dirty = true;
    }

    hasActiveWebGLAnimations() {
      if (!this.webgl?.objects) return false;
      if (this.grapoBrickShatters?.length) return true;
      const performanceSettings = this.runtimePerformanceSettings();
      for (const entry of this.webgl.objects.values()) {
        if (entry?.mixer && entry.animationPlaying && (!performanceSettings.cull3D || entry.group?.visible !== false)) return true;
      }
      return false;
    }

    updateWebGLAnimations(now = performance.now?.() || Date.now()) {
      const previous = Number(this.lastWebGLAnimationTime) || now;
      const delta = clamp((now - previous) / 1000, 0, .1);
      this.lastWebGLAnimationTime = now;
      if (delta <= 0) return;
      const performanceSettings = this.runtimePerformanceSettings();
      this.webgl?.objects?.forEach((entry) => {
        if (!entry?.mixer || !entry.animationPlaying) return;
        if (performanceSettings.cull3D && entry.group?.visible === false) return;
        entry.mixer.update(delta);
      });
    }

    cloneGrapoBrickShatterPart(source) {
      if (!source || !this.THREE) return null;
      const clone = source.clone(true);
      clone.traverse((child) => {
        if (!child.isMesh) return;
        if (child.geometry?.clone) child.geometry = child.geometry.clone();
        if (Array.isArray(child.material)) child.material = child.material.map((material) => material?.clone?.() || material);
        else if (child.material?.clone) child.material = child.material.clone();
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        materials.forEach((material) => {
          if (!material) return;
          material.userData = { ...(material.userData || {}), grapoShatterOpacity: Number(material.opacity ?? 1) };
          material.transparent = true;
        });
        child.castShadow = true;
        child.receiveShadow = true;
      });
      const position = new this.THREE.Vector3();
      const quaternion = new this.THREE.Quaternion();
      const scale = new this.THREE.Vector3();
      source.updateMatrixWorld?.(true);
      source.matrixWorld.decompose(position, quaternion, scale);
      clone.position.copy(position);
      clone.quaternion.copy(quaternion);
      clone.scale.copy(scale);
      clone.updateMatrixWorld?.(true);
      return clone;
    }

    shatterGrapoBrick(spriteId, options = {}) {
      const entry = this.webgl?.objects?.get(spriteId);
      const avatar = entry?.animationRoot;
      const root = this.webgl?.deathEffectsRoot;
      if (!entry?.loaded || !avatar || !root) return false;
      entry.group.updateMatrixWorld?.(true);
      avatar.updateMatrixWorld?.(true);
      const center = new this.THREE.Vector3();
      entry.group.getWorldPosition(center);
      const partNames = ["Head", "Torso", "LeftArm", "RightArm", "LeftLeg", "RightLeg"];
      const pieces = [];
      partNames.forEach((name, index) => {
        const source = avatar.getObjectByName?.(name);
        const object = this.cloneGrapoBrickShatterPart(source);
        if (!object) return;
        root.add(object);
        const awayX = object.position.x - center.x;
        const awayZ = object.position.z - center.z;
        const angle = Math.atan2(awayZ, awayX) + (Math.random() - .5) * .8;
        const outward = 9 + Math.random() * 8;
        const bounds = new this.THREE.Box3().setFromObject(object);
        const size = bounds.getSize(new this.THREE.Vector3());
        pieces.push({
          object,
          velocity: new this.THREE.Vector3(Math.cos(angle) * outward, 13 + Math.random() * 9 + (index === 0 ? 4 : 0), Math.sin(angle) * outward),
          angular: new this.THREE.Vector3((Math.random() - .5) * 7, (Math.random() - .5) * 8, (Math.random() - .5) * 7),
          floorOffset: Math.max(.4, size.y * .22),
          bounces: 0
        });
      });
      if (!pieces.length) return false;
      const now = performance.now?.() || Date.now();
      this.grapoBrickShatters.push({
        spriteId: String(spriteId),
        pieces,
        createdAt: now,
        lastAt: now,
        duration: clamp(options.duration || 2800, 600, 10000)
      });
      this.dirty = true;
      this.requestRender(true);
      return true;
    }

    updateGrapoBrickShatters(now = performance.now?.() || Date.now()) {
      if (!this.grapoBrickShatters?.length || !this.webgl) return;
      const floorY = Number(this.project?.threeD?.terrain?.baseY);
      const floor = Number.isFinite(floorY) ? floorY : -10;
      const active = [];
      this.grapoBrickShatters.forEach((effect) => {
        const elapsed = now - effect.createdAt;
        const delta = clamp((now - effect.lastAt) / 1000, 0, .05);
        effect.lastAt = now;
        if (elapsed >= effect.duration) {
          effect.pieces.forEach(({ object }) => {
            object.parent?.remove?.(object);
            this.disposeWebGLObject(object);
          });
          return;
        }
        const fade = elapsed > effect.duration - 500 ? clamp((effect.duration - elapsed) / 500, 0, 1) : 1;
        effect.pieces.forEach((piece) => {
          piece.velocity.y -= 38 * delta;
          piece.object.position.addScaledVector(piece.velocity, delta);
          piece.object.rotation.x += piece.angular.x * delta;
          piece.object.rotation.y += piece.angular.y * delta;
          piece.object.rotation.z += piece.angular.z * delta;
          const minimumY = floor + piece.floorOffset;
          if (piece.object.position.y < minimumY) {
            piece.object.position.y = minimumY;
            if (Math.abs(piece.velocity.y) > 1.2 && piece.bounces < 3) {
              piece.velocity.y = Math.abs(piece.velocity.y) * .32;
              piece.velocity.x *= .72;
              piece.velocity.z *= .72;
              piece.angular.multiplyScalar(.72);
              piece.bounces += 1;
            } else {
              piece.velocity.y = 0;
              piece.velocity.x *= Math.max(0, 1 - delta * 5);
              piece.velocity.z *= Math.max(0, 1 - delta * 5);
              piece.angular.multiplyScalar(Math.max(0, 1 - delta * 6));
            }
          }
          piece.object.traverse((child) => {
            if (!child.isMesh) return;
            (Array.isArray(child.material) ? child.material : [child.material]).forEach((material) => {
              if (!material) return;
              material.opacity = (Number(material.userData?.grapoShatterOpacity) || 1) * fade;
            });
          });
        });
        active.push(effect);
      });
      this.grapoBrickShatters = active;
      this.dirty = true;
    }

    clearGrapoBrickShatters() {
      (this.grapoBrickShatters || []).forEach((effect) => effect.pieces.forEach(({ object }) => {
        object.parent?.remove?.(object);
        this.disposeWebGLObject(object);
      }));
      this.grapoBrickShatters = [];
      this.dirty = true;
    }

    resolveWebGLAnimationWaiters(entry) {
      const waiters = Array.isArray(entry?.animationWaiters) ? entry.animationWaiters.splice(0) : [];
      waiters.forEach((waiter) => waiter?.());
    }

    disposeWebGLAnimation(entry) {
      if (!entry) return;
      entry.mixer?.stopAllAction?.();
      if (entry.mixer && entry.animationRoot) entry.mixer.uncacheRoot?.(entry.animationRoot);
      entry.mixer = null;
      entry.animationRoot = null;
      entry.animationClips = [];
      entry.animationSignature = "";
      entry.activeAnimationAction = null;
      entry.animationPlaying = false;
      this.resolveWebGLAnimationWaiters(entry);
    }

    syncWebGLModelPlaceholder(sprite, entry) {
      const bounds = sprite?.threeD?.bounds || { x: 0, y: 27.5, z: 0, width: 35, height: 55, depth: 35 };
      if (!entry.placeholder) {
        const material = new this.THREE.MeshStandardMaterial({ color: 0x93c5fd, roughness: 0.74, metalness: 0, transparent: true, opacity: 0.82 });
        entry.placeholder = new this.THREE.Mesh(new this.THREE.BoxBufferGeometry(1, 1, 1), material);
        entry.group.add(entry.placeholder);
      }
      entry.placeholder.visible = true;
      entry.placeholder.position.set(Number(bounds.x) || 0, Number(bounds.y) || 27.5, Number(bounds.z) || 0);
      entry.placeholder.scale.set(Math.max(1, Number(bounds.width) || 35), Math.max(1, Number(bounds.height) || 55), Math.max(1, Number(bounds.depth) || 35));
      entry.renderBounds = bounds;
      this.dirty = true;
    }

    captureWebGLMeshBounds(group) {
      const THREE = this.THREE;
      const meshBounds = [];
      group.traverse((object) => {
        if (!object.isMesh || meshBounds.length >= 2048) return;
        const box = new THREE.Box3().setFromObject(object);
        const size = box.getSize(new THREE.Vector3());
        if (![box.min.x, box.max.x, box.min.y, box.max.y, box.min.z, box.max.z, size.x, size.y, size.z].every(Number.isFinite)) return;
        if (Math.max(size.x, size.y, size.z) <= 0.0001) return;
        meshBounds.push({ minX: box.min.x, maxX: box.max.x, minY: box.min.y, maxY: box.max.y, minZ: box.min.z, maxZ: box.max.z, width: size.x, height: size.y, depth: size.z });
      });
      return meshBounds;
    }

    applyWebGLModelScale(sprite, entry) {
      const root = entry?.modelRoot;
      const bounds = entry?.rawBounds;
      if (!root || !bounds) return sprite.threeD?.bounds || { x: 0, y: 27.5, z: 0, width: 35, height: 55, depth: 35 };
      const desired = Math.max(35, (Number(sprite.threeD?.scale) || 100) * 0.55) * Math.max(0.01, (Number(sprite.size) || 100) / 100);
      const scale = desired / Math.max(bounds.largest || 0, 0.0001);
      const scaleX = scale * Math.max(0.05, Number(sprite.scale3D?.x) || 1);
      const scaleY = scale * Math.max(0.05, Number(sprite.scale3D?.y) || 1);
      const scaleZ = scale * Math.max(0.05, Number(sprite.scale3D?.z) || 1);
      if (typeof root.scale.set === "function") root.scale.set(scaleX, scaleY, scaleZ);
      else if (typeof root.scale.setScalar === "function") root.scale.setScalar(scale);
      root.position.set(-(bounds.minX + bounds.maxX) * scaleX / 2, -bounds.minY * scaleY, -(bounds.minZ + bounds.maxZ) * scaleZ / 2);
      const width = bounds.width * scaleX;
      const height = bounds.height * scaleY;
      const depth = bounds.depth * scaleZ;
      entry.renderBounds = { x: 0, y: height / 2, z: 0, width, height, depth };
      const centerX = (bounds.minX + bounds.maxX) / 2;
      const centerZ = (bounds.minZ + bounds.maxZ) / 2;
      entry.renderMeshBounds = (entry.rawMeshBounds || []).map((part) => {
        const partWidth = Math.max(0.01, (Number(part.width) || 0) * scaleX);
        const partHeight = Math.max(0.01, (Number(part.height) || 0) * scaleY);
        const partDepth = Math.max(0.01, (Number(part.depth) || 0) * scaleZ);
        return {
          x: (((Number(part.minX) || 0) + (Number(part.maxX) || 0)) / 2 - centerX) * scaleX,
          y: (((Number(part.minY) || 0) + (Number(part.maxY) || 0)) / 2 - bounds.minY) * scaleY,
          z: (((Number(part.minZ) || 0) + (Number(part.maxZ) || 0)) / 2 - centerZ) * scaleZ,
          width: partWidth,
          height: partHeight,
          depth: partDepth
        };
      }).filter((part) => part.width > 0 && part.height > 0 && part.depth > 0);
      return entry.renderBounds;
    }

    removeWebGLColliderOverlay(entry) {
      if (!entry?.colliderOverlay) return;
      entry.group?.remove?.(entry.colliderOverlay);
      this.disposeWebGLObject(entry.colliderOverlay);
      entry.colliderOverlay = null;
      entry.colliderSignature = "";
    }

    clearWebGLColliderOverlays() {
      this.webgl?.objects?.forEach((entry) => this.removeWebGLColliderOverlay(entry));
      if (this.webgl) this.webgl.colliderSignature = "";
    }

    syncWebGLColliderOverlay() {
      const stage = this.webgl;
      const editor = this.colliderEditor;
      const sprite = editor?.open && editor.showSolid !== false
        ? this.sprites.find((item) => item?.id === editor.spriteId && item?.threeD?.type && item.visible !== false && item.threeD.visible !== false)
        : null;
      if (!stage || !sprite) {
        this.clearWebGLColliderOverlays();
        return;
      }
      const entry = stage.objects.get(sprite.id);
      if (!entry?.group) {
        this.clearWebGLColliderOverlays();
        return;
      }
      stage.objects.forEach((otherEntry, id) => {
        if (id !== sprite.id) this.removeWebGLColliderOverlay(otherEntry);
      });
      const colliders = Array.isArray(sprite.threeD?.colliders) ? sprite.threeD.colliders : [];
      const signature = JSON.stringify({
        spriteId: sprite.id,
        selectedId: editor.selectedId || "",
        size: Number(sprite.size) || 100,
        scale3D: sprite.scale3D || { x: 1, y: 1, z: 1 },
        colliders: colliders.map((collider) => [
          collider.id, collider.type, collider.x, collider.y, collider.z,
          collider.width, collider.height, collider.depth
        ])
      });
      if (entry.colliderOverlay && entry.colliderSignature === signature) return;
      this.removeWebGLColliderOverlay(entry);
      const overlay = new this.THREE.Group();
      overlay.userData.colliderOverlay = true;
      overlay.userData.spriteId = sprite.id;
      const scale = Math.max(0.000001, Math.abs(Number(sprite.size) || 100) / 100);
      const axisScale = {
        x: scale * Math.max(0.05, Math.abs(Number(sprite.scale3D?.x) || 1)),
        y: scale * Math.max(0.05, Math.abs(Number(sprite.scale3D?.y) || 1)),
        z: scale * Math.max(0.05, Math.abs(Number(sprite.scale3D?.z) || 1))
      };
      colliders.forEach((collider) => {
        const line = this.createWebGLColliderLine(collider, collider.id === editor.selectedId, axisScale);
        if (line) overlay.add(line);
      });
      entry.group.add(overlay);
      entry.colliderOverlay = overlay;
      entry.colliderSignature = signature;
      stage.colliderSignature = signature;
      this.dirty = true;
    }

    createWebGLColliderLine(collider, selected, scale) {
      const THREE = this.THREE;
      const axis = typeof scale === "object" ? scale : { x: scale, y: scale, z: scale };
      const width = Math.max(0.01, (Number(collider.width) || 1) * axis.x);
      const height = Math.max(0.01, (Number(collider.height) || 1) * axis.y);
      const depth = Math.max(0.01, (Number(collider.depth) || 1) * axis.z);
      let geometry;
      const type = String(collider.type || "box");
      if (type === "sphere") {
        geometry = new THREE.SphereBufferGeometry(Math.min(width, height, depth) / 2, 16, 10);
      } else if (type === "cylinder") {
        geometry = new THREE.CylinderBufferGeometry(Math.min(width, depth) / 2, Math.min(width, depth) / 2, height, 16, 1, true);
      } else {
        geometry = new THREE.BoxBufferGeometry(width, height, depth);
      }
      const edges = new THREE.EdgesGeometry(geometry);
      geometry.dispose?.();
      const material = new THREE.LineBasicMaterial({ color: selected ? 0x2563eb : 0x06b6d4, transparent: true, opacity: selected ? 0.98 : 0.72, depthTest: false, depthWrite: false });
      const line = new THREE.LineSegments(edges, material);
      line.renderOrder = 1100;
      line.position.set((Number(collider.x) || 0) * axis.x, (Number(collider.y) || 0) * axis.y, (Number(collider.z) || 0) * axis.z);
      line.userData.colliderOverlay = true;
      line.userData.colliderId = collider.id || "";
      return line;
    }

    prepareWebGLModel(group) {
      const performanceSettings = this.runtimePerformanceSettings();
      const maxAnisotropy = Math.min(
        this.webgl?.renderer?.capabilities?.getMaxAnisotropy?.() || 1,
        performanceSettings.anisotropy
      );
      group.traverse((object) => {
        if (!object.isMesh) return;
        object.frustumCulled = !object.isSkinnedMesh;
        object.castShadow = object.castShadow !== false;
        object.receiveShadow = object.receiveShadow !== false;
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => {
          if (!material) return;
          const maps = ["map", "emissiveMap", "aoMap", "roughnessMap", "metalnessMap", "normalMap"];
          maps.forEach((key) => {
            const texture = material[key];
            if (!texture) return;
            if (key === "map" || key === "emissiveMap") texture.encoding = this.THREE.sRGBEncoding;
            texture.anisotropy = Math.max(texture.anisotropy || 1, Math.min(maxAnisotropy, 8));
            texture.needsUpdate = true;
          });
          material.userData = material.userData || {};
          if (!material.userData.realmsOriginal) {
            material.userData.realmsOriginal = {
              color: material.color?.clone?.() || null,
              map: material.map || null,
              opacity: material.opacity,
              transparent: material.transparent,
              depthWrite: material.depthWrite
            };
          }
          material.needsUpdate = true;
        });
      });
    }

    applyWebGLShadowFlags(sprite, entry) {
      if (!entry?.group) return;
      const shadowsAllowed = this.runtimePerformanceSettings().shadows;
      const castShadow = shadowsAllowed && sprite?.threeD?.castShadow !== false;
      const receiveShadow = shadowsAllowed && sprite?.threeD?.receiveShadow !== false;
      const signature = `${castShadow}:${receiveShadow}`;
      const shadowTarget = entry.modelRoot || entry.placeholder || entry.group;
      if (entry.shadowSignature === signature && entry.shadowTarget === shadowTarget) return;
      entry.shadowSignature = signature;
      entry.shadowTarget = shadowTarget;
      entry.group.traverse((object) => {
        if (!object.isMesh) return;
        object.castShadow = castShadow;
        object.receiveShadow = receiveShadow;
      });
      if (entry.placeholder?.isMesh) {
        entry.placeholder.castShadow = castShadow;
        entry.placeholder.receiveShadow = receiveShadow;
      }
    }

    syncWebGLShape(sprite, entry) {
      const THREE = this.THREE;
      const shape = sprite.threeD || {};
      const type = String(shape.type || "cube");
      if (!entry.placeholder || entry.placeholder.userData?.shapeType !== type) {
        this.disposeWebGLMirrorReflection(entry);
        if (entry.placeholder) {
          entry.group.remove(entry.placeholder);
          this.disposeWebGLObject(entry.placeholder);
        }
        let geometry;
        if (type === "sphere") geometry = new THREE.SphereBufferGeometry(1, 28, 18);
        else if (type === "cylinder" || type === "capsule") geometry = new THREE.CylinderBufferGeometry(1, 1, 1, 28);
        else if (type === "cone") geometry = new THREE.ConeBufferGeometry(1, 1, 28);
        else if (type === "pyramid") { geometry = new THREE.ConeBufferGeometry(Math.SQRT1_2, 1, 4); geometry.rotateY(Math.PI / 4); }
        else if (type === "mirror") geometry = new THREE.PlaneBufferGeometry(1, 1);
        else geometry = new THREE.BoxBufferGeometry(1, 1, 1);
        const material = new THREE.MeshStandardMaterial({ color: this.spriteColor(sprite), roughness: 0.7, side: type === "mirror" ? THREE.DoubleSide : THREE.FrontSide });
        entry.placeholder = new THREE.Mesh(geometry, material);
        entry.placeholder.userData.shapeType = type;
        entry.group.add(entry.placeholder);
      }
      const uniform = Math.max(0.01, Math.abs(Number(sprite.size) || 100) / 100);
      const axisX = Math.max(0.05, Math.abs(Number(sprite.scale3D?.x) || 1));
      const axisY = Math.max(0.05, Math.abs(Number(sprite.scale3D?.y) || 1));
      const axisZ = Math.max(0.05, Math.abs(Number(sprite.scale3D?.z) || 1));
      const sx = uniform * axisX;
      const sy = uniform * axisY;
      const sz = uniform * axisZ;
      const size = Math.max(1, Number(shape.size) || 60);
      const radius = Math.max(1, Number(shape.radius) || Number(shape.size) || 50);
      const height = Math.max(1, Number(shape.height) || size);
      entry.placeholder.position.set(0, 0, 0);
      if (type === "sphere") {
        entry.placeholder.scale.set(radius * sx, radius * sy, radius * sz);
      } else if (type === "cylinder" || type === "capsule" || type === "cone") {
        entry.placeholder.scale.set(radius * sx, height * sy, radius * sz);
        entry.placeholder.position.y = height * sy / 2;
      } else if (type === "pyramid") {
        entry.placeholder.scale.set(size * sx, height * sy, size * sz);
        entry.placeholder.position.y = height * sy / 2;
      } else if (type === "plane") {
        const width = Math.max(1, Number(shape.width) || size);
        const depth = Math.max(1, Number(shape.depth) || size);
        entry.placeholder.scale.set(width * sx, Math.max(0.5, sy), depth * sz);
      } else if (type === "mirror") {
        entry.placeholder.scale.set(size * sx, height * sy, 1);
        entry.placeholder.position.y = height * sy / 2;
      } else {
        const width = Math.max(1, Number(shape.bounds?.width) || size);
        const boxHeight = Math.max(1, Number(shape.bounds?.height) || height || size);
        const depth = Math.max(1, Number(shape.bounds?.depth) || size);
        entry.placeholder.scale.set(width * sx, boxHeight * sy, depth * sz);
        entry.placeholder.position.y = boxHeight * sy / 2;
      }
      entry.placeholder.material.color.set(this.spriteColor(sprite));
      entry.placeholder.material.opacity = this.spriteOpacity({ sprite, center: entry.group.position }, { eye: { x: 0, y: 0, z: 0 } });
      entry.placeholder.material.transparent = entry.placeholder.material.opacity < 1;
      if (type === "mirror") this.ensureWebGLMirrorReflection(entry, sprite);
      else this.disposeWebGLMirrorReflection(entry);
    }

    disposeWebGLMirrorReflection(entry) {
      const reflection = entry?.mirrorReflection;
      if (!reflection) return;
      if (entry.placeholder?.material?.envMap === reflection.target?.texture) {
        entry.placeholder.material.envMap = null;
        entry.placeholder.material.needsUpdate = true;
      }
      reflection.camera?.parent?.remove?.(reflection.camera);
      reflection.target?.dispose?.();
      entry.mirrorReflection = null;
    }

    ensureWebGLMirrorReflection(entry, sprite) {
      const THREE = this.THREE;
      const stage = this.webgl;
      const material = entry?.placeholder?.material;
      if (!stage || !material || !THREE?.WebGLCubeRenderTarget || !THREE?.CubeCamera) return;
      const config = sprite?.threeD?.mirror || sprite?.mirror || {};
      const enabled = config.enabled !== false && config.reflect3D !== false;
      if (!enabled) {
        this.disposeWebGLMirrorReflection(entry);
        material.color.set(config.tint || this.spriteColor(sprite));
        material.metalness = 0.15;
        material.roughness = 0.45;
        material.needsUpdate = true;
        return;
      }
      const range = Math.max(40, Math.min(3000, Number(config.range) || 900));
      if (!entry.mirrorReflection || entry.mirrorReflection.range !== range) {
        this.disposeWebGLMirrorReflection(entry);
        const target = new THREE.WebGLCubeRenderTarget(128, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
        target.texture.encoding = THREE.sRGBEncoding;
        const camera = new THREE.CubeCamera(0.1, range, target);
        stage.scene.add(camera);
        entry.mirrorReflection = { target, camera, range };
      }
      const reflection = entry.mirrorReflection;
      material.envMap = reflection.target.texture;
      material.envMapIntensity = Math.max(0, Math.min(2, (Number(config.strength) || 78) / 55));
      material.color.set(config.tint || "#dff7ff");
      material.metalness = 1;
      material.roughness = Math.max(0.02, Math.min(0.65, (Number(config.blur) || 0) / 18));
      material.opacity = Math.max(0.05, Math.min(1, (Number(config.opacity) || 82) / 100));
      material.transparent = material.opacity < 0.999;
      material.needsUpdate = true;
    }

    updateWebGLMirrorReflections() {
      const stage = this.webgl;
      if (!stage) return;
      const worldPosition = new this.THREE.Vector3();
      this.sprites.forEach((sprite) => {
        if (sprite?.visible === false || sprite?.threeD?.visible === false || sprite?.threeD?.type !== "mirror") return;
        const entry = stage.objects.get(sprite.id);
        if (!entry?.placeholder) return;
        this.ensureWebGLMirrorReflection(entry, sprite);
        const reflection = entry.mirrorReflection;
        if (!reflection) return;
        entry.group.updateMatrixWorld(true);
        entry.placeholder.getWorldPosition(worldPosition);
        reflection.camera.position.copy(worldPosition);
        const wasVisible = entry.group.visible;
        entry.group.visible = false;
        reflection.camera.update(stage.renderer, stage.scene);
        entry.group.visible = wasVisible;
      });
    }
    webGLMaterialSignature(sprite) {
      const material = sprite?.threeD?.material || {};
      return [
        material.colorMode, material.color, material.opacity, sourceStamp(material.textureSrc), material.textureMode,
        material.repeatX, material.repeatY, material.scale, material.offsetX, material.offsetY,
        material.rotation, material.filter, material.smoothing,
        this.project?.runtime?.texturesHidden, this.project?.runtime?.textureColor
      ].join("|");
    }

    applyWebGLMaterialIfNeeded(entry, sprite, force = false) {
      const signature = this.webGLMaterialSignature(sprite);
      if (!force && entry.materialSignature === signature) return;
      entry.materialSignature = signature;
      this.applyWebGLMaterial(entry.group, sprite);
    }

    applyWebGLMaterial(group, sprite) {
      const config = sprite.threeD?.material || {};
      const hideTextures = this.project?.runtime?.texturesHidden === true;
      const hideTextureColor = color(this.project?.runtime?.textureColor, "#808080");
      group.traverse((object) => {
        if (!object.isMesh) return;
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => {
          if (!material) return;
          const original = material.userData?.realmsOriginal;
          if (original) {
            if (original.color && material.color) material.color.copy(original.color);
            material.map = original.map || null;
            material.transparent = original.transparent;
            material.depthWrite = original.depthWrite;
          }
          if (hideTextures) {
            material.map = null;
            material.color?.set(hideTextureColor);
          } else if (config.textureSrc) {
            const texture = this.webglTexture(config.textureSrc, config);
            if (texture) material.map = texture;
          }
          if (config.colorMode === "custom") material.color?.set(this.spriteColor(sprite));
          const originalOpacity = Number.isFinite(Number(original?.opacity)) ? Number(original.opacity) : (Number.isFinite(Number(material.opacity)) ? Number(material.opacity) : 1);
          material.opacity = originalOpacity * (clamp(Number(config.opacity ?? 100), 0, 100) / 100);
          material.transparent = Boolean(original?.transparent) || material.opacity < 0.999;
          material.depthWrite = material.transparent ? false : (original?.depthWrite ?? true);
          material.needsUpdate = true;
        });
      });
    }

    webglTexture(source, config = {}) {
      const src = String(source || "");
      if (!src) return null;
      let record = this.webgl.customTextureCache.get(src);
      if (record?.texture) {
        this.configureWebGLObjectTexture(record.texture, config);
        return record.texture;
      }
      if (record?.loading) return null;
      record = { loading: true, texture: null };
      this.webgl.customTextureCache.set(src, record);
      this.webgl.textureLoader.load(src, (texture) => {
        record.loading = false;
        record.texture = texture;
        texture.encoding = this.THREE.sRGBEncoding;
        this.configureWebGLObjectTexture(texture, config);
        this.webgl.objects.forEach((entry) => { entry.materialSignature = ""; });
        this.dirty = true;
      }, undefined, () => {
        this.webgl.customTextureCache.delete(src);
      });
      return null;
    }

    configureWebGLObjectTexture(texture, config = {}) {
      const THREE = this.THREE;
      const mode = config.textureMode || "repeat";
      const repeating = mode === "repeat";
      texture.wrapS = texture.wrapT = repeating ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
      texture.repeat.set(repeating ? Math.max(0.001, Number(config.repeatX) || 1) : 1, repeating ? Math.max(0.001, Number(config.repeatY) || 1) : 1);
      texture.offset.set((Number(config.offsetX) || 0) / 100, (Number(config.offsetY) || 0) / 100);
      texture.center.set(0.5, 0.5);
      texture.rotation = (Number(config.rotation) || 0) * DEG;
      texture.magFilter = config.filter === "nearest" || config.smoothing === false ? THREE.NearestFilter : THREE.LinearFilter;
      texture.minFilter = config.filter === "nearest" || config.smoothing === false ? THREE.NearestFilter : THREE.LinearMipmapLinearFilter;
      texture.needsUpdate = true;
    }

    disposeWebGLObject(object) {
      object.traverse?.((item) => { item.geometry?.dispose?.(); (Array.isArray(item.material) ? item.material : [item.material]).forEach((material) => material?.dispose?.()); });
    }

    notifyModelBounds() {
      this.sprites.forEach((sprite) => {
        if (sprite?.threeD?.type !== "model") return;
        const source = this.modelSource(sprite);
        if (this.modelNotified.get(sprite.id) === source) return;
        this.modelNotified.set(sprite.id, source);
        const geometry = this.modelGeometry(sprite);
        if (!geometry) {
          this.hooks.onModelError?.({ spriteId: sprite.id, message: "Formato invalido, FBX nao suportado ou GLTF com arquivos externos." });
          return;
        }
        const metrics = this.modelMetrics(sprite, geometry);
        const meshBounds = this.modelMeshBounds(geometry, metrics);
        this.hooks.onModelLoaded?.({
          spriteId: sprite.id,
          bounds: { x: 0, y: metrics.height / 2, z: 0, width: metrics.width, height: metrics.height, depth: metrics.depth },
          meshBounds: meshBounds.length ? meshBounds : [{ x: 0, y: metrics.height / 2, z: 0, width: metrics.width, height: metrics.height, depth: metrics.depth }],
          animationNames: geometry?.animationNames || []
        });
      });
    }

    modelSource(sprite) {
      const costume = sprite?.costumes?.[Number(sprite.costumeIndex) || 0];
      return String((costume?.kind === "model3d" && costume.modelSrc) ? costume.modelSrc : sprite?.threeD?.modelSrc || "");
    }

    modelGeometry(sprite) {
      const source = this.modelSource(sprite);
      if (!source) return null;
      const key = String(sprite?.threeD?.modelId || sprite?.id || source.slice(0, 128));
      const cached = this.modelCache.get(key);
      if (!cached || cached.source !== source) this.modelCache.set(key, { source, geometry: parseModelSource(source) });
      return this.modelCache.get(key)?.geometry || null;
    }

    modelMetrics(sprite, geometry) {
      const fallback = Math.max(35, (Number(sprite?.threeD?.scale) || 100) * 0.55) * Math.max(0.01, (Number(sprite?.size) || 100) / 100);
      const bounds = geometry?.bounds;
      const axis = { x: Math.max(0.05, Number(sprite?.scale3D?.x) || 1), y: Math.max(0.05, Number(sprite?.scale3D?.y) || 1), z: Math.max(0.05, Number(sprite?.scale3D?.z) || 1) };
      if (!bounds) return { size: fallback, width: fallback * 0.7 * axis.x, height: fallback * 1.65 * axis.y, depth: fallback * 0.45 * axis.z, scale: 1, scaleX: axis.x, scaleY: axis.y, scaleZ: axis.z, centerX: 0, minY: 0, centerZ: 0 };
      const rawWidth = Math.max(0.0001, bounds.maxX - bounds.minX);
      const rawHeight = Math.max(0.0001, bounds.maxY - bounds.minY);
      const rawDepth = Math.max(0.0001, bounds.maxZ - bounds.minZ);
      const scale = fallback / Math.max(rawWidth, rawHeight, rawDepth);
      return {
        size: fallback, width: rawWidth * scale * axis.x, height: rawHeight * scale * axis.y, depth: rawDepth * scale * axis.z, scale, scaleX: scale * axis.x, scaleY: scale * axis.y, scaleZ: scale * axis.z,
        centerX: (bounds.minX + bounds.maxX) / 2, minY: bounds.minY, centerZ: (bounds.minZ + bounds.maxZ) / 2
      };
    }

    modelMeshBounds(geometry, metrics) {
      const parts = Array.isArray(geometry?.meshBounds) ? geometry.meshBounds : [];
      return parts.map((part) => ({
        x: (((Number(part.minX) || 0) + (Number(part.maxX) || 0)) / 2 - metrics.centerX) * (metrics.scaleX || metrics.scale),
        y: (((Number(part.minY) || 0) + (Number(part.maxY) || 0)) / 2 - metrics.minY) * (metrics.scaleY || metrics.scale),
        z: (((Number(part.minZ) || 0) + (Number(part.maxZ) || 0)) / 2 - metrics.centerZ) * (metrics.scaleZ || metrics.scale),
        width: Math.max(0.01, (Number(part.width) || 0) * (metrics.scaleX || metrics.scale)),
        height: Math.max(0.01, (Number(part.height) || 0) * (metrics.scaleY || metrics.scale)),
        depth: Math.max(0.01, (Number(part.depth) || 0) * (metrics.scaleZ || metrics.scale))
      })).filter((part) => part.width > 0 && part.height > 0 && part.depth > 0);
    }

    setTransformMode(mode) {
      this.transformMode = isTransformMode(mode) ? mode : "";
      this.dirty = true;
      if (this.webgl) this.updateWebGLSelectionOutline();
      this.render(true);
    }

    updateCamera(camera) {
      this.camera = { ...(camera || this.camera || {}) };
      this.dirty = true;
    }

    renderCameraFrame(camera, sprites) {
      this.updateCamera(camera);
      if (Array.isArray(sprites)) this.sprites = sprites;
      this.requestRender(true);
      return true;
    }

    render(force = false) {
      if (this.webgl && this.hasActiveWebGLAnimations()) this.dirty = true;
      if (!force && !this.dirty) return;
      this.dirty = false;
      this.renderQueued = false;
      this.renderForceQueued = false;
      this.renderVersion += 1;
      if (this.webgl) {
        this.renderWebGL();
        return;
      }
      const ctx = this.ctx;
      const display = this.displayRenderSize();
      const pixelRatio = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2);
      const targetWidth = Math.max(1, Math.round(display.width * pixelRatio));
      const targetHeight = Math.max(1, Math.round(display.height * pixelRatio));
      if (this.canvas.width !== targetWidth || this.canvas.height !== targetHeight) {
        this.canvas.width = targetWidth;
        this.canvas.height = targetHeight;
      }
      const width = this.canvas.width || 480;
      const height = this.canvas.height || 360;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.clearRect(0, 0, width, height);
      this.hitRegions = [];
      const view = this.viewState(width, height);
      this.drawSky(ctx, width, height);
      this.drawGround(ctx, view);
      this.drawSprites(ctx, view);
      this.drawEditorMarks(ctx, view);
    }

    requestRender(force = false) {
      this.dirty = true;
      this.renderForceQueued = this.renderForceQueued || force;
      if (this.renderQueued) return;
      this.renderQueued = true;
      const requestedAtVersion = this.renderVersion;
      const raf = window.requestAnimationFrame || ((callback) => setTimeout(callback, 16));
      raf(() => {
        const shouldForce = this.renderForceQueued;
        this.renderQueued = false;
        this.renderForceQueued = false;
        if (!this.dirty && this.renderVersion !== requestedAtVersion) return;
        this.render(shouldForce || this.dirty);
      });
    }

    renderWebGL() {
      const stage = this.webgl;
      const startedAt = performance.now?.() || Date.now();
      this.updateWebGLAnimations(startedAt);
      this.updateGrapoBrickShatters(startedAt);
      this.updateWebGLPixelRatio();
      const display = this.displayRenderSize();
      const expectedWidth = Math.max(1, Math.floor(display.width * (stage.pixelRatio || 1)));
      const expectedHeight = Math.max(1, Math.floor(display.height * (stage.pixelRatio || 1)));
      if (
        stage.renderWidth !== display.width ||
        stage.renderHeight !== display.height ||
        this.canvas.width !== expectedWidth ||
        this.canvas.height !== expectedHeight
      ) {
        stage.renderWidth = display.width;
        stage.renderHeight = display.height;
        stage.renderer.setSize(display.width, display.height, false);
      }
      const width = this.canvas.width || Math.max(1, Math.round(display.width * (stage.pixelRatio || 1)));
      const height = this.canvas.height || Math.max(1, Math.round(display.height * (stage.pixelRatio || 1)));
      const view = this.viewState(width, height);
      this.applyWebGLCamera(view, width, height);
      this.refreshWebGLHitRegions();
      if (stage.selectionTargetId) {
        const entry = stage.objects.get(stage.selectionTargetId);
        const sprite = this.sprites.find((item) => item?.id === stage.selectionTargetId);
        this.updateWebGLTransformGizmo(entry, this.webGLSelectionBounds(entry, sprite));
      }
      if (stage.sky?.visible) {
        const config = stage.skyConfig || {};
        if (config.positionMode === "world") stage.sky.position.set(Number(config.x) || 0, Number(config.y) || 0, Number(config.z) || 0);
        else stage.sky.position.copy(stage.camera.position);
      }
      this.updateWebGLMirrorReflections();
      stage.renderer.render(stage.scene, stage.camera);
      this.updateAdaptiveWebGLQuality((performance.now?.() || Date.now()) - startedAt);
    }

    updateAdaptiveWebGLQuality(renderMs) {
      const stage = this.webgl;
      const performanceSettings = this.runtimePerformanceSettings();
      if (!stage || !performanceSettings.dynamicQuality) return;
      const targetFrameMs = 1000 / performanceSettings.targetFps;
      if (renderMs > targetFrameMs * 0.9 && stage.pixelRatio > 0.65) {
        stage.slowFrameCount += 1;
        stage.fastFrameCount = 0;
        if (stage.slowFrameCount >= 4) {
          stage.adaptivePixelRatio = clamp((stage.adaptivePixelRatio || 1) * 0.86, 0.5, 1);
          stage.slowFrameCount = 0;
          this.dirty = true;
        }
      } else if (renderMs < targetFrameMs * 0.45 && (stage.adaptivePixelRatio || 1) < 1) {
        stage.fastFrameCount += 1;
        stage.slowFrameCount = 0;
        if (stage.fastFrameCount >= 120) {
          stage.adaptivePixelRatio = clamp((stage.adaptivePixelRatio || 1) + 0.08, 0.5, 1);
          stage.fastFrameCount = 0;
          this.dirty = true;
        }
      } else {
        stage.slowFrameCount = 0;
        stage.fastFrameCount = 0;
      }
    }

    applyWebGLCamera(view, width, height) {
      const camera = this.webgl.camera;
      camera.aspect = width / Math.max(1, height);
      camera.fov = clamp(Number(view.camera.fov) || 50, 20, 120);
      camera.near = 0.05;
      camera.far = 100000;
      camera.position.set(view.eye.x, view.eye.y, view.eye.z);
      camera.lookAt(view.target.x, view.target.y, view.target.z);
      camera.updateProjectionMatrix();
    }

    viewState(width, height) {
      const camera = this.camera || this.project?.threeD?.camera || {};
      const followed = this.followedSprite(camera);
      let target = followed
        ? vec(followed.x, (Number(followed.y) || 0) + (Number(camera.targetYOffset) || 0), Number(followed.z) || 0)
        : vec(camera.targetX, camera.targetY, camera.targetZ);
      let eye = vec(camera.x, camera.y, camera.z);
      const mode = camera.mode || "orbital";
      const smoothing = clamp(camera.followSmoothing, 0, .95);
      if ((mode === "seguir" || mode === "aim") && followed && smoothing > 0) {
        const key = String(camera.followSpriteId || followed.id || "follow");
        if (!this.smoothFollowTarget || this.smoothFollowKey !== key) {
          this.smoothFollowTarget = vec(target.x, target.y, target.z);
          this.smoothFollowKey = key;
        } else {
          this.smoothFollowTarget.x += (target.x - this.smoothFollowTarget.x) * smoothing;
          this.smoothFollowTarget.y += (target.y - this.smoothFollowTarget.y) * smoothing;
          this.smoothFollowTarget.z += (target.z - this.smoothFollowTarget.z) * smoothing;
        }
        target = vec(this.smoothFollowTarget.x, this.smoothFollowTarget.y, this.smoothFollowTarget.z);
      } else {
        this.smoothFollowTarget = null;
        this.smoothFollowKey = "";
      }
      const lookDirection = this.lookDirection(camera);
      if (mode === "fps" && followed) {
        const rightOffset = norm(cross(lookDirection, vec(0, 1, 0)));
        eye = vec(
          (Number(followed.x) || 0) + rightOffset.x * (Number(camera.sideOffset) || 0),
          (Number(followed.y) || 0) + (Number(camera.eyeHeight) || 30) + (Number(camera.heightOffset) || 0),
          (Number(followed.z) || 0) + rightOffset.z * (Number(camera.sideOffset) || 0)
        );
        target = vec(
          eye.x + lookDirection.x * 200,
          eye.y + lookDirection.y * 200,
          eye.z + lookDirection.z * 200
        );
      } else if ((mode === "seguir" || mode === "aim") && followed) {
        const distance = clamp(Number(camera.distance) || 120, 10, 2000);
        const rightOffset = norm(cross(lookDirection, vec(0, 1, 0)));
        const side = Number(camera.sideOffset) || 0;
        const heightOffset = Number(camera.heightOffset) || 0;
        const forwardOffset = Number(camera.forwardOffset) || 0;
        eye = vec(
          target.x - lookDirection.x * distance + rightOffset.x * side + lookDirection.x * forwardOffset,
          target.y - lookDirection.y * distance + heightOffset + lookDirection.y * forwardOffset,
          target.z - lookDirection.z * distance + rightOffset.z * side + lookDirection.z * forwardOffset
        );
      } else if (mode === "livre" && Number.isFinite(Number(camera.x))) {
        target = vec(
          eye.x + lookDirection.x * 200,
          eye.y + lookDirection.y * 200,
          eye.z + lookDirection.z * 200
        );
      } else {
        const yaw = (Number(camera.yaw) || 0) * DEG;
        const pitch = clamp(Number(camera.pitch) || 0, -89, 89) * DEG;
        const distance = clamp(Number(camera.distance) || 120, 10, 2000);
        eye = vec(
          target.x + Math.sin(yaw) * Math.cos(pitch) * distance,
          target.y + Math.sin(pitch) * distance,
          target.z + Math.cos(yaw) * Math.cos(pitch) * distance
        );
      }
      const forward = norm(sub(target, eye));
      const right = norm(cross(forward, vec(0, 1, 0)));
      const up = norm(cross(right, forward));
      const focal = (height * 0.5) / Math.tan(clamp(Number(camera.fov) || 50, 20, 120) * DEG * 0.5);
      return { width, height, camera, eye, target, forward, right, up, focal };
    }

    followedSprite(camera) {
      const id = String(camera?.followSpriteId || "");
      return this.sprites.find((sprite) => sprite?.id === id && sprite.visible !== false) || null;
    }

    lookDirection(camera) {
      const yaw = (Number(camera?.yaw) || 0) * DEG;
      const pitch = clamp(Number(camera?.pitch) || 0, -89, 89) * DEG;
      const horizontal = Math.cos(pitch);
      return norm(vec(
        -Math.sin(yaw) * horizontal,
        -Math.sin(pitch),
        -Math.cos(yaw) * horizontal
      ));
    }

    projectPoint(point, view) {
      const rel = sub(point, view.eye);
      const z = dot(rel, view.forward);
      if (z <= 0.05) return null;
      const x = dot(rel, view.right);
      const y = dot(rel, view.up);
      const scale = view.focal / z;
      return {
        x: view.width / 2 + x * scale,
        y: view.height / 2 - y * scale,
        z,
        scale
      };
    }

    drawSky(ctx, width, height) {
      const gradient = ctx.createLinearGradient(0, 0, 0, height);
      gradient.addColorStop(0, "#bde9ff");
      gradient.addColorStop(0.52, "#eef8ff");
      gradient.addColorStop(0.53, "#d8f1d8");
      gradient.addColorStop(1, "#9fcf94");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);
    }

    drawGround(ctx, view) {
      const terrain = this.project?.threeD?.terrain || {};
      const baseY = Number.isFinite(Number(terrain.baseY)) ? Number(terrain.baseY) : -10;
      const halfW = Math.max(240, (Number(terrain.width) || this.project?.world?.width || 960) / 2);
      const halfD = Math.max(180, (Number(terrain.depth) || this.project?.world?.height || 720) / 2);
      const groundColor = terrain.visualStyle === "custom" ? color(terrain.color, ROBLOX_BASEPLATE_COLOR) : ROBLOX_BASEPLATE_COLOR;
      const corners = [
        vec(-halfW, baseY, -halfD),
        vec(halfW, baseY, -halfD),
        vec(halfW, baseY, halfD),
        vec(-halfW, baseY, halfD)
      ].map((point) => this.projectPoint(point, view));
      if (corners.every(Boolean)) {
        this.poly(ctx, corners, groundColor, "rgba(15, 23, 42, 0.18)");
      }

      const gridStep = this.gridStep(Math.max(halfW, halfD));
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(15, 23, 42, 0.18)";
      for (let x = -halfW; x <= halfW; x += gridStep) {
        this.line3D(ctx, vec(x, baseY + 0.05, -halfD), vec(x, baseY + 0.05, halfD), view);
      }
      for (let z = -halfD; z <= halfD; z += gridStep) {
        this.line3D(ctx, vec(-halfW, baseY + 0.05, z), vec(halfW, baseY + 0.05, z), view);
      }
      this.line3D(ctx, vec(-halfW, baseY + 0.1, 0), vec(halfW, baseY + 0.1, 0), view, "#ef4444", 2);
      this.line3D(ctx, vec(0, baseY + 0.1, -halfD), vec(0, baseY + 0.1, halfD), view, "#2563eb", 2);
    }

    gridStep(size) {
      if (size > 4000) return 500;
      if (size > 1800) return 250;
      if (size > 800) return 100;
      return 50;
    }

    line3D(ctx, a, b, view, stroke = null, width = 1) {
      const pa = this.projectPoint(a, view);
      const pb = this.projectPoint(b, view);
      if (!pa || !pb) return;
      ctx.save();
      ctx.strokeStyle = stroke || ctx.strokeStyle;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
      ctx.restore();
    }

    poly(ctx, points, fill, stroke) {
      ctx.beginPath();
      points.forEach((point, index) => {
        if (index) ctx.lineTo(point.x, point.y);
        else ctx.moveTo(point.x, point.y);
      });
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.stroke();
      }
    }

    polyBatch(ctx, polygons, fill) {
      if (!polygons.length) return;
      ctx.beginPath();
      polygons.forEach((points) => {
        ctx.moveTo(points[0].x, points[0].y);
        for (let index = 1; index < points.length; index += 1) ctx.lineTo(points[index].x, points[index].y);
        ctx.closePath();
      });
      ctx.fillStyle = fill;
      ctx.fill();
    }

    drawSprites(ctx, view) {
      const records = this.sprites
        .filter((sprite) => sprite?.visible !== false && sprite?.threeD?.type && sprite.threeD.visible !== false)
        .map((sprite) => {
          const center = vec(sprite.x, sprite.y, Number(sprite.z) || 0);
          const projected = this.projectPoint(center, view);
          return projected ? { sprite, center, projected } : null;
        })
        .filter(Boolean)
        .sort((a, b) => b.projected.z - a.projected.z);

      records.forEach((record) => {
        const type = record.sprite.threeD.type;
        ctx.save();
        ctx.globalAlpha = this.spriteOpacity(record, view);
        if (type === "model") this.drawModelSprite(ctx, view, record);
        else if (type === "cube" || type === "camera" || type === "mirror") this.drawBoxSprite(ctx, view, record);
        else if (type === "sphere") this.drawSphereSprite(ctx, view, record);
        else if (type === "cylinder" || type === "capsule") this.drawCylinderSprite(ctx, view, record);
        else if (type === "pyramid" || type === "cone") this.drawPyramidSprite(ctx, view, record);
        else this.drawPlaneSprite(ctx, view, record);
        ctx.restore();
      });
    }

    spriteOpacity(record, view) {
      const materialOpacity = clamp(Number(record.sprite?.threeD?.material?.opacity ?? 100), 0, 100) / 100;
      if (this.project?.runtime?.running !== true || this.project?.threeD?.proximityTransparencyEnabled !== true) return materialOpacity;
      const distance = Math.hypot(record.center.x - view.eye.x, record.center.y - view.eye.y, record.center.z - view.eye.z);
      const threshold = Math.max(80, this.spriteSize(record.sprite) * 1.6);
      return materialOpacity * clamp(distance / threshold, 0.24, 1);
    }

    spriteColor(sprite) {
      return color(sprite?.threeD?.material?.color || sprite?.threeD?.color, "#4c97ff");
    }

    spriteFill(ctx, sprite, shadeAmount = 0) {
      const textureSrc = sprite?.threeD?.material?.textureSrc || "";
      const pattern = textureSrc ? this.texturePattern(ctx, textureSrc) : null;
      return pattern || shade(this.spriteColor(sprite), shadeAmount);
    }

    spriteSize(sprite) {
      const shape = sprite.threeD || {};
      if (shape.type === "sphere") return Math.max(2, Number(shape.radius) || Number(shape.size) || 50);
      if (shape.type === "cylinder" || shape.type === "capsule" || shape.type === "cone") return Math.max(2, Number(shape.radius) || Number(shape.size) || 45);
      if (shape.type === "model") return Math.max(10, (Number(shape.scale) || 100) * 0.55);
      return Math.max(2, Number(shape.size) || 60);
    }

    drawBoxSprite(ctx, view, record) {
      const { sprite, center } = record;
      const shape = sprite.threeD;
      const size = this.spriteSize(sprite);
      const w = shape.bounds?.width || size;
      const h = shape.bounds?.height || size;
      const d = shape.bounds?.depth || size;
      const y0 = center.y;
      const y1 = center.y + h;
      const corner = (x, y, z) => {
        const rotated = rotateY(x, z, sprite.direction);
        return this.projectPoint(vec(center.x + rotated.x, y, center.z + rotated.z), view);
      };
      const p = {
        a: corner(-w / 2, y0, -d / 2),
        b: corner(w / 2, y0, -d / 2),
        c: corner(w / 2, y0, d / 2),
        d: corner(-w / 2, y0, d / 2),
        e: corner(-w / 2, y1, -d / 2),
        f: corner(w / 2, y1, -d / 2),
        g: corner(w / 2, y1, d / 2),
        h: corner(-w / 2, y1, d / 2)
      };
      if (![p.a, p.b, p.c, p.d, p.e, p.f, p.g, p.h].every(Boolean)) return;
      this.poly(ctx, [p.e, p.f, p.g, p.h], this.spriteFill(ctx, sprite, 34), "rgba(15,23,42,.28)");
      this.poly(ctx, [p.a, p.b, p.f, p.e], this.spriteFill(ctx, sprite, -12), "rgba(15,23,42,.22)");
      this.poly(ctx, [p.b, p.c, p.g, p.f], this.spriteFill(ctx, sprite, 0), "rgba(15,23,42,.25)");
      this.poly(ctx, [p.c, p.d, p.h, p.g], this.spriteFill(ctx, sprite, -28), "rgba(15,23,42,.2)");
      this.registerHit(sprite, record.projected, Math.max(14, h * record.projected.scale * 0.6));
    }

    drawModelSprite(ctx, view, record) {
      const geometry = this.modelGeometry(record.sprite);
      const metrics = this.modelMetrics(record.sprite, geometry);
      if (!geometry?.triangles?.length) {
        this.drawBoxSprite(ctx, view, record);
        this.drawModelGlyph(ctx, record.projected, record.sprite.name);
        return;
      }
      const projected = [];
      for (let index = 0; index < geometry.vertices.length; index += 3) {
        projected.push(this.projectPoint(this.modelPoint(record.sprite, geometry.vertices[index], geometry.vertices[index + 1], geometry.vertices[index + 2], metrics), view));
      }
      const faces = [];
      for (let index = 0; index < geometry.triangles.length; index += 3) {
        const a = projected[geometry.triangles[index]];
        const b = projected[geometry.triangles[index + 1]];
        const c = projected[geometry.triangles[index + 2]];
        if (!a || !b || !c) continue;
        const faceIndex = index / 3;
        const ia = geometry.triangles[index], ib = geometry.triangles[index + 1], ic = geometry.triangles[index + 2];
        faces.push({
          a, b, c,
          uv: [geometry.uvs?.[ia * 2] || 0, geometry.uvs?.[ia * 2 + 1] || 0, geometry.uvs?.[ib * 2] || 0, geometry.uvs?.[ib * 2 + 1] || 0, geometry.uvs?.[ic * 2] || 0, geometry.uvs?.[ic * 2 + 1] || 0],
          z: (a.z + b.z + c.z) / 3, shade: faceIndex % 5, materialIndex: geometry.faceMaterials?.[faceIndex] || 0
        });
      }
      const override = record.sprite?.threeD?.material || {};
      const base = this.spriteColor(record.sprite);
      faces.sort((a, b) => b.z - a.z);
      let batchFill = null;
      let batchPolygons = [];
      const flushBatch = () => {
        if (batchPolygons.length) this.polyBatch(ctx, batchPolygons, batchFill);
        batchFill = null;
        batchPolygons = [];
      };
      for (let index = 0; index < faces.length; index += 1) {
        const face = faces[index];
        const material = geometry.materials?.[face.materialIndex] || geometry.materials?.[0];
        const textureSrc = override.textureSrc || (override.colorMode === "original" ? material?.textureSrc : "");
        if (textureSrc) {
          flushBatch();
          if (this.drawTexturedTriangle(ctx, face, textureSrc, material?.textureTransform)) continue;
        }
        const fill = this.modelFill(ctx, override, material, base, 0);
        if (batchFill !== null && batchFill !== fill) flushBatch();
        batchFill = fill;
        batchPolygons.push([face.a, face.b, face.c]);
      }
      flushBatch();
      this.registerHit(record.sprite, record.projected, Math.max(14, Math.max(metrics.width, metrics.height, metrics.depth) * record.projected.scale * 0.55));
    }

    modelFill(ctx, override, material, fallback, shadeIndex = 0) {
      const textureSrc = override.textureSrc || (override.colorMode === "original" ? material?.textureSrc : "");
      const pattern = textureSrc ? this.texturePattern(ctx, textureSrc) : null;
      if (pattern) return pattern;
      const base = override.colorMode === "original" ? color(material?.color, fallback) : fallback;
      return shade(base, 18 - shadeIndex * 8);
    }

    texturePattern(ctx, src) {
      if (!src || typeof Image === "undefined") return null;
      let image = this.imageCache.get(src);
      if (!image) {
        image = new Image();
        image.onload = () => {
          this.patternCache.delete(src);
          this.dirty = true;
          this.render();
        };
        image.src = src;
        this.imageCache.set(src, image);
      }
      if (!image.complete || !image.naturalWidth) return null;
      let pattern = this.patternCache.get(src);
      if (!pattern) {
        pattern = ctx.createPattern(image, "repeat");
        if (pattern) this.patternCache.set(src, pattern);
      }
      return pattern || null;
    }

    textureImage(src) {
      if (!src || typeof Image === "undefined") return null;
      let image = this.imageCache.get(src);
      if (!image) {
        image = new Image();
        image.onload = () => { this.patternCache.delete(src); this.dirty = true; this.render(); };
        image.onerror = () => { this.imageCache.set(src, null); };
        image.src = src;
        this.imageCache.set(src, image);
      }
      return image?.complete && image.naturalWidth ? image : null;
    }

    drawTexturedTriangle(ctx, face, src, textureTransform = null) {
      const image = this.textureImage(src);
      if (!image) return false;
      const uv = face.uv.slice();
      const offset = textureTransform?.offset || [0, 0];
      const scale = textureTransform?.scale || [1, 1];
      const rotation = Number(textureTransform?.rotation) || 0;
      for (let index = 0; index < 6; index += 2) {
        const u = uv[index] * scale[0], v = uv[index + 1] * scale[1];
        uv[index] = u * Math.cos(rotation) - v * Math.sin(rotation) + (Number(offset[0]) || 0);
        uv[index + 1] = u * Math.sin(rotation) + v * Math.cos(rotation) + (Number(offset[1]) || 0);
      }
      const sx0 = uv[0] * image.naturalWidth, sy0 = (1 - uv[1]) * image.naturalHeight;
      const sx1 = uv[2] * image.naturalWidth, sy1 = (1 - uv[3]) * image.naturalHeight;
      const sx2 = uv[4] * image.naturalWidth, sy2 = (1 - uv[5]) * image.naturalHeight;
      const denominator = sx0 * (sy1 - sy2) + sx1 * (sy2 - sy0) + sx2 * (sy0 - sy1);
      if (Math.abs(denominator) < 0.000001) return false;
      const x0 = face.a.x, y0 = face.a.y, x1 = face.b.x, y1 = face.b.y, x2 = face.c.x, y2 = face.c.y;
      const a = (x0 * (sy1 - sy2) + x1 * (sy2 - sy0) + x2 * (sy0 - sy1)) / denominator;
      const c = (x0 * (sx2 - sx1) + x1 * (sx0 - sx2) + x2 * (sx1 - sx0)) / denominator;
      const e = (x0 * (sx1 * sy2 - sx2 * sy1) + x1 * (sx2 * sy0 - sx0 * sy2) + x2 * (sx0 * sy1 - sx1 * sy0)) / denominator;
      const b = (y0 * (sy1 - sy2) + y1 * (sy2 - sy0) + y2 * (sy0 - sy1)) / denominator;
      const d = (y0 * (sx2 - sx1) + y1 * (sx0 - sx2) + y2 * (sx1 - sx0)) / denominator;
      const f = (y0 * (sx1 * sy2 - sx2 * sy1) + y1 * (sx2 * sy0 - sx0 * sy2) + y2 * (sx0 * sy1 - sx1 * sy0)) / denominator;
      ctx.save();
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.closePath(); ctx.clip();
      ctx.transform(a, b, c, d, e, f);
      ctx.drawImage(image, 0, 0);
      ctx.restore();
      return true;
    }

    modelPoint(sprite, x, y, z, metrics) {
      const localX = (x - metrics.centerX) * (metrics.scaleX || metrics.scale);
      const localY = (y - metrics.minY) * (metrics.scaleY || metrics.scale);
      const localZ = (z - metrics.centerZ) * (metrics.scaleZ || metrics.scale);
      const yaw = ((Number(sprite.direction) || 90) - 90) * DEG;
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      return vec(
        (Number(sprite.x) || 0) + localX * cos - localZ * sin,
        (Number(sprite.y) || 0) + localY,
        (Number(sprite.z) || 0) + localX * sin + localZ * cos
      );
    }

    drawSphereSprite(ctx, view, record) {
      const radius = this.spriteSize(record.sprite);
      const screenRadius = Math.max(4, radius * record.projected.scale);
      const gradient = ctx.createRadialGradient(
        record.projected.x - screenRadius * 0.35,
        record.projected.y - screenRadius * 0.45,
        screenRadius * 0.1,
        record.projected.x,
        record.projected.y,
        screenRadius
      );
      const base = this.spriteColor(record.sprite);
      gradient.addColorStop(0, shade(base, 86));
      gradient.addColorStop(0.58, base);
      gradient.addColorStop(1, shade(base, -50));
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(record.projected.x, record.projected.y, screenRadius, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = "rgba(15,23,42,.32)";
      ctx.stroke();
      this.registerHit(record.sprite, record.projected, screenRadius);
    }

    drawCylinderSprite(ctx, view, record) {
      const radius = this.spriteSize(record.sprite);
      const height = Math.max(8, Number(record.sprite.threeD.height) || 100);
      const top = this.projectPoint(vec(record.center.x, record.center.y + height, record.center.z), view);
      if (!top) return;
      const bottomRadius = Math.max(5, radius * record.projected.scale);
      const topRadius = Math.max(4, radius * top.scale);
      ctx.fillStyle = this.spriteFill(ctx, record.sprite, -16);
      ctx.beginPath();
      ctx.moveTo(record.projected.x - bottomRadius, record.projected.y);
      ctx.lineTo(record.projected.x + bottomRadius, record.projected.y);
      ctx.lineTo(top.x + topRadius, top.y);
      ctx.lineTo(top.x - topRadius, top.y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(15,23,42,.28)";
      ctx.stroke();
      ctx.fillStyle = this.spriteFill(ctx, record.sprite, 42);
      ctx.beginPath();
      ctx.ellipse(top.x, top.y, topRadius, Math.max(3, topRadius * 0.32), 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
      this.registerHit(record.sprite, top, Math.max(bottomRadius, Math.abs(record.projected.y - top.y)));
    }

    drawPyramidSprite(ctx, view, record) {
      const size = this.spriteSize(record.sprite);
      const height = Math.max(8, Number(record.sprite.threeD.height) || size * 1.4);
      const x0 = record.center.x - size / 2, x1 = record.center.x + size / 2;
      const z0 = record.center.z - size / 2, z1 = record.center.z + size / 2;
      const base = [
        this.projectPoint(vec(x0, record.center.y, z0), view),
        this.projectPoint(vec(x1, record.center.y, z0), view),
        this.projectPoint(vec(x1, record.center.y, z1), view),
        this.projectPoint(vec(x0, record.center.y, z1), view)
      ];
      const peak = this.projectPoint(vec(record.center.x, record.center.y + height, record.center.z), view);
      if (!base.every(Boolean) || !peak) return;
      this.poly(ctx, [base[0], base[1], peak], this.spriteFill(ctx, record.sprite, 24), "rgba(15,23,42,.25)");
      this.poly(ctx, [base[1], base[2], peak], this.spriteFill(ctx, record.sprite, 0), "rgba(15,23,42,.25)");
      this.poly(ctx, [base[2], base[3], peak], this.spriteFill(ctx, record.sprite, -22), "rgba(15,23,42,.2)");
      this.registerHit(record.sprite, peak, Math.max(14, height * peak.scale));
    }

    drawPlaneSprite(ctx, view, record) {
      const size = this.spriteSize(record.sprite);
      const point = (x, z) => {
        const rotated = rotateY(x, z, record.sprite.direction);
        return this.projectPoint(vec(record.center.x + rotated.x, record.center.y, record.center.z + rotated.z), view);
      };
      const points = [
        point(-size / 2, -size / 2),
        point(size / 2, -size / 2),
        point(size / 2, size / 2),
        point(-size / 2, size / 2)
      ];
      if (!points.every(Boolean)) return;
      this.poly(ctx, points, this.spriteFill(ctx, record.sprite, 0), "rgba(15,23,42,.28)");
      this.registerHit(record.sprite, record.projected, Math.max(10, size * record.projected.scale));
    }

    drawModelGlyph(ctx, point, name) {
      const label = String(name || "Modelo 3D").slice(0, 18);
      ctx.save();
      ctx.font = "700 11px Segoe UI, Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const metrics = ctx.measureText(label);
      const y = point.y - 18;
      ctx.fillStyle = "rgba(255,255,255,.84)";
      ctx.fillRect(point.x - metrics.width / 2 - 5, y - 8, metrics.width + 10, 16);
      ctx.strokeStyle = "rgba(15,23,42,.22)";
      ctx.strokeRect(point.x - metrics.width / 2 - 5, y - 8, metrics.width + 10, 16);
      ctx.fillStyle = "#0f172a";
      ctx.fillText(label, point.x, y);
      ctx.restore();
    }

    drawEditorMarks(ctx) {
      const selected = this.hitRegions.find((item) => item.spriteId === this.selectedSpriteId);
      if (!selected) return;
      ctx.save();
      ctx.strokeStyle = "#2563eb";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(selected.x, selected.y, selected.radius + 6, 0, TAU);
      ctx.stroke();
      if (this.canTransform() && isTransformMode(this.transformMode)) {
        ctx.setLineDash([]);
        ctx.lineWidth = 2;
        if (this.transformMode === "translate") {
          ctx.strokeStyle = "#ef4444";
          ctx.beginPath(); ctx.moveTo(selected.x - selected.radius - 18, selected.y); ctx.lineTo(selected.x + selected.radius + 18, selected.y); ctx.stroke();
          ctx.strokeStyle = "#2563eb";
          ctx.beginPath(); ctx.moveTo(selected.x, selected.y - selected.radius - 18); ctx.lineTo(selected.x, selected.y + selected.radius + 18); ctx.stroke();
        } else if (this.transformMode === "rotate") {
          ctx.strokeStyle = "#22c55e";
          ctx.beginPath(); ctx.arc(selected.x, selected.y, selected.radius + 16, 0, TAU); ctx.stroke();
        } else {
          ctx.fillStyle = "#f8fafc";
          [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y]) => ctx.fillRect(selected.x + x * (selected.radius + 12) - 4, selected.y + y * (selected.radius + 12) - 4, 8, 8));
        }
      }
      ctx.restore();
    }

    registerHit(sprite, point, radius) {
      this.hitRegions.push({
        spriteId: sprite.id,
        userData: { spriteId: sprite.id },
        x: point.x,
        y: point.y,
        z: point.z,
        radius: clamp(radius, 10, 160)
      });
    }

    spriteHitAt(event) {
      if (this.webgl && this.project?.runtime?.running !== true) {
        return this.screenRegionHitAt(event, true);
      }
      if (this.webgl) {
        const webglHit = this.webGLSpriteHitAt(event);
        if (webglHit) return webglHit;
      }
      return this.screenRegionHitAt(event);
    }

    screenRegionHitAt(event, refresh = false) {
      if (refresh && this.webgl && !this.hitRegions.length) this.refreshWebGLHitRegions();
      const point = eventPoint(this.canvas, event);
      for (let index = this.hitRegions.length - 1; index >= 0; index -= 1) {
        const hit = this.hitRegions[index];
        if (Math.hypot(point.x - hit.x, point.y - hit.y) <= hit.radius) return hit;
      }
      return null;
    }

    webGLSpriteHitAt(event) {
      const stage = this.webgl;
      if (!stage?.raycaster) return null;
      const point = eventPoint(this.canvas, event);
      const width = this.canvas.width || 480;
      const height = this.canvas.height || 360;
      const view = this.viewState(width, height);
      this.applyWebGLCamera(view, width, height);
      stage.raycaster.setFromCamera({
        x: point.x / Math.max(1, width) * 2 - 1,
        y: -(point.y / Math.max(1, height)) * 2 + 1
      }, stage.camera);
      const targets = [];
      stage.objects.forEach((entry) => {
        if (entry?.group?.visible && entry.group.children.length) targets.push(entry.group);
      });
      const intersections = stage.raycaster.intersectObjects(targets, true);
      for (const intersection of intersections) {
        let probe = intersection.object;
        let overlayHit = false;
        while (probe && probe !== stage.root) {
          if (probe.userData?.colliderOverlay || probe.userData?.editorOverlay) { overlayHit = true; break; }
          probe = probe.parent;
        }
        if (overlayHit) continue;
        let object = intersection.object;
        while (object && object !== stage.root) {
          const spriteId = object.userData?.spriteId;
          if (spriteId) {
            const projected = this.projectPoint(vec(intersection.point.x, intersection.point.y, intersection.point.z), view);
            return {
              spriteId,
              userData: { spriteId },
              x: projected?.x ?? point.x,
              y: projected?.y ?? point.y,
              z: projected?.z ?? intersection.distance,
              radius: 18,
              object: intersection.object
            };
          }
          object = object.parent;
        }
      }
      return null;
    }

    webGLGizmoWorldPoint(gizmo, local) {
      const scale = Number(gizmo?.scale?.x ?? gizmo?.scale?.y ?? gizmo?.scale?.z) || 1;
      return vec(
        (Number(gizmo?.position?.x) || 0) + (Number(local?.x) || 0) * scale,
        (Number(gizmo?.position?.y) || 0) + (Number(local?.y) || 0) * scale,
        (Number(gizmo?.position?.z) || 0) + (Number(local?.z) || 0) * scale
      );
    }

    webGLTransformHandleObject(gizmo, mode, axis) {
      const modeGroup = gizmo?.children?.find((group) => group?.name === mode);
      return modeGroup?.children?.find((child) => child?.userData?.transformMode === mode && child?.userData?.transformAxis === axis) || null;
    }

    webGLTransformGizmoScreenHit(point, view, gizmo) {
      const mode = this.transformMode;
      const center = this.projectPoint(this.webGLGizmoWorldPoint(gizmo, vec(0, 0, 0)), view);
      if (!center) return null;
      const hits = [];
      const addHit = (axis, distance, limit) => {
        if (distance > limit) return;
        hits.push({
          axis,
          distance,
          score: distance / Math.max(1, limit),
          object: this.webGLTransformHandleObject(gizmo, mode, axis),
          center
        });
      };

      if (mode === "translate" || mode === "scale") {
        addHit("all", Math.hypot(point.x - center.x, point.y - center.y), mode === "scale" ? 22 : 20);
        const axes = [
          ["x", vec(1.12, 0, 0)],
          ["y", vec(0, 1.12, 0)],
          ["z", vec(0, 0, 1.12)]
        ];
        axes.forEach(([axis, localEnd]) => {
          const end = this.projectPoint(this.webGLGizmoWorldPoint(gizmo, localEnd), view);
          if (!end) return;
          const lineDistance = distanceToSegment2D(point, center, end);
          const tipDistance = Math.hypot(point.x - end.x, point.y - end.y);
          addHit(axis, Math.min(lineDistance, tipDistance * 0.75), mode === "scale" ? 18 : 17);
        });
      } else if (mode === "rotate") {
        const ringRadius = 0.76;
        const samples = 72;
        ["x", "y", "z"].forEach((axis) => {
          let previous = null;
          let bestDistance = Infinity;
          for (let index = 0; index <= samples; index += 1) {
            const angle = (index / samples) * TAU;
            const c = Math.cos(angle) * ringRadius;
            const s = Math.sin(angle) * ringRadius;
            const local = axis === "x" ? vec(0, c, s) : axis === "y" ? vec(c, 0, s) : vec(c, s, 0);
            const projected = this.projectPoint(this.webGLGizmoWorldPoint(gizmo, local), view);
            if (projected && previous) bestDistance = Math.min(bestDistance, distanceToSegment2D(point, previous, projected));
            previous = projected;
          }
          addHit(axis, bestDistance, 19);
        });
      }

      hits.sort((a, b) => a.score - b.score || a.distance - b.distance);
      return hits[0] || null;
    }

    webGLTransformGizmoHitAt(event) {
      const stage = this.webgl;
      const gizmo = stage?.transformGizmo;
      if (!gizmo?.visible || !this.canTransform() || !isTransformMode(this.transformMode)) return null;
      const point = eventPoint(this.canvas, event);
      const width = this.canvas.width || 480;
      const height = this.canvas.height || 360;
      const view = this.viewState(width, height);
      this.applyWebGLCamera(view, width, height);
      const entry = stage.objects.get(this.selectedSpriteId);
      const sprite = this.sprites.find((item) => item?.id === this.selectedSpriteId);
      this.updateWebGLTransformGizmo(entry, this.webGLSelectionBounds(entry, sprite));
      stage.scene.updateMatrixWorld?.(true);
      stage.raycaster.setFromCamera({
        x: point.x / Math.max(1, width) * 2 - 1,
        y: -(point.y / Math.max(1, height)) * 2 + 1
      }, stage.camera);
      const screenHit = this.webGLTransformGizmoScreenHit(point, view, gizmo);
      if (screenHit) {
        return {
          spriteId: this.selectedSpriteId,
          userData: { spriteId: this.selectedSpriteId },
          axis: screenHit.axis || "all",
          transformMode: this.transformMode,
          object: screenHit.object,
          center: screenHit.center
        };
      }
      const intersections = stage.raycaster.intersectObjects(gizmo.children, true);
      const handle = intersections.find((intersection) => intersection.object?.userData?.transformMode === this.transformMode)?.object;
      if (!handle) return null;
      return {
        spriteId: this.selectedSpriteId,
        userData: { spriteId: this.selectedSpriteId },
        axis: handle.userData.transformAxis || "all",
        transformMode: this.transformMode,
        object: handle,
        center: this.projectPoint(this.webGLGizmoWorldPoint(gizmo, vec(0, 0, 0)), view)
      };
    }

    canTransform() {
      const interaction = this.hooks.getInteractionState?.() || {};
      return Boolean(interaction.canEditSprites && this.selectedSpriteId && !this.colliderEditor?.open);
    }

    canEditTerrain() {
      const interaction = this.hooks.getInteractionState?.() || {};
      const terrain = this.project?.threeD?.terrain;
      return Boolean(interaction.canEditTerrain && terrain && terrain.enabled !== false);
    }

    terrainControlHitAt(event) {
      if (this.terrainDrag) return true;
      return Boolean(this.canEditTerrain() && event?.button === 0 && this.terrainPointAtEvent(event));
    }

    terrainPointAtEvent(event) {
      const terrain = this.project?.threeD?.terrain || {};
      const width = Math.max(1, Number(terrain.width) || this.project?.world?.width || 960);
      const depth = Math.max(1, Number(terrain.depth) || this.project?.world?.height || 720);
      const point = eventPoint(this.canvas, event);
      let world = null;
      if (this.webgl?.ground && this.webgl?.raycaster) {
        const view = this.viewState(this.canvas.width || 480, this.canvas.height || 360);
        this.applyWebGLCamera(view, this.canvas.width || 480, this.canvas.height || 360);
        this.webgl.scene.updateMatrixWorld?.(true);
        this.webgl.raycaster.setFromCamera({
          x: point.x / Math.max(1, this.canvas.width || 480) * 2 - 1,
          y: -(point.y / Math.max(1, this.canvas.height || 360)) * 2 + 1
        }, this.webgl.camera);
        const intersection = this.webgl.raycaster.intersectObject(this.webgl.ground, false)?.[0];
        if (intersection?.point) world = vec(intersection.point.x, intersection.point.y, intersection.point.z);
      } else {
        const view = this.viewState(this.canvas.width || 480, this.canvas.height || 360);
        world = this.worldPointAtCanvas(point.x, point.y, view, Number.isFinite(Number(terrain.baseY)) ? Number(terrain.baseY) : -10);
      }
      if (!world || world.x < -width / 2 || world.x > width / 2 || world.z < -depth / 2 || world.z > depth / 2) return null;
      return world;
    }

    beginTerrainStroke(event) {
      if (!this.canEditTerrain()) return false;
      const point = this.terrainPointAtEvent(event);
      if (!point) return false;
      const terrain = this.project.threeD.terrain;
      const interaction = this.hooks.getInteractionState?.() || {};
      const brush = interaction.terrainBrush || {};
      this.terrainDrag = {
        pointerId: event.pointerId,
        lastPoint: point,
        changed: false,
        brush: {
          tool: ["raise", "lower", "smooth", "flatten"].includes(brush.tool) ? brush.tool : "raise",
          shape: brush.shape === "square" ? "square" : "round",
          radius: clamp(brush.radius || 100, 1, 10000),
          strength: clamp(brush.strength || 8, 0.01, 500),
          flattenHeight: (Number(point.y) || 0) - (Number.isFinite(Number(terrain.baseY)) ? Number(terrain.baseY) : -10)
        }
      };
      this.hooks.onTerrainStrokeStart?.({ point: { x: point.x, y: point.y, z: point.z } });
      this.applyTerrainBrush(point, this.terrainDrag.brush);
      try { this.canvas.setPointerCapture(event.pointerId); } catch {}
      return true;
    }

    moveTerrainStroke(event) {
      const drag = this.terrainDrag;
      if (!drag || event.pointerId !== drag.pointerId) return false;
      const point = this.terrainPointAtEvent(event);
      if (!point) return true;
      const distance = Math.hypot(point.x - drag.lastPoint.x, point.z - drag.lastPoint.z);
      const terrain = this.project?.threeD?.terrain || {};
      const resolution = clamp(Math.round(Number(terrain.resolution) || 32), 2, 128);
      const cellSize = Math.max((Number(terrain.width) || 960) / resolution, (Number(terrain.depth) || 720) / resolution);
      const spacing = Math.max(1, Math.min(drag.brush.radius * 0.35, cellSize * 0.5));
      const steps = Math.max(1, Math.ceil(distance / spacing));
      for (let step = 1; step <= steps; step += 1) {
        const ratio = step / steps;
        this.applyTerrainBrush(vec(
          drag.lastPoint.x + (point.x - drag.lastPoint.x) * ratio,
          drag.lastPoint.y + (point.y - drag.lastPoint.y) * ratio,
          drag.lastPoint.z + (point.z - drag.lastPoint.z) * ratio
        ), drag.brush);
      }
      drag.lastPoint = point;
      return true;
    }

    applyTerrainBrush(point, brush) {
      const terrain = this.project?.threeD?.terrain;
      if (!terrain) return false;
      const width = Math.max(1, Number(terrain.width) || this.project?.world?.width || 960);
      const depth = Math.max(1, Number(terrain.depth) || this.project?.world?.height || 720);
      const resolution = clamp(Math.round(Number(terrain.resolution) || 32), 2, 128);
      const stride = resolution + 1;
      const expectedLength = stride * stride;
      const source = Array.isArray(terrain.heights) ? terrain.heights : [];
      const heights = Array.from({ length: expectedLength }, (_, index) => Number(source[index]) || 0);
      const cellX = width / resolution;
      const cellZ = depth / resolution;
      const centerX = (Number(point.x) + width / 2) / cellX;
      const centerZ = (Number(point.z) + depth / 2) / cellZ;
      // Mundos infinitos possuem celulas maiores que o pincel padrao. Um raio
      // minimo de uma celula garante que todo clique altere ao menos o vertice
      // mais proximo, sem mudar a resolucao persistida do projeto.
      const radiusX = Math.max(1, (Number(brush.radius) || 100) / cellX);
      const radiusZ = Math.max(1, (Number(brush.radius) || 100) / cellZ);
      const minX = Math.max(0, Math.floor(centerX - radiusX));
      const maxX = Math.min(resolution, Math.ceil(centerX + radiusX));
      const minZ = Math.max(0, Math.floor(centerZ - radiusZ));
      const maxZ = Math.min(resolution, Math.ceil(centerZ + radiusZ));
      const original = heights.slice();
      const strength = Math.max(0.01, Number(brush.strength) || 8);
      const sample = (x, z) => original[z * stride + x];
      let changed = false;

      for (let z = minZ; z <= maxZ; z += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          const dx = Math.abs(x - centerX) / radiusX;
          const dz = Math.abs(z - centerZ) / radiusZ;
          const normalizedDistance = brush.shape === "square" ? Math.max(dx, dz) : Math.hypot(dx, dz);
          if (normalizedDistance > 1) continue;
          const weight = brush.shape === "square" ? 1 : Math.max(0.08, 1 - normalizedDistance);
          const index = z * stride + x;
          const current = original[index];
          let next = current;
          if (brush.tool === "lower") next = current - strength * weight;
          else if (brush.tool === "smooth") {
            let total = 0;
            let count = 0;
            for (let nz = Math.max(0, z - 1); nz <= Math.min(resolution, z + 1); nz += 1) {
              for (let nx = Math.max(0, x - 1); nx <= Math.min(resolution, x + 1); nx += 1) {
                total += sample(nx, nz);
                count += 1;
              }
            }
            next = current + (total / Math.max(1, count) - current) * Math.min(1, strength / 15) * weight;
          } else if (brush.tool === "flatten") {
            next = current + ((Number(brush.flattenHeight) || 0) - current) * Math.min(1, strength / 15) * weight;
          } else next = current + strength * weight;
          next = clamp(next, -500, 1000);
          if (Math.abs(next - current) > 0.000001) {
            heights[index] = next;
            changed = true;
          }
        }
      }

      if (!changed) return false;
      terrain.heights = heights;
      if (this.terrainDrag) this.terrainDrag.changed = true;
      this.updateWebGLTerrainHeights(heights);
      this.hooks.onTerrainChange?.({ heights, point: { x: Number(point.x) || 0, y: Number(point.y) || 0, z: Number(point.z) || 0 } });
      this.dirty = true;
      this.requestRender(true);
      return true;
    }

    updateWebGLTerrainHeights(heights) {
      const positions = this.webgl?.ground?.geometry?.attributes?.position;
      if (!positions || positions.count !== heights.length) return;
      for (let index = 0; index < positions.count; index += 1) positions.setZ(index, Number(heights[index]) || 0);
      positions.needsUpdate = true;
      const geometry = this.webgl.ground.geometry;
      geometry.computeVertexNormals?.();
      geometry.computeBoundingBox?.();
      geometry.computeBoundingSphere?.();
    }

    endTerrainStroke(event) {
      const drag = this.terrainDrag;
      if (!drag || event.pointerId !== drag.pointerId) return false;
      this.terrainDrag = null;
      try { this.canvas.releasePointerCapture(event.pointerId); } catch {}
      if (drag.changed) this.hooks.onTerrainStrokeEnd?.();
      this.dirty = true;
      this.render(true);
      event.preventDefault?.();
      return true;
    }

    transformControlHitAt(event) {
      if (this.drag) return true;
      if (!this.canTransform()) return false;
      // Este metodo tambem e consultado pelo controlador da camera durante a
      // fase de captura do pointerdown. Reconhecer o gizmo aqui impede que a
      // orbita da camera intercepte o clique antes que a alca possa iniciar o
      // movimento do objeto.
      if (this.webGLTransformGizmoHitAt(event)) return true;
      return isTransformMode(this.transformMode) && this.spriteHitAt(event)?.spriteId === this.selectedSpriteId;
    }

    beginTransform(event, hit) {
      const sprite = this.sprites.find((item) => item?.id === hit.spriteId);
      if (!sprite || !isTransformMode(this.transformMode)) return;
      const view = this.viewState(this.canvas.width || 480, this.canvas.height || 360);
      const origin = eventPoint(this.canvas, event);
      const axis = hit.axis || "all";
      const axisVector = axis === "x" ? vec(1, 0, 0) : axis === "y" ? vec(0, 1, 0) : axis === "z" ? vec(0, 0, 1) : null;
      const gizmo = this.webgl?.transformGizmo;
      const centerWorld = gizmo?.visible ? this.webGLGizmoWorldPoint(gizmo, vec(0, 0, 0)) : vec(sprite.x, sprite.y, sprite.z);
      const projectedOrigin = hit.center || this.projectPoint(centerWorld, view);
      const projectedAxis = axisVector ? this.projectPoint(vec(
        centerWorld.x + axisVector.x,
        centerWorld.y + axisVector.y,
        centerWorld.z + axisVector.z
      ), view) : null;
      const screenAxisX = projectedAxis && projectedOrigin ? projectedAxis.x - projectedOrigin.x : 0;
      const screenAxisY = projectedAxis && projectedOrigin ? projectedAxis.y - projectedOrigin.y : 0;
      const screenAxisLength = Math.hypot(screenAxisX, screenAxisY);
      const directMovePlane = hit.direct && this.transformMode === "translate"
        ? { point: vec(sprite.x, sprite.y, sprite.z), normal: vec(view.forward.x, view.forward.y, view.forward.z) }
        : null;
      this.drag = {
        pointerId: event.pointerId,
        spriteId: sprite.id,
        axis,
        axisScreen: screenAxisLength > 0.01 ? { x: screenAxisX / screenAxisLength, y: screenAxisY / screenAxisLength, pixelsPerWorld: screenAxisLength } : null,
        origin,
        originWorld: directMovePlane
          ? this.worldPointOnPlane(origin.x, origin.y, view, directMovePlane.point, directMovePlane.normal)
          : this.worldPointAtCanvas(origin.x, origin.y, view, Number(sprite.y) || 0),
        movePlane: directMovePlane,
        rotationCenter: projectedOrigin ? { x: projectedOrigin.x, y: projectedOrigin.y } : null,
        rotationStartAngle: projectedOrigin ? screenAngleDegrees(origin, projectedOrigin) : 0,
        started: false,
        start: { x: Number(sprite.x) || 0, y: Number(sprite.y) || 0, z: Number(sprite.z) || 0, direction: Number(sprite.direction) || 90, rotationX: Number(sprite._visualRotationX) || 0, rotationZ: Number(sprite._visualRotationZ) || 0, size: Number(sprite.size) || 100, scale3D: { x: Math.max(0.05, Number(sprite.scale3D?.x) || 1), y: Math.max(0.05, Number(sprite.scale3D?.y) || 1), z: Math.max(0.05, Number(sprite.scale3D?.z) || 1) } }
      };
      this.transformControls.axis = axis === "all" ? this.transformMode : axis;
      try { this.canvas.setPointerCapture(event.pointerId); } catch {}
    }

    moveTransform(event) {
      const drag = this.drag;
      const sprite = this.sprites.find((item) => item?.id === drag?.spriteId);
      if (!drag || !sprite) return;
      const point = eventPoint(this.canvas, event);
      if (!drag.started && Math.hypot(point.x - drag.origin.x, point.y - drag.origin.y) < 2.5) return;
      if (!drag.started) {
        drag.started = true;
        this.hooks.onTransformStart?.({ spriteId: sprite.id, mode: this.transformMode });
      }
      let update = { spriteId: sprite.id };
      if (this.transformMode === "translate") {
        if (drag.axis !== "all" && drag.axisScreen) {
          const pixelDistance = (point.x - drag.origin.x) * drag.axisScreen.x + (point.y - drag.origin.y) * drag.axisScreen.y;
          const worldDistance = pixelDistance / Math.max(0.0001, drag.axisScreen.pixelsPerWorld);
          update = { ...update, [drag.axis]: drag.start[drag.axis] + worldDistance };
        } else {
          const view = this.viewState(this.canvas.width || 480, this.canvas.height || 360);
          const world = drag.movePlane
            ? this.worldPointOnPlane(point.x, point.y, view, drag.movePlane.point, drag.movePlane.normal)
            : this.worldPointAtCanvas(point.x, point.y, view, drag.start.y);
          update = {
            ...update,
            x: drag.start.x + world.x - drag.originWorld.x,
            y: drag.movePlane ? drag.start.y + world.y - drag.originWorld.y : drag.start.y,
            z: drag.start.z + world.z - drag.originWorld.z
          };
        }
      } else if (this.transformMode === "rotate") {
        const angleDelta = drag.rotationCenter
          ? angleDeltaDegrees(screenAngleDegrees(point, drag.rotationCenter), drag.rotationStartAngle)
          : null;
        if (drag.axis === "x" && Number.isFinite(angleDelta)) update = { ...update, rotationX: drag.start.rotationX - angleDelta };
        else if (drag.axis === "z" && Number.isFinite(angleDelta)) update = { ...update, rotationZ: drag.start.rotationZ + angleDelta };
        else if (drag.axis === "y" && Number.isFinite(angleDelta)) update = { ...update, direction: drag.start.direction + angleDelta };
        else if (drag.axis === "x") update = { ...update, rotationX: drag.start.rotationX - (point.y - drag.origin.y) * 0.55 };
        else if (drag.axis === "z") update = { ...update, rotationZ: drag.start.rotationZ + (point.x - drag.origin.x) * 0.55 };
        else if (drag.axis === "y") update = { ...update, direction: drag.start.direction + (point.x - drag.origin.x) * 0.55 };
        else update = { ...update, direction: drag.start.direction + (point.x - drag.origin.x) * 0.55, rotationX: drag.start.rotationX - (point.y - drag.origin.y) * 0.35 };
      } else {
        const scaleDistance = drag.axis !== "all" && drag.axisScreen
          ? (point.x - drag.origin.x) * drag.axisScreen.x + (point.y - drag.origin.y) * drag.axisScreen.y
          : drag.origin.y - point.y;
        if (drag.axis === "all") {
          update = { ...update, size: clamp(drag.start.size + scaleDistance * 0.65, 1, 400) };
        } else {
          const key = `scale3D${drag.axis.toUpperCase()}`;
          const startScale = Number(drag.start.scale3D?.[drag.axis]) || 1;
          update = { ...update, [key]: clamp(startScale * Math.exp(scaleDistance * 0.012), 0.05, 100) };
        }
      }
      this.hooks.onTransformSprite?.(update);
      this.dirty = true;
      if (this.webgl) this.syncWebGLSprite(sprite);
      this.requestRender(true);
      event.preventDefault();
    }

    syncWebGLSprite(sprite) {
      const entry = this.webgl?.objects?.get(sprite?.id);
      if (!entry) return;
      entry.group.visible = sprite.visible !== false && sprite.threeD?.visible !== false;
      entry.group.position.set(Number(sprite.x) || 0, Number(sprite.y) || 0, Number(sprite.z) || 0);
      entry.group.rotation.set(visualRotation(sprite, "X") * DEG, ((Number(sprite.direction) || 90) - 90) * DEG, visualRotation(sprite, "Z") * DEG);
      if (sprite.threeD?.type === "model" && entry.loaded) {
        this.applyWebGLModelScale(sprite, entry);
        this.applyWebGLMaterialIfNeeded(entry, sprite);
      }
      if (sprite.threeD?.type !== "model") this.syncWebGLShape(sprite, entry);
      this.applyWebGLShadowFlags?.(sprite, entry);
      this.refreshWebGLHitRegions();
      this.updateWebGLSelectionOutline();
    }

    worldPointAtPointer(options = {}) {
      const view = this.viewState(this.canvas.width || 480, this.canvas.height || 360);
      const planeY = Number.isFinite(Number(options.planeY)) ? Number(options.planeY) : 0;
      return this.worldPointAtCanvas(this.pointer.x, this.pointer.y, view, planeY);
    }

    worldPointInView(options = {}) {
      const width = this.canvas.width || 480;
      const height = this.canvas.height || 360;
      const view = this.viewState(width, height);
      const planeY = Number.isFinite(Number(options.planeY)) ? Number(options.planeY) : 0;
      const point = this.worldPointAtCanvas(width / 2, height / 2, view, planeY);
      const offset = Number(options.horizontalOffset) || 0;
      return {
        x: point.x + view.right.x * offset,
        y: planeY,
        z: point.z + view.right.z * offset,
        kind: point.kind
      };
    }

    worldPointOnPlane(x, y, view, planePoint, planeNormal) {
      const ray = this.pointerRay(x, y, view);
      const denominator = dot(ray.direction, planeNormal);
      if (Math.abs(denominator) < 0.000001) return vec(planePoint.x, planePoint.y, planePoint.z);
      const t = dot(sub(planePoint, ray.origin), planeNormal) / denominator;
      if (!Number.isFinite(t) || t <= 0) return vec(planePoint.x, planePoint.y, planePoint.z);
      return vec(
        ray.origin.x + ray.direction.x * t,
        ray.origin.y + ray.direction.y * t,
        ray.origin.z + ray.direction.z * t
      );
    }

    worldPointAtCanvas(x, y, view, planeY) {
      const ray = this.pointerRay(x, y, view);
      const denom = ray.direction.y || 0.000001;
      const t = (planeY - ray.origin.y) / denom;
      if (t <= 0) return { x: view.target.x, y: planeY, z: view.target.z, kind: "target" };
      return {
        x: ray.origin.x + ray.direction.x * t,
        y: planeY,
        z: ray.origin.z + ray.direction.z * t,
        kind: "ray"
      };
    }

    worldDirectionAtPointer() {
      const view = this.viewState(this.canvas.width || 480, this.canvas.height || 360);
      return this.pointerRay(this.pointer.x, this.pointer.y, view).direction;
    }

    pointerRay(x, y, view) {
      const ndcX = (x - view.width / 2) / view.focal;
      const ndcY = -(y - view.height / 2) / view.focal;
      return {
        origin: view.eye,
        direction: norm(vec(
          view.forward.x + view.right.x * ndcX + view.up.x * ndcY,
          view.forward.y + view.right.y * ndcX + view.up.y * ndcY,
          view.forward.z + view.right.z * ndcX + view.up.z * ndcY
        ))
      };
    }

    releasePointerLock() {}
    setEquipmentPlacementMode() {}
    endEquipmentPlacement() {}
    clear() {
      this.sprites = [];
      this.hitRegions = [];
      this.clearGrapoBrickShatters();
      if (this.webgl) {
        this.webgl.objects.forEach((entry) => {
          this.disposeWebGLAnimation(entry);
          this.disposeWebGLObject(entry.group);
        });
        this.webgl.objects.clear();
        this.webgl.root.clear();
        if (this.webgl.selectionBox) {
          this.webgl.selectionBox.visible = false;
          this.webgl.selectionTargetId = "";
        }
        if (this.webgl.transformGizmo) this.webgl.transformGizmo.visible = false;
        this.lastSyncSignature = "";
        this.dirty = true;
      }
      this.render(true);
    }
    setAnimationSpeed(id, speed = 1) {
      const entry = this.webgl?.objects?.get(id);
      if (!entry) return false;
      entry.animationSpeed = clamp(Number(speed) || 1, .01, 20);
      entry.activeAnimationAction?.setEffectiveTimeScale?.(entry.animationSpeed);
      this.dirty = true;
      return true;
    }
    resetBonePose(id) {
      this.bonePoses.delete(id);
    }
    setModelOffset(id, offset) {
      this.modelOffsets.set(id, Array.isArray(offset) ? offset.slice(0, 3) : [0, 0, 0]);
    }
    selectBone() {
      return { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] };
    }
    captureBonePose() {
      return {};
    }
    applyBonePose(id, pose) {
      this.bonePoses.set(id, pose || {});
    }
    animationStatus() {
      return { time: ((performance.now() - this.animationStartedAt) / 1000) % 1, duration: 1 };
    }
    isSpriteAnimationPlaying(id, playToken = null) {
      const entry = this.webgl?.objects?.get(id);
      if (!entry?.animationPlaying) return false;
      return playToken == null || Number(playToken) === Number(entry.animationPlayToken);
    }
    waitForAnimationEnd(id, playToken = null) {
      const entry = this.webgl?.objects?.get(id);
      if (!entry?.animationPlaying || (playToken != null && Number(playToken) !== Number(entry.animationPlayToken))) return Promise.resolve();
      return new Promise((resolve) => {
        if (!Array.isArray(entry.animationWaiters)) entry.animationWaiters = [];
        entry.animationWaiters.push(resolve);
      });
    }
  }

  window.Realms3DBundle = { ...(window.Realms3DBundle || {}), Realms3DStage };
})();
