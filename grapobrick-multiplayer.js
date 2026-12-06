(() => {
  "use strict";

  const PLUGIN = Object.freeze({
    id: "grapobrick_multiplayer",
    name: "GrapoBrick Multiplayer",
    icon: "GB NET",
    categoryId: "plugin_grapobrick_multiplayer",
    color: "#2563eb",
    description: "Sessoes multiplayer para personagens GrapoBrick, sincronizacao de movimento e variaveis na nuvem com autoridade do servidor."
  });

  const CLOUD_TYPES = Object.freeze({
    PLAYER: "player",
    SERVER: "server",
    GAME: "game"
  });

  const BLOCKS = Object.freeze([
    { id: "plugin_gbm_when_join", type: "hat", name: "Quando jogador entrar" },
    { id: "plugin_gbm_when_leave", type: "hat", name: "Quando jogador sair" },
    { id: "plugin_gbm_when_message", type: "hat", name: "Quando mensagem multiplayer chegar" },
    { id: "plugin_gbm_player_name", type: "reporter", name: "Nome do jogador" },
    { id: "plugin_gbm_player_id", type: "reporter", name: "ID do jogador" },
    { id: "plugin_gbm_player_count", type: "reporter", name: "Quantidade de jogadores" },
    { id: "plugin_gbm_message", type: "reporter", name: "Mensagem multiplayer" },
    { id: "plugin_gbm_teleport", type: "command", name: "Teleportar jogador" },
    { id: "plugin_gbm_broadcast", type: "command", name: "Enviar mensagem para todos" },
    { id: "plugin_gbm_message_player", type: "command", name: "Enviar mensagem para jogador" },
    { id: "plugin_gbm_kick", type: "command", name: "Expulsar jogador" },
    { id: "plugin_gbm_cloud_create", type: "command", name: "Criar variavel na nuvem" },
    { id: "plugin_gbm_cloud_set", type: "command", name: "Definir variavel na nuvem" },
    { id: "plugin_gbm_cloud_add", type: "command", name: "Somar em variavel na nuvem" },
    { id: "plugin_gbm_cloud_get", type: "reporter", name: "Obter variavel na nuvem" },
    { id: "plugin_gbm_cloud_save", type: "command", name: "Salvar variavel" },
    { id: "plugin_gbm_cloud_when_change", type: "hat", name: "Quando variavel mudar" }
  ]);

  function text(value, limit = 64) {
    return String(value ?? "").trim().slice(0, limit);
  }

  function finite(value, fallback = 0) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function cloudType(value) {
    const normalized = text(value, 32).toLowerCase();
    if ([CLOUD_TYPES.SERVER, "global do servidor", "servidor"].includes(normalized)) return CLOUD_TYPES.SERVER;
    if ([CLOUD_TYPES.GAME, "global do jogo", "jogo"].includes(normalized)) return CLOUD_TYPES.GAME;
    return CLOUD_TYPES.PLAYER;
  }

  function roomId(gameId) {
    const safe = text(gameId || "editor", 96).toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
    return `grapobrick-game-${safe || "editor"}`;
  }

  function normalizeAppearance(value = {}) {
    const colors = value.bodyColors && typeof value.bodyColors === "object" ? value.bodyColors : {};
    const bodyTransforms = value.bodyTransforms && typeof value.bodyTransforms === "object" ? value.bodyTransforms : {};
    const normalizeTransform = (transform = {}) => ({
      position: [0, 1, 2].map((index) => finite(transform.position?.[index], 0)),
      rotation: [0, 1, 2].map((index) => finite(transform.rotation?.[index], 0)),
      scale: [0, 1, 2].map((index) => Math.max(0.05, finite(transform.scale?.[index], 1)))
    });
    const sourcePalette = value.palette && typeof value.palette === "object" ? value.palette : {};
    const palette = {};
    ["head", "torso", "leftArm", "rightArm", "leftLeg", "rightLeg", "detail", "face", "shirtColor", "shirtSecondary", "lowerColor", "lowerSecondary", "shortsColor", "faceColor", "hatColor", "accessoryColor", "lowerKind"]
      .forEach((key) => {
        if (sourcePalette[key] != null) palette[key] = text(sourcePalette[key], 64);
      });
    ["hasShirt", "hasLower", "hasTShirt"].forEach((key) => { palette[key] = Boolean(sourcePalette[key]); });
    ["shirtTexture", "tShirtTexture", "lowerTexture", "faceTexture"].forEach((key) => {
      if (sourcePalette[key] != null) palette[key] = text(sourcePalette[key], 1500000);
    });
    palette.bodyTransforms = Object.fromEntries(Object.entries(sourcePalette.bodyTransforms || bodyTransforms).slice(0, 12)
      .map(([key, transform]) => [text(key, 24), normalizeTransform(transform)]));
    return {
      bodyColors: Object.fromEntries(Object.entries(colors).slice(0, 12).map(([key, color]) => [text(key, 24), text(color, 32)])),
      bodyTransforms: Object.fromEntries(Object.entries(bodyTransforms).slice(0, 12).map(([key, transform]) => [text(key, 24), normalizeTransform(transform)])),
      clothes: {
        shirt: value.clothes?.shirt == null ? null : text(value.clothes.shirt, 96),
        tShirt: value.clothes?.tShirt == null ? null : text(value.clothes.tShirt, 96),
        lower: value.clothes?.lower == null ? null : text(value.clothes.lower, 96)
      },
      face: value.face == null ? null : text(value.face, 96),
      accessories: Array.isArray(value.accessories) ? value.accessories.slice(0, 12).map((item) => text(item, 96)).filter(Boolean) : [],
      character: value.character == null ? null : text(value.character, 96),
      palette
    };
  }

  function normalizePlayer(value = {}) {
    return {
      id: text(value.id, 96),
      name: text(value.name || "Jogador", 32) || "Jogador",
      appearance: normalizeAppearance(value.appearance),
      x: finite(value.x), y: finite(value.y), z: finite(value.z),
      direction: finite(value.direction, 90),
      rotationX: finite(value.rotationX), rotationZ: finite(value.rotationZ),
      walking: Boolean(value.walking), jumping: Boolean(value.jumping),
      animation: text(value.animation, 96),
      animationPlaying: Boolean(value.animationPlaying),
      updatedAt: Math.max(0, finite(value.updatedAt, Date.now()))
    };
  }

  function normalizeCloudDefinition(value = {}) {
    return {
      name: text(value.name, 64),
      type: cloudType(value.type),
      defaultValue: value.defaultValue ?? 0
    };
  }

  class AuthoritativeRoom {
    constructor(options = {}) {
      this.id = roomId(options.gameId || options.roomId);
      this.ownerId = text(options.ownerId, 96);
      this.players = new Map();
      this.clients = new Map();
      this.definitions = new Map();
      this.playerValues = new Map();
      this.serverValues = new Map();
      this.gameValues = options.gameValues instanceof Map ? options.gameValues : new Map();
    }

    snapshot() {
      return {
        type: "snapshot",
        roomId: this.id,
        players: [...this.players.values()].map((player) => ({ ...player })),
        cloud: {
          definitions: [...this.definitions.values()].map((definition) => ({ ...definition })),
          server: Object.fromEntries(this.serverValues),
          game: Object.fromEntries(this.gameValues),
          player: Object.fromEntries([...this.playerValues].map(([id, values]) => [id, Object.fromEntries(values)]))
        }
      };
    }

    connect(player, send = () => {}) {
      const normalized = normalizePlayer(player);
      if (!normalized.id) throw new Error("player id is required");
      if (!this.ownerId) this.ownerId = normalized.id;
      this.clients.set(normalized.id, send);
      this.players.set(normalized.id, normalized);
      if (!this.playerValues.has(normalized.id)) this.playerValues.set(normalized.id, new Map());
      send(this.snapshot());
      this.broadcast({ type: "player-joined", player: normalized }, normalized.id);
      return normalized;
    }

    disconnect(playerId, reason = "left") {
      const id = text(playerId, 96);
      const player = this.players.get(id);
      if (!player) return false;
      this.players.delete(id);
      this.clients.delete(id);
      this.broadcast({ type: "player-left", player, reason: text(reason, 120) });
      if (this.ownerId === id) this.ownerId = [...this.players.keys()].sort()[0] || "";
      return true;
    }

    broadcast(message, exceptId = "") {
      this.clients.forEach((send, id) => {
        if (id !== exceptId) send(message);
      });
    }

    sendTo(playerId, message) {
      const send = this.clients.get(text(playerId, 96));
      if (!send) return false;
      send(message);
      return true;
    }

    receive(senderId, message = {}) {
      const sender = text(senderId, 96);
      if (!this.players.has(sender)) return false;
      switch (message.type) {
        case "state": return this.updateState(sender, message.player);
        case "broadcast-message": return this.sendMessage(sender, "", message.message);
        case "direct-message": return this.sendMessage(sender, message.playerId, message.message);
        case "teleport": return this.teleport(sender, message.playerId, message);
        case "kick": return this.kick(sender, message.playerId, message.reason);
        case "cloud-create": return this.createCloud(sender, message);
        case "cloud-set": return this.mutateCloud(sender, message, false);
        case "cloud-add": return this.mutateCloud(sender, message, true);
        case "cloud-save": return this.saveCloud(sender, message.name);
        default: return false;
      }
    }

    updateState(senderId, value = {}) {
      if (value.id && text(value.id, 96) !== senderId) return false;
      const current = this.players.get(senderId);
      const next = normalizePlayer({ ...current, ...value, id: senderId, name: current.name, appearance: current.appearance });
      this.players.set(senderId, next);
      const { appearance, name, ...movement } = next;
      this.broadcast({ type: "player-state", player: movement }, senderId);
      return true;
    }

    sendMessage(senderId, targetId, value) {
      const message = { type: "message", senderId, message: text(value, 600), at: Date.now() };
      if (!message.message) return false;
      return targetId ? this.sendTo(targetId, message) : (this.broadcast(message), true);
    }

    canControl(senderId, targetId) {
      return senderId === targetId || senderId === this.ownerId;
    }

    teleport(senderId, targetValue, position = {}) {
      const targetId = text(targetValue || senderId, 96);
      if (!this.canControl(senderId, targetId)) return false;
      const player = this.players.get(targetId);
      if (!player) return false;
      Object.assign(player, { x: finite(position.x, player.x), y: finite(position.y, player.y), z: finite(position.z, player.z), updatedAt: Date.now() });
      this.broadcast({ type: "teleport", player: { ...player } });
      return true;
    }

    kick(senderId, targetValue, reason = "Expulso pelo criador") {
      const targetId = text(targetValue, 96);
      if (senderId !== this.ownerId || !targetId || targetId === senderId) return false;
      this.sendTo(targetId, { type: "kicked", reason: text(reason, 160) });
      return this.disconnect(targetId, "kicked");
    }

    createCloud(senderId, value = {}) {
      if (senderId !== this.ownerId) return false;
      const definition = normalizeCloudDefinition({ ...value, type: value.cloudType ?? value.variableType });
      if (!definition.name) return false;
      this.definitions.set(definition.name, definition);
      if (definition.type === CLOUD_TYPES.SERVER && !this.serverValues.has(definition.name)) this.serverValues.set(definition.name, definition.defaultValue);
      if (definition.type === CLOUD_TYPES.GAME && !this.gameValues.has(definition.name)) this.gameValues.set(definition.name, definition.defaultValue);
      this.playerValues.forEach((values) => {
        if (definition.type === CLOUD_TYPES.PLAYER && !values.has(definition.name)) values.set(definition.name, definition.defaultValue);
      });
      this.broadcast({ type: "cloud-created", definition });
      return true;
    }

    cloudStore(definition, playerId) {
      if (definition.type === CLOUD_TYPES.SERVER) return this.serverValues;
      if (definition.type === CLOUD_TYPES.GAME) return this.gameValues;
      if (!this.playerValues.has(playerId)) this.playerValues.set(playerId, new Map());
      return this.playerValues.get(playerId);
    }

    mutateCloud(senderId, value = {}, add = false) {
      const name = text(value.name, 64);
      const definition = this.definitions.get(name);
      if (!definition) return false;
      const targetId = definition.type === CLOUD_TYPES.PLAYER ? text(value.playerId || senderId, 96) : "";
      if (definition.type === CLOUD_TYPES.PLAYER && !this.canControl(senderId, targetId)) return false;
      const store = this.cloudStore(definition, targetId || senderId);
      const previous = store.has(name) ? store.get(name) : definition.defaultValue;
      const next = add ? finite(previous) + finite(value.value) : value.value;
      store.set(name, next);
      this.broadcast({ type: "cloud-changed", name, cloudType: definition.type, playerId: targetId, value: next, previous, saved: false });
      return true;
    }

    saveCloud(senderId, nameValue) {
      const name = text(nameValue, 64);
      const definition = this.definitions.get(name);
      if (!definition) return false;
      const playerId = definition.type === CLOUD_TYPES.PLAYER ? senderId : "";
      const value = this.cloudStore(definition, playerId).get(name) ?? definition.defaultValue;
      this.broadcast({ type: "cloud-changed", name, cloudType: definition.type, playerId, value, previous: value, saved: true });
      return true;
    }

    cloudValue(nameValue, playerId) {
      const name = text(nameValue, 64);
      const definition = this.definitions.get(name);
      if (!definition) return 0;
      return this.cloudStore(definition, text(playerId, 96)).get(name) ?? definition.defaultValue;
    }
  }

  const api = Object.freeze({
    PLUGIN,
    BLOCKS,
    CLOUD_TYPES,
    cloudType,
    roomId,
    normalizeAppearance,
    normalizePlayer,
    normalizeCloudDefinition,
    AuthoritativeRoom
  });

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.GrapoBrickMultiplayer = api;
})();
