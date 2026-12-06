(function (root) {
  "use strict";

  const VERSION = 1;
  const DEFAULT_ACTIONS = [
    { id: "move_left", name: "move_left", bindings: ["key:a", "key:left arrow", "pad:axis0-"] },
    { id: "move_right", name: "move_right", bindings: ["key:d", "key:right arrow", "pad:axis0+"] },
    { id: "move_up", name: "move_up", bindings: ["key:w", "key:up arrow", "pad:axis1-"] },
    { id: "move_down", name: "move_down", bindings: ["key:s", "key:down arrow", "pad:axis1+"] },
    { id: "jump", name: "jump", bindings: ["key:space", "pad:0"] },
    { id: "interact", name: "interact", bindings: ["key:e", "mouse:left", "pad:2"] }
  ];

  let bridge = null;
  let mounted = false;
  let ui = null;
  const mouseButtons = new Set();
  const gamepadActionState = new Map();
  let gamepadFrame = 0;

  function uid(prefix) {
    return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
  }

  function serializableClone(value) {
    return JSON.parse(JSON.stringify(value, (key, current) => {
      if (["image", "audioBuffer", "blob", "_decodePromise", "_rt", "pluginJoystickMovement", "animation2DState", "__animEasyApiInstalled"].includes(key)) return undefined;
      if (key.startsWith("_runtime")) return undefined;
      return current;
    }));
  }

  function normalizeName(value, fallback, max = 48) {
    return String(value || "").trim().replace(/\s+/g, " ").slice(0, max) || fallback;
  }

  function normalizeTags(value) {
    const source = Array.isArray(value) ? value : String(value || "").split(/[,;]/);
    return [...new Set(source.map((item) => String(item || "").trim().toLowerCase()).filter(Boolean))].slice(0, 24);
  }

  function normalizeSprite(sprite) {
    if (!sprite || typeof sprite !== "object") return sprite;
    sprite.tags = normalizeTags(sprite.tags);
    sprite.group = normalizeName(sprite.group, "", 48);
    return sprite;
  }

  function normalizeBinding(binding) {
    let token = String(binding || "").trim().toLowerCase();
    if (!token) return "";
    token = token.replace(/^keyboard:/, "key:").replace(/^gamepad:/, "pad:");
    if (!token.includes(":")) token = `key:${token}`;
    return token;
  }

  function normalizeAction(action, index) {
    const name = normalizeName(action?.name, `action_${index + 1}`, 40).replace(/\s+/g, "_").toLowerCase();
    const bindings = [...new Set((Array.isArray(action?.bindings) ? action.bindings : String(action?.bindings || "").split(","))
      .map(normalizeBinding)
      .filter(Boolean))].slice(0, 12);
    return {
      id: String(action?.id || name || uid("action")),
      name,
      bindings
    };
  }

  function normalizeProject(project) {
    if (!project || typeof project !== "object") return null;
    const source = project.coreSystems && typeof project.coreSystems === "object" ? project.coreSystems : {};
    const sceneSource = source.scenes && typeof source.scenes === "object" ? source.scenes : {};
    const scenes = Array.isArray(sceneSource.items) ? sceneSource.items.map((scene, index) => ({
      id: String(scene?.id || uid("scene")),
      name: normalizeName(scene?.name, `Cena ${index + 1}`),
      snapshot: scene?.snapshot && typeof scene.snapshot === "object" ? scene.snapshot : null
    })).slice(0, 100) : [];
    if (!scenes.length) scenes.push({ id: "scene_main", name: "Cena 1", snapshot: null });

    const prefabs = Array.isArray(source.prefabs) ? source.prefabs.map((prefab, index) => ({
      id: String(prefab?.id || uid("prefab")),
      name: normalizeName(prefab?.name, `Prefab ${index + 1}`),
      sprite: prefab?.sprite && typeof prefab.sprite === "object" ? prefab.sprite : null
    })).filter((prefab) => prefab.sprite).slice(0, 200) : [];

    let inputActions = Array.isArray(source.inputActions)
      ? source.inputActions.map(normalizeAction).filter((action) => action.name)
      : [];
    if (!inputActions.length) inputActions = DEFAULT_ACTIONS.map((action, index) => normalizeAction(action, index));

    source.version = VERSION;
    sceneSource.activeId = scenes.some((scene) => scene.id === sceneSource.activeId) ? sceneSource.activeId : scenes[0].id;
    sceneSource.items = scenes;
    source.scenes = sceneSource;
    source.prefabs = prefabs;
    source.inputActions = inputActions;
    project.coreSystems = source;
    (project.sprites || []).forEach(normalizeSprite);
    return source;
  }

  function sceneNames(project) {
    return normalizeProject(project)?.scenes.items.map((scene) => scene.name) || [];
  }

  function prefabNames(project) {
    return normalizeProject(project)?.prefabs.map((prefab) => prefab.name) || [];
  }

  function actionNames(project) {
    return normalizeProject(project)?.inputActions.map((action) => action.name) || [];
  }

  function captureScene(project) {
    normalizeProject(project);
    return serializableClone({
      world: project.world,
      threeD: project.threeD,
      backdrop: project.backdrop,
      backdrops: project.backdrops,
      backdropIndex: project.backdropIndex,
      sprites: (project.sprites || []).filter((sprite) => !sprite.isClone),
      textItems: project.textItems || [],
      penLayer: project.penLayer || { segments: [], stamps: [] },
      hudUI: project.hudUI || { version: 1, enabled: true, editorHidden: false, elements: [] }
    });
  }

  function activeScene(project) {
    const systems = normalizeProject(project);
    return systems?.scenes.items.find((scene) => scene.id === systems.scenes.activeId) || systems?.scenes.items[0] || null;
  }

  function findScene(project, value) {
    const systems = normalizeProject(project);
    const needle = String(value || "").trim().toLowerCase();
    return systems?.scenes.items.find((scene) => scene.id === value || scene.name.toLowerCase() === needle) || null;
  }

  function saveScene(project, value) {
    const systems = normalizeProject(project);
    const name = normalizeName(value, activeScene(project)?.name || "Cena 1");
    let scene = findScene(project, name);
    if (!scene) {
      scene = { id: uid("scene"), name, snapshot: null };
      systems.scenes.items.push(scene);
    }
    scene.name = name;
    scene.snapshot = captureScene(project);
    systems.scenes.activeId = scene.id;
    return scene;
  }

  function createScene(project, value) {
    const systems = normalizeProject(project);
    let baseName = normalizeName(value, `Cena ${systems.scenes.items.length + 1}`);
    let name = baseName;
    let suffix = 2;
    while (findScene(project, name)) name = `${baseName} ${suffix++}`;
    const snapshot = captureScene(project);
    snapshot.sprites = [];
    snapshot.textItems = [];
    snapshot.penLayer = { segments: [], stamps: [] };
    const scene = { id: uid("scene"), name, snapshot };
    systems.scenes.items.push(scene);
    systems.scenes.activeId = scene.id;
    return scene;
  }

  function sceneSnapshot(project, value) {
    const scene = findScene(project, value);
    return scene?.snapshot ? serializableClone(scene.snapshot) : null;
  }

  function setActiveScene(project, value) {
    const systems = normalizeProject(project);
    const scene = findScene(project, value);
    if (!scene) return null;
    systems.scenes.activeId = scene.id;
    return scene;
  }

  function savePrefab(project, sprite, value) {
    if (!sprite) return null;
    const systems = normalizeProject(project);
    normalizeSprite(sprite);
    const name = normalizeName(value, `${sprite.name || "Objeto"} Prefab`);
    const existing = systems.prefabs.find((prefab) => prefab.name.toLowerCase() === name.toLowerCase());
    const data = serializableClone(sprite);
    delete data.id;
    delete data.isClone;
    delete data.cloneSource;
    data.name = sprite.name || name;
    const prefab = existing || { id: uid("prefab"), name, sprite: data };
    prefab.name = name;
    prefab.sprite = data;
    if (!existing) systems.prefabs.push(prefab);
    return prefab;
  }

  function findPrefab(project, value) {
    const systems = normalizeProject(project);
    const needle = String(value || "").trim().toLowerCase();
    return systems?.prefabs.find((prefab) => prefab.id === value || prefab.name.toLowerCase() === needle) || null;
  }

  function deletePrefab(project, value) {
    const systems = normalizeProject(project);
    const prefab = findPrefab(project, value);
    if (!prefab) return false;
    systems.prefabs = systems.prefabs.filter((item) => item.id !== prefab.id);
    return true;
  }

  function findAction(project, value) {
    const systems = normalizeProject(project);
    const needle = String(value || "").trim().toLowerCase();
    return systems?.inputActions.find((action) => action.id === value || action.name.toLowerCase() === needle) || null;
  }

  function upsertAction(project, name, bindings) {
    const systems = normalizeProject(project);
    const normalized = normalizeAction({ name, bindings }, systems.inputActions.length);
    const existing = findAction(project, normalized.name);
    if (existing) {
      existing.name = normalized.name;
      existing.bindings = normalized.bindings;
      return existing;
    }
    systems.inputActions.push(normalized);
    return normalized;
  }

  function keyboardSet(keys) {
    if (keys instanceof Set) return keys;
    return new Set(Array.isArray(keys) ? keys : []);
  }

  function gamepads(navigatorRef) {
    try {
      return Array.from(navigatorRef?.getGamepads?.() || []).filter(Boolean);
    } catch {
      return [];
    }
  }

  function bindingPressed(binding, keys, mouse, navigatorRef) {
    const token = normalizeBinding(binding);
    if (token.startsWith("key:")) return keyboardSet(keys).has(token.slice(4));
    if (token === "mouse:left") return mouseButtons.has("left") || Boolean(mouse?.down);
    if (token === "mouse:right") return mouseButtons.has("right");
    if (token === "mouse:middle") return mouseButtons.has("middle");
    if (!token.startsWith("pad:")) return false;
    const spec = token.slice(4);
    const pads = gamepads(navigatorRef || root.navigator);
    const axisMatch = /^axis(\d+)([+-])$/.exec(spec);
    if (axisMatch) {
      const index = Number(axisMatch[1]);
      const direction = axisMatch[2] === "+" ? 1 : -1;
      return pads.some((pad) => (Number(pad.axes?.[index]) || 0) * direction > 0.55);
    }
    const button = Number(spec);
    return Number.isInteger(button) && pads.some((pad) => Boolean(pad.buttons?.[button]?.pressed));
  }

  function actionPressed(project, value, keys, mouse, navigatorRef) {
    const action = findAction(project, value);
    return Boolean(action && action.bindings.some((binding) => bindingPressed(binding, keys, mouse, navigatorRef)));
  }

  function gamepadActionPressed(project, value, navigatorRef) {
    const action = findAction(project, value);
    return Boolean(action && action.bindings.some((binding) => {
      const token = normalizeBinding(binding);
      return token.startsWith("pad:") && bindingPressed(token, new Set(), { down: false }, navigatorRef);
    }));
  }

  function actionMatchesInput(project, value, input) {
    const action = findAction(project, value);
    if (!action) return false;
    const token = normalizeBinding(input);
    return action.bindings.includes(token);
  }

  function tagHas(sprite, tag) {
    normalizeSprite(sprite);
    return sprite?.tags.includes(String(tag || "").trim().toLowerCase()) || false;
  }

  function setTag(sprite, tag, enabled = true) {
    if (!sprite) return false;
    normalizeSprite(sprite);
    const value = String(tag || "").trim().toLowerCase();
    if (!value) return false;
    const alreadyHas = sprite.tags.includes(value);
    if ((enabled && alreadyHas) || (!enabled && !alreadyHas)) return false;
    if (enabled) sprite.tags = normalizeTags([...sprite.tags, value]);
    else sprite.tags = sprite.tags.filter((item) => item !== value);
    return true;
  }

  function inGroup(sprite, group) {
    normalizeSprite(sprite);
    return Boolean(sprite && sprite.group && sprite.group.toLowerCase() === String(group || "").trim().toLowerCase());
  }

  function setGroup(sprite, group) {
    if (!sprite) return false;
    const next = normalizeName(group, "", 48);
    if (sprite.group === next) return false;
    sprite.group = next;
    return true;
  }

  function injectStyle() {
    if (root.document?.getElementById("grapoCoreSystemsStyle")) return;
    const style = root.document?.createElement("style");
    if (!style) return;
    style.id = "grapoCoreSystemsStyle";
    style.textContent = `
      .core-systems-panel{display:grid;gap:8px;padding:10px;border-top:1px solid var(--border,#ded7ec)}
      .core-systems-panel .core-system-card{border:1px solid var(--border,#ded7ec);border-radius:10px;background:var(--panel,#fff);overflow:hidden}
      .core-systems-panel summary{cursor:pointer;font-weight:700;padding:8px 10px;user-select:none}
      .core-systems-panel .core-system-body{display:grid;gap:7px;padding:0 10px 10px}
      .core-systems-panel .core-system-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px}
      .core-systems-panel .core-system-actions{display:flex;gap:5px;flex-wrap:wrap}
      .core-systems-panel input,.core-systems-panel select{min-width:0;width:100%}
      .core-object-meta{grid-column:1/-1;display:grid;grid-template-columns:1fr 1fr;gap:6px}
      .core-system-note{font-size:11px;opacity:.72;margin:0}
    `;
    root.document.head.appendChild(style);
  }

  function makeOption(value, label = value) {
    const option = root.document.createElement("option");
    option.value = value;
    option.textContent = label;
    return option;
  }

  function renderSelect(select, values, selected) {
    if (!select) return;
    const current = selected || select.value;
    select.innerHTML = "";
    values.forEach((value) => select.appendChild(makeOption(value)));
    if (values.includes(current)) select.value = current;
  }

  function changed(label) {
    bridge?.saveHistory?.(label);
    bridge?.markDirty?.();
    bridge?.refresh?.();
    syncEditor();
  }

  function buildEditor() {
    if (!root.document || !bridge) return;
    injectStyle();
    const propertyPanel = root.document.querySelector(".properties-panel");
    const worldPanel = root.document.querySelector(".world-panel");
    if (!propertyPanel || !worldPanel) return;

    const meta = root.document.createElement("div");
    meta.className = "core-object-meta";
    meta.innerHTML = `<label>Tags<input id="coreSpriteTagsInput" type="text" placeholder="player, enemy, item"></label><label>Grupo<input id="coreSpriteGroupInput" type="text" placeholder="Inimigos"></label>`;
    propertyPanel.appendChild(meta);

    const panel = root.document.createElement("section");
    panel.className = "core-systems-panel";
    panel.innerHTML = `
      <div class="panel-title">Sistemas do jogo</div>
      <details class="core-system-card" open>
        <summary>Cenas</summary>
        <div class="core-system-body">
          <div class="core-system-row"><select id="coreSceneSelect"></select><button id="coreSceneOpenBtn" type="button">Abrir</button></div>
          <div class="core-system-actions"><button id="coreSceneSaveBtn" type="button">Salvar cena</button><button id="coreSceneNewBtn" type="button">+ Nova cena</button></div>
        </div>
      </details>
      <details class="core-system-card">
        <summary>Prefabs</summary>
        <div class="core-system-body">
          <input id="corePrefabNameInput" type="text" placeholder="Nome do prefab">
          <div class="core-system-row"><select id="corePrefabSelect"></select><button id="corePrefabSpawnBtn" type="button">Instanciar</button></div>
          <div class="core-system-actions"><button id="corePrefabSaveBtn" type="button">Salvar selecionado</button><button id="corePrefabDeleteBtn" type="button">Excluir</button></div>
        </div>
      </details>
      <details class="core-system-card">
        <summary>Input Actions</summary>
        <div class="core-system-body">
          <select id="coreActionSelect"></select>
          <input id="coreActionNameInput" type="text" placeholder="jump">
          <input id="coreActionBindingsInput" type="text" placeholder="key:space, mouse:left, pad:0">
          <div class="core-system-actions"><button id="coreActionSaveBtn" type="button">Salvar ação</button><button id="coreActionNewBtn" type="button">+ Ação</button></div>
          <p class="core-system-note">Bindings: key:a, mouse:left, pad:0, pad:axis0+</p>
        </div>
      </details>`;
    worldPanel.insertAdjacentElement("afterend", panel);

    ui = {
      tags: root.document.getElementById("coreSpriteTagsInput"),
      group: root.document.getElementById("coreSpriteGroupInput"),
      scene: root.document.getElementById("coreSceneSelect"),
      sceneOpen: root.document.getElementById("coreSceneOpenBtn"),
      sceneSave: root.document.getElementById("coreSceneSaveBtn"),
      sceneNew: root.document.getElementById("coreSceneNewBtn"),
      prefabName: root.document.getElementById("corePrefabNameInput"),
      prefab: root.document.getElementById("corePrefabSelect"),
      prefabSpawn: root.document.getElementById("corePrefabSpawnBtn"),
      prefabSave: root.document.getElementById("corePrefabSaveBtn"),
      prefabDelete: root.document.getElementById("corePrefabDeleteBtn"),
      action: root.document.getElementById("coreActionSelect"),
      actionName: root.document.getElementById("coreActionNameInput"),
      actionBindings: root.document.getElementById("coreActionBindingsInput"),
      actionSave: root.document.getElementById("coreActionSaveBtn"),
      actionNew: root.document.getElementById("coreActionNewBtn")
    };

    ui.tags.addEventListener("change", () => {
      const sprite = bridge.getSelectedSprite?.();
      if (!sprite) return;
      bridge.saveHistory?.("editar tags do objeto");
      sprite.tags = normalizeTags(ui.tags.value);
      bridge.markDirty?.();
      bridge.refresh?.();
    });
    ui.group.addEventListener("change", () => {
      const sprite = bridge.getSelectedSprite?.();
      if (!sprite) return;
      bridge.saveHistory?.("editar grupo do objeto");
      setGroup(sprite, ui.group.value);
      bridge.markDirty?.();
      bridge.refresh?.();
    });
    ui.sceneSave.addEventListener("click", () => {
      const project = bridge.getProject?.();
      if (!project) return;
      const name = ui.scene.value || activeScene(project)?.name || "Cena 1";
      bridge.saveHistory?.("salvar cena");
      saveScene(project, name);
      bridge.markDirty?.();
      syncEditor();
    });
    ui.sceneNew.addEventListener("click", () => {
      const project = bridge.getProject?.();
      if (!project) return;
      const name = root.prompt?.("Nome da nova cena:", `Cena ${normalizeProject(project).scenes.items.length + 1}`);
      if (name == null) return;
      bridge.saveHistory?.("criar cena");
      const scene = createScene(project, name);
      bridge.markDirty?.();
      syncEditor();
      bridge.loadScene?.(scene.snapshot, scene);
    });
    ui.sceneOpen.addEventListener("click", () => {
      const project = bridge.getProject?.();
      const scene = findScene(project, ui.scene.value);
      if (!scene) return;
      if (!scene.snapshot) saveScene(project, scene.name);
      setActiveScene(project, scene.id);
      bridge.loadScene?.(scene.snapshot, scene);
    });
    ui.prefabSave.addEventListener("click", () => {
      const project = bridge.getProject?.();
      const sprite = bridge.getSelectedSprite?.();
      if (!project || !sprite) return;
      bridge.saveHistory?.("salvar prefab");
      const prefab = savePrefab(project, sprite, ui.prefabName.value || `${sprite.name} Prefab`);
      ui.prefab.value = prefab?.name || "";
      bridge.markDirty?.();
      syncEditor();
    });
    ui.prefabSpawn.addEventListener("click", () => {
      const project = bridge.getProject?.();
      const prefab = findPrefab(project, ui.prefab.value);
      if (!prefab) return;
      bridge.saveHistory?.("instanciar prefab");
      bridge.instantiatePrefab?.(serializableClone(prefab));
      bridge.markDirty?.();
      syncEditor();
    });
    ui.prefabDelete.addEventListener("click", () => {
      const project = bridge.getProject?.();
      if (!project || !ui.prefab.value) return;
      bridge.saveHistory?.("excluir prefab");
      deletePrefab(project, ui.prefab.value);
      bridge.markDirty?.();
      syncEditor();
    });
    ui.action.addEventListener("change", () => syncActionEditor());
    ui.actionSave.addEventListener("click", () => {
      const project = bridge.getProject?.();
      if (!project) return;
      bridge.saveHistory?.("editar input action");
      const action = upsertAction(project, ui.actionName.value, ui.actionBindings.value.split(","));
      bridge.markDirty?.();
      syncEditor(action?.name);
    });
    ui.actionNew.addEventListener("click", () => {
      ui.action.value = "";
      ui.actionName.value = "nova_acao";
      ui.actionBindings.value = "key:q";
      ui.actionName.focus();
      ui.actionName.select();
    });
  }

  function syncActionEditor(preferred) {
    const project = bridge?.getProject?.();
    if (!project || !ui) return;
    const actions = normalizeProject(project).inputActions;
    const selectedName = preferred || ui.action.value || actions[0]?.name || "";
    renderSelect(ui.action, actions.map((action) => action.name), selectedName);
    const action = findAction(project, ui.action.value);
    if (!action) return;
    if (root.document.activeElement !== ui.actionName) ui.actionName.value = action.name;
    if (root.document.activeElement !== ui.actionBindings) ui.actionBindings.value = action.bindings.join(", ");
  }

  function syncEditor(preferredAction) {
    if (!bridge || !ui) return;
    const project = bridge.getProject?.();
    if (!project) return;
    const systems = normalizeProject(project);
    const sprite = bridge.getSelectedSprite?.();
    if (root.document.activeElement !== ui.tags) ui.tags.value = sprite?.tags?.join(", ") || "";
    if (root.document.activeElement !== ui.group) ui.group.value = sprite?.group || "";
    ui.tags.disabled = !sprite;
    ui.group.disabled = !sprite;
    const scene = activeScene(project);
    renderSelect(ui.scene, systems.scenes.items.map((item) => item.name), scene?.name || "");
    const prefabCurrent = ui.prefab.value;
    renderSelect(ui.prefab, systems.prefabs.map((item) => item.name), prefabCurrent);
    ui.prefabSpawn.disabled = !systems.prefabs.length;
    ui.prefabDelete.disabled = !systems.prefabs.length;
    ui.prefabSave.disabled = !sprite;
    syncActionEditor(preferredAction);
  }

  function gamepadTick() {
    if (!mounted || !bridge) return;
    const project = bridge.getProject?.();
    if (project && bridge.isRunning?.() !== false) {
      for (const name of actionNames(project)) {
        const pressed = gamepadActionPressed(project, name, root.navigator);
        const previous = gamepadActionState.get(name) || false;
        if (pressed && !previous) bridge.triggerAction?.(name, "gamepad");
        gamepadActionState.set(name, pressed);
      }
    }
    gamepadFrame = root.requestAnimationFrame?.(gamepadTick) || 0;
  }

  function noteMouseButton(button, down) {
    const name = button === 2 || button === "right" ? "right" : button === 1 || button === "middle" ? "middle" : "left";
    if (down) mouseButtons.add(name);
    else mouseButtons.delete(name);
  }

  function mount(options) {
    bridge = options || bridge;
    if (!bridge || mounted) {
      syncEditor();
      return;
    }
    mounted = true;
    normalizeProject(bridge.getProject?.());
    buildEditor();
    syncEditor();
    root.addEventListener?.("mousedown", (event) => {
      noteMouseButton(event.button, true);
      if (bridge.isRunning?.() === false) return;
      const button = event.button === 2 ? "right" : event.button === 1 ? "middle" : "left";
      const project = bridge.getProject?.();
      if (!project) return;
      actionNames(project).forEach((action) => {
        if (actionMatchesInput(project, action, `mouse:${button}`)) bridge.triggerAction?.(action, `mouse:${button}`);
      });
    }, true);
    root.addEventListener?.("mouseup", (event) => noteMouseButton(event.button, false), true);
    root.addEventListener?.("blur", () => mouseButtons.clear());
    if (root.requestAnimationFrame) gamepadFrame = root.requestAnimationFrame(gamepadTick);
  }

  root.GrapoCoreSystems = Object.freeze({
    VERSION,
    DEFAULT_ACTIONS: serializableClone(DEFAULT_ACTIONS),
    serializableClone,
    normalizeProject,
    normalizeSprite,
    normalizeTags,
    sceneNames,
    prefabNames,
    actionNames,
    activeScene,
    findScene,
    captureScene,
    saveScene,
    createScene,
    sceneSnapshot,
    setActiveScene,
    savePrefab,
    findPrefab,
    deletePrefab,
    findAction,
    upsertAction,
    actionPressed,
    actionMatchesInput,
    tagHas,
    setTag,
    inGroup,
    setGroup,
    noteMouseButton,
    mount,
    syncEditor
  });
})(typeof window !== "undefined" ? window : globalThis);
