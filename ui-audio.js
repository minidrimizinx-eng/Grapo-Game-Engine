(() => {
  "use strict";

  const STORAGE_KEY = "grapo.uiAudio.preferences.v1";
  const DEFAULTS = Object.freeze({ enabled: true, volume: 0.4, typingEnabled: true });

  const EFFECTS = Object.freeze({
    click:        { cooldown: 55,  notes: [[330, 0, .035, .10, "sine"]] },
    select:       { cooldown: 90,  notes: [[390, 0, .03, .09, "sine"], [470, .018, .025, .04, "sine"]] },
    panel_open:   { cooldown: 130, notes: [[280, 0, .045, .07, "sine"], [390, .025, .05, .055, "sine"]] },
    panel_close:  { cooldown: 130, notes: [[390, 0, .04, .06, "sine"], [270, .024, .05, .05, "sine"]] },
    tab:          { cooldown: 80,  notes: [[350, 0, .035, .07, "triangle"], [430, .018, .03, .035, "sine"]] },
    create:       { cooldown: 110, notes: [[300, 0, .05, .08, "sine"], [420, .035, .06, .07, "triangle"]] },
    duplicate:    { cooldown: 120, notes: [[310, 0, .04, .06, "triangle"], [380, .025, .04, .05, "triangle"], [450, .05, .045, .04, "sine"]] },
    delete:       { cooldown: 120, notes: [[350, 0, .045, .07, "triangle", 260], [245, .035, .055, .05, "sine", 190]] },
    block_pick:   { cooldown: 65,  notes: [[260, 0, .035, .07, "triangle"], [335, .018, .03, .04, "sine"]] },
    block_move:   { cooldown: 115, notes: [[295, 0, .025, .035, "sine"]] },
    block_drop:   { cooldown: 70,  notes: [[300, 0, .04, .07, "triangle"], [240, .025, .035, .045, "sine"]] },
    block_attach: { cooldown: 65,  notes: [[260, 0, .035, .08, "triangle"], [420, .018, .05, .09, "sine"], [530, .04, .035, .045, "sine"]] },
    typing:       { cooldown: 80,  notes: [[430, 0, .018, .018, "sine"]] },
    confirm:      { cooldown: 100, notes: [[360, 0, .03, .05, "sine"], [460, .022, .04, .04, "sine"]] },
    save:         { cooldown: 220, notes: [[320, 0, .05, .08, "triangle"], [440, .04, .055, .08, "sine"], [540, .078, .06, .055, "sine"]] },
    success:      { cooldown: 220, notes: [[340, 0, .05, .07, "sine"], [470, .045, .07, .07, "triangle"]] },
    error:        { cooldown: 280, notes: [[255, 0, .07, .065, "triangle", 220], [205, .06, .08, .05, "sine", 175]] },
    play:         { cooldown: 180, notes: [[260, 0, .06, .07, "triangle"], [390, .04, .07, .08, "sine"], [500, .09, .06, .05, "sine"]] },
    pause:        { cooldown: 180, notes: [[390, 0, .055, .065, "triangle"], [330, .04, .055, .05, "sine"]] },
    resume:       { cooldown: 180, notes: [[330, 0, .045, .06, "sine"], [430, .035, .06, .06, "triangle"]] },
    stop:         { cooldown: 180, notes: [[500, 0, .055, .07, "triangle", 400], [320, .045, .07, .06, "sine", 235]] },
    asset_pick:   { cooldown: 80,  notes: [[275, 0, .035, .06, "triangle"], [350, .02, .03, .035, "sine"]] },
    asset_drop:   { cooldown: 90,  notes: [[330, 0, .04, .065, "triangle"], [455, .025, .05, .06, "sine"]] }
  });

  function clamp(value, min, max) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : min;
  }

  function readPrefs() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null") || {};
      return {
        enabled: parsed.enabled !== false,
        volume: clamp(parsed.volume ?? DEFAULTS.volume, 0, 1),
        typingEnabled: parsed.typingEnabled !== false
      };
    } catch {
      return { ...DEFAULTS };
    }
  }

  class AudioUIManager {
    constructor() {
      this.preferences = readPrefs();
      this.context = null;
      this.masterGain = null;
      this.lastPlayed = new Map();
      this.activeVoices = new Set();
      this.maxVoices = 8;
      this.bound = false;
      this.dragMoveAt = 0;
    }

    savePreferences() {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.preferences)); } catch {}
      this.syncControls();
    }

    setEnabled(enabled) {
      this.preferences.enabled = Boolean(enabled);
      this.savePreferences();
    }

    setVolume(volume) {
      this.preferences.volume = clamp(volume, 0, 1);
      if (this.masterGain && this.context) {
        this.masterGain.gain.setTargetAtTime(this.preferences.volume, this.context.currentTime, .015);
      }
      this.savePreferences();
    }

    setTypingEnabled(enabled) {
      this.preferences.typingEnabled = Boolean(enabled);
      this.savePreferences();
    }

    ensureContext() {
      if (!this.preferences.enabled || this.preferences.volume <= 0) return null;
      if (!this.context) {
        const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextCtor) return null;
        this.context = new AudioContextCtor({ latencyHint: "interactive" });
        this.masterGain = this.context.createGain();
        this.masterGain.gain.value = this.preferences.volume;
        this.masterGain.connect(this.context.destination);
      }
      if (this.context.state === "suspended") this.context.resume().catch(() => {});
      return this.context;
    }

    play(name, options = {}) {
      if (!this.preferences.enabled || this.preferences.volume <= 0) return false;
      if (name === "typing" && !this.preferences.typingEnabled) return false;
      const effect = EFFECTS[name] || EFFECTS.click;
      const nowMs = performance.now();
      const cooldown = Number(options.cooldown ?? effect.cooldown ?? 80);
      if (nowMs - (this.lastPlayed.get(name) || -Infinity) < cooldown) return false;
      if (this.activeVoices.size >= this.maxVoices) return false;
      const context = this.ensureContext();
      if (!context || !this.masterGain) return false;
      this.lastPlayed.set(name, nowMs);

      const variation = options.variation === false ? 1 : 1 + ((Math.random() - .5) * .035);
      const baseTime = context.currentTime + .003;
      const groupGain = context.createGain();
      const strength = clamp(options.gain ?? 1, 0, 1.4);
      groupGain.gain.setValueAtTime(strength, baseTime);
      groupGain.connect(this.masterGain);
      this.activeVoices.add(groupGain);

      let endTime = baseTime + .08;
      effect.notes.forEach(([frequency, offset, duration, gain, type, endFrequency]) => {
        const start = baseTime + offset;
        const stop = start + duration;
        endTime = Math.max(endTime, stop);
        const oscillator = context.createOscillator();
        const envelope = context.createGain();
        oscillator.type = type || "sine";
        oscillator.frequency.setValueAtTime(frequency * variation, start);
        if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(Math.max(30, endFrequency * variation), stop);
        envelope.gain.setValueAtTime(.0001, start);
        envelope.gain.exponentialRampToValueAtTime(Math.max(.0002, gain), start + Math.min(.012, duration * .3));
        envelope.gain.exponentialRampToValueAtTime(.0001, stop);
        oscillator.connect(envelope);
        envelope.connect(groupGain);
        oscillator.start(start);
        oscillator.stop(stop + .006);
      });

      window.setTimeout(() => {
        try { groupGain.disconnect(); } catch {}
        this.activeVoices.delete(groupGain);
      }, Math.max(80, (endTime - context.currentTime) * 1000 + 30));
      return true;
    }

    classifyClick(target) {
      const button = target.closest?.("button, [role='button'], .sprite-tile, .asset-card, .script-tab, .editor-mode");
      if (!button) return "";
      const id = String(button.id || "").toLowerCase();
      const text = String(button.textContent || button.title || "").trim().toLowerCase();
      if (id === "runbtn" || id.includes("play") || /jogar|iniciar|tocar/.test(text)) return "play";
      if (id === "stopbtn" || id.includes("stop") || /parar/.test(text)) return "stop";
      if (id.includes("save") || /salvar|exportar|publicar/.test(text)) return "save";
      if (id.includes("load") || id.includes("import") || /abrir|importar|carregar/.test(text)) return "panel_open";
      if (id.includes("close") || id.includes("cancel") || /fechar|cancelar/.test(text)) return "panel_close";
      if (id.includes("duplicate") || /duplicar/.test(text)) return "duplicate";
      if (id.includes("delete") || id.includes("remove") || /excluir|apagar|remover/.test(text)) return "delete";
      if (id.includes("add") || id.includes("new") || id.includes("create") || /criar|novo|nova|adicionar/.test(text)) return "create";
      if (button.matches(".settings-tab, .editor-mode, .script-tab, [role='tab']")) return "tab";
      if (button.matches(".sprite-tile, .asset-card")) return "select";
      if (id.includes("settings") || /config/.test(text)) return "panel_open";
      return "click";
    }

    bindDocument() {
      if (this.bound) return;
      this.bound = true;

      document.addEventListener("pointerdown", (event) => {
        const name = this.classifyClick(event.target);
        if (!name) return;
        if (name === "play") {
          const run = document.getElementById("runBtn");
          const label = String(run?.textContent || "").toLowerCase();
          this.play(label.includes("continu") ? "resume" : label.includes("pause") ? "pause" : "play");
          return;
        }
        this.play(name);
      }, true);

      document.addEventListener("input", (event) => {
        const target = event.target;
        if (target?.matches?.("input[type='text'], input[type='search'], input[type='url'], textarea, [contenteditable='true']")) {
          this.play("typing", { gain: .55 });
        }
      }, true);

      document.addEventListener("change", (event) => {
        if (event.target?.matches?.("input, select, textarea")) this.play("confirm", { gain: .8 });
      }, true);

      document.addEventListener("dragstart", (event) => {
        const target = event.target;
        if (target?.closest?.(".block, .script-template-card")) this.play("block_pick");
        else if (target?.closest?.(".asset-card, .sprite-tile, [data-asset-id]")) this.play("asset_pick");
      }, true);

      document.addEventListener("dragover", (event) => {
        if (!event.target?.closest?.(".block, .script-area, .socket, .block-input, .block-select")) return;
        const now = performance.now();
        if (now - this.dragMoveAt < 150) return;
        this.dragMoveAt = now;
        this.play("block_move", { gain: .55 });
      }, true);

      document.addEventListener("drop", (event) => {
        if (event.target?.closest?.("#stageCanvas, #stage3DCanvas, .stage-wrap")) {
          this.play("asset_drop");
        }
      }, true);
    }

    syncControls() {
      const enabled = document.getElementById("uiSoundsEnabledInput");
      const typing = document.getElementById("uiTypingSoundsInput");
      const volume = document.getElementById("uiSoundsVolumeInput");
      const output = document.getElementById("uiSoundsVolumeValue");
      if (enabled) enabled.checked = this.preferences.enabled;
      if (typing) typing.checked = this.preferences.typingEnabled;
      if (volume) volume.value = String(Math.round(this.preferences.volume * 100));
      if (output) output.textContent = `${Math.round(this.preferences.volume * 100)}%`;
    }

    bindSettings() {
      const enabled = document.getElementById("uiSoundsEnabledInput");
      const typing = document.getElementById("uiTypingSoundsInput");
      const volume = document.getElementById("uiSoundsVolumeInput");
      enabled?.addEventListener("change", () => {
        this.setEnabled(enabled.checked);
        if (enabled.checked) this.play("success");
      });
      typing?.addEventListener("change", () => this.setTypingEnabled(typing.checked));
      volume?.addEventListener("input", () => this.setVolume(Number(volume.value) / 100));
      volume?.addEventListener("change", () => this.play("confirm"));
      this.syncControls();
    }

    init() {
      this.bindDocument();
      this.bindSettings();
      window.addEventListener("storage", (event) => {
        if (event.key !== STORAGE_KEY) return;
        this.preferences = readPrefs();
        if (this.masterGain && this.context) this.masterGain.gain.value = this.preferences.volume;
        this.syncControls();
      });
      return this;
    }
  }

  window.AudioUIManager = AudioUIManager;
  window.uiAudio = new AudioUIManager().init();
})();
