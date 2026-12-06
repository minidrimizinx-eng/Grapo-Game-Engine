(() => {
  "use strict";

  const LIFECYCLE = Object.freeze([
    "OnLoad", "OnStart", "OnUpdate", "OnSceneLoaded", "OnObjectCreated",
    "OnObjectSelected", "OnDisable", "OnUnload", "OnClick", "OnKeyDown", "OnKeyUp",
    "OnCollision", "OnPointerDown", "OnPointerMove", "OnPointerUp", "OnPointerCancel",
    "OnTouchStart", "OnTouchMove", "OnTouchEnd", "OnTouchCancel", "OnWheel",
    "OnAnimationStart", "OnAnimationStop", "OnAnimationChange", "OnFixedUpdate", "OnLateUpdate"
  ]);
  const REGISTRATIONS = Object.freeze([
    "command", "tool", "button", "menu", "panel", "window", "component",
    "property", "inspector", "assetType", "shortcut"
  ]);

  function formatLogValue(value) {
    if (typeof value === "string") return value;
    if (value instanceof Error) return `${value.name}: ${value.message}`;
    if (value === undefined) return "undefined";
    if (typeof value === "function") return `[Function ${value.name || "anonima"}]`;
    try {
      const seen = new WeakSet();
      return JSON.stringify(value, (_key, item) => {
        if (typeof item === "object" && item) {
          if (seen.has(item)) return "[Circular]";
          seen.add(item);
        }
        return item;
      }, 2);
    } catch {
      return String(value);
    }
  }

  function syntaxStructureDiagnostic(source) {
    const pairs = { "(": ")", "[": "]", "{": "}" };
    const closers = new Set(Object.values(pairs));
    const stack = [];
    let quote = "", escaped = false, line = 1, column = 0, lineComment = false, blockComment = false;
    for (let index = 0; index < source.length; index += 1) {
      const char = source[index], next = source[index + 1];
      if (char === "\n") { line += 1; column = 0; lineComment = false; } else column += 1;
      if (lineComment) continue;
      if (blockComment) {
        if (char === "*" && next === "/") { blockComment = false; index += 1; column += 1; }
        continue;
      }
      if (quote) {
        if (escaped) { escaped = false; continue; }
        if (char === "\\") { escaped = true; continue; }
        if (char === quote) quote = "";
        continue;
      }
      if (char === "/" && next === "/") { lineComment = true; index += 1; column += 1; continue; }
      if (char === "/" && next === "*") { blockComment = true; index += 1; column += 1; continue; }
      if (["\"", "'", "`"].includes(char)) { quote = char; continue; }
      if (pairs[char]) { stack.push({ char, line, column }); continue; }
      if (!closers.has(char)) continue;
      const opened = stack.pop();
      if (!opened || pairs[opened.char] !== char) {
        return {
          line: opened?.line || line,
          column: opened?.column || column,
          message: opened
            ? `Delimitador incompleto: "${opened.char}" foi aberto, mas apareceu "${char}" antes de "${pairs[opened.char]}".`
            : `Delimitador "${char}" não possui abertura correspondente.`,
          suggestion: opened ? `Feche com "${pairs[opened.char]}" antes desta linha.` : `Remova "${char}" ou adicione a abertura correspondente.`
        };
      }
    }
    if (quote) return { line, column: Math.max(1, column), message: "Texto não foi fechado.", suggestion: `Adicione ${quote} para fechar o texto.` };
    if (blockComment) return { line, column: Math.max(1, column), message: "Comentário /* não foi fechado.", suggestion: "Adicione */ ao final do comentário." };
    const opened = stack.pop();
    if (opened) return {
      line: opened.line, column: opened.column,
      message: `Delimitador "${opened.char}" não foi fechado.`,
      suggestion: `Adicione "${pairs[opened.char]}" para concluir este trecho.`
    };
    return null;
  }

  class GrapoPluginRuntime {
    constructor(plugin, host = {}) {
      this.id = String(plugin.id || "plugin");
      this.name = String(plugin.name || this.id);
      this.file = `${this.id.replace(/[^a-zA-Z0-9_-]/g, "_")}.js`;
      this.source = String(plugin.code || "");
      this.host = host;
      this.manifest = null;
      this.plugin = null;
      this.blocks = [];
      this.handlers = new Map();
      this.events = new Map();
      this.registrations = new Map(REGISTRATIONS.map((kind) => [kind, new Map()]));
      this.logs = [];
      this.errors = [];
      this.active = false;
      this.failed = false;
      this.loaded = false;
      this.lastUpdate = 0;
      this.fixedAccumulator = 0;
      this.eventSequence = 0;
      this.scheduledTimers = new Set();
      this.performanceCache = new Map();
    }

    log(level, message, details = {}) {
      const normalized = level === "error" ? "error" : level === "warning" || level === "warn" ? "warning" : "info";
      const entry = {
        pluginId: this.id, plugin: this.name, file: this.file,
        level: normalized, message: String(message ?? ""), at: new Date().toISOString(), ...details
      };
      this.logs.push(entry);
      if (this.logs.length > 200) this.logs.shift();
      this.host.onLog?.(entry, this);
      return entry;
    }

    reportError(error, functionName = "Plugin") {
      const stack = String(error?.stack || "");
      const escapedFile = this.file.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const location = stack.match(new RegExp(`${escapedFile}:(\\d+):(\\d+)`));
      // Function() acrescenta o cabeçalho e a diretiva strict antes do codigo.
      const line = Number.isFinite(Number(error?.pluginLine)) ? Math.max(1, Number(error.pluginLine))
        : location ? Math.max(1, Number(location[1]) - 4)
        : Number.isFinite(Number(error?.lineNumber)) ? Math.max(1, Number(error.lineNumber) - 4) : null;
      const column = Number.isFinite(Number(error?.pluginColumn)) ? Number(error.pluginColumn)
        : location ? Number(location[2])
        : Number.isFinite(Number(error?.columnNumber)) ? Number(error.columnNumber) : null;
      const sourceLines = this.source.split("\n");
      const codeFrame = line ? sourceLines.slice(Math.max(0, line - 2), Math.min(sourceLines.length, line + 1))
        .map((text, index) => `${Math.max(1, line - 1) + index} | ${text}`).join("\n") : "";
      let suggestion = String(error?.suggestion || "");
      if (!suggestion && error?.name === "ReferenceError") suggestion = "Confira o nome usado. Recursos da engine ficam em context, por exemplo context.objects e context.ui.";
      if (!suggestion && error?.name === "TypeError") suggestion = "Confira se o objeto existe e se a função pertence à API pública do plugin.";
      if (!suggestion && error?.name === "SyntaxError") suggestion = "Revise parênteses, chaves, vírgulas e aspas próximos deste trecho.";
      const entry = this.log("error", error?.message || String(error), {
        type: String(error?.name || "Error"), functionName, phase: functionName === "Compile" ? "compilação" : "execução",
        line, column, codeFrame, suggestion, stack
      });
      this.errors.push(entry);
      if (this.errors.length > 100) this.errors.shift();
      return entry;
    }

    on(eventName, handler, options = {}) {
      const event = String(eventName || "");
      if (!/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(event)) throw new Error(`Nome de evento invalido: ${event}`);
      if (typeof handler !== "function") throw new TypeError(`${event} exige uma funcao.`);
      const handlers = this.events.get(event) || [];
      const record = {
        handler,
        once: options?.once === true,
        priority: Math.max(-1000, Math.min(1000, Number(options?.priority) || 0)),
        throttle: Math.max(0, Math.min(600000, Number(options?.throttle) || 0)),
        lastCall: -Infinity,
        sequence: this.eventSequence += 1
      };
      handlers.push(record);
      handlers.sort((a, b) => b.priority - a.priority || a.sequence - b.sequence);
      this.events.set(event, handlers);
      return () => {
        const index = handlers.indexOf(record);
        if (index >= 0) handlers.splice(index, 1);
      };
    }

    schedule(callback, milliseconds = 0, repeat = false) {
      if (typeof callback !== "function") throw new TypeError("O agendador exige uma funcao.");
      const delay = Math.max(0, Math.min(600000, Number(milliseconds) || 0));
      const invoke = () => {
        if (!this.active) return;
        try { callback(); } catch (error) { this.fail(error, repeat ? "scheduler.every" : "scheduler.after"); }
        if (!repeat) this.scheduledTimers.delete(timer);
      };
      const timer = repeat ? setInterval(invoke, Math.max(4, delay)) : setTimeout(invoke, delay);
      this.scheduledTimers.add(timer);
      return timer;
    }

    cancelSchedule(timer) {
      clearTimeout(timer);
      clearInterval(timer);
      return this.scheduledTimers.delete(timer);
    }

    clearSchedules() {
      this.scheduledTimers.forEach((timer) => {
        clearTimeout(timer);
        clearInterval(timer);
      });
      this.scheduledTimers.clear();
      this.performanceCache.clear();
    }

    register(kind, descriptor = {}) {
      if (!/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(String(kind))) throw new Error(`Registro de plugin invalido: ${kind}`);
      if (!this.registrations.has(kind)) this.registrations.set(kind, new Map());
      const collection = this.registrations.get(kind);
      const source = typeof descriptor === "string" ? { id: descriptor, label: descriptor } : descriptor;
      const id = String(source?.id || source?.name || source?.label || `${kind}_${collection.size + 1}`)
        .replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
      if (!id) throw new Error(`O ${kind} precisa de um ID.`);
      const record = { ...source, id, label: String(source?.label || source?.title || source?.name || id) };
      collection.set(id, record);
      this.host.onRegistration?.(kind, record, this);
      return record;
    }

    call(handler, functionName, context, payload) {
      try {
        const result = handler(context, payload);
        if (result?.then) result.catch((error) => this.fail(error, functionName));
        return result;
      } catch (error) {
        this.fail(error, functionName);
        return undefined;
      }
    }

    fail(error, functionName) {
      this.reportError(error, functionName);
      this.failed = true;
      if (this.active) {
        this.active = false;
        this.clearSchedules();
        this.host.onFailure?.(this);
      }
    }

    emit(eventName, context, payload = {}) {
      if (!this.active) return;
      const handlers = this.events.get(eventName) || [];
      const now = Number(payload?.now) || (typeof performance !== "undefined" ? performance.now() : Date.now());
      for (const record of [...handlers]) {
        if (!this.active) break;
        if (record.throttle && now - record.lastCall < record.throttle) continue;
        record.lastCall = now;
        this.call(record.handler, eventName, context, payload);
        if (record.once) {
          const index = handlers.indexOf(record);
          if (index >= 0) handlers.splice(index, 1);
        }
      }
    }

    activate(context) {
      if (this.failed || this.active) return false;
      this.active = true;
      if (!this.loaded) {
        this.loaded = true;
        this.emit("OnLoad", context);
      }
      return this.active;
    }

    deactivate(context, unload = false) {
      if (this.active) this.emit("OnDisable", context);
      if (unload && this.loaded) this.emit("OnUnload", context);
      this.active = false;
      this.clearSchedules();
      this.fixedAccumulator = 0;
      if (unload) this.loaded = false;
    }

    invoke(kind, id, context, payload = {}) {
      if (!this.active) return undefined;
      const record = this.registrations.get(kind)?.get(id);
      if (!record) return undefined;
      const handler = record.run || record.execute || record.onClick || record.onChange;
      return typeof handler === "function" ? this.call(handler, `${kind}:${id}`, context, payload) : undefined;
    }

    compile() {
      if (!this.source.trim()) return this;
      const api = {
        registerPlugin: (meta = {}) => { this.manifest = { ...meta }; this.plugin = this.manifest; return this.manifest; },
        registerCategory: (meta = {}) => { this.manifest = { ...(this.manifest || {}), ...meta }; this.plugin = this.manifest; return this.manifest; },
        registerBlock: (block = {}) => {
          const normalizedId = String(block.id || block.name || `block_${this.blocks.length + 1}`).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
          const duplicateIndex = this.blocks.findIndex((item) => String(item.id || "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") === normalizedId);
          if (duplicateIndex >= 0) {
            this.log("warning", `O bloco "${normalizedId}" foi registrado mais de uma vez. O último manipulador será usado.`, { type: "DuplicateBlock", functionName: "registerBlock" });
          }
          const metadata = { ...block, id: normalizedId, execute: undefined };
          if (duplicateIndex >= 0) this.blocks[duplicateIndex] = metadata;
          else this.blocks.push(metadata);
          const placeholders = [...String(block.name || "").matchAll(/%([a-zA-Z0-9_]+)/g)].map((match) => match[1]);
          const inputNames = new Set((Array.isArray(block.inputs) ? block.inputs : []).map((input) => String(input?.name || "")));
          placeholders.filter((name) => !inputNames.has(name)).forEach((name) => {
            this.log("warning", `A entrada %${name} aparece no texto do bloco, mas não foi declarada em inputs.`, { type: "MissingBlockInput", functionName: "registerBlock" });
          });
          if (typeof block.execute === "function") {
            this.handlers.set(normalizedId, block.execute);
          } else this.handlers.delete(normalizedId);
          return block;
        },
        on: (event, handler, options) => this.on(event, handler, options),
        once: (event, handler, options = {}) => this.on(event, handler, { ...options, once: true }),
        registerCommand: (record) => this.register("command", record),
        registerTool: (record) => this.register("tool", record),
        registerButton: (record) => this.register("button", record),
        registerMenu: (name, options) => this.register("menu", typeof name === "object" ? name : { id: name, label: name, options }),
        registerPanel: (record) => this.register("panel", record),
        registerWindow: (record) => this.register("window", record),
        registerComponent: (record) => this.register("component", record),
        registerProperty: (record) => this.register("property", record),
        registerInspector: (record) => this.register("inspector", record),
        registerAssetType: (record) => this.register("assetType", record),
        registerShortcut: (record) => this.register("shortcut", record),
        registerExtension: (kind, record) => this.register(kind, record),
        console: {
          log: (...items) => this.log("info", items.map(formatLogValue).join(" ")),
          warn: (...items) => this.log("warning", items.map(formatLogValue).join(" ")),
          error: (...items) => this.log("error", items.map(formatLogValue).join(" "))
        }
      };
      api.registerEventBlock = (block) => api.registerBlock({ ...block, type: "hat" });
      api.registerReporterBlock = (block) => api.registerBlock({ ...block, type: "reporter" });
      api.registerBooleanBlock = (block) => api.registerBlock({ ...block, type: "boolean" });
      LIFECYCLE.forEach((event) => { api[event] = (handler) => this.on(event, handler); });
      try {
        const names = Object.keys(api);
        const values = Object.values(api);
        const body = `"use strict";\nconst window=undefined,document=undefined,globalThis=undefined,self=undefined,localStorage=undefined,sessionStorage=undefined,indexedDB=undefined,fetch=undefined,XMLHttpRequest=undefined,WebSocket=undefined,require=undefined,process=undefined;\n${this.source}\n//# sourceURL=${this.file}`;
        new Function(...names, body)(...values);
        if (!this.manifest) this.log("warning", "registerPlugin({...}) não foi chamado. A engine usará o nome e a cor definidos no formulário.", { type: "ManifestWarning", functionName: "Compile" });
      } catch (error) {
        if (error?.name === "SyntaxError") {
          const structureError = syntaxStructureDiagnostic(this.source);
          if (structureError) {
            error.pluginLine = structureError.line;
            error.pluginColumn = structureError.column;
            error.suggestion = structureError.suggestion;
            error.message = structureError.message;
          }
        }
        this.fail(error, "Compile");
      }
      return this;
    }
  }

  const EXAMPLES = Object.freeze([
    { id: "move", name: "Mover objeto", code: `OnUpdate((context, { delta }) => {
  const object = context.objects.selected();
  if (object) context.transform.set(object, { x: object.x + 60 * delta });
});` },
    { id: "rotate", name: "Rotacionar objeto", code: `OnUpdate((context, { delta }) => {
  const object = context.objects.selected();
  if (object) context.transform.set(object, { direction: object.direction + 90 * delta });
});` },
    { id: "scale", name: "Alterar escala", code: `OnStart((context) => {
  const object = context.objects.selected();
  if (object) context.transform.set(object, { size: 150 });
});` },
    { id: "camera", name: "Controlar câmera", code: `OnStart((context) => {
  context.cameras.set3D({ yaw: 35, pitch: 20, distance: 120 });
});` },
    { id: "message", name: "Mostrar mensagem", code: `OnStart((context) => {
  context.ui.say("Olá! O plugin está ativo.");
});` },
    { id: "load", name: "Engine iniciar", code: `OnLoad((context) => {
  console.log("Plugin carregado no projeto", context.project.name);
});` },
    { id: "scene", name: "Cena iniciar", code: `OnSceneLoaded((context) => {
  console.log("Cena pronta com", context.objects.list().length, "objetos");
});` },
    { id: "frame", name: "A cada frame", code: `OnUpdate((context, { delta }) => {
  context.project.variables.tempo = (Number(context.project.variables.tempo) || 0) + delta;
});` },
    { id: "click", name: "Detectar clique", code: `OnClick((context, { button, spriteId }) => {
  console.log("Clique", button, spriteId || "palco");
});` },
    { id: "keyboard", name: "Detectar teclado", code: `OnKeyDown((context, { key }) => {
  if (key === "space") context.ui.say("Espaço pressionado");
});` },
    { id: "collision", name: "Detectar colisão", code: `OnCollision((context, { a, b }) => {
  console.log("Colisão entre", a.name, "e", b.name);
});` },
    { id: "create", name: "Criar objeto", code: `OnStart((context) => {
  if (!context.objects.get("Criado por plugin")) {
    context.objects.create({ name: "Criado por plugin", x: 40, y: 0 });
  }
});` },
    { id: "remove", name: "Remover objeto", code: `OnStart((context) => {
  context.objects.remove("Criado por plugin");
});` },
    { id: "property", name: "Alterar propriedade", code: `OnStart((context) => {
  const object = context.objects.selected();
  if (object) context.objects.set(object, "visible", true);
});` },
    { id: "transform", name: "Acessar Transform", code: `OnStart((context) => {
  const object = context.objects.selected();
  if (object) console.log(context.transform.get(object));
});` },
    { id: "component", name: "Acessar componente", code: `registerComponent({ id: "health", label: "Vida", defaults: { value: 100 } });
OnStart((context) => {
  const object = context.objects.selected();
  if (object) context.components.add(object, "health", { value: 100 });
});` },
    { id: "objects", name: "Objetos da cena", code: `OnStart((context) => {
  context.objects.list().forEach((object) => console.log(object.name, context.transform.get(object)));
});` },
    { id: "editor_tool", name: "Ferramenta do editor", code: `registerTool({
  id: "origin", label: "Levar à origem",
  run(context) {
    const object = context.objects.selected();
    if (object) context.transform.set(object, { x: 0, y: 0, z: 0 });
  }
});` },
    { id: "command_block", name: "Bloco de comando", code: `registerBlock({
  id: "dar_moedas",
  name: "dar %QUANTIDADE moedas",
  tooltip: "Soma moedas ao jogador.",
  inputs: [{ name: "QUANTIDADE", type: "number", default: 10 }],
  execute(context, inputs) {
    context.variables.moedas = (Number(context.variables.moedas) || 0) + Number(inputs.QUANTIDADE || 0);
  }
});` },
    { id: "reporter_block", name: "Bloco reporter", code: `registerReporterBlock({
  id: "total_moedas",
  name: "total de moedas",
  execute(context) {
    return Number(context.variables.moedas) || 0;
  }
});` },
    { id: "boolean_block", name: "Bloco booleano", code: `registerBooleanBlock({
  id: "tem_moedas",
  name: "tem %QUANTIDADE moedas?",
  inputs: [{ name: "QUANTIDADE", type: "number", default: 1 }],
  execute(context, inputs) {
    return (Number(context.variables.moedas) || 0) >= Number(inputs.QUANTIDADE || 0);
  }
});` },
    { id: "menu_window", name: "Menu e janela", code: `registerMenu({
  id: "dificuldade", label: "Dificuldade", options: ["Fácil", "Normal", "Difícil"],
  onChange(context, { value }) { context.storage.set("dificuldade", value); }
});
registerWindow({
  id: "ajuda", label: "Ajuda", render(context) {
    return "Dificuldade: " + context.storage.get("dificuldade", "Normal");
  }
});` },
    { id: "storage", name: "Salvar dados do plugin", code: `OnStart((context) => {
  const visitas = Number(context.storage.get("visitas", 0)) + 1;
  context.storage.set("visitas", visitas);
  console.log("Este plugin iniciou", visitas, "vez(es)");
});` },
    { id: "timer", name: "Esperar e executar", code: `OnStart(async (context) => {
  await context.time.wait(1000);
  context.ui.say("Passou 1 segundo!");
});` },
    { id: "inventory", name: "Inventário", code: `registerBlock({
  id: "dar_item", name: "dar item %ITEM quantidade %TOTAL",
  inputs: [
    { name: "ITEM", type: "string", default: "chave" },
    { name: "TOTAL", type: "number", default: 1 }
  ],
  execute(context, inputs) { context.inventory.add(inputs.ITEM, inputs.TOTAL); }
});` },
    { id: "custom_event", name: "Emitir evento próprio", code: `on("PowerUp", (context, { amount }) => {
  context.variables.poder = (Number(context.variables.poder) || 0) + Number(amount || 1);
});
OnStart((context) => context.events.emit("PowerUp", { amount: 5 }));` },
    { id: "event_block", name: "Bloco de evento", code: `registerEventBlock({ id: "quest_started", name: "quando missão começar", events: ["QuestStarted"] });
OnStart((context) => context.events.emit("QuestStarted", {}));` },
    { id: "touch_pointer", name: "Toque e ponteiro", description: "Reage a mouse, caneta e toque sem executar lógica pesada em cada movimento.", code: `OnPointerDown((context, event) => {
  console.log("Ponteiro iniciou", event.pointerType, event.x, event.y);
});

OnTouchStart((context, event) => {
  context.ui.say("Tela tocada em " + Math.round(event.x) + ", " + Math.round(event.y));
});

on("OnPointerMove", (context, event) => {
  context.variables.ponteiroX = event.x;
}, { throttle: 50 });` },
    { id: "animation_control", name: "Controlar animações", description: "Lista, inicia, pausa, continua, ajusta velocidade e encerra animações 2D/3D.", code: `OnStart((context) => {
  const names = context.animation.list();
  if (names.length) context.animation.play(names[0], { loop: true, speed: 1.25 });
});

OnAnimationStart((context, { name }) => console.log("Começou:", name));
OnAnimationChange((context, state) => console.log("Estado:", state));
OnKeyDown((context, { key }) => {
  if (key === "space") context.animation.toggle();
});` },
    { id: "fixed_update", name: "Atualização estável", description: "Usa passo fixo para física e atualização tardia para finalizar o frame.", code: `OnFixedUpdate((context, { delta }) => {
  const object = context.objects.selected();
  if (object) context.transform.set(object, { x: object.x + 40 * delta });
});

OnLateUpdate((context) => {
  context.renderer.requestDraw();
});` },
    { id: "event_options", name: "Eventos rápidos e únicos", description: "Define prioridade, execução única e limite de frequência no próprio evento.", code: `once("PowerReady", (context) => {
  context.ui.say("Executa somente uma vez");
});

on("SensorChanged", (context, data) => {
  context.variables.sensor = data.value;
}, { priority: 10, throttle: 100 });` },
    { id: "scheduler", name: "Agendador performático", description: "Agenda, cancela, evita repetições e guarda cálculos enquanto o plugin estiver ativo.", code: `OnStart((context) => {
  context.scheduler.after(500, () => context.ui.say("Meio segundo"));
  const timer = context.scheduler.every(1000, () => console.log("pulso"));
  context.scheduler.after(5000, () => context.scheduler.cancel(timer));

  const config = context.performance.memo("config", () => ({ speed: 60 }));
  console.log("Velocidade", config.speed);
});` },
    { id: "complete_plugin", name: "Template completo 2D + 3D", description: "Plugin pronto no editor com blocos, objetos 3D, toque, teclado, animação, eventos e desempenho.", code: `// TEMPLATE COMPLETO GRAPO — edite nomes, cores e valores livremente.
registerPlugin({
  name: "Kit Completo 2D + 3D",
  color: "#7c3aed",
  icon: "3D+",
  description: "Exemplo pronto com blocos, eventos, toque, animações e objetos 3D."
});

// 1) BLOCO DE COMANDO: cria um cubo 3D configurável.
registerBlock({
  id: "criar_cubo_3d",
  name: "criar cubo %NAME cor %COLOR em x %X y %Y z %Z",
  tooltip: "Cria um objeto 3D diretamente pelo plugin.",
  inputs: [
    { name: "NAME", type: "string", default: "Cubo do plugin" },
    { name: "COLOR", type: "color", default: "#7c3aed" },
    { name: "X", type: "number", default: 0 },
    { name: "Y", type: "number", default: 30 },
    { name: "Z", type: "number", default: 0 }
  ],
  execute(context, inputs) {
    const cube = context.threeD.createPrimitive("cube", {
      name: inputs.NAME,
      color: inputs.COLOR,
      size: 60,
      x: Number(inputs.X), y: Number(inputs.Y), z: Number(inputs.Z),
      castShadow: true
    });
    context.objects.select(cube);
  }
});

// 2) BLOCO DE COMANDO: move o objeto 3D selecionado para frente.
registerBlock({
  id: "andar_3d",
  name: "andar no 3D %STEPS passos",
  inputs: [{ name: "STEPS", type: "number", default: 10 }],
  execute(context, inputs) {
    context.threeD.move(context.currentObject, { forward: Number(inputs.STEPS) });
  }
});

// 3) REPORTER: devolve quantos objetos 3D existem.
registerReporterBlock({
  id: "total_objetos_3d",
  name: "total de objetos 3D",
  execute(context) { return context.threeD.list().length; }
});

// 4) BOOLEANO: verifica se o objeto atual é 3D.
registerBooleanBlock({
  id: "objeto_e_3d",
  name: "objeto atual é 3D?",
  execute(context) { return context.threeD.is3D(context.currentObject); }
});

// 5) EVENTO VISUAL: os blocos ligados abaixo dele executam ao tocar na tela.
registerEventBlock({
  id: "quando_tocar",
  name: "quando a tela for tocada",
  events: ["ToqueDoPlugin"]
});

// Ferramenta que aparece na área de extensões do plugin.
registerTool({
  id: "centralizar",
  label: "Centralizar objeto 2D/3D",
  run(context) {
    const object = context.objects.selected();
    if (object) context.transform.set(object, { x: 0, y: 0, z: 0 });
  }
});

// Botão para criar rapidamente uma esfera 3D.
registerButton({
  id: "nova_esfera",
  label: "Criar esfera 3D",
  onClick(context) {
    context.threeD.createPrimitive("sphere", {
      name: "Esfera criada pelo botão",
      radius: 28,
      color: "#22c55e",
      x: 80, y: 30, z: 0
    });
  }
});

// Menu configurável mostrado nas extensões.
registerMenu({
  id: "cor_rapida",
  label: "Cor rápida",
  options: ["#7c3aed", "#22c55e", "#ef4444", "#38bdf8"],
  onChange(context, { value }) {
    const object = context.objects.selected();
    if (context.threeD.is3D(object)) context.threeD.material.setColor(object, value);
  }
});

// Executa uma vez quando o jogo começa.
OnStart((context) => {
  context.threeD.activate();
  context.variables.pontos = Number(context.variables.pontos) || 0;

  if (!context.storage.get("cenarioCriado", false)) {
    context.threeD.createPrimitive("cube", {
      name: "Plataforma de exemplo",
      color: "#64748b",
      size: 140,
      scaleX: 2.5, scaleY: 0.25, scaleZ: 2.5,
      x: 0, y: -12, z: 0
    });
    context.storage.set("cenarioCriado", true);
  }

  // Tarefa automaticamente cancelada quando o plugin parar.
  context.scheduler.after(700, () => context.ui.say("Template 2D + 3D carregado!"));
});

// Toque funciona em celular, tablet e telas sensíveis ao toque.
OnTouchStart((context, touch) => {
  context.events.emit("ToqueDoPlugin", touch);
  const object = touch.object || context.objects.selected();
  if (context.threeD.is3D(object)) {
    context.threeD.material.setColor(object, "#f59e0b");
    context.threeD.scale(object, { x: 1.2, y: 1.2, z: 1.2 });
  }
});

// Teclado: setas movimentam; espaço inicia/pausa a animação.
OnKeyDown((context, { key }) => {
  const object = context.objects.selected();
  if (key === "up arrow") context.threeD.move(object, { forward: 10 });
  if (key === "down arrow") context.threeD.move(object, { forward: -10 });
  if (key === "left arrow") context.threeD.rotate(object, { y: (object?.direction || 90) - 15 });
  if (key === "right arrow") context.threeD.rotate(object, { y: (object?.direction || 90) + 15 });
  if (key === "space") context.animation.toggle();
});

// Movimento contínuo estável, ideal para física e personagens 3D.
OnFixedUpdate((context, { delta }) => {
  const object = context.objects.selected();
  if (!context.threeD.is3D(object)) return;
  if (context.input.keys.has("w")) context.threeD.move(object, { forward: 90 * delta });
  if (context.input.keys.has("s")) context.threeD.move(object, { forward: -90 * delta });
});

// Ponteiro limitado a 20 atualizações por segundo para economizar processamento.
on("OnPointerMove", (context, pointer) => {
  context.variables.ponteiroX = Math.round(pointer.x);
  context.variables.ponteiroY = Math.round(pointer.y);
}, { throttle: 50 });

OnCollision((context, { a, b }) => {
  console.log("Colisão detectada:", a.name, "com", b.name);
});

OnAnimationStart((context, { name }) => console.log("Animação iniciada:", name));
OnAnimationStop((context, { name }) => console.log("Animação parada:", name));

// Para carregar um GLB/GLTF por código, use uma fonte já importada:
// context.threeD.createModel({ name: "Meu modelo", src: "data:model/gltf-binary;base64,...", x: 0, y: 0, z: 0 });` }
  ]);

  const TEMPLATES = Object.freeze([
    { id: "complete_code", name: "Completo 2D + 3D (recomendado)", example: "complete_plugin" },
    { id: "empty", name: "Plugin vazio", example: "" },
    { id: "movement_code", name: "Movimento", example: "move" },
    { id: "camera_code", name: "Câmera", example: "camera" },
    { id: "message_code", name: "Mensagem", example: "message" },
    { id: "object_code", name: "Controle de objeto", example: "property" },
    { id: "editor_tool_code", name: "Ferramenta do editor", example: "editor_tool" },
    { id: "component_code", name: "Componente personalizado", example: "component" },
    { id: "startup_code", name: "Evento de inicialização", example: "load" },
    { id: "command_block_code", name: "Bloco de comando", example: "command_block" },
    { id: "reporter_block_code", name: "Bloco reporter", example: "reporter_block" },
    { id: "boolean_block_code", name: "Bloco booleano", example: "boolean_block" },
    { id: "menu_window_code", name: "Menu e janela", example: "menu_window" },
    { id: "inventory_code", name: "Sistema de inventário", example: "inventory" },
    { id: "storage_code", name: "Dados persistentes", example: "storage" },
    { id: "timer_code", name: "Temporizador assíncrono", example: "timer" },
    { id: "custom_event_code", name: "Evento personalizado", example: "custom_event" },
    { id: "touch_code", name: "Toque e ponteiro", example: "touch_pointer" },
    { id: "animation_code", name: "Controle de animações", example: "animation_control" },
    { id: "performance_code", name: "Atualização performática", example: "fixed_update" }
  ]);

  const exported = { GrapoPluginRuntime, LIFECYCLE, REGISTRATIONS, EXAMPLES, TEMPLATES };
  if (typeof module !== "undefined" && module.exports) module.exports = exported;
  if (typeof window !== "undefined") {
    window.GrapoPluginRuntime = GrapoPluginRuntime;
    window.GrapoPluginExamples = EXAMPLES;
    window.GrapoPluginTemplates = TEMPLATES;
  }
})();
