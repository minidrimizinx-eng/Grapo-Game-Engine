(() => {
  "use strict";

  const HUD_VERSION = 1;
  const ANCHORS = new Set([
    "top-left", "top", "top-right",
    "left", "center", "right",
    "bottom-left", "bottom", "bottom-right"
  ]);
  const TYPES = new Set(["bar", "text", "image", "button", "panel", "hearts"]);
  const DIRECTIONS = new Set(["ltr", "rtl", "ttb", "btt"]);

  const clamp = (value, min, max) => Math.min(max, Math.max(min, Number(value) || 0));
  const uid = (prefix = "hud") => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const copy = (value) => JSON.parse(JSON.stringify(value));
  const hasProgrammedScripts = (item) => {
    if (Array.isArray(item?.scripts) && item.scripts.length) return true;
    return Array.isArray(item?.workspaces) && item.workspaces.some((workspace) =>
      Array.isArray(workspace?.groups) && workspace.groups.some((group) =>
        Array.isArray(group?.blocks) && group.blocks.length
      )
    );
  };

  function defaultProjectHUD() {
    return { version: HUD_VERSION, enabled: true, editorHidden: false, elements: [] };
  }

  function defaultElement(type = "text", overrides = {}) {
    const kind = TYPES.has(type) ? type : "text";
    const common = {
      id: uid(`hud_${kind}`),
      type: kind,
      name: ({ bar: "Barra", text: "Texto", image: "Imagem", button: "Botao", panel: "Painel", hearts: "Coracoes" })[kind],
      parentId: "",
      isHudObject: true,
      folderId: "home",
      scripts: [],
      workspaces: [],
      activeWorkspaceId: "",
      visible: true,
      anchor: "top-left",
      x: 18,
      y: 18,
      width: kind === "text" ? 180 : kind === "image" ? 64 : kind === "button" ? 130 : kind === "panel" ? 240 : kind === "hearts" ? 180 : 220,
      height: kind === "text" ? 36 : kind === "image" ? 64 : kind === "button" ? 44 : kind === "panel" ? 150 : kind === "hearts" ? 38 : 28,
      zIndex: 10,
      opacity: 100,
      background: kind === "panel" ? "#111827" : kind === "button" ? "#7c3aed" : "#0f172a",
      borderColor: "#ffffff",
      borderWidth: kind === "text" || kind === "hearts" ? 0 : 2,
      borderRadius: kind === "bar" ? 8 : 10,
      color: "#ffffff",
      fontSize: kind === "hearts" ? 24 : 18,
      fontWeight: 800,
      textAlign: "center",
      padding: 6,
      imageSrc: "",
      imageFit: "contain",
      variable: "",
      valueMode: "variable",
      percent: 100,
      min: 0,
      max: 100,
      direction: "ltr",
      smooth: true,
      smoothMs: 240,
      showValue: kind === "bar",
      fillColor: "#22c55e",
      fillImage: "",
      text: kind === "text" ? "Pontos: {score}" : kind === "button" ? "Botao" : "",
      altImageSrc: "",
      stateVariable: "",
      stateOperator: "<=",
      stateValue: 0,
      eventClick: "",
      eventHold: "",
      eventRelease: "",
      eventHover: ""
    };
    if (kind === "hearts") common.variable = "lives";
    return { ...common, ...overrides, type: kind };
  }

  function normalizeElement(raw = {}, index = 0) {
    const base = defaultElement(TYPES.has(raw.type) ? raw.type : "text");
    const item = { ...base, ...raw };
    item.id = String(raw.id || base.id);
    item.name = String(raw.name || base.name || `HUD ${index + 1}`);
    item.parentId = String(raw.parentId || "");
    item.isHudObject = true;
    item.folderId = String(raw.folderId || "home");
    item.scripts = Array.isArray(raw.scripts) ? raw.scripts : [];
    item.workspaces = Array.isArray(raw.workspaces) ? raw.workspaces : [];
    item.activeWorkspaceId = String(raw.activeWorkspaceId || "");
    item.visible = raw.visible !== false;
    item.anchor = ANCHORS.has(raw.anchor) ? raw.anchor : "top-left";
    item.x = Number.isFinite(Number(raw.x)) ? Number(raw.x) : base.x;
    item.y = Number.isFinite(Number(raw.y)) ? Number(raw.y) : base.y;
    item.width = clamp(raw.width ?? base.width, 8, 4000);
    item.height = clamp(raw.height ?? base.height, 8, 4000);
    item.zIndex = clamp(raw.zIndex ?? base.zIndex, -1000, 1000);
    item.opacity = clamp(raw.opacity ?? base.opacity, 0, 100);
    item.borderWidth = clamp(raw.borderWidth ?? base.borderWidth, 0, 40);
    item.borderRadius = clamp(raw.borderRadius ?? base.borderRadius, 0, 999);
    item.fontSize = clamp(raw.fontSize ?? base.fontSize, 6, 240);
    item.fontWeight = clamp(raw.fontWeight ?? base.fontWeight, 100, 1000);
    item.padding = clamp(raw.padding ?? base.padding, 0, 100);
    item.min = Number.isFinite(Number(raw.min)) ? Number(raw.min) : 0;
    item.max = Number.isFinite(Number(raw.max)) ? Number(raw.max) : Math.max(1, item.min + 100);
    if (item.max === item.min) item.max = item.min + 1;
    item.valueMode = raw.valueMode === "percent" ? "percent" : "variable";
    item.percent = clamp(raw.percent ?? base.percent, 0, 100);
    item.direction = DIRECTIONS.has(raw.direction) ? raw.direction : "ltr";
    item.smooth = raw.smooth !== false;
    item.smoothMs = clamp(raw.smoothMs ?? base.smoothMs, 0, 5000);
    item.showValue = raw.showValue !== false;
    item.textAlign = ["left", "center", "right"].includes(raw.textAlign) ? raw.textAlign : "center";
    item.imageFit = ["contain", "cover", "fill"].includes(raw.imageFit) ? raw.imageFit : "contain";
    item.stateOperator = ["<", "<=", "==", "!=", ">=", ">"].includes(raw.stateOperator) ? raw.stateOperator : "<=";
    return item;
  }

  function normalizeProject(project) {
    if (!project || typeof project !== "object") return defaultProjectHUD();
    const source = project.hudUI && typeof project.hudUI === "object" ? project.hudUI : defaultProjectHUD();
    source.version = HUD_VERSION;
    source.enabled = source.enabled !== false;
    source.editorHidden = Boolean(source.editorHidden);
    const rawElements = Array.isArray(source.elements) ? source.elements.slice(0, 500) : [];
    source.elements = rawElements.map((raw, index) => {
      if (!raw || typeof raw !== "object") return normalizeElement({}, index);
      const normalized = normalizeElement(raw, index);
      Object.assign(raw, normalized, { id: raw.id || normalized.id });
      return raw;
    });
    const ids = new Set(source.elements.map((item) => item.id));
    source.elements.forEach((item) => {
      if (!ids.has(item.parentId) || item.parentId === item.id) item.parentId = "";
    });
    project.hudUI = source;
    return source;
  }

  function anchorPoint(anchor, width, height) {
    const horizontal = anchor.endsWith("right") || anchor === "right" ? 1 : (anchor === "top" || anchor === "center" || anchor === "bottom" ? 0.5 : 0);
    const vertical = anchor.startsWith("bottom") || anchor === "bottom" ? 1 : (anchor === "left" || anchor === "center" || anchor === "right" ? 0.5 : 0);
    return { x: width * horizontal, y: height * vertical, ax: horizontal, ay: vertical };
  }

  function elementRect(item, parentWidth, parentHeight) {
    const width = Math.min(item.width, Math.max(8, parentWidth));
    const height = Math.min(item.height, Math.max(8, parentHeight));
    const point = anchorPoint(item.anchor, parentWidth, parentHeight);
    const rawLeft = point.x + item.x - width * point.ax;
    const rawTop = point.y + item.y - height * point.ay;
    return {
      left: clamp(rawLeft, 0, Math.max(0, parentWidth - width)),
      top: clamp(rawTop, 0, Math.max(0, parentHeight - height)),
      width,
      height
    };
  }

  function valueFor(item, variables) {
    const raw = variables?.[item.variable];
    const value = Number(raw);
    return Number.isFinite(value) ? value : Number(raw) || 0;
  }

  function percentFor(item, variables) {
    if (item.valueMode === "percent") return clamp(item.percent, 0, 100);
    const value = valueFor(item, variables);
    const span = item.max - item.min || 1;
    return clamp((value - item.min) / span * 100, 0, 100);
  }

  function compareState(current, operator, expected) {
    const numericCurrent = Number(current);
    const numericExpected = Number(expected);
    const a = Number.isFinite(numericCurrent) && Number.isFinite(numericExpected) ? numericCurrent : String(current ?? "");
    const b = Number.isFinite(numericCurrent) && Number.isFinite(numericExpected) ? numericExpected : String(expected ?? "");
    if (operator === "<") return a < b;
    if (operator === "<=") return a <= b;
    if (operator === "!=") return a != b; // intentional loose comparison for editor-entered values
    if (operator === ">=") return a >= b;
    if (operator === ">") return a > b;
    return a == b; // intentional loose comparison for editor-entered values
  }

  function formatText(template, variables, timerSeconds = 0) {
    return String(template ?? "").replace(/\{([^{}]+)\}/g, (_match, token) => {
      const key = String(token || "").trim();
      if (key === "timer") {
        const total = Math.max(0, Math.floor(Number(timerSeconds) || 0));
        const minutes = Math.floor(total / 60);
        const seconds = String(total % 60).padStart(2, "0");
        return `${minutes}:${seconds}`;
      }
      return Object.prototype.hasOwnProperty.call(variables || {}, key) ? String(variables[key]) : `{${key}}`;
    });
  }

  function presetElements(id, variables = {}) {
    const variable = (preferred, fallback = "score") => Object.prototype.hasOwnProperty.call(variables, preferred) ? preferred : fallback;
    const presets = {
      health: () => [defaultElement("bar", { name: "Barra de vida", variable: variable("Vida", variable("vida", "lives")), x: 18, y: 18, width: 220, fillColor: "#ef4444", background: "#3f0d12", showValue: true })],
      stamina: () => [defaultElement("bar", { name: "Barra de stamina", variable: variable("stamina"), x: 18, y: 54, width: 220, fillColor: "#22c55e", background: "#082f1d" })],
      mana: () => [defaultElement("bar", { name: "Barra de mana", variable: variable("mana"), x: 18, y: 90, width: 220, fillColor: "#3b82f6", background: "#172554" })],
      xp: () => [defaultElement("bar", { name: "Barra de XP", variable: variable("xp"), anchor: "bottom", x: 0, y: -18, width: 320, height: 22, fillColor: "#a855f7", background: "#2e1065" })],
      coins: () => [defaultElement("text", { name: "Contador de moedas", anchor: "top-right", x: -18, y: 18, width: 170, text: `Moedas: {${variable("moedas")}}`, background: "#713f12", borderWidth: 2 })],
      score: () => [defaultElement("text", { name: "Contador de pontos", anchor: "top-right", x: -18, y: 62, width: 170, text: `Pontos: {${variable("score")}}`, background: "#312e81", borderWidth: 2 })],
      timer: () => [defaultElement("text", { name: "Cronometro", anchor: "top", x: 0, y: 18, width: 120, text: "{timer}", background: "#111827", borderWidth: 2, fontSize: 20 })],
      hearts: () => [defaultElement("hearts", { name: "Vida com coracoes", variable: variable("lives"), min: 0, max: 5, x: 18, y: 18, width: 190, color: "#ef4444", background: "transparent" })],
      boss: () => [
        defaultElement("text", { name: "Nome do chefe", anchor: "top", x: 0, y: 18, width: 260, height: 28, text: "CHEFE", fontSize: 16, background: "transparent" }),
        defaultElement("bar", { name: "Barra de chefe", anchor: "top", x: 0, y: 48, width: 360, height: 26, variable: variable("bossVida", variable("bossHealth")), fillColor: "#dc2626", background: "#22070a", borderWidth: 2 })
      ],
      dialog: () => [
        defaultElement("panel", { name: "Caixa de dialogo", anchor: "bottom", x: 0, y: -18, width: 410, height: 105, background: "#0f172a", opacity: 92 }),
        defaultElement("text", { name: "Texto do dialogo", anchor: "bottom", x: 0, y: -48, width: 370, height: 60, text: "Texto do dialogo", background: "transparent", fontSize: 17 })
      ],
      inventory: () => {
        const panel = defaultElement("panel", { name: "Inventario", anchor: "center", x: 0, y: 0, width: 330, height: 230, background: "#1f2937" });
        const title = defaultElement("text", { name: "Titulo inventario", parentId: panel.id, anchor: "top", x: 0, y: 12, width: 250, height: 32, text: "Inventario", background: "transparent", fontSize: 22 });
        const slots = Array.from({ length: 8 }, (_, i) => defaultElement("panel", { name: `Slot ${i + 1}`, parentId: panel.id, anchor: "top-left", x: 22 + (i % 4) * 74, y: 58 + Math.floor(i / 4) * 74, width: 58, height: 58, background: "#374151", borderColor: "#9ca3af", borderWidth: 2 }));
        return [panel, title, ...slots];
      },
      hotbar: () => {
        const panel = defaultElement("panel", { name: "Hotbar", anchor: "bottom", x: 0, y: -14, width: 360, height: 58, background: "#111827", opacity: 88 });
        const slots = Array.from({ length: 6 }, (_, i) => defaultElement("panel", { name: `Hotbar ${i + 1}`, parentId: panel.id, anchor: "left", x: 14 + i * 57, y: 0, width: 46, height: 46, background: "#334155", borderColor: "#cbd5e1", borderWidth: 2 }));
        return [panel, ...slots];
      },
      quest: () => [
        defaultElement("panel", { name: "Painel de missao", anchor: "right", x: -16, y: 0, width: 205, height: 100, background: "#172033", opacity: 90 }),
        defaultElement("text", { name: "Missao", anchor: "right", x: -26, y: -16, width: 180, height: 30, text: "Missao atual", background: "transparent", textAlign: "left", fontSize: 16 }),
        defaultElement("text", { name: "Objetivo", anchor: "right", x: -26, y: 18, width: 180, height: 42, text: "Complete o objetivo", background: "transparent", textAlign: "left", fontSize: 13, color: "#cbd5e1" })
      ]
    };
    return (presets[id] || (() => []))();
  }

  class HudUIController {
    constructor(options = {}) {
      this.options = options;
      this.bound = false;
      this.editing = false;
      this.selectedId = "";
      this.drag = null;
      this.renderQueued = false;
      this.lastLayout = "";
      this.lastRenderSignature = "";
      this.root = document.getElementById("hudUiLayer");
      this.stage = document.getElementById("hudUiStage");
      this.panel = document.getElementById("hudUiEditorPanel");
      this.fileTarget = "";
    }

    project() { return this.options.getProject?.() || null; }
    hud() { return normalizeProject(this.project()); }
    variables() { return this.project()?.variables || {}; }
    stageSize() { return this.options.getStageSize?.() || { width: 480, height: 360 }; }
    running() { return Boolean(this.options.isRunning?.()); }
    element(id) { return this.hud().elements.find((item) => item.id === id) || null; }

    bind() {
      if (this.bound || !this.root || !this.stage || !this.panel) return;
      this.bound = true;
      document.getElementById("hudUiToggleBtn")?.addEventListener("click", () => this.setEditing(!this.editing));
      document.getElementById("hudUiCloseBtn")?.addEventListener("click", () => this.setEditing(false));
      document.getElementById("hudUiEditorVisibilityBtn")?.addEventListener("click", () => this.setEditorHidden(!this.hud().editorHidden));
      this.panel.querySelectorAll("[data-hud-add]").forEach((button) => button.addEventListener("click", () => this.add(button.dataset.hudAdd)));
      document.getElementById("hudUiPresetSelect")?.addEventListener("change", (event) => {
        if (event.target.value) this.addPreset(event.target.value);
        event.target.value = "";
      });
      document.getElementById("hudUiDuplicateBtn")?.addEventListener("click", () => this.duplicateSelected());
      document.getElementById("hudUiScriptsBtn")?.addEventListener("click", () => {
        if (this.selectedId) this.options.openScripts?.(this.selectedId);
      });
      document.getElementById("hudUiDeleteBtn")?.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.deleteSelected();
      });
      document.getElementById("hudUiElementSelect")?.addEventListener("change", (event) => {
        this.selectedId = String(event.target.value || "");
        this.notifySelection();
        this.lastRenderSignature = "";
        this.render();
      });
      document.getElementById("hudUiBringFrontBtn")?.addEventListener("click", () => this.changeLayer(1));
      document.getElementById("hudUiSendBackBtn")?.addEventListener("click", () => this.changeLayer(-1));
      document.getElementById("hudUiCenterHBtn")?.addEventListener("click", () => this.centerSelected("x"));
      document.getElementById("hudUiCenterVBtn")?.addEventListener("click", () => this.centerSelected("y"));
      document.getElementById("hudUiDistributeHBtn")?.addEventListener("click", () => this.distribute("x"));
      document.getElementById("hudUiDistributeVBtn")?.addEventListener("click", () => this.distribute("y"));
      document.getElementById("hudUiImageFile")?.addEventListener("change", (event) => this.readImage(event, "imageSrc"));
      document.getElementById("hudUiFillImageFile")?.addEventListener("change", (event) => this.readImage(event, "fillImage"));
      document.getElementById("hudUiAltImageFile")?.addEventListener("change", (event) => this.readImage(event, "altImageSrc"));
      this.panel.addEventListener("change", (event) => this.handleInspectorChange(event));
      this.panel.addEventListener("input", (event) => {
        if (event.target.matches("[data-hud-prop][data-live='true']")) this.handleInspectorChange(event, true);
      });
      this.stage.addEventListener("pointerdown", (event) => this.handleStagePointerDown(event));
      this.stage.addEventListener("click", (event) => this.handleRuntimeEvent(event, "click"));
      this.stage.addEventListener("pointerenter", (event) => this.handleRuntimeEvent(event, "hover"), true);
      this.stage.addEventListener("pointerdown", (event) => this.handleRuntimeEvent(event, "hold"), true);
      this.stage.addEventListener("pointerup", (event) => this.handleRuntimeEvent(event, "release"), true);
      window.addEventListener("pointermove", (event) => this.handlePointerMove(event));
      window.addEventListener("pointerup", () => this.finishPointer());
      window.addEventListener("pointercancel", () => this.finishPointer());
      window.addEventListener("resize", () => this.queueRender());
      this.setEditing(false);
    }

    setEditing(active) {
      this.editing = Boolean(active);
      if (this.editing && !this.selectedId) this.selectedId = this.hud().elements[0]?.id || "";
      this.panel.hidden = !this.editing;
      document.getElementById("hudUiToggleBtn")?.classList.toggle("primary", this.editing);
      this.root.classList.toggle("editing", this.editing);
      this.render();
    }

    setEditorHidden(hidden) {
      const hud = this.hud();
      const next = Boolean(hidden);
      if (hud.editorHidden === next) return;
      this.history(next ? "ocultar HUD no editor" : "mostrar HUD no editor");
      hud.editorHidden = next;
      this.lastRenderSignature = "";
      this.markChanged();
    }

    markChanged() {
      this.options.changed?.();
      this.queueRender();
    }

    history(label) { this.options.saveHistory?.(label); }

    notifySelection() {
      this.options.selectElement?.(this.selectedId || "");
    }

    select(id, options = {}) {
      const nextId = String(id || "");
      if (nextId && !this.element(nextId)) return null;
      this.selectedId = nextId;
      if (options.editing === true) this.setEditing(true);
      else {
        this.lastRenderSignature = "";
        this.render();
      }
      this.notifySelection();
      return this.element(nextId);
    }

    add(type, overrides = {}) {
      this.history(`adicionar HUD ${type}`);
      const item = defaultElement(type, overrides);
      this.hud().elements.push(item);
      this.selectedId = item.id;
      this.notifySelection();
      this.setEditing(true);
      this.markChanged();
      return item;
    }

    addPreset(presetId) {
      const items = presetElements(presetId, this.variables());
      if (!items.length) return;
      this.history(`adicionar preset HUD ${presetId}`);
      this.hud().elements.push(...items);
      this.selectedId = items[0].id;
      this.notifySelection();
      this.setEditing(true);
      this.markChanged();
    }

    duplicateSelected() {
      const source = this.element(this.selectedId);
      if (!source) return;
      this.history("duplicar HUD");
      const item = { ...copy(source), id: uid(`hud_${source.type}`), name: `${source.name} copia`, x: source.x + 12, y: source.y + 12, parentId: source.parentId || "" };
      this.hud().elements.push(item);
      this.selectedId = item.id;
      this.notifySelection();
      this.markChanged();
    }

    deleteSelected() {
      const hud = this.hud();
      const fallbackId = document.getElementById("hudUiElementSelect")?.value || "";
      const targetId = this.selectedId || fallbackId;
      const item = hud.elements.find((candidate) => candidate.id === targetId) || null;
      if (!item) return;
      this.history("excluir HUD");
      const children = new Set([item.id]);
      let changed = true;
      while (changed) {
        changed = false;
        hud.elements.forEach((candidate) => {
          if (candidate.parentId && children.has(candidate.parentId) && !children.has(candidate.id)) { children.add(candidate.id); changed = true; }
        });
      }
      hud.elements = hud.elements.filter((candidate) => !children.has(candidate.id));
      this.selectedId = hud.elements[0]?.id || "";
      this.notifySelection();
      this.lastRenderSignature = "";
      this.markChanged();
    }

    changeLayer(delta) {
      const item = this.element(this.selectedId);
      if (!item) return;
      this.history("mudar camada HUD");
      item.zIndex = clamp(item.zIndex + delta, -1000, 1000);
      this.markChanged();
    }

    centerSelected(axis) {
      const item = this.element(this.selectedId);
      if (!item) return;
      this.history("centralizar HUD");
      if (axis === "x") { item.anchor = item.anchor.startsWith("bottom") ? "bottom" : item.anchor.startsWith("top") ? "top" : "center"; item.x = 0; }
      if (axis === "y") { item.anchor = item.anchor.endsWith("right") ? "right" : item.anchor.endsWith("left") ? "left" : "center"; item.y = 0; }
      this.markChanged();
    }

    distribute(axis) {
      const selected = this.element(this.selectedId);
      const parentId = selected?.parentId || "";
      const siblings = this.hud().elements.filter((item) => (item.parentId || "") === parentId && item.visible);
      if (siblings.length < 3) return;
      const parent = parentId ? this.element(parentId) : null;
      const width = parent?.width || this.stageSize().width;
      const height = parent?.height || this.stageSize().height;
      const rects = siblings.map((item) => ({ item, rect: elementRect(item, width, height) }));
      rects.sort((a, b) => axis === "x" ? a.rect.left - b.rect.left : a.rect.top - b.rect.top);
      const first = rects[0].rect;
      const last = rects[rects.length - 1].rect;
      const start = axis === "x" ? first.left : first.top;
      const end = axis === "x" ? last.left : last.top;
      const step = (end - start) / (rects.length - 1 || 1);
      this.history(`distribuir HUD ${axis}`);
      rects.forEach(({ item, rect }, index) => {
        item.anchor = "top-left";
        if (axis === "x") item.x = Math.round((start + step * index) * 2) / 2;
        else item.y = Math.round((start + step * index) * 2) / 2;
        if (axis === "x") item.y = rect.top;
        else item.x = rect.left;
      });
      this.markChanged();
    }

    readImage(event, property) {
      const file = event.target.files?.[0];
      const item = this.element(this.selectedId);
      if (!file || !item) return;
      this.history("alterar imagem HUD");
      const reader = new FileReader();
      reader.onload = () => { item[property] = String(reader.result || ""); this.markChanged(); };
      reader.readAsDataURL(file);
      event.target.value = "";
    }

    handleInspectorChange(event, live = false) {
      const target = event.target;
      const property = target?.dataset?.hudProp;
      const item = this.element(this.selectedId);
      if (!property || !item) return;
      if (!live) this.history(`editar HUD ${property}`);
      let value = target.type === "checkbox" ? target.checked : target.value;
      if (target.dataset.type === "number") value = Number(value);
      if (property === "parentId" && value === item.id) value = "";
      if (property === "variable" && value && (item.type === "text" || item.type === "button")) {
        const token = `{${value}}`;
        const current = String(item.text || "");
        item.text = /\{[^{}]+\}/.test(current)
          ? current.replace(/\{[^{}]+\}/, token)
          : `${current ? `${current}: ` : ""}${token}`;
      }
      item[property] = value;
      const normalized = normalizeElement(item);
      Object.assign(item, normalized, { id: item.id });
      this.markChanged();
    }

    handleStagePointerDown(event) {
      if (!this.editing) return;
      const node = event.target.closest("[data-hud-id]");
      if (!node) { this.selectedId = ""; this.notifySelection(); this.render(); return; }
      event.preventDefault();
      event.stopPropagation();
      const id = node.dataset.hudId;
      const item = this.element(id);
      if (!item) return;
      this.selectedId = id;
      this.notifySelection();
      const rect = this.root.getBoundingClientRect();
      const size = this.stageSize();
      const sx = rect.width ? size.width / rect.width : 1;
      const sy = rect.height ? size.height / rect.height : 1;
      this.history(event.target.closest(".hud-ui-resize-handle") ? "redimensionar HUD" : "mover HUD");
      this.drag = {
        id,
        resize: Boolean(event.target.closest(".hud-ui-resize-handle")),
        startClientX: event.clientX,
        startClientY: event.clientY,
        sx,
        sy,
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.height
      };
      node.setPointerCapture?.(event.pointerId);
      this.render();
    }

    handlePointerMove(event) {
      const drag = this.drag;
      if (!drag || !this.editing) return;
      const item = this.element(drag.id);
      if (!item) return;
      const dx = (event.clientX - drag.startClientX) * drag.sx;
      const dy = (event.clientY - drag.startClientY) * drag.sy;
      if (drag.resize) {
        item.width = clamp(drag.width + dx, 8, 4000);
        item.height = clamp(drag.height + dy, 8, 4000);
      } else {
        item.x = Math.round((drag.x + dx) * 2) / 2;
        item.y = Math.round((drag.y + dy) * 2) / 2;
      }
      this.markChanged();
    }

    finishPointer() { this.drag = null; }

    handleRuntimeEvent(event, kind) {
      if (this.editing || !this.running()) return;
      const node = event.target.closest("[data-hud-id]");
      if (!node) return;
      const item = this.element(node.dataset.hudId);
      if (!item) return;
      this.options.scriptEvent?.({ type: kind, elementId: item.id, element: copy(item) });
      if (item.type !== "button") return;
      const property = ({ click: "eventClick", hold: "eventHold", release: "eventRelease", hover: "eventHover" })[kind];
      const message = String(item[property] || "").trim();
      if (!message) return;
      event.stopPropagation();
      this.options.broadcast?.(message);
      this.options.hudEvent?.({ type: kind, message, element: copy(item) });
    }

    queueRender() {
      if (this.renderQueued) return;
      this.renderQueued = true;
      requestAnimationFrame(() => { this.renderQueued = false; this.render(); });
    }

    syncLayout() {
      if (!this.root || !this.stage) return false;
      const frame = this.root.parentElement;
      const canvas = this.options.getActiveCanvas?.() || document.getElementById("stageCanvas");
      if (!frame || !canvas) return false;
      const frameRect = frame.getBoundingClientRect();
      const canvasRect = canvas.getBoundingClientRect();
      if (!canvasRect.width || !canvasRect.height) return false;
      const size = this.stageSize();
      const layout = [Math.round(canvasRect.left - frameRect.left), Math.round(canvasRect.top - frameRect.top), Math.round(canvasRect.width), Math.round(canvasRect.height), size.width, size.height].join(":");
      if (layout !== this.lastLayout) {
        this.lastLayout = layout;
        Object.assign(this.root.style, {
          left: `${canvasRect.left - frameRect.left}px`,
          top: `${canvasRect.top - frameRect.top}px`,
          width: `${canvasRect.width}px`,
          height: `${canvasRect.height}px`
        });
        Object.assign(this.stage.style, {
          width: `${size.width}px`,
          height: `${size.height}px`,
          transform: `scale(${canvasRect.width / size.width}, ${canvasRect.height / size.height})`
        });
      }
      return true;
    }

    render() {
      if (!this.root || !this.stage || !this.panel || !this.project()) return;
      const hud = this.hud();
      const okay = this.syncLayout();
      const hiddenForEditor = !this.running() && hud.editorHidden;
      this.root.hidden = !okay || !hud.enabled || hiddenForEditor;
      if (!okay || !hud.enabled) return;
      const visibilityButton = document.getElementById("hudUiEditorVisibilityBtn");
      if (visibilityButton) {
        visibilityButton.textContent = hud.editorHidden ? "Mostrar HUD no editor" : "Ocultar HUD no editor";
        visibilityButton.classList.toggle("primary", hud.editorHidden);
        visibilityButton.setAttribute("aria-pressed", String(hud.editorHidden));
      }
      this.root.classList.toggle("editing", this.editing);
      this.root.classList.toggle("running", this.running());
      const timerSecond = Math.floor(Number(this.options.getTimerSeconds?.()) || 0);
      const signature = [
        this.options.getRevision?.() || 0,
        JSON.stringify(this.variables()),
        timerSecond,
        this.editing ? 1 : 0,
        hud.editorHidden ? 1 : 0,
        this.selectedId,
        this.running() ? 1 : 0,
        this.lastLayout
      ].join("|");
      if (signature === this.lastRenderSignature) return;
      this.lastRenderSignature = signature;
      this.stage.innerHTML = "";
      const roots = hud.elements.filter((item) => !item.parentId).sort((a, b) => a.zIndex - b.zIndex);
      roots.forEach((item) => this.renderElement(item, this.stage, this.stageSize().width, this.stageSize().height));
      if (this.editing) this.renderInspector();
    }

    renderElement(item, parent, parentWidth, parentHeight) {
      if (!item.visible) return;
      const node = document.createElement(item.type === "button" ? "button" : "div");
      node.className = `hud-ui-element hud-ui-${item.type}${hasProgrammedScripts(item) ? " hud-ui-scripted" : ""}${item.id === this.selectedId ? " selected" : ""}`;
      node.dataset.hudId = item.id;
      node.type && (node.type = "button");
      const rect = elementRect(item, parentWidth, parentHeight);
      Object.assign(node.style, {
        left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`,
        zIndex: String(item.zIndex), opacity: String(item.opacity / 100), color: item.color,
        background: item.background === "transparent" ? "transparent" : item.background,
        borderColor: item.borderColor, borderWidth: `${item.borderWidth}px`, borderRadius: `${item.borderRadius}px`,
        fontSize: `${item.fontSize}px`, fontWeight: String(item.fontWeight), textAlign: item.textAlign,
        padding: `${item.padding}px`
      });

      if (item.type === "bar") this.renderBar(item, node);
      else if (item.type === "text") node.textContent = formatText(item.text, this.variables(), this.options.getTimerSeconds?.() || 0);
      else if (item.type === "image") this.renderImage(item, node);
      else if (item.type === "button") node.textContent = formatText(item.text || item.name, this.variables(), this.options.getTimerSeconds?.() || 0);
      else if (item.type === "hearts") this.renderHearts(item, node);

      if (this.editing && item.id === this.selectedId) {
        const handle = document.createElement("span");
        handle.className = "hud-ui-resize-handle";
        handle.setAttribute("aria-label", "Redimensionar");
        node.appendChild(handle);
      }
      parent.appendChild(node);
      const children = this.hud().elements.filter((candidate) => candidate.parentId === item.id).sort((a, b) => a.zIndex - b.zIndex);
      children.forEach((child) => this.renderElement(child, node, item.width, item.height));
    }

    renderBar(item, node) {
      node.classList.add(`direction-${item.direction}`);
      const percent = percentFor(item, this.variables());
      const fill = document.createElement("div");
      fill.className = "hud-ui-bar-fill";
      fill.style.background = item.fillImage ? `${item.fillColor} url(${JSON.stringify(item.fillImage)}) center/cover` : item.fillColor;
      fill.style.transitionDuration = item.smooth ? `${item.smoothMs}ms` : "0ms";
      if (item.direction === "ltr" || item.direction === "rtl") fill.style.width = `${percent}%`;
      else fill.style.height = `${percent}%`;
      node.appendChild(fill);
      if (item.showValue) {
        const label = document.createElement("span");
        label.className = "hud-ui-bar-label";
        if (item.valueMode === "percent") label.textContent = `${Math.round(percent * 100) / 100}%`;
        else {
          const value = valueFor(item, this.variables());
          label.textContent = `${Math.round(value * 100) / 100}/${Math.round(item.max * 100) / 100}`;
        }
        node.appendChild(label);
      }
    }

    renderImage(item, node) {
      const current = item.stateVariable ? this.variables()[item.stateVariable] : undefined;
      const useAlt = item.altImageSrc && item.stateVariable && compareState(current, item.stateOperator, item.stateValue);
      const src = useAlt ? item.altImageSrc : item.imageSrc;
      if (!src) { node.textContent = "Imagem"; return; }
      const image = document.createElement("img");
      image.src = src;
      image.alt = item.name;
      image.draggable = false;
      image.style.objectFit = item.imageFit;
      node.appendChild(image);
    }

    renderHearts(item, node) {
      const value = Math.max(0, Math.round(valueFor(item, this.variables()) - item.min));
      const max = Math.max(1, Math.min(20, Math.round(item.max - item.min)));
      node.textContent = `${"â™¥".repeat(Math.min(value, max))}${"â™¡".repeat(Math.max(0, max - value))}`;
    }

    renderInspector() {
      const elements = this.hud().elements;
      this.fillSelect(
        "hudUiElementSelect",
        elements.map((candidate) => ({ value: candidate.id, label: `${candidate.name} (${candidate.type})` })),
        this.selectedId,
        "Selecione um elemento"
      );
      const item = elements.find((candidate) => candidate.id === this.selectedId) || null;
      const empty = document.getElementById("hudUiInspectorEmpty");
      const form = document.getElementById("hudUiInspector");
      if (!form || !empty) return;
      empty.hidden = Boolean(item);
      form.hidden = !item;
      if (!item) return;
      this.panel.querySelectorAll("[data-hud-prop]").forEach((control) => {
        const property = control.dataset.hudProp;
        if (!(property in item)) return;
        if (control.type === "checkbox") control.checked = Boolean(item[property]);
        else control.value = item[property] ?? "";
      });
      document.getElementById("hudUiSelectedType").textContent = `${item.name} Â· ${item.type}`;
      this.fillSelect("hudUiVariableSelect", Object.keys(this.variables()), item.variable, "Nenhuma");
      this.fillSelect("hudUiStateVariableSelect", Object.keys(this.variables()), item.stateVariable, "Nenhuma");
      const parentOptions = this.hud().elements.filter((candidate) => candidate.type === "panel" && candidate.id !== item.id).map((candidate) => ({ value: candidate.id, label: candidate.name }));
      this.fillSelect("hudUiParentSelect", parentOptions, item.parentId, "Tela");
      const isBar = item.type === "bar";
      const isTextual = item.type === "text" || item.type === "button";
      const isImage = item.type === "image";
      const isButton = item.type === "button";
      const isHearts = item.type === "hearts";
      this.panel.querySelectorAll("[data-hud-types]").forEach((group) => {
        const types = group.dataset.hudTypes.split(",");
        group.hidden = !types.includes(item.type);
      });
      document.getElementById("hudUiImageButtons").hidden = !isImage;
      document.getElementById("hudUiFillImageButton").hidden = !isBar;
      if (!isTextual && !isBar && !isImage && !isButton && !isHearts) {}
    }

    fillSelect(id, values, selected, emptyLabel) {
      const select = document.getElementById(id);
      if (!select) return;
      const options = values.map((entry) => typeof entry === "string" ? { value: entry, label: entry } : entry);
      select.innerHTML = "";
      const empty = document.createElement("option");
      empty.value = "";
      empty.textContent = emptyLabel;
      select.appendChild(empty);
      options.forEach((entry) => {
        const option = document.createElement("option");
        option.value = entry.value;
        option.textContent = entry.label;
        select.appendChild(option);
      });
      select.value = selected || "";
    }

    pluginApi(changedCallback) {
      const controller = this;
      const changed = () => { changedCallback?.(); controller.queueRender(); };
      return Object.freeze({
        list: () => controller.hud().elements.map((item) => copy(item)),
        get: (idOrName) => {
          const key = String(idOrName || "");
          const item = controller.hud().elements.find((candidate) => candidate.id === key || candidate.name === key);
          return item ? copy(item) : null;
        },
        create: (type, options = {}) => {
          const item = defaultElement(String(type || "text"), options || {});
          controller.hud().elements.push(item);
          changed();
          return copy(item);
        },
        update: (idOrName, values = {}) => {
          const key = String(idOrName || "");
          const item = controller.hud().elements.find((candidate) => candidate.id === key || candidate.name === key);
          if (!item) return false;
          Object.assign(item, normalizeElement({ ...item, ...(values || {}), id: item.id }));
          changed();
          return true;
        },
        remove: (idOrName) => {
          const key = String(idOrName || "");
          const before = controller.hud().elements.length;
          controller.hud().elements = controller.hud().elements.filter((candidate) => candidate.id !== key && candidate.name !== key && candidate.parentId !== key);
          const removed = before !== controller.hud().elements.length;
          if (removed) changed();
          return removed;
        },
        show: (idOrName, visible = true) => {
          const key = String(idOrName || "");
          const item = controller.hud().elements.find((candidate) => candidate.id === key || candidate.name === key);
          if (!item) return false;
          item.visible = Boolean(visible);
          changed();
          return true;
        },
        addPreset: (presetId) => {
          const items = presetElements(String(presetId || ""), controller.variables());
          controller.hud().elements.push(...items);
          if (items.length) changed();
          return items.map((item) => copy(item));
        }
      });
    }
  }

  window.GrapoHudUI = Object.freeze({
    HUD_VERSION,
    defaultProjectHUD,
    defaultElement,
    normalizeElement,
    normalizeProject,
    elementRect,
    percentFor,
    formatText,
    presetElements,
    createController: (options) => new HudUIController(options)
  });
})();






