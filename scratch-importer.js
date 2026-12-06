(function (global) {
  "use strict";

  const SCRATCH_PROJECT_HOST = "https://projects.scratch.mit.edu/";
  const SCRATCH_ASSET_HOST = "https://assets.scratch.mit.edu/internalapi/asset/";
  const SCRATCH_METADATA_FALLBACK = "https://trampoline.turbowarp.org/api/projects/";
  const STORAGE_DB = "grapo-scratch-offline";
  const STORAGE_VERSION = 1;
  const PROJECT_STORE = "projects";
  const ASSET_STORE = "assets";
  const SCRATCH_STAGE_WIDTH = 480;
  const SCRATCH_STAGE_HEIGHT = 360;
  const MENU_OPCODES = new Set([
    "motion_goto_menu", "motion_glideto_menu", "motion_pointtowards_menu",
    "looks_costume", "looks_backdrops", "sound_sounds_menu",
    "event_broadcast_menu", "control_create_clone_of_menu",
    "sensing_touchingobjectmenu", "sensing_distancetomenu",
    "sensing_keyoptions", "sensing_of_object_menu"
  ]);

  const SCRATCH_INPUT_ALIASES = Object.freeze({
    sound_playuntildone: { SOUND: ["SOUND_MENU"] },
    sound_play: { SOUND: ["SOUND_MENU"] }
  });

  const SCRATCH_FIELD_ALIASES = Object.freeze({
    event_whenkeypressed: { KEY: ["KEY_OPTION"] }
  });

  function parseScratchJsonArray(value) {
    if (Array.isArray(value)) return value;
    try {
      const parsed = JSON.parse(String(value || "[]"));
      return Array.isArray(parsed) ? parsed : [];
    } catch (_error) {
      return [];
    }
  }

  function extractScratchProjectId(value) {
    const raw = String(value || "").trim();
    if (/^\d{1,20}$/.test(raw)) return raw;
    const normalized = raw.match(/^https?:\/\//i) ? raw : `https://${raw}`;
    try {
      const url = new URL(normalized);
      if (!/(^|\.)scratch\.mit\.edu$/i.test(url.hostname)) return "";
      const match = url.pathname.match(/^\/projects\/(\d{1,20})(?:\/|$)/i);
      return match ? match[1] : "";
    } catch (_error) {
      const match = raw.match(/scratch\.mit\.edu\/projects\/(\d{1,20})(?:\/|$|[?#])/i);
      return match ? match[1] : "";
    }
  }

  function cloneJson(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function scratchAssetName(asset) {
    if (!asset) return "";
    return asset.md5ext || (asset.assetId && asset.dataFormat ? `${asset.assetId}.${asset.dataFormat}` : "");
  }

  function scratchAssetMimeType(name, blob) {
    const current = String(blob?.type || "").toLowerCase();
    if (current && current !== "application/octet-stream" && current !== "binary/octet-stream") return current;
    const extension = String(name || "").split(".").pop().toLowerCase();
    return ({
      svg: "image/svg+xml",
      png: "image/png",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      gif: "image/gif",
      webp: "image/webp",
      wav: "audio/wav",
      mp3: "audio/mpeg"
    })[extension] || current || "application/octet-stream";
  }

  function uniqueAssetNames(projectJson) {
    const names = [];
    const seen = new Set();
    for (const target of projectJson?.targets || []) {
      for (const asset of [...(target.costumes || []), ...(target.sounds || [])]) {
        const name = scratchAssetName(asset);
        if (name && !seen.has(name)) {
          seen.add(name);
          names.push(name);
        }
      }
    }
    return names;
  }

  function errorMessage(error) {
    if (!error) return "Nao foi possivel importar o projeto.";
    if (error.name === "QuotaExceededError") return "Espaco insuficiente para salvar o projeto offline.";
    if (typeof navigator !== "undefined" && navigator.onLine === false) return "Sem conexao com a internet.";
    return String(error.message || error);
  }

  async function mapLimit(items, limit, task) {
    const result = new Array(items.length);
    let cursor = 0;
    async function worker() {
      while (cursor < items.length) {
        const index = cursor++;
        result[index] = await task(items[index], index);
      }
    }
    await Promise.all(Array.from({ length: Math.min(limit, items.length || 1) }, worker));
    return result;
  }

  function requestToPromise(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Falha no IndexedDB."));
    });
  }

  function txDone(transaction) {
    return new Promise((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error("Falha ao salvar no IndexedDB."));
      transaction.onabort = () => reject(transaction.error || new Error("Operacao IndexedDB cancelada."));
    });
  }

  class ScratchOfflineStorage {
    constructor() {
      this.dbPromise = null;
    }

    open() {
      if (this.dbPromise) return this.dbPromise;
      this.dbPromise = new Promise((resolve, reject) => {
        if (!global.indexedDB) {
          reject(new Error("IndexedDB indisponivel neste navegador."));
          return;
        }
        const request = global.indexedDB.open(STORAGE_DB, STORAGE_VERSION);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(PROJECT_STORE)) db.createObjectStore(PROJECT_STORE, { keyPath: "storageId" });
          if (!db.objectStoreNames.contains(ASSET_STORE)) {
            const store = db.createObjectStore(ASSET_STORE, { keyPath: "key" });
            store.createIndex("storageId", "storageId", { unique: false });
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error("Nao foi possivel abrir o armazenamento offline."));
      });
      return this.dbPromise;
    }

    async list() {
      const db = await this.open();
      const tx = db.transaction(PROJECT_STORE, "readonly");
      const values = await requestToPromise(tx.objectStore(PROJECT_STORE).getAll());
      await txDone(tx);
      return (values || []).sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
    }

    async findLatestBySourceId(sourceId) {
      const projects = await this.list();
      return projects.find((item) => String(item.sourceId) === String(sourceId)) || null;
    }

    async get(storageId) {
      const db = await this.open();
      const projectTx = db.transaction(PROJECT_STORE, "readonly");
      const project = await requestToPromise(projectTx.objectStore(PROJECT_STORE).get(storageId));
      await txDone(projectTx);
      if (!project) return null;

      const assetTx = db.transaction(ASSET_STORE, "readonly");
      const index = assetTx.objectStore(ASSET_STORE).index("storageId");
      const rows = await requestToPromise(index.getAll(storageId));
      await txDone(assetTx);
      const assets = new Map((rows || []).map((row) => [row.name, row.blob]));
      return {
        id: String(project.sourceId),
        storageId: project.storageId,
        metadata: project.metadata,
        projectJson: project.projectJson,
        assets,
        offline: true,
        complete: Boolean(project.complete)
      };
    }

    async save(bundle, options = {}) {
      const db = await this.open();
      const sourceId = String(bundle.id);
      const storageId = options.storageId || (options.copy ? `scratch_${sourceId}_copy_${Date.now()}` : `scratch_${sourceId}`);
      if (!options.copy || options.storageId) await this.remove(storageId).catch(() => {});

      const tx = db.transaction([PROJECT_STORE, ASSET_STORE], "readwrite");
      const projects = tx.objectStore(PROJECT_STORE);
      const assets = tx.objectStore(ASSET_STORE);
      projects.put({
        storageId,
        sourceId,
        title: bundle.metadata?.title || `Scratch ${sourceId}`,
        metadata: cloneJson(bundle.metadata || {}),
        projectJson: cloneJson(bundle.projectJson),
        assetNames: [...bundle.assets.keys()],
        complete: uniqueAssetNames(bundle.projectJson).every((name) => bundle.assets.has(name)),
        updatedAt: Date.now()
      });
      for (const [name, blob] of bundle.assets) {
        assets.put({ key: `${storageId}:${name}`, storageId, name, blob });
      }
      await txDone(tx);
      return storageId;
    }

    async remove(storageId) {
      const db = await this.open();
      const tx = db.transaction([PROJECT_STORE, ASSET_STORE], "readwrite");
      tx.objectStore(PROJECT_STORE).delete(storageId);
      const assetStore = tx.objectStore(ASSET_STORE);
      const index = assetStore.index("storageId");
      const keys = await requestToPromise(index.getAllKeys(storageId));
      for (const key of keys || []) assetStore.delete(key);
      await txDone(tx);
    }
  }

  class ScratchProjectLoader {
    constructor(options = {}) {
      this.metadataEndpoint = options.metadataEndpoint || "/api/scratch-project";
      this.onProgress = typeof options.onProgress === "function" ? options.onProgress : () => {};
    }

    progress(stage, percent, detail = "") {
      this.onProgress({ stage, percent: Math.max(0, Math.min(100, Math.round(percent))), detail });
    }

    async loadMetadata(id) {
      let primaryError = null;
      if (this.metadataEndpoint) {
        try {
          const response = await fetch(`${this.metadataEndpoint}?id=${encodeURIComponent(id)}`, { cache: "no-store" });
          let payload = null;
          try { payload = await response.json(); } catch (_error) { /* static hosts may return HTML */ }
          if (response.ok && payload?.project_token) return payload;
          primaryError = new Error(payload?.error || `Backend Grapo indisponivel (${response.status}).`);
        } catch (error) {
          primaryError = error;
        }
      }

      this.progress("Baixando dados", 8, "Usando compatibilidade web do Scratch");
      try {
        const response = await fetch(`${SCRATCH_METADATA_FALLBACK}${encodeURIComponent(id)}`, { cache: "no-store" });
        let payload = null;
        try { payload = await response.json(); } catch (_error) { /* handled below */ }
        if (response.status === 404) throw new Error("Projeto nao encontrado.");
        if (!response.ok) throw new Error("Projeto nao esta disponivel.");
        if (!payload?.project_token) throw new Error("O Scratch nao forneceu o token do projeto.");
        return payload;
      } catch (error) {
        if (primaryError && typeof console !== "undefined") console.warn("Backend Scratch da Grapo falhou; fallback tambem falhou.", primaryError);
        throw error;
      }
    }

    async load(value) {
      const id = extractScratchProjectId(value);
      if (!id) throw new Error("Projeto Scratch invalido.");
      this.progress("Baixando dados", 5, "Consultando o Scratch");
      const metadataPayload = await this.loadMetadata(id);

      this.progress("Baixando dados", 14, "Carregando project.json");
      const projectResponse = await fetch(`${SCRATCH_PROJECT_HOST}${id}?token=${encodeURIComponent(metadataPayload.project_token)}`, { cache: "no-store" });
      if (!projectResponse.ok) throw new Error(projectResponse.status === 404 ? "Projeto nao encontrado." : "Projeto nao esta disponivel.");
      let projectJson;
      try {
        projectJson = await projectResponse.json();
      } catch (_error) {
        throw new Error("Projeto corrompido ou project.json invalido.");
      }
      if (!Array.isArray(projectJson?.targets)) throw new Error("Arquivo SB3 invalido.");

      const names = uniqueAssetNames(projectJson);
      const assets = new Map();
      let completed = 0;
      this.progress("Baixando sprites", 20, `${names.length} assets encontrados`);
      await mapLimit(names, 6, async (name) => {
        const response = await fetch(`${SCRATCH_ASSET_HOST}${encodeURIComponent(name)}/get/`, { cache: "force-cache" });
        if (!response.ok) throw new Error(`Nao foi possivel baixar o asset ${name}.`);
        assets.set(name, await response.blob());
        completed += 1;
        this.progress("Baixando sprites e sons", 20 + (completed / Math.max(1, names.length)) * 68, `${completed}/${names.length}`);
      });

      this.progress("Preparando projeto", 94, "Validando assets");
      const missing = names.filter((name) => !assets.has(name));
      if (missing.length) throw new Error(`Nao foi possivel baixar alguns assets (${missing.length}).`);
      this.progress("Projeto pronto", 100, "Tudo carregado");
      return { id, metadata: metadataPayload, projectJson, assets, offline: false, complete: true };
    }
  }

  class Sb3Reader {
    static async toArrayBuffer(bundle) {
      if (!global.JSZip) throw new Error("Leitor SB3 nao foi carregado.");
      if (!bundle?.projectJson || !(bundle.assets instanceof Map)) throw new Error("Arquivo SB3 invalido.");
      const zip = new global.JSZip();
      zip.file("project.json", JSON.stringify(bundle.projectJson));
      for (const [name, asset] of bundle.assets) {
        const data = asset && typeof asset.arrayBuffer === "function" ? await asset.arrayBuffer() : asset;
        zip.file(name, data);
      }
      return zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE", compressionOptions: { level: 3 } });
    }
  }

  const RUNTIME_SCRIPTS = [
    "assets/vendor/scratch/jszip.min.js",
    "assets/vendor/scratch/scratch-storage.min.js",
    "assets/vendor/scratch/scratch-svg-renderer.js",
    "assets/vendor/scratch/scratch-render.min.js",
    "assets/vendor/scratch/scratch-audio.js",
    "assets/vendor/scratch/scratch-vm.js"
  ];
  let runtimeLoadPromise = null;

  function loadRuntimeScript(src) {
    return new Promise((resolve, reject) => {
      const selector = `script[data-grapo-scratch-runtime="${src}"]`;
      const existing = document.querySelector(selector);
      if (existing?.dataset.loaded === "true") {
        resolve();
        return;
      }
      if (existing) {
        existing.addEventListener("load", resolve, { once: true });
        existing.addEventListener("error", () => reject(new Error(`Falha ao carregar ${src}.`)), { once: true });
        return;
      }
      const script = document.createElement("script");
      script.src = src;
      script.async = false;
      script.dataset.grapoScratchRuntime = src;
      script.addEventListener("load", () => {
        script.dataset.loaded = "true";
        resolve();
      }, { once: true });
      script.addEventListener("error", () => reject(new Error(`Falha ao carregar ${src}.`)), { once: true });
      document.head.appendChild(script);
    });
  }

  function ensureScratchRuntime() {
    if (runtimeLoadPromise) return runtimeLoadPromise;
    runtimeLoadPromise = RUNTIME_SCRIPTS.reduce(
      (promise, src) => promise.then(() => loadRuntimeScript(src)),
      Promise.resolve()
    ).catch((error) => {
      runtimeLoadPromise = null;
      throw error;
    });
    return runtimeLoadPromise;
  }

  class ScratchRuntimeAdapter {
    constructor(mount) {
      this.mount = mount;
      this.vm = null;
      this.renderer = null;
      this.canvas = null;
      this.listeners = [];
    }

    assertRuntime() {
      if (!global.VirtualMachine || !global.ScratchRender || !global.ScratchStorage) {
        throw new Error("Runtime Scratch local nao foi carregado.");
      }
    }

    bindInput() {
      const canvas = this.canvas;
      const vm = this.vm;
      const mouse = (event, isDown) => {
        const rect = canvas.getBoundingClientRect();
        vm.postIOData("mouse", {
          ...(typeof isDown === "boolean" ? { isDown } : {}),
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
          canvasWidth: rect.width,
          canvasHeight: rect.height
        });
      };
      const onMove = (event) => mouse(event);
      const onDown = (event) => { mouse(event, true); event.preventDefault(); canvas.focus(); };
      const onUp = (event) => { mouse(event, false); event.preventDefault(); };
      const onKeyDown = (event) => {
        if (!this.mount.contains(document.activeElement) && document.activeElement !== document.body) return;
        vm.postIOData("keyboard", { keyCode: event.keyCode || event.which, isDown: true });
        if ([32, 37, 38, 39, 40].includes(event.keyCode)) event.preventDefault();
      };
      const onKeyUp = (event) => vm.postIOData("keyboard", { keyCode: event.keyCode || event.which, isDown: false });
      document.addEventListener("mousemove", onMove);
      canvas.addEventListener("mousedown", onDown);
      global.addEventListener("mouseup", onUp);
      global.addEventListener("keydown", onKeyDown);
      global.addEventListener("keyup", onKeyUp);
      this.listeners.push(
        [document, "mousemove", onMove], [canvas, "mousedown", onDown], [global, "mouseup", onUp],
        [global, "keydown", onKeyDown], [global, "keyup", onKeyUp]
      );
    }

    async load(bundle) {
      this.dispose();
      await ensureScratchRuntime();
      this.assertRuntime();
      this.mount.innerHTML = "";
      const canvas = document.createElement("canvas");
      canvas.width = 480;
      canvas.height = 360;
      canvas.tabIndex = 0;
      canvas.className = "scratch-project-canvas";
      this.mount.appendChild(canvas);

      const vm = new global.VirtualMachine();
      const renderer = new global.ScratchRender(canvas);
      vm.attachRenderer(renderer);
      vm.attachStorage(new global.ScratchStorage());
      if (global.ScratchAudio) vm.attachAudioEngine(new global.ScratchAudio());
      if (global.ScratchSVGRenderer?.BitmapAdapter) vm.attachV2BitmapAdapter(new global.ScratchSVGRenderer.BitmapAdapter());

      const sb3 = await Sb3Reader.toArrayBuffer(bundle);
      await vm.loadProject(sb3);
      vm.start();
      this.vm = vm;
      this.renderer = renderer;
      this.canvas = canvas;
      this.bindInput();
      return this;
    }

    start() {
      if (!this.vm) return;
      this.vm.greenFlag();
      this.canvas?.focus();
    }

    stop() {
      this.vm?.stopAll();
    }

    restart() {
      this.stop();
      this.start();
    }

    fullscreen() {
      const target = this.mount.closest(".scratch-player-shell") || this.mount;
      if (document.fullscreenElement) return document.exitFullscreen?.();
      return target.requestFullscreen?.();
    }

    dispose() {
      try { this.vm?.stopAll(); } catch (_error) { /* ignored */ }
      try { this.vm?.quit?.(); } catch (_error) { /* ignored */ }
      for (const [target, name, fn] of this.listeners) target.removeEventListener(name, fn);
      this.listeners.length = 0;
      this.vm = null;
      this.renderer = null;
      this.canvas = null;
      if (this.mount) this.mount.innerHTML = "";
    }
  }

  async function blobToDataUrl(blob, name = "") {
    if (!blob) return "";
    const mime = scratchAssetMimeType(name, blob);
    const typedBlob = typeof blob.slice === "function" && mime && blob.type !== mime
      ? blob.slice(0, blob.size, mime)
      : blob;
    if (typeof FileReader === "undefined") {
      const bytes = new Uint8Array(await typedBlob.arrayBuffer());
      let binary = "";
      for (const byte of bytes) binary += String.fromCharCode(byte);
      return `data:${mime};base64,${btoa(binary)}`;
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(reader.error || new Error("Falha ao converter asset."));
      reader.readAsDataURL(typedBlob);
    });
  }

  function fieldValue(block, name, fallback = "") {
    const field = block?.fields?.[name];
    return Array.isArray(field) ? field[0] : (field?.value ?? fallback);
  }

  function literalFromScratch(value) {
    if (!Array.isArray(value)) return value;
    if (value.length >= 2 && typeof value[0] === "number") return value[1];
    return value[0] ?? "";
  }

  function normalizeScratchRotationStyle(value) {
    const style = String(value || "all around").trim().toLowerCase();
    if (style === "don't rotate" || style === "dont rotate" || style === "do not rotate") return "do not rotate";
    if (style === "left-right" || style === "left right") return "left-right";
    return "all around";
  }

  class ScratchImporter {
    constructor(bridge) {
      this.bridge = bridge;
      this.report = null;
      this.variableMaps = new Map();
      this.listMaps = new Map();
      this.assetSrcCache = new Map();
    }

    async convert(bundle) {
      if (!this.bridge?.blankProjectData || !this.bridge?.makeBlock) throw new Error("A ponte de importacao da Grapo nao esta disponivel.");
      const project = this.bridge.blankProjectData();
      const json = bundle.projectJson;
      const stage = (json.targets || []).find((target) => target.isStage) || null;
      const sprites = (json.targets || []).filter((target) => !target.isStage);
      this.report = { sprites: sprites.length, costumes: 0, sounds: 0, blocks: 0, unsupported: [], warnings: [] };
      this.assetSrcCache.clear();
      project.name = `${bundle.metadata?.title || `Scratch ${bundle.id}`} - Importado`;
      project.screen = { preset: "tradicional", width: SCRATCH_STAGE_WIDTH, height: SCRATCH_STAGE_HEIGHT, scale: "fit" };
      project.world = {
        ...(project.world || {}),
        width: SCRATCH_STAGE_WIDTH,
        height: SCRATCH_STAGE_HEIGHT,
        infinite: false,
        canCrossBarrier: false,
        grid: 0,
        camera: { x: 0, y: 0, zoom: 1, followSpriteId: "" }
      };
      if (project.engine && typeof project.engine === "object") project.engine.renderCameraOnly = false;
      project.variables = {};
      project.variableVisibility = {};
      project.variableStyles = {};
      project.lists = {};
      project.listVisibility = {};
      project.broadcasts = [];
      project.sprites = [];
      project.scratchImport = {
        sourceProjectId: String(bundle.id),
        importedAt: Date.now(),
        title: bundle.metadata?.title || "",
        stageWidth: SCRATCH_STAGE_WIDTH,
        stageHeight: SCRATCH_STAGE_HEIGHT
      };

      const usesPen = (json.targets || []).some((target) => Object.values(target.blocks || {}).some((block) => String(block?.opcode || "").startsWith("pen_")));
      if (usesPen && Array.isArray(project.plugins) && !project.plugins.includes("pen")) project.plugins.push("pen");

      this.prepareVariableMaps(json.targets || [], project);
      this.prepareMonitors(json.monitors || [], json.targets || [], project);
      this.prepareBroadcasts(stage, project);
      if (stage) await this.convertStage(stage, bundle, project);

      for (let i = 0; i < sprites.length; i += 1) {
        project.sprites.push(await this.convertSprite(sprites[i], bundle, i));
      }
      if (stage) {
        const stageSprite = await this.convertStageScripts(stage, bundle);
        if (stageSprite) project.sprites.unshift(stageSprite);
      }

      return { project, report: this.report };
    }

    prepareVariableMaps(targets, project) {
      const usedVariables = new Set();
      const usedLists = new Set();
      for (const target of targets) {
        const variableMap = new Map();
        const listMap = new Map();
        for (const [id, entry] of Object.entries(target.variables || {})) {
          const original = String(entry?.[0] || "variavel");
          let name = original;
          if (usedVariables.has(name) && !target.isStage) name = `${target.name}: ${original}`;
          let suffix = 2;
          while (usedVariables.has(name)) name = `${target.name}: ${original} ${suffix++}`;
          usedVariables.add(name);
          variableMap.set(id, name);
          project.variables[name] = entry?.[1] ?? 0;
          project.variableVisibility[name] = false;
        }
        for (const [id, entry] of Object.entries(target.lists || {})) {
          const original = String(entry?.[0] || "lista");
          let name = original;
          if (usedLists.has(name) && !target.isStage) name = `${target.name}: ${original}`;
          let suffix = 2;
          while (usedLists.has(name)) name = `${target.name}: ${original} ${suffix++}`;
          usedLists.add(name);
          listMap.set(id, name);
          project.lists[name] = Array.isArray(entry?.[1]) ? cloneJson(entry[1]) : [];
          project.listVisibility[name] = false;
        }
        this.variableMaps.set(target, variableMap);
        this.listMaps.set(target, listMap);
      }
    }

    prepareBroadcasts(stage, project) {
      project.broadcasts = [...new Set(Object.values(stage?.broadcasts || {}).map(String).filter(Boolean))];
    }

    mappedMonitorName(monitor, targets, kind) {
      const id = String(monitor?.id || "");
      const spriteName = String(monitor?.spriteName || "");
      const maps = kind === "list" ? this.listMaps : this.variableMaps;
      const sourceKey = kind === "list" ? "lists" : "variables";
      const parameterKey = kind === "list" ? "LIST" : "VARIABLE";
      const preferred = spriteName
        ? targets.filter((target) => !target.isStage && String(target.name || "") === spriteName)
        : targets.filter((target) => target.isStage);
      const ordered = [...preferred, ...targets.filter((target) => !preferred.includes(target))];
      for (const target of ordered) {
        const map = maps.get(target);
        if (id && map?.has(id)) return map.get(id);
      }
      const original = String(monitor?.params?.[parameterKey] || "");
      if (!original) return "";
      for (const target of ordered) {
        for (const [entryId, entry] of Object.entries(target?.[sourceKey] || {})) {
          if (String(entry?.[0] || "") === original) return maps.get(target)?.get(entryId) || original;
        }
      }
      return original;
    }

    prepareMonitors(monitors, targets, project) {
      for (const monitor of monitors || []) {
        if (monitor?.opcode === "data_variable") {
          const name = this.mappedMonitorName(monitor, targets, "variable");
          if (!name || !(name in project.variables)) continue;
          const x = Number(monitor.x);
          const y = Number(monitor.y);
          const mode = String(monitor.mode || "default").toLowerCase();
          project.variableVisibility[name] = monitor.visible !== false;
          project.variableStyles[name] = {
            x: Number.isFinite(x) ? x : 10,
            y: Number.isFinite(y) ? y : 10,
            format: mode === "large" ? "grande" : "padrao",
            font: "Segoe UI",
            fontSize: mode === "large" ? 22 : 12,
            textColor: "#1f2937",
            bgColor: "#ffffff",
            borderColor: "#ff8c1a",
            shape: "arredondado",
            transparent: false,
            valueOnly: mode === "large",
            scratchMode: mode,
            scratchWidth: Number(monitor.width) || 0,
            scratchHeight: Number(monitor.height) || 0,
            scratchSliderMin: Number(monitor.sliderMin),
            scratchSliderMax: Number(monitor.sliderMax),
            scratchDiscrete: monitor.isDiscrete !== false
          };
          continue;
        }
        if (monitor?.opcode === "data_listcontents") {
          const name = this.mappedMonitorName(monitor, targets, "list");
          if (name && name in project.lists) project.listVisibility[name] = monitor.visible !== false;
        }
      }
    }

    async assetSrc(bundle, asset) {
      const name = typeof asset === "string" ? asset : scratchAssetName(asset);
      if (!name) return "";
      if (!this.assetSrcCache.has(name)) {
        const blob = bundle.assets.get(name);
        this.assetSrcCache.set(name, blob ? blobToDataUrl(blob, name) : Promise.resolve(""));
      }
      return this.assetSrcCache.get(name);
    }

    async convertStage(stage, bundle, project) {
      const costumes = stage.costumes || [];
      const index = Math.max(0, Math.min(costumes.length - 1, Number(stage.currentCostume) || 0));
      const selected = costumes[index];
      project.backdrops = [];
      project.tempo = Number(stage.tempo) || 60;
      project.scratchImport.stageCostumes = [];
      for (const costume of costumes) {
        const backdrop = {
          name: costume.name || `backdrop${project.backdrops.length + 1}`,
          color: "#ffffff",
          src: await this.assetSrc(bundle, costume),
          scratchRotationCenterX: costume.rotationCenterX,
          scratchRotationCenterY: costume.rotationCenterY,
          scratchBitmapResolution: costume.bitmapResolution || 1
        };
        project.backdrops.push(backdrop);
        project.scratchImport.stageCostumes.push({
          name: backdrop.name,
          rotationCenterX: costume.rotationCenterX,
          rotationCenterY: costume.rotationCenterY,
          bitmapResolution: costume.bitmapResolution || 1
        });
        this.report.costumes += 1;
      }
      if (!project.backdrops.length) project.backdrops.push({ name: "backdrop1", color: "#ffffff", src: "" });
      project.backdropIndex = Math.max(0, Math.min(project.backdrops.length - 1, index));
      project.backdrop = project.backdrops[project.backdropIndex];
    }

    async convertedCostumes(target, bundle, count = true) {
      const result = [];
      for (const costume of target.costumes || []) {
        result.push({
          name: costume.name || `costume${result.length + 1}`,
          kind: "image",
          src: await this.assetSrc(bundle, costume),
          scratchRotationCenterX: costume.rotationCenterX,
          scratchRotationCenterY: costume.rotationCenterY,
          scratchBitmapResolution: costume.bitmapResolution || 1
        });
        if (count) this.report.costumes += 1;
      }
      return result;
    }

    async convertedSounds(target, bundle) {
      const result = [];
      for (const sound of target.sounds || []) {
        result.push({
          id: `scratch_sound_${sound.assetId || result.length}`,
          name: sound.name || `som${result.length + 1}`,
          src: await this.assetSrc(bundle, sound),
          duration: 0,
          scratchRate: sound.rate,
          scratchSampleCount: sound.sampleCount
        });
        this.report.sounds += 1;
      }
      return result;
    }

    async convertSprite(target, bundle, index) {
      const costumes = await this.convertedCostumes(target, bundle);
      const sounds = await this.convertedSounds(target, bundle);
      const groups = this.convertTopLevelScripts(target);
      return {
        id: `scratch_sprite_${bundle.id}_${index}`,
        name: target.name || `Sprite ${index + 1}`,
        x: Number(target.x) || 0,
        y: Number(target.y) || 0,
        z: 0,
        size: Number(target.size) || 100,
        width: null,
        height: null,
        scaleX: 1,
        scaleY: 1,
        direction: Number(target.direction) || 90,
        rotationStyle: normalizeScratchRotationStyle(target.rotationStyle),
        visible: target.visible !== false,
        solid: false,
        ghost: false,
        folderId: "home",
        familyId: "",
        components: [],
        behaviors: [],
        pushable: false,
        draggable: Boolean(target.draggable),
        layer: Number(target.layerOrder) || index,
        volume: Number(target.volume) || 100,
        effects: cloneJson(target.effects || {}),
        sounds,
        costumes: costumes.length ? costumes : [{ name: "costume1", src: "assets/default-sprite.svg" }],
        costumeIndex: Math.max(0, Math.min(Math.max(0, costumes.length - 1), Number(target.currentCostume) || 0)),
        costumeAnimation: { enabled: false, fps: 6, lastTime: 0 },
        activeWorkspaceId: `scratch_tab_${bundle.id}_${index}`,
        workspaces: [{ id: `scratch_tab_${bundle.id}_${index}`, name: "Scratch importado", familyId: "", groups }],
        scripts: [],
        scratchSource: {
          importedFromScratch: true,
          useScratchSizing: true,
          targetName: target.name || "",
          variables: cloneJson(target.variables || {}),
          lists: cloneJson(target.lists || {})
        }
      };
    }

    async convertStageScripts(stage, bundle) {
      const groups = this.convertTopLevelScripts(stage);
      if (!groups.length) return null;
      const sounds = await this.convertedSounds(stage, bundle);
      return {
        id: `scratch_stage_${bundle.id}`,
        name: "Palco Scratch",
        x: 0, y: 0, z: 0, size: 100, direction: 90, rotationStyle: "all around",
        visible: false, solid: false, ghost: true, folderId: "home", familyId: "", components: [], behaviors: [], pushable: false,
        draggable: false, layer: -1, volume: Number(stage.volume) || 100, effects: {}, sounds,
        costumes: [{ name: "stage", src: "assets/default-sprite.svg" }],
        costumeIndex: 0,
        costumeAnimation: { enabled: false, fps: 6, lastTime: 0 },
        activeWorkspaceId: `scratch_stage_tab_${bundle.id}`,
        workspaces: [{ id: `scratch_stage_tab_${bundle.id}`, name: "Scripts do palco", familyId: "", groups }],
        scripts: [], scratchStageProxy: true,
        scratchSource: { importedFromScratch: true, targetName: stage.name || "Stage" }
      };
    }

    procedureMetadata(source, target) {
      let mutation = source?.mutation || null;
      if (source?.opcode === "procedures_definition") {
        const prototypeId = source.inputs?.custom_block?.[1];
        mutation = typeof prototypeId === "string" ? target.blocks?.[prototypeId]?.mutation || mutation : mutation;
      }
      if (!mutation) return null;
      const proccode = String(mutation.proccode || "").trim();
      if (!proccode) return null;
      const argumentIds = parseScratchJsonArray(mutation.argumentids).map(String);
      let argumentNames = parseScratchJsonArray(mutation.argumentnames).map(String);
      let argumentDefaults = parseScratchJsonArray(mutation.argumentdefaults);
      if ((!argumentNames.length || !argumentDefaults.length) && source?.opcode === "procedures_call") {
        const prototype = Object.values(target.blocks || {}).find((block) =>
          block?.opcode === "procedures_prototype" && String(block.mutation?.proccode || "").trim() === proccode
        );
        if (prototype?.mutation) {
          if (!argumentNames.length) argumentNames = parseScratchJsonArray(prototype.mutation.argumentnames).map(String);
          if (!argumentDefaults.length) argumentDefaults = parseScratchJsonArray(prototype.mutation.argumentdefaults);
        }
      }
      return {
        proccode,
        argumentIds,
        argumentNames,
        argumentDefaults,
        warp: mutation.warp === true || String(mutation.warp) === "true"
      };
    }

    convertTopLevelScripts(target) {
      const blocks = target.blocks || {};
      const starts = Object.entries(blocks)
        .filter(([_id, block]) => block && block.topLevel && !block.shadow)
        .map(([id, block]) => ({ id, block }))
        .sort((a, b) => (Number(a.block.y) || 0) - (Number(b.block.y) || 0) || (Number(a.block.x) || 0) - (Number(b.block.x) || 0));
      const groups = [];
      for (const start of starts) {
        const chain = this.convertChain(start.id, target, false);
        if (!chain.length) continue;
        groups.push({
          id: `scratch_group_${start.id}`,
          title: start.block.opcode || "Script Scratch",
          x: Number(start.block.x) || 22,
          y: Number(start.block.y) || 24,
          minimized: false,
          blocks: chain,
          notes: []
        });
      }
      return groups;
    }

    convertChain(startId, target, asReporter) {
      const result = [];
      const visited = new Set();
      let id = startId;
      while (id && !visited.has(id)) {
        visited.add(id);
        const source = target.blocks?.[id];
        if (!source) break;
        const converted = this.convertBlock(source, target, asReporter);
        if (converted) result.push(converted);
        id = source.next || null;
      }
      return result;
    }

    scratchInputValue(input, target, expectedReporter = false) {
      if (!Array.isArray(input)) return { value: input ?? "", block: null };
      const raw = input[1];
      if (typeof raw === "string") {
        const source = target.blocks?.[raw];
        if (!source) return { value: raw, block: null };
        if (MENU_OPCODES.has(source.opcode) || source.shadow) {
          const first = Object.values(source.fields || {})[0];
          return { value: Array.isArray(first) ? first[0] : literalFromScratch(first), block: null };
        }
        return { value: "", block: this.convertBlock(source, target, true) };
      }
      if (Array.isArray(raw)) return { value: literalFromScratch(raw), block: null };
      if (raw && typeof raw === "object") return { value: String(raw), block: null };
      if (input.length > 2 && Array.isArray(input[2])) return { value: literalFromScratch(input[2]), block: null };
      return { value: raw ?? "", block: null };
    }

    mappedFieldValue(source, target, name) {
      let field = source.fields?.[name];
      if (!field) {
        const aliases = SCRATCH_FIELD_ALIASES[source.opcode]?.[name] || [];
        for (const alias of aliases) {
          if (source.fields?.[alias]) {
            field = source.fields[alias];
            break;
          }
        }
      }
      if (!field) return undefined;
      let value = Array.isArray(field) ? field[0] : field.value;
      const id = Array.isArray(field) ? field[1] : field.id;
      if (name === "VARIABLE" && id) value = this.variableMaps.get(target)?.get(id) || value;
      if (name === "LIST" && id) value = this.listMaps.get(target)?.get(id) || value;
      return value;
    }

    convertBlock(source, target, asReporter) {
      if (!source || MENU_OPCODES.has(source.opcode)) return null;
      const supported = this.bridge.hasBlock(source.opcode);
      const defId = supported ? source.opcode : (asReporter ? "scratch_unsupported_reporter" : "scratch_unsupported_command");
      const block = this.bridge.makeBlock(defId);
      if (!block) return null;
      this.report.blocks += 1;
      if (!supported) {
        const label = String(source.opcode || "bloco desconhecido");
        if (block.inputs?.OPCODE) block.inputs.OPCODE.value = label;
        this.report.unsupported.push(label);
        return block;
      }

      const procedure = this.procedureMetadata(source, target);
      if (procedure && (source.opcode === "procedures_definition" || source.opcode === "procedures_call")) {
        if (block.inputs?.NAME) block.inputs.NAME.value = procedure.proccode;
        block.scratchProcedure = procedure;
        if (source.opcode === "procedures_call") {
          block.scratchArguments = procedure.argumentIds.map((id, index) => {
            const converted = this.scratchInputValue(source.inputs?.[id], target, true);
            return {
              id,
              name: procedure.argumentNames[index] || id,
              defaultValue: procedure.argumentDefaults[index] ?? "",
              value: converted.value,
              block: converted.block
            };
          });
        }
      }

      for (const inputName of Object.keys(block.inputs || {})) {
        let sourceInput = source.inputs?.[inputName];
        if (!sourceInput) {
          const aliases = SCRATCH_INPUT_ALIASES[source.opcode]?.[inputName] || [];
          for (const alias of aliases) {
            if (source.inputs?.[alias]) {
              sourceInput = source.inputs[alias];
              break;
            }
          }
        }
        if (sourceInput) {
          const converted = this.scratchInputValue(sourceInput, target, true);
          block.inputs[inputName].value = converted.value;
          block.inputs[inputName].block = converted.block;
          continue;
        }
        const field = this.mappedFieldValue(source, target, inputName);
        if (field !== undefined) block.inputs[inputName].value = field;
      }

      for (const childName of Object.keys(block.children || {})) {
        const input = source.inputs?.[childName];
        const childId = Array.isArray(input) && typeof input[1] === "string" ? input[1] : null;
        block.children[childName] = childId ? this.convertChain(childId, target, false) : [];
      }
      return block;
    }
  }

  function qs(id) { return document.getElementById(id); }

  class ScratchImportUI {
    constructor() {
      this.storage = new ScratchOfflineStorage();
      this.bundle = null;
      this.player = null;
      this.elements = {};
    }

    init() {
      if (typeof document === "undefined") return;
      const ids = [
        "scratchImportBtn", "communityScratchImportBtn", "scratchImportOverlay", "scratchImportCloseBtn", "scratchProjectLinkInput", "scratchDoImportBtn",
        "scratchImportStatus", "scratchImportProgressBar", "scratchImportProgressText", "scratchLoadedPanel", "scratchLoadedTitle",
        "scratchLoadedMeta", "scratchPlayBtn", "scratchConvertBtn", "scratchSaveOfflineBtn", "scratchOfflineList",
        "scratchDuplicatePanel", "scratchDuplicateOpenBtn", "scratchDuplicateUpdateBtn", "scratchDuplicateCopyBtn",
        "scratchPlayerOverlay", "scratchPlayerCloseBtn", "scratchPlayerMount", "scratchPlayerStartBtn", "scratchPlayerStopBtn",
        "scratchPlayerRestartBtn", "scratchPlayerFullscreenBtn", "scratchConversionReport"
      ];
      for (const id of ids) this.elements[id] = qs(id);
      if (!this.elements.scratchImportBtn || !this.elements.scratchImportOverlay) return;

      this.elements.scratchImportBtn.addEventListener("click", () => this.open());
      this.elements.communityScratchImportBtn?.addEventListener("click", () => this.open());
      this.elements.scratchImportCloseBtn?.addEventListener("click", () => this.close());
      this.elements.scratchDoImportBtn?.addEventListener("click", () => this.importFromInput());
      this.elements.scratchProjectLinkInput?.addEventListener("keydown", (event) => { if (event.key === "Enter") this.importFromInput(); });
      this.elements.scratchPlayBtn?.addEventListener("click", () => this.play(this.bundle));
      this.elements.scratchSaveOfflineBtn?.addEventListener("click", () => this.saveOffline(false));
      this.elements.scratchConvertBtn?.addEventListener("click", () => this.convert(this.bundle));
      this.elements.scratchPlayerCloseBtn?.addEventListener("click", () => this.closePlayer());
      this.elements.scratchPlayerStartBtn?.addEventListener("click", () => this.player?.start());
      this.elements.scratchPlayerStopBtn?.addEventListener("click", () => this.player?.stop());
      this.elements.scratchPlayerRestartBtn?.addEventListener("click", () => this.player?.restart());
      this.elements.scratchPlayerFullscreenBtn?.addEventListener("click", () => this.player?.fullscreen());
      this.elements.scratchDuplicateOpenBtn?.addEventListener("click", () => this.openExisting());
      this.elements.scratchDuplicateUpdateBtn?.addEventListener("click", () => this.updateExisting());
      this.elements.scratchDuplicateCopyBtn?.addEventListener("click", () => this.importRemote(true));
    }

    async open() {
      this.elements.scratchImportOverlay.classList.remove("hidden-modal");
      this.setStatus("Cole um link ou ID de projeto Scratch.");
      await this.renderOffline();
      this.elements.scratchProjectLinkInput?.focus();
    }

    close() {
      this.elements.scratchImportOverlay.classList.add("hidden-modal");
    }

    setStatus(message, isError = false) {
      const el = this.elements.scratchImportStatus;
      if (!el) return;
      el.textContent = message;
      el.classList.toggle("error", Boolean(isError));
    }

    setProgress({ stage, percent, detail }) {
      if (this.elements.scratchImportProgressBar) this.elements.scratchImportProgressBar.style.width = `${percent}%`;
      if (this.elements.scratchImportProgressText) this.elements.scratchImportProgressText.textContent = `${stage}${detail ? ` · ${detail}` : ""} · ${percent}%`;
    }

    async importFromInput() {
      const id = extractScratchProjectId(this.elements.scratchProjectLinkInput?.value);
      this.elements.scratchLoadedPanel?.classList.add("hidden");
      this.elements.scratchDuplicatePanel?.classList.add("hidden");
      this.elements.scratchConversionReport?.classList.add("hidden");
      if (!id) {
        this.setStatus("Projeto Scratch invalido.", true);
        return;
      }
      try {
        const existing = await this.storage.findLatestBySourceId(id);
        if (existing) {
          this.duplicateRecord = existing;
          this.elements.scratchDuplicatePanel?.classList.remove("hidden");
          this.setStatus("Este projeto ja foi importado. Voce pode abrir, atualizar ou criar uma copia.");
          return;
        }
      } catch (_error) { /* offline storage is optional for first import */ }
      await this.importRemote(false);
    }

    async importRemote(saveAsCopy) {
      const value = this.elements.scratchProjectLinkInput?.value;
      this.elements.scratchDoImportBtn.disabled = true;
      this.setStatus("Carregando projeto...");
      this.setProgress({ stage: "Baixando dados", percent: 1, detail: "" });
      try {
        const loader = new ScratchProjectLoader({ onProgress: (info) => this.setProgress(info) });
        this.bundle = await loader.load(value);
        this.showLoaded(this.bundle);
        if (saveAsCopy) {
          await this.storage.save(this.bundle, { copy: true });
          this.setStatus("Copia offline criada.");
          await this.renderOffline();
        } else {
          this.setStatus("Projeto carregado!");
        }
      } catch (error) {
        this.setStatus(errorMessage(error), true);
      } finally {
        this.elements.scratchDoImportBtn.disabled = false;
      }
    }

    showLoaded(bundle) {
      this.elements.scratchDuplicatePanel?.classList.add("hidden");
      this.elements.scratchLoadedPanel?.classList.remove("hidden");
      if (this.elements.scratchLoadedTitle) this.elements.scratchLoadedTitle.textContent = bundle.metadata?.title || `Scratch ${bundle.id}`;
      if (this.elements.scratchLoadedMeta) {
        const targets = bundle.projectJson?.targets || [];
        const sprites = targets.filter((target) => !target.isStage).length;
        const assets = uniqueAssetNames(bundle.projectJson).length;
        this.elements.scratchLoadedMeta.textContent = `${sprites} sprites · ${assets} assets${bundle.offline ? " · Disponivel offline ✓" : ""}`;
      }
    }

    async saveOffline(copy) {
      if (!this.bundle) return;
      try {
        await this.storage.save(this.bundle, { copy });
        this.setStatus("Disponivel offline ✓");
        await this.renderOffline();
      } catch (error) {
        this.setStatus(errorMessage(error), true);
      }
    }

    async openExisting() {
      if (!this.duplicateRecord) return;
      const bundle = await this.storage.get(this.duplicateRecord.storageId);
      if (!bundle) return;
      this.bundle = bundle;
      this.showLoaded(bundle);
      this.setStatus("Projeto carregado da copia offline.");
    }

    async updateExisting() {
      const value = this.elements.scratchProjectLinkInput?.value;
      try {
        const loader = new ScratchProjectLoader({ onProgress: (info) => this.setProgress(info) });
        const bundle = await loader.load(value);
        await this.storage.save(bundle, { copy: false, storageId: this.duplicateRecord?.storageId });
        this.bundle = bundle;
        this.showLoaded(bundle);
        this.setStatus("Copia offline atualizada.");
        await this.renderOffline();
      } catch (error) {
        this.setStatus(errorMessage(error), true);
      }
    }

    async play(bundle) {
      if (!bundle) return;
      try {
        this.elements.scratchPlayerOverlay?.classList.remove("hidden-modal");
        this.elements.scratchPlayerMount.innerHTML = '<div class="scratch-player-loading">Preparando jogo Scratch...</div>';
        this.player?.dispose();
        this.player = new ScratchRuntimeAdapter(this.elements.scratchPlayerMount);
        await this.player.load(bundle);
        this.player.start();
      } catch (error) {
        this.elements.scratchPlayerMount.textContent = errorMessage(error);
      }
    }

    closePlayer() {
      this.player?.dispose();
      this.player = null;
      this.elements.scratchPlayerOverlay?.classList.add("hidden-modal");
    }

    async convert(bundle) {
      if (!bundle) return;
      try {
        this.setStatus("Convertendo projeto para Grapo...");
        const importer = new ScratchImporter(global.GrapoScratchImportBridge);
        const result = await importer.convert(bundle);
        global.GrapoScratchImportBridge.openConvertedProject(result.project);
        const unsupported = [...new Set(result.report.unsupported)];
        if (this.elements.scratchConversionReport) {
          const warnings = (result.report.warnings || []).map((warning) => `<span class="warning">⚠ ${escapeHtml(warning)}</span>`);
          this.elements.scratchConversionReport.innerHTML = [
            '<strong>Importacao concluida!</strong>',
            `<span>✓ ${result.report.sprites} sprites</span>`,
            `<span>✓ ${result.report.costumes} fantasias/cenarios</span>`,
            `<span>✓ ${result.report.sounds} sons</span>`,
            `<span>✓ ${result.report.blocks - result.report.unsupported.length} blocos convertidos</span>`,
            unsupported.length ? `<span class="warning">⚠ ${result.report.unsupported.length} blocos nao suportados (${escapeHtml(unsupported.slice(0, 4).join(", "))}${unsupported.length > 4 ? "..." : ""})</span>` : '<span>✓ Nenhum bloco desconhecido</span>',
            ...warnings
          ].join("");
          this.elements.scratchConversionReport.classList.remove("hidden");
        }
        this.setStatus("Projeto convertido e aberto na Grapo.");
      } catch (error) {
        this.setStatus(errorMessage(error), true);
      }
    }

    async renderOffline() {
      const list = this.elements.scratchOfflineList;
      if (!list) return;
      let projects = [];
      try { projects = await this.storage.list(); } catch (_error) { /* ignored */ }
      list.innerHTML = "";
      if (!projects.length) {
        list.innerHTML = '<p class="scratch-offline-empty">Nenhum projeto Scratch salvo offline.</p>';
        return;
      }
      for (const project of projects) {
        const card = document.createElement("article");
        card.className = "scratch-offline-card";
        card.innerHTML = `<div><strong>${escapeHtml(project.title || `Scratch ${project.sourceId}`)}</strong><small>Scratch · Disponivel offline ✓</small></div>`;
        const actions = document.createElement("div");
        const play = document.createElement("button"); play.type = "button"; play.textContent = "JOGAR";
        const edit = document.createElement("button"); edit.type = "button"; edit.textContent = "EDITAR";
        const del = document.createElement("button"); del.type = "button"; del.className = "danger"; del.textContent = "EXCLUIR";
        play.addEventListener("click", async () => this.play(await this.storage.get(project.storageId)));
        edit.addEventListener("click", async () => this.convert(await this.storage.get(project.storageId)));
        del.addEventListener("click", async () => { await this.storage.remove(project.storageId); await this.renderOffline(); });
        actions.append(play, edit, del);
        card.appendChild(actions);
        list.appendChild(card);
      }
    }
  }

  function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  }

  const api = {
    extractScratchProjectId,
    uniqueAssetNames,
    ScratchProjectLoader,
    Sb3Reader,
    ScratchRuntimeAdapter,
    ScratchOfflineStorage,
    ScratchImporter,
    init() {
      const ui = new ScratchImportUI();
      ui.init();
      return ui;
    }
  };

  global.GrapoScratchImporter = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => api.init(), { once: true });
    else api.init();
  }
})(typeof window !== "undefined" ? window : globalThis);
