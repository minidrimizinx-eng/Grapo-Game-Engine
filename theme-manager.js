(function (global) {
  "use strict";

  const STORAGE_KEY = "grapo.theme-manager.v1";
  const FORMAT = "grapotheme";
  const SCHEMA_VERSION = 1;
  const DEFAULT_ID = "roxo branco";
  const MANIFEST_URL = "themes/manifest.json";
  const MAX_THEME_BYTES = 512000;
  const SAFE_FONT_FALLBACK = 'Inter, "Segoe UI", Arial, sans-serif';
  const SYSTEM_FONTS = new Set([
    "Inter", "Segoe UI", "Arial", "Verdana", "Georgia", "Trebuchet MS",
    "Comic Sans MS", "Courier New", "Impact", "Tahoma", "system-ui", "sans-serif", "serif", "monospace"
  ]);

  const emergencyDefault = {
    format: FORMAT,
    schemaVersion: SCHEMA_VERSION,
    id: DEFAULT_ID,
    name: "Grapo Default",
    author: "Grapo",
    version: "1.0.0",
    description: "Tema visual padrão da Grapo Engine.",
    legacySelector: "roxo branco",
    colors: {
      primary: "#8553e8", secondary: "#b995ff", background: "#f7f4ff",
      panel: "#ffffff", panelAlt: "#f2ecff", surface: "#ffffff", border: "#d8c8ff",
      text: "#21143d", muted: "#6b5d85", hover: "#e8ddff", selection: "#dccbff",
      highlight: "#f7c948", danger: "#ff4d6d", toolbox: "#faf8ff", blocks: "#8553e8",
      scrollbar: "#b995ff", input: "#ffffff", menu: "#efe7ff", icons: "#6d28d9"
    },
    typography: { fontFamily: SAFE_FONT_FALLBACK, fontSize: 14 },
    geometry: { radius: 8, spacing: 10, elementHeight: 34, borderWidth: 1 },
    effects: { panelOpacity: 1, shadow: "0 6px 18px rgba(91, 33, 182, .08)", transitionMs: 160 },
    components: {
      panels: { radius: 8, borderWidth: 1 },
      buttons: { radius: 8, borderWidth: 1 },
      tabs: { radius: 6, borderWidth: 1 },
      inputs: { radius: 8, borderWidth: 1 },
      toolbox: { radius: 8 },
      blocks: { radius: 8 },
      scrollbars: { size: 11, radius: 8 }
    },
    style: { mode: "soft" },
    assets: { fonts: [], icons: {} }
  };

  const builtins = new Map([[DEFAULT_ID, Object.freeze(clone(emergencyDefault))]]);
  const custom = new Map();
  let loaded = false;
  let loadingPromise = null;

  function clone(value) {
    if (typeof structuredClone === "function") return structuredClone(value);
    return JSON.parse(JSON.stringify(value));
  }

  function plainObject(value) {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
  }

  function cleanText(value, fallback, max = 120) {
    const text = String(value == null ? "" : value).replace(/[\u0000-\u001f\u007f]/g, " ").trim();
    return (text || fallback || "").slice(0, max);
  }

  function slug(value) {
    return cleanText(value, "tema", 80)
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "tema";
  }

  function number(value, fallback, min, max) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
  }

  function cssColor(value, fallback) {
    const text = cleanText(value, "", 64);
    if (/^#[0-9a-f]{3,8}$/i.test(text)) return text;
    if (/^(rgb|rgba|hsl|hsla)\([0-9.,%\s+-]+\)$/i.test(text)) return text;
    if (/^[a-z]{3,24}$/i.test(text)) return text;
    return fallback;
  }

  function shadow(value, fallback) {
    const text = cleanText(value, "", 160);
    if (!text || /[{};<>]/.test(text) || /url\s*\(/i.test(text)) return fallback;
    return text;
  }

  function fontFamily(value) {
    const text = cleanText(value, SAFE_FONT_FALLBACK, 160);
    if (/[{};<>]/.test(text) || /url\s*\(/i.test(text)) return SAFE_FONT_FALLBACK;
    const families = text.split(",").map((item) => item.trim().replace(/^['"]|['"]$/g, "")).filter(Boolean);
    if (!families.length) return SAFE_FONT_FALLBACK;
    const safe = families.filter((item) => SYSTEM_FONTS.has(item));
    return safe.length ? safe.join(", ") : SAFE_FONT_FALLBACK;
  }

  function safeAssetUrl(value) {
    const text = cleanText(value, "", 300000);
    if (!text) return "";
    if (/^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,[a-z0-9+/=]+$/i.test(text)) return text;
    if (/^(https?:|\.?\.?\/|assets\/)/i.test(text) && !/^javascript:/i.test(text)) return text;
    return "";
  }

  function normalizeTheme(input, options) {
    const opts = options || {};
    if (!plainObject(input)) throw new Error("Tema inválido: o conteúdo precisa ser um objeto JSON.");
    const source = clone(input);
    const base = emergencyDefault;
    const colors = plainObject(source.colors) ? source.colors : {};
    const typography = plainObject(source.typography) ? source.typography : {};
    const geometry = plainObject(source.geometry) ? source.geometry : {};
    const effects = plainObject(source.effects) ? source.effects : {};
    const components = plainObject(source.components) ? source.components : {};
    const style = plainObject(source.style) ? source.style : {};
    const assets = plainObject(source.assets) ? source.assets : {};
    const icons = plainObject(assets.icons) ? assets.icons : {};
    const normalizedIcons = {};
    Object.entries(icons).slice(0, 64).forEach(([key, value]) => {
      const safeKey = slug(key).slice(0, 48);
      const safeValue = safeAssetUrl(value);
      if (safeKey && safeValue) normalizedIcons[safeKey] = safeValue;
    });
    const fonts = Array.isArray(assets.fonts)
      ? assets.fonts.map((item) => cleanText(item, "", 80)).filter((item) => SYSTEM_FONTS.has(item)).slice(0, 16)
      : [];
    const id = cleanText(source.id, slug(source.name || "tema"), 80);
    const c = base.colors;
    const normalizedGeometry = {
      radius: number(geometry.radius, base.geometry.radius, 0, 32),
      spacing: number(geometry.spacing, base.geometry.spacing, 2, 28),
      elementHeight: number(geometry.elementHeight, base.geometry.elementHeight, 24, 56),
      borderWidth: number(geometry.borderWidth, base.geometry.borderWidth, 0, 4)
    };
    const componentShape = (key, extra) => {
      const value = plainObject(components[key]) ? components[key] : {};
      return {
        radius: number(value.radius, normalizedGeometry.radius, 0, 32),
        ...(extra ? extra(value) : {})
      };
    };
    return {
      format: FORMAT,
      schemaVersion: SCHEMA_VERSION,
      id,
      name: cleanText(source.name, "Tema sem nome", 80),
      author: cleanText(source.author, "Usuário", 80),
      version: cleanText(source.version, "1.0.0", 32),
      description: cleanText(source.description, "", 280),
      legacySelector: opts.allowLegacy ? cleanText(source.legacySelector, "", 80) : "",
      colors: {
        primary: cssColor(colors.primary, c.primary), secondary: cssColor(colors.secondary, c.secondary),
        background: cssColor(colors.background, c.background), panel: cssColor(colors.panel, c.panel),
        panelAlt: cssColor(colors.panelAlt, c.panelAlt), surface: cssColor(colors.surface, c.surface),
        border: cssColor(colors.border, c.border), text: cssColor(colors.text, c.text),
        muted: cssColor(colors.muted, c.muted), hover: cssColor(colors.hover, c.hover),
        selection: cssColor(colors.selection, c.selection), highlight: cssColor(colors.highlight, c.highlight),
        danger: cssColor(colors.danger, c.danger), toolbox: cssColor(colors.toolbox, c.toolbox),
        blocks: cssColor(colors.blocks, c.blocks), scrollbar: cssColor(colors.scrollbar, c.scrollbar),
        input: cssColor(colors.input, c.input), menu: cssColor(colors.menu, c.menu), icons: cssColor(colors.icons, c.icons)
      },
      typography: {
        fontFamily: fontFamily(typography.fontFamily || base.typography.fontFamily),
        fontSize: number(typography.fontSize, base.typography.fontSize, 10, 22)
      },
      geometry: normalizedGeometry,
      effects: {
        panelOpacity: number(effects.panelOpacity, base.effects.panelOpacity, 0.35, 1),
        shadow: shadow(effects.shadow, base.effects.shadow),
        transitionMs: number(effects.transitionMs, base.effects.transitionMs, 0, 1000)
      },
      components: {
        panels: componentShape("panels", (value) => ({ borderWidth: number(value.borderWidth, normalizedGeometry.borderWidth, 0, 4) })),
        buttons: componentShape("buttons", (value) => ({ borderWidth: number(value.borderWidth, normalizedGeometry.borderWidth, 0, 4) })),
        tabs: componentShape("tabs", (value) => ({ borderWidth: number(value.borderWidth, normalizedGeometry.borderWidth, 0, 4) })),
        inputs: componentShape("inputs", (value) => ({ borderWidth: number(value.borderWidth, normalizedGeometry.borderWidth, 0, 4) })),
        toolbox: componentShape("toolbox"),
        blocks: componentShape("blocks"),
        scrollbars: componentShape("scrollbars", (value) => ({ size: number(value.size, 11, 6, 24) }))
      },
      style: { mode: ["soft", "flat", "minimal", "retro", "contrast"].includes(style.mode) ? style.mode : "soft" },
      assets: { fonts, icons: normalizedIcons }
    };
  }

  function validateTheme(input) {
    const problems = [];
    if (!plainObject(input)) return { valid: false, problems: ["O arquivo não contém um objeto de tema."] };
    const theme = plainObject(input.theme) ? input.theme : input;
    if (input.format && input.format !== FORMAT) problems.push("Formato incompatível.");
    if (input.schemaVersion && Number(input.schemaVersion) > SCHEMA_VERSION) problems.push("Este tema usa uma versão de esquema mais nova.");
    if (!theme.name) problems.push("O tema precisa de um nome.");
    if (JSON.stringify(input).length > MAX_THEME_BYTES) problems.push("O tema é grande demais.");
    return { valid: problems.length === 0, problems };
  }

  function readStorage() {
    custom.clear();
    try {
      const raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      const records = Array.isArray(parsed) ? parsed : parsed && Array.isArray(parsed.themes) ? parsed.themes : [];
      records.slice(-100).forEach((item) => {
        try {
          const theme = normalizeTheme(item, { allowLegacy: false });
          if (!builtins.has(theme.id)) custom.set(theme.id, theme);
        } catch (_) {}
      });
    } catch (_) {}
  }

  function writeStorage() {
    try {
      if (!global.localStorage) return false;
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: SCHEMA_VERSION, themes: Array.from(custom.values()) }));
      return true;
    } catch (_) {
      return false;
    }
  }

  async function fetchJson(url) {
    const response = await global.fetch(url, { cache: "no-cache" });
    if (!response.ok) throw new Error(`Falha ao carregar ${url}: HTTP ${response.status}`);
    return response.json();
  }

  async function load() {
    if (loaded) return list();
    if (loadingPromise) return loadingPromise;
    loadingPromise = (async () => {
      if (typeof global.fetch === "function") {
        try {
          const manifest = await fetchJson(MANIFEST_URL);
          const entries = Array.isArray(manifest && manifest.themes) ? manifest.themes : [];
          const results = await Promise.allSettled(entries.map((path) => fetchJson(String(path))));
          results.forEach((result) => {
            if (result.status !== "fulfilled") return;
            try {
              const theme = normalizeTheme(result.value, { allowLegacy: true });
              builtins.set(theme.id, Object.freeze(theme));
            } catch (_) {}
          });
        } catch (error) {
          console.warn("ThemeManager: usando tema de emergência; manifesto não carregou.", error);
        }
      }
      readStorage();
      loaded = true;
      dispatch("grapo-themes-loaded", { themes: list() });
      return list();
    })();
    return loadingPromise;
  }

  function dispatch(name, detail) {
    try {
      if (typeof global.CustomEvent === "function" && typeof global.dispatchEvent === "function") {
        global.dispatchEvent(new CustomEvent(name, { detail }));
      }
    } catch (_) {}
  }

  function list() {
    return [...Array.from(builtins.values()).map((theme) => ({ ...clone(theme), builtin: true })),
      ...Array.from(custom.values()).map((theme) => ({ ...clone(theme), builtin: false }))];
  }

  function get(id) {
    const key = String(id || DEFAULT_ID);
    const theme = custom.get(key) || builtins.get(key) || null;
    return theme ? { ...clone(theme), builtin: builtins.has(key) && !custom.has(key) } : null;
  }

  function isBuiltin(id) {
    return builtins.has(String(id || "")) && !custom.has(String(id || ""));
  }

  function uniqueId(name) {
    const base = `custom-${slug(name)}`;
    let id = base;
    let suffix = 2;
    while (builtins.has(id) || custom.has(id)) id = `${base}-${suffix++}`;
    return id;
  }

  function draft(id) {
    const source = get(id) || get(DEFAULT_ID) || clone(emergencyDefault);
    return clone(source);
  }

  function save(input, options) {
    const opts = options || {};
    let theme = normalizeTheme(input, { allowLegacy: false });
    const sourceId = cleanText(opts.sourceId || input.id, "", 80);
    if (!theme.id || builtins.has(theme.id) || opts.forceNew || (sourceId && builtins.has(sourceId))) {
      theme.id = uniqueId(theme.name);
    }
    theme.legacySelector = "";
    custom.set(theme.id, theme);
    writeStorage();
    dispatch("grapo-themes-changed", { type: "save", theme: get(theme.id) });
    return get(theme.id);
  }

  function duplicate(id, name) {
    const source = draft(id);
    source.name = cleanText(name, `${source.name} - Cópia`, 80);
    source.id = uniqueId(source.name);
    source.legacySelector = "";
    return save(source, { forceNew: true });
  }

  function remove(id) {
    const key = String(id || "");
    if (!custom.has(key)) return false;
    custom.delete(key);
    writeStorage();
    dispatch("grapo-themes-changed", { type: "remove", id: key });
    return true;
  }

  function importText(text) {
    const raw = String(text || "");
    if (raw.length > MAX_THEME_BYTES) throw new Error("Arquivo .grapotheme grande demais.");
    let parsed;
    try { parsed = JSON.parse(raw); } catch (_) { throw new Error("Arquivo .grapotheme inválido: JSON não pôde ser lido."); }
    const check = validateTheme(parsed);
    if (!check.valid) throw new Error(check.problems.join(" "));
    const source = plainObject(parsed.theme) ? parsed.theme : parsed;
    const normalized = normalizeTheme(source, { allowLegacy: false });
    normalized.id = uniqueId(normalized.name);
    normalized.legacySelector = "";
    return save(normalized, { forceNew: true });
  }

  function exportText(id) {
    const theme = get(id);
    if (!theme) throw new Error("Tema não encontrado.");
    delete theme.builtin;
    theme.legacySelector = "";
    return JSON.stringify({
      format: FORMAT,
      schemaVersion: SCHEMA_VERSION,
      engine: { product: "Grapo Engine", themeApi: 1 },
      theme
    }, null, 2);
  }

  function download(id) {
    const theme = get(id);
    if (!theme) throw new Error("Tema não encontrado.");
    const blob = new Blob([exportText(id)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${slug(theme.name)}.grapotheme`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function setVar(style, name, value) {
    if (value == null || value === "") style.removeProperty(name);
    else style.setProperty(name, String(value));
  }

  function clearManagedOverrides(root) {
    [
      "--grapo-primary", "--grapo-secondary", "--grapo-background", "--grapo-panel", "--grapo-panel-alt",
      "--grapo-surface", "--grapo-border", "--grapo-text", "--grapo-muted", "--grapo-hover",
      "--grapo-selection", "--grapo-highlight", "--grapo-danger", "--grapo-toolbox", "--grapo-blocks",
      "--grapo-scrollbar", "--grapo-input", "--grapo-menu", "--grapo-icons", "--grapo-font-family",
      "--grapo-font-size", "--grapo-radius", "--grapo-spacing", "--grapo-element-height", "--grapo-border-width",
      "--grapo-panel-opacity", "--grapo-shadow", "--grapo-transition", "--grapo-panel-radius", "--grapo-panel-border-width",
      "--grapo-button-radius", "--grapo-button-border-width", "--grapo-tab-radius", "--grapo-tab-border-width",
      "--grapo-input-radius", "--grapo-input-border-width", "--grapo-toolbox-radius", "--grapo-block-radius",
      "--grapo-scrollbar-size", "--grapo-scrollbar-radius", "--bg", "--panel", "--panel-2",
      "--panel-3", "--line", "--text", "--muted", "--accent-2", "--danger"
    ].forEach((name) => root.style.removeProperty(name));
    delete root.dataset.grapoThemeId;
    delete root.dataset.grapoStyle;
  }

  function apply(id, options) {
    if (!global.document || !document.documentElement) return get(id);
    const opts = options || {};
    const root = document.documentElement;
    const selected = get(id);
    if (!selected) {
      clearManagedOverrides(root);
      root.dataset.themeSource = "legacy";
      return null;
    }
    const managed = !selected.legacySelector;
    root.dataset.grapoThemeId = selected.id;
    root.dataset.themeSource = managed ? "managed" : "legacy";
    root.dataset.grapoStyle = selected.style.mode;
    root.dataset.theme = selected.legacySelector || selected.id;
    const vars = {
      "--grapo-primary": selected.colors.primary,
      "--grapo-secondary": selected.colors.secondary,
      "--grapo-background": selected.colors.background,
      "--grapo-panel": selected.colors.panel,
      "--grapo-panel-alt": selected.colors.panelAlt,
      "--grapo-surface": selected.colors.surface,
      "--grapo-border": selected.colors.border,
      "--grapo-text": selected.colors.text,
      "--grapo-muted": selected.colors.muted,
      "--grapo-hover": selected.colors.hover,
      "--grapo-selection": selected.colors.selection,
      "--grapo-highlight": selected.colors.highlight,
      "--grapo-danger": selected.colors.danger,
      "--grapo-toolbox": selected.colors.toolbox,
      "--grapo-blocks": selected.colors.blocks,
      "--grapo-scrollbar": selected.colors.scrollbar,
      "--grapo-input": selected.colors.input,
      "--grapo-menu": selected.colors.menu,
      "--grapo-icons": selected.colors.icons,
      "--grapo-font-family": selected.typography.fontFamily,
      "--grapo-font-size": `${selected.typography.fontSize}px`,
      "--grapo-radius": `${selected.geometry.radius}px`,
      "--grapo-spacing": `${selected.geometry.spacing}px`,
      "--grapo-element-height": `${selected.geometry.elementHeight}px`,
      "--grapo-border-width": `${selected.geometry.borderWidth}px`,
      "--grapo-panel-opacity": String(selected.effects.panelOpacity),
      "--grapo-shadow": selected.effects.shadow,
      "--grapo-transition": `${selected.effects.transitionMs}ms`
    };
    vars["--grapo-panel-radius"] = `${selected.components.panels.radius}px`;
    vars["--grapo-panel-border-width"] = `${selected.components.panels.borderWidth}px`;
    vars["--grapo-button-radius"] = `${selected.components.buttons.radius}px`;
    vars["--grapo-button-border-width"] = `${selected.components.buttons.borderWidth}px`;
    vars["--grapo-tab-radius"] = `${selected.components.tabs.radius}px`;
    vars["--grapo-tab-border-width"] = `${selected.components.tabs.borderWidth}px`;
    vars["--grapo-input-radius"] = `${selected.components.inputs.radius}px`;
    vars["--grapo-input-border-width"] = `${selected.components.inputs.borderWidth}px`;
    vars["--grapo-toolbox-radius"] = `${selected.components.toolbox.radius}px`;
    vars["--grapo-block-radius"] = `${selected.components.blocks.radius}px`;
    vars["--grapo-scrollbar-size"] = `${selected.components.scrollbars.size}px`;
    vars["--grapo-scrollbar-radius"] = `${selected.components.scrollbars.radius}px`;
    Object.entries(vars).forEach(([name, value]) => setVar(root.style, name, value));
    if (managed) {
      setVar(root.style, "--bg", selected.colors.background);
      setVar(root.style, "--panel", selected.colors.panel);
      setVar(root.style, "--panel-2", selected.colors.panelAlt);
      setVar(root.style, "--panel-3", selected.colors.surface);
      setVar(root.style, "--line", selected.colors.border);
      setVar(root.style, "--text", selected.colors.text);
      setVar(root.style, "--muted", selected.colors.muted);
      setVar(root.style, "--accent", opts.accentOverride || selected.colors.primary);
      setVar(root.style, "--accent-2", selected.colors.secondary);
      setVar(root.style, "--danger", selected.colors.danger);
    } else {
      ["--bg", "--panel", "--panel-2", "--panel-3", "--line", "--text", "--muted", "--accent-2", "--danger"].forEach((name) => root.style.removeProperty(name));
    }
    if (!opts.silent) dispatch("grapo-theme-applied", { theme: selected });
    return selected;
  }

  function preview(input, options) {
    const theme = normalizeTheme(input, { allowLegacy: false });
    const previewId = "__grapo_theme_preview__";
    const previous = custom.get(previewId);
    theme.id = previewId;
    theme.legacySelector = "";
    custom.set(previewId, theme);
    try {
      return apply(previewId, options || {});
    } finally {
      if (previous) custom.set(previewId, previous);
      else custom.delete(previewId);
    }
  }

  global.ThemeManager = Object.freeze({
    FORMAT, SCHEMA_VERSION, DEFAULT_ID, load, list, get, isBuiltin, draft, save, duplicate, remove,
    import: importText, importText, export: exportText, exportText, download, apply, preview, validate: validateTheme,
    normalize: (value) => normalizeTheme(value, { allowLegacy: false })
  });

  if (typeof module !== "undefined" && module.exports) module.exports = global.ThemeManager;
})(typeof window !== "undefined" ? window : globalThis);
