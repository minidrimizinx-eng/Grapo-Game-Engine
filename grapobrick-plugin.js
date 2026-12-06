(() => {
  "use strict";

  const PLUGIN = Object.freeze({
    id: "grapobrick",
    name: "GrapoBrick Plugin",
    icon: "GB",
    categoryId: "plugin_grapobrick",
    color: "#e11d48",
    description: "Eventos e controles em portugues para o personagem GrapoBrick atual. Usa Movimento 3D, Pulo 3D, avatar e colisao da engine."
  });

  const BLOCKS = Object.freeze([
    { id: "plugin_grapobrick_when_jump", type: "hat", name: "Quando o jogador pular" },
    { id: "plugin_grapobrick_when_walk", type: "hat", name: "Quando o jogador comecar a andar" },
    { id: "plugin_grapobrick_when_stop", type: "hat", name: "Quando o jogador parar" },
    { id: "plugin_grapobrick_when_spawn", type: "hat", name: "Quando o jogador nascer" },
    { id: "plugin_grapobrick_when_touch", type: "hat", name: "Quando o jogador tocar em um objeto" },
    { id: "plugin_grapobrick_set_speed", type: "command", name: "Definir velocidade" },
    { id: "plugin_grapobrick_set_jump_force", type: "command", name: "Definir forca do pulo" },
    { id: "plugin_grapobrick_allow_jump", type: "command", name: "Permitir pulo" },
    { id: "plugin_grapobrick_allow_movement", type: "command", name: "Permitir movimento" },
    { id: "plugin_grapobrick_set_camera_sensitivity", type: "command", name: "Definir sensibilidade da camera" },
    { id: "plugin_grapobrick_teleport", type: "command", name: "Teleportar jogador" },
    { id: "plugin_grapobrick_set_color", type: "command", name: "Mudar cor do personagem" },
    { id: "plugin_grapobrick_set_health", type: "command", name: "Definir vida" },
    { id: "plugin_grapobrick_get_health", type: "reporter", name: "Obter vida do jogador" },
    { id: "plugin_grapobrick_set_gravity", type: "command", name: "Definir gravidade" }
  ]);

  const EXAMPLES = Object.freeze([
    {
      id: "spawn_setup",
      name: "Configurar ao nascer",
      description: "Define velocidade, pulo, gravidade e vida quando o personagem nasce."
    },
    {
      id: "jump_color",
      name: "Cor ao pular",
      description: "Muda a cor do avatar sempre que o jogador pula."
    },
    {
      id: "touch_teleport",
      name: "Portal por toque",
      description: "Teleporta o jogador ao tocar no objeto escolhido."
    }
  ]);

  function isCharacter(sprite) {
    if (!sprite || sprite.grapoBrickAvatar !== true) return false;
    return Boolean(sprite.threeD?.type);
  }

  function behavior(sprite, id) {
    return Array.isArray(sprite?.behaviors)
      ? sprite.behaviors.find((item) => item?.id === id) || null
      : null;
  }

  function controls(sprite) {
    if (!sprite || typeof sprite !== "object") return { movementEnabled: true, jumpEnabled: true };
    const current = sprite.grapoBrickControls && typeof sprite.grapoBrickControls === "object"
      ? sprite.grapoBrickControls
      : {};
    sprite.grapoBrickControls = {
      movementEnabled: current.movementEnabled !== false,
      jumpEnabled: current.jumpEnabled !== false
    };
    return sprite.grapoBrickControls;
  }

  function enabledValue(value) {
    if (typeof value === "boolean") return value;
    return !["nao", "não", "false", "0", "desativado"].includes(String(value ?? "sim").trim().toLowerCase());
  }

  function finite(value, fallback = 0) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, finite(value, min)));
  }

  function setSpeed(sprite, value) {
    const movement = behavior(sprite, "move3d");
    if (!isCharacter(sprite) || !movement) return false;
    movement.speed = Math.max(0, finite(value, movement.speed));
    return true;
  }

  function setJumpForce(sprite, value) {
    const jump = behavior(sprite, "jump3d");
    if (!isCharacter(sprite) || !jump) return false;
    jump.jumpStrength = Math.max(0, finite(value, jump.jumpStrength));
    return true;
  }

  function allowJump(sprite, value) {
    if (!isCharacter(sprite)) return false;
    controls(sprite).jumpEnabled = enabledValue(value);
    const jump = behavior(sprite, "jump3d");
    if (jump?._rt && !controls(sprite).jumpEnabled) {
      jump._rt.pendingJumpAt = 0;
      jump._rt.jumpWasDown = false;
      jump._rt.movementLocked = false;
    }
    return true;
  }

  function allowMovement(sprite, value) {
    if (!isCharacter(sprite)) return false;
    controls(sprite).movementEnabled = enabledValue(value);
    const movement = behavior(sprite, "move3d");
    if (movement?._rt && !controls(sprite).movementEnabled) {
      movement._rt.vx = 0;
      movement._rt.vz = 0;
      movement._rt.inputSignature = "";
    }
    return true;
  }

  function setCameraSensitivity(sprite, value) {
    if (!isCharacter(sprite)) return false;
    const sensitivity = clamp(value, 0.02, 2);
    sprite.grapoBrickCamera = {
      ...(sprite.grapoBrickCamera && typeof sprite.grapoBrickCamera === "object" ? sprite.grapoBrickCamera : {}),
      sensitivity
    };
    (Array.isArray(sprite.behaviors) ? sprite.behaviors : []).forEach((item) => {
      if (["aimcamera3d", "fps3d"].includes(item?.id)) item.sensitivity = sensitivity;
    });
    return true;
  }

  function healthStats(sprite, defaultHealth = 100) {
    if (!sprite || typeof sprite !== "object") return null;
    const current = sprite.grapoBrickStats && typeof sprite.grapoBrickStats === "object"
      ? sprite.grapoBrickStats
      : {};
    const fallback = Math.max(1, finite(defaultHealth, 100));
    const health = Math.max(0, finite(current.health, fallback));
    const maxHealth = Math.max(1, finite(current.maxHealth, Math.max(fallback, health)));
    sprite.grapoBrickStats = { ...current, health, maxHealth, dead: current.dead === true };
    return sprite.grapoBrickStats;
  }

  function setHealth(sprite, value) {
    if (!isCharacter(sprite)) return false;
    const stats = healthStats(sprite);
    stats.health = Math.max(0, finite(value, 0));
    if (stats.health > stats.maxHealth) stats.maxHealth = stats.health;
    return true;
  }

  function teleport(sprite, x, y, z) {
    if (!isCharacter(sprite)) return false;
    sprite.x = finite(x, sprite.x);
    sprite.y = finite(y, sprite.y);
    sprite.z = finite(z, sprite.z);
    return true;
  }

  function setGravity(sprite, value) {
    if (!isCharacter(sprite)) return false;
    const gravity = Math.max(0, finite(value, 0.12));
    let changed = false;
    ["jump3d", "gravity3d"].forEach((id) => {
      const item = behavior(sprite, id);
      if (!item) return;
      item.gravity = gravity;
      changed = true;
    });
    return changed;
  }

  function motionState(sprite) {
    const movement = behavior(sprite, "move3d");
    const jump = behavior(sprite, "jump3d");
    const horizontalSpeed = Math.hypot(finite(movement?._rt?.vx), finite(movement?._rt?.vz));
    const verticalSpeed = finite(jump?._rt?.vy);
    return {
      walking: horizontalSpeed > 0.025,
      jumping: verticalSpeed > 0.08,
      jumpCount: Math.max(0, Math.floor(finite(jump?._rt?.jumpCount)))
    };
  }

  function transitionEvents(previous, sprite) {
    const next = motionState(sprite);
    const before = previous || { walking: false, jumping: false, jumpCount: 0 };
    const events = [];
    if ((!before.jumping && next.jumping) || next.jumpCount > before.jumpCount) events.push("jump");
    if (!before.walking && next.walking) events.push("walk");
    if (before.walking && !next.walking) events.push("stop");
    return { state: next, events };
  }

  const api = Object.freeze({
    PLUGIN,
    BLOCKS,
    EXAMPLES,
    isCharacter,
    behavior,
    controls,
    enabledValue,
    setSpeed,
    setJumpForce,
    allowJump,
    allowMovement,
    setCameraSensitivity,
    healthStats,
    setHealth,
    teleport,
    setGravity,
    motionState,
    transitionEvents
  });

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.GrapoBrickPlugin = api;
})();
