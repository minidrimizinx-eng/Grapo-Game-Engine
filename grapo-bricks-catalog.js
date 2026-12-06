(function (root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.GrapoBricksCatalog = api;
})(typeof window !== "undefined" ? window : globalThis, function (root) {
  "use strict";

  const CUSTOM_STORAGE_KEY = "grapo:bricks-custom-catalog";
  const MODEL_STORAGE_DB = "grapo-bricks-catalog-models";
  const MODEL_STORAGE_STORE = "models";
  const CATEGORIES = ["T-Shirts", "Shirts", "Pants", "Shorts", "Hats", "Accessories", "Faces", "Characters"];
  const CLOTHING_CATEGORIES = new Set(["T-Shirts", "Shirts", "Pants", "Shorts"]);
  const CATEGORY_SLOTS = {
    "T-Shirts": "tShirt",
    Shirts: "shirt",
    Pants: "lower",
    Shorts: "lower",
    Hats: "accessory",
    Accessories: "accessory",
    Faces: "face",
    Characters: "character"
  };
  const TEMPLATE_REGIONS = {
    torsoUp: [256, 40, 256, 120],
    torsoRight: [128, 160, 128, 256],
    torsoFront: [256, 160, 256, 256],
    torsoLeft: [512, 160, 128, 256],
    torsoBack: [640, 160, 256, 256],
    torsoDown: [256, 416, 256, 120],
    art: [256, 160, 256, 256],
    rightArm: [64, 610, 192, 300],
    leftArm: [288, 610, 192, 300],
    leftLeg: [544, 610, 192, 350],
    rightLeg: [768, 610, 192, 350],
    full: [0, 0, 1024, 1024]
  };
  const DEFAULT_FACE_ID = "face-reference-smile";
  const ITEM_ATTACHMENTS = ["Head", "Face", "Torso", "Back", "LeftHand", "RightHand", "Waist"];
  const DEFAULT_PLACEMENT = Object.freeze({
    attachment: "Head",
    position: Object.freeze([0, 0, 0]),
    rotation: Object.freeze([0, 0, 0]),
    scale: Object.freeze([1, 1, 1]),
    autoFit: true,
    shadows: true
  });

  function currentOwnerId() {
    return String(root?.GrapoBricksAccount?.getId?.() || "guest");
  }

  function currentOwnerName() {
    return String(root?.GrapoBricksAccount?.getName?.() || "Você").slice(0, 32);
  }

  function svgData(svg) {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  function itemPreview(label, primary, secondary = "#f7df32", symbol = "G") {
    const safe = String(label || "Item").replace(/[<>&]/g, "");
    return svgData(`<svg xmlns="http://www.w3.org/2000/svg" width="360" height="300" viewBox="0 0 360 300"><defs><linearGradient id="b" x2="0" y2="1"><stop stop-color="#e9f3fa"/><stop offset="1" stop-color="#a5c4d7"/></linearGradient></defs><rect width="360" height="300" fill="url(#b)"/><path d="M0 235h360v65H0z" fill="#84b45d"/><g stroke="#273746" stroke-width="6" stroke-linejoin="round"><path d="M115 70h130v145H115z" fill="${primary}"/><path d="m66 82 49-12v138l-61 18zM245 70l49 12 12 144-61-18z" fill="${secondary}"/></g><rect x="142" y="118" width="76" height="44" fill="#fff" opacity=".9"/><text x="180" y="150" text-anchor="middle" font-family="Arial" font-size="30" font-weight="900" fill="${primary}">${symbol}</text><text x="180" y="278" text-anchor="middle" font-family="Verdana" font-size="16" font-weight="bold" fill="#263746">${safe}</text></svg>`);
  }

  const BUILTIN_ITEMS = [
    { id: "tee-grapo-purple", name: "Grapo Classic Tee", creator: "GrapoBrick", category: "T-Shirts", style: { color: "#6d28d9", symbol: "G" } },
    { id: "tee-brick-club", name: "Brick Club Tee", creator: "GrapoBrick", category: "T-Shirts", style: { color: "#d94634", symbol: "B" } },
    { id: "shirt-blue-builder", name: "Blue Builder Shirt", creator: "GrapoBrick", category: "Shirts", style: { color: "#2474b5", secondary: "#63a5d8" } },
    { id: "shirt-red-classic", name: "Red Classic Shirt", creator: "GrapoBrick", category: "Shirts", style: { color: "#b9382d", secondary: "#df6a59" } },
    { id: "pants-brick-denim", name: "Brick Denim Pants", creator: "GrapoBrick", category: "Pants", style: { color: "#315caa", secondary: "#253e73" } },
    { id: "shorts-green-play", name: "Green Play Shorts", creator: "GrapoBrick", category: "Shorts", style: { color: "#31835a", secondary: "#65b481" } },
    { id: "hat-builder-red", name: "Builder Block Cap", creator: "GrapoBrick", category: "Hats", style: { color: "#c43d32", secondary: "#f0cc36" } },
    { id: "accessory-purple-pack", name: "Purple Brick Pack", creator: "GrapoBrick", category: "Accessories", style: { color: "#6d28d9", secondary: "#a78bfa" } },
    { id: "face-classic-smile", name: "Classic Smile", creator: "GrapoBrick", category: "Faces", style: { color: "#171717", symbol: ":)", texture: "assets/grapobrick/faces/classic-smile.png" } },
    { id: "face-blue-grin", name: "Blue Grin", creator: "GrapoBrick", category: "Faces", style: { color: "#174c83", symbol: ":D", texture: "assets/grapobrick/faces/classic-smirk.png" } },
    { id: "face-reference-smile", name: "Classic PNG Smile", creator: "GrapoBrick", category: "Faces", image: "assets/grapobrick/faces/classic-smile.png", style: { color: "#171717", texture: "assets/grapobrick/faces/classic-smile.png" } },
    { id: "face-reference-smirk", name: "Classic PNG Smirk", creator: "GrapoBrick", category: "Faces", image: "assets/grapobrick/faces/classic-smirk.png", style: { color: "#171717", texture: "assets/grapobrick/faces/classic-smirk.png" } },
    { id: "character-classic", name: "Classic Character", creator: "GrapoBrick", category: "Characters", image: "assets/grapobrick/character-previews/classic.png", style: { color: "#2474b5", bodyColors: { head: "#f7df32", torso: "#2474b5", leftArm: "#f7df32", rightArm: "#f7df32", leftLeg: "#3a9a61", rightLeg: "#3a9a61" } } },
    { id: "character-explorer", name: "Explorer Character", creator: "GrapoBrick", category: "Characters", image: "assets/grapobrick/character-previews/explorer.png", style: { color: "#3f7f57", bodyColors: { head: "#e7b57e", torso: "#3f7f57", leftArm: "#e7b57e", rightArm: "#e7b57e", leftLeg: "#594b3f", rightLeg: "#594b3f" } } }
  ];

  function validTextureSource(value) {
    const source = String(value || "");
    if (/^data:image\/(png|jpeg|webp);base64,/i.test(source)) return source;
    if (/^(?:\.\/|\/)?assets\/grapobrick\/[a-z0-9_./-]+\.(png|jpe?g|webp)$/i.test(source)) return source;
    return null;
  }

  function validModelSource(value) {
    const source = String(value || "");
    return /^data:(?:model\/(?:gltf\+json|gltf-binary)|application\/(?:octet-stream|json));base64,/i.test(source) ? source : null;
  }

  function clampNumber(value, minimum, maximum, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(minimum, Math.min(maximum, number)) : fallback;
  }

  function normalizePlacement(value = {}, fallbackAttachment = "Head") {
    const vector = (key, fallback, minimum, maximum) => {
      const source = Array.isArray(value?.[key]) ? value[key] : fallback;
      return [0, 1, 2].map((index) => clampNumber(source[index], minimum, maximum, fallback[index]));
    };
    return {
      attachment: ITEM_ATTACHMENTS.includes(value?.attachment) ? value.attachment : fallbackAttachment,
      position: vector("position", DEFAULT_PLACEMENT.position, -10, 10),
      rotation: vector("rotation", DEFAULT_PLACEMENT.rotation, -180, 180),
      scale: vector("scale", DEFAULT_PLACEMENT.scale, .01, 20),
      autoFit: value?.autoFit !== false,
      shadows: value?.shadows !== false
    };
  }

  function normalizeItem(item, custom = false) {
    const category = CATEGORIES.includes(item?.category) ? item.category : "T-Shirts";
    const color = /^#[0-9a-f]{6}$/i.test(item?.style?.color || "") ? item.style.color : "#6d28d9";
    const fallbackAttachment = category === "Faces" ? "Face" : category === "Accessories" ? "Torso" : "Head";
    const modelSource = validModelSource(item?.style?.modelSrc);
    const modelStorageKey = item?.style?.modelStorageKey ? String(item.style.modelStorageKey) : null;
    return {
      id: String(item?.id || `custom-${Date.now()}`),
      sourceGroupId: item?.sourceGroupId == null ? null : String(item.sourceGroupId),
      name: String(item?.name || "Custom GrapoBrick Item").slice(0, 40),
      description: String(item?.description || "").slice(0, 300),
      creator: String(item?.creator || "GrapoBrick Creator").slice(0, 32),
      ownerId: item?.ownerId == null ? "" : String(item.ownerId).slice(0, 80),
      category,
      slot: CATEGORY_SLOTS[category],
      image: String(item?.image || itemPreview(item?.name, color, item?.style?.secondary || "#f7df32", item?.style?.symbol || "G")),
      style: {
        ...(item?.style || {}),
        color,
        texture: validTextureSource(item?.style?.texture),
        modelSrc: modelSource,
        modelStorageKey,
        modelFormat: modelSource || modelStorageKey ? (String(item?.style?.modelFormat || "glb").toLowerCase() === "gltf" ? "gltf" : "glb") : null,
        placement: normalizePlacement(item?.style?.placement, fallbackAttachment)
      },
      pricing: {
        currency: item?.pricing?.currency == null ? null : String(item.pricing.currency),
        price: Number.isFinite(Number(item?.pricing?.price)) ? Number(item.pricing.price) : null,
        forSale: Boolean(item?.pricing?.forSale)
      },
      custom: Boolean(custom || item?.custom)
    };
  }

  function loadCustomItems() {
    try {
      const value = JSON.parse(root?.localStorage?.getItem(CUSTOM_STORAGE_KEY) || "[]");
      if (Array.isArray(value)) return value.map((item) => normalizeItem(item, true)).slice(0, 40);
      const assets = value?.assets && typeof value.assets === "object" ? value.assets : {};
      return Array.isArray(value?.items) ? value.items.map((item) => normalizeItem({
        ...item,
        image: assets[item.imageAsset] || item.image,
        style: {
          ...(item.style || {}),
          texture: assets[item.style?.textureAsset] || item.style?.texture,
          modelSrc: assets[item.style?.modelAsset] || item.style?.modelSrc
        }
      }, true)).slice(0, 40) : [];
    } catch {
      return [];
    }
  }

  function customItemsPayload(items) {
    const assets = {};
    const assetIds = new Map();
    const storeAsset = (source) => {
      if (!/^data:(?:image\/(?:png|jpeg|webp)|model\/(?:gltf\+json|gltf-binary)|application\/(?:octet-stream|json));base64,/i.test(String(source || ""))) return null;
      if (assetIds.has(source)) return assetIds.get(source);
      const id = `media-${assetIds.size + 1}`;
      assetIds.set(source, id);
      assets[id] = source;
      return id;
    };
    const records = items.map((item) => {
      const record = JSON.parse(JSON.stringify(item));
      const imageAsset = storeAsset(record.image);
      const textureAsset = storeAsset(record.style?.texture);
      const modelAsset = record.style?.modelStorageKey ? null : storeAsset(record.style?.modelSrc);
      if (imageAsset) { record.imageAsset = imageAsset; record.image = ""; }
      if (textureAsset) { record.style.textureAsset = textureAsset; record.style.texture = null; }
      if (modelAsset) { record.style.modelAsset = modelAsset; record.style.modelSrc = null; }
      if (record.style?.modelStorageKey) record.style.modelSrc = null;
      return record;
    });
    return { version: 2, assets, items: records };
  }

  function persistCustomItems(items) {
    root.localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(customItemsPayload(items)));
  }

  let modelStoragePromise = null;

  function openModelStorage() {
    if (!root?.indexedDB) return Promise.resolve(null);
    if (modelStoragePromise) return modelStoragePromise;
    modelStoragePromise = new Promise((resolve, reject) => {
      const request = root.indexedDB.open(MODEL_STORAGE_DB, 1);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(MODEL_STORAGE_STORE)) database.createObjectStore(MODEL_STORAGE_STORE, { keyPath: "key" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Não foi possível abrir o armazenamento de modelos."));
      request.onblocked = () => reject(new Error("O armazenamento de modelos está bloqueado por outra aba."));
    }).catch((error) => {
      modelStoragePromise = null;
      throw error;
    });
    return modelStoragePromise;
  }

  async function writeStoredModel(key, source) {
    const database = await openModelStorage();
    if (!database) return false;
    await new Promise((resolve, reject) => {
      const transaction = database.transaction(MODEL_STORAGE_STORE, "readwrite");
      transaction.objectStore(MODEL_STORAGE_STORE).put({ key, source });
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error("Não foi possível salvar o modelo."));
      transaction.onabort = () => reject(transaction.error || new Error("O armazenamento cancelou o salvamento do modelo."));
    });
    root.navigator?.storage?.persist?.().catch?.(() => {});
    return true;
  }

  async function readStoredModel(key) {
    const database = await openModelStorage();
    if (!database) return null;
    return new Promise((resolve, reject) => {
      const request = database.transaction(MODEL_STORAGE_STORE, "readonly").objectStore(MODEL_STORAGE_STORE).get(key);
      request.onsuccess = () => resolve(validModelSource(request.result?.source));
      request.onerror = () => reject(request.error || new Error("Não foi possível carregar o modelo salvo."));
    });
  }

  async function deleteStoredModel(key) {
    if (!key || !root?.indexedDB) return false;
    const database = await openModelStorage();
    if (!database) return false;
    await new Promise((resolve, reject) => {
      const transaction = database.transaction(MODEL_STORAGE_STORE, "readwrite");
      transaction.objectStore(MODEL_STORAGE_STORE).delete(key);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error("Não foi possível excluir o modelo salvo."));
    });
    return true;
  }

  function registerCustomFace({ name, description = "", texture, thumbnail = null, creator = currentOwnerName(), placement = null } = {}) {
    if (!/^data:image\/png;base64,/i.test(String(texture || ""))) throw new Error("O rosto personalizado deve ser uma imagem PNG.");
    const item = normalizeItem({
      id: `face-custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      name: String(name || "Custom PNG Face"),
      description,
      creator,
      ownerId: currentOwnerId(),
      category: "Faces",
      image: validTextureSource(thumbnail) || texture,
      style: { color: "#171717", texture, placement: normalizePlacement(placement, "Face") },
      custom: true
    }, true);
    const nextItems = [...customItems, item].slice(-40);
    persistCustomItems(nextItems);
    customItems = nextItems;
    renderCatalog();
    return item;
  }

  let customItems = loadCustomItems();
  let activeCategory = "all";
  let selectedItemId = "";
  let pendingReviewItems = [];
  let pendingReviewData = null;
  let creatorMode = "face";
  let pendingCreatorItem = null;
  let pendingCreatorData = null;
  let creatorPreviewController = null;
  let creatorHasCustomThumbnail = false;

  async function hydrateStoredModels() {
    const storedItems = customItems.filter((item) => item.style?.modelStorageKey && !item.style?.modelSrc);
    if (!storedItems.length || !root?.indexedDB) return false;
    let changed = false;
    await Promise.all(storedItems.map(async (item) => {
      try {
        const source = await readStoredModel(item.style.modelStorageKey);
        if (!source) return;
        item.style.modelSrc = source;
        changed = true;
      } catch { /* o item continua listado e pode ser substituído pelo usuário */ }
    }));
    if (!changed) return false;
    renderCatalog();
    renderAvatarWardrobe();
    root?.GrapoBricks?.UserAvatarData?.reload?.();
    return true;
  }

  function catalogItems() {
    return [...BUILTIN_ITEMS.map((item) => normalizeItem(item)), ...customItems.map((item) => normalizeItem(item, true))];
  }

  function itemById(id) {
    const pending = pendingReviewItems.find((item) => item.id === id);
    if (pending) return pending;
    if (pendingCreatorItem?.id === id) return pendingCreatorItem;
    return catalogItems().find((item) => item.id === id) || null;
  }

  function registerCustomClothing({ id, sourceGroupId = null, name, description = "", creator = currentOwnerName(), ownerId = currentOwnerId(), category = "Shirts", image, texture, color } = {}) {
    if (!CLOTHING_CATEGORIES.has(category)) throw new Error("Categoria de roupa inválida.");
    const textureSource = validTextureSource(texture);
    if (!textureSource) throw new Error("A roupa precisa de uma textura válida.");
    const item = normalizeItem({
      id: id || `clothing-custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      sourceGroupId,
      name: name || "Custom Clothing",
      description,
      creator,
      ownerId,
      category,
      image: validTextureSource(image) || textureSource,
      style: { color: color || (category === "Pants" ? "#315caa" : category === "Shorts" ? "#31835a" : category === "Shirts" ? "#2474b5" : "#6d28d9"), texture: textureSource },
      custom: true
    }, true);
    const nextItems = [...customItems, item].slice(-40);
    persistCustomItems(nextItems);
    customItems = nextItems;
    renderCatalog();
    return item;
  }

  function registerCustomModel({ id, name, description = "", creator = currentOwnerName(), ownerId = currentOwnerId(), category = "Accessories", image, modelSrc, modelFormat = "glb", placement = null } = {}) {
    if (!["Hats", "Accessories"].includes(category)) throw new Error("Categoria de item 3D inválida.");
    const source = validModelSource(modelSrc);
    if (!source) throw new Error("O item precisa de um modelo GLB ou GLTF válido.");
    const item = normalizeItem({
      id: id || `model-custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      name: name || "Item 3D",
      description,
      creator,
      ownerId,
      category,
      image: validTextureSource(image) || itemPreview(name || "Item 3D", "#4f82ae", "#8fc36f", "3D"),
      style: { color: "#ffffff", modelSrc: source, modelFormat, placement: normalizePlacement(placement, category === "Hats" ? "Head" : "Torso") },
      custom: true
    }, true);
    const nextItems = [...customItems, item].slice(-40);
    persistCustomItems(nextItems);
    customItems = nextItems;
    renderCatalog();
    return item;
  }

  function canDeleteCatalogItem(item) {
    if (!item?.custom) return false;
    return !item.ownerId || item.ownerId === currentOwnerId();
  }

  function deleteCatalogItem(id, options = {}) {
    const item = itemById(id);
    if (!item || !canDeleteCatalogItem(item)) return false;
    if (options.confirm !== false && root?.confirm && !root.confirm(`Excluir permanentemente o item "${item.name}"? Esta ação não pode ser desfeita.`)) return false;
    const nextItems = customItems.filter((entry) => entry.id !== item.id);
    if (nextItems.length === customItems.length) return false;
    try {
      // O payload é reconstruído somente com os itens restantes. Isso remove
      // thumbnails e texturas órfãs, preservando mídia ainda usada por outro item.
      persistCustomItems(nextItems);
    } catch {
      root?.alert?.("Não foi possível excluir esta roupa do armazenamento.");
      return false;
    }
    customItems = nextItems;
    if (item.style?.modelStorageKey) void deleteStoredModel(item.style.modelStorageKey).catch(() => {});
    const api = root?.GrapoBricks?.UserAvatarData;
    const avatar = api?.get?.();
    if (avatar) {
      let changed = false;
      if (avatar.clothes?.tShirt === item.id) { avatar.clothes.tShirt = null; changed = true; }
      if (avatar.clothes?.shirt === item.id) { avatar.clothes.shirt = null; changed = true; }
      if (avatar.clothes?.lower === item.id) { avatar.clothes.lower = null; changed = true; }
      if (avatar.face === item.id) { avatar.face = null; changed = true; }
      if (avatar.character === item.id) { avatar.character = null; changed = true; }
      if (avatar.accessories?.includes(item.id)) { avatar.accessories = avatar.accessories.filter((entry) => entry !== item.id); changed = true; }
      if (changed) api.update(avatar);
    }
    if (selectedItemId === item.id) {
      selectedItemId = "";
      const detail = root?.document?.getElementById("grapoBricksCatalogDetail");
      if (detail) detail.hidden = true;
    }
    renderCatalog();
    return true;
  }

  function equipped(data, item) {
    if (!item) return false;
    if (item.slot === "tShirt") return data.clothes?.tShirt === item.id;
    if (item.slot === "shirt") return data.clothes?.shirt === item.id;
    if (item.slot === "lower") return data.clothes?.lower === item.id;
    if (item.slot === "face") return data.face === item.id;
    if (item.slot === "character") return data.character === item.id;
    return data.accessories?.includes(item.id) || false;
  }

  function equipItem(id) {
    const item = itemById(id);
    const api = root?.GrapoBricks?.UserAvatarData;
    if (!item || !api) return null;
    const data = api.get();
    if (equipped(data, item)) return unequipItem(id);
    if (item.slot === "tShirt") data.clothes.tShirt = item.id;
    if (item.slot === "shirt") data.clothes.shirt = item.id;
    if (item.slot === "lower") data.clothes.lower = item.id;
    if (item.slot === "face") data.face = item.id;
    if (item.slot === "character") {
      data.character = item.id;
      if (item.style.bodyColors) data.bodyColors = { ...data.bodyColors, ...item.style.bodyColors };
    }
    if (item.slot === "accessory") {
      const sameCategory = new Set(catalogItems().filter((entry) => entry.category === item.category).map((entry) => entry.id));
      data.accessories = [...data.accessories.filter((entry) => !sameCategory.has(entry)), item.id].slice(-8);
    }
    return api.update(data);
  }

  function unequipItem(id) {
    const item = itemById(id);
    const api = root?.GrapoBricks?.UserAvatarData;
    if (!item || !api) return null;
    const data = api.get();
    if (item.slot === "tShirt" && data.clothes.tShirt === item.id) data.clothes.tShirt = null;
    if (item.slot === "shirt" && data.clothes.shirt === item.id) data.clothes.shirt = null;
    if (item.slot === "lower" && data.clothes.lower === item.id) data.clothes.lower = null;
    if (item.slot === "face" && data.face === item.id) data.face = null;
    if (item.slot === "character" && data.character === item.id) data.character = null;
    if (item.slot === "accessory") data.accessories = data.accessories.filter((entry) => entry !== item.id);
    return api.update(data);
  }

  function appearancePalette(data) {
    const colors = { ...(data?.bodyColors || {}) };
    colors.bodyTransforms = data?.bodyTransforms || {};
    const shirt = itemById(data?.clothes?.shirt);
    const tShirt = itemById(data?.clothes?.tShirt);
    const lower = itemById(data?.clothes?.lower);
    const face = itemById(data?.face) || itemById(DEFAULT_FACE_ID);
    const equippedAccessories = (data?.accessories || []).map(itemById).filter(Boolean);
    if (shirt) {
      colors.hasShirt = true;
      colors.shirtColor = shirt.style.color;
      colors.shirtSecondary = shirt.style.secondary || shirt.style.color;
      colors.shirtTexture = shirt.style.texture || null;
    }
    if (lower) {
      colors.hasLower = true;
      colors.lowerKind = lower.category;
      colors.lowerColor = lower.style.color;
      colors.lowerSecondary = lower.style.secondary || lower.style.color;
      colors.lowerTexture = lower.style.texture || null;
      if (lower.category === "Shorts") colors.shortsColor = lower.style.color;
    }
    colors.detail = tShirt?.style.color || "#6d28d9";
    colors.hasTShirt = Boolean(tShirt);
    colors.tShirtTexture = tShirt?.style.texture || null;
    colors.faceColor = face?.style.color || "#171717";
    colors.faceTexture = face?.style.texture || null;
    colors.facePlacement = normalizePlacement(face?.style?.placement, "Face");
    const equippedHat = equippedAccessories.find((item) => item.category === "Hats");
    const equippedAccessory = equippedAccessories.find((item) => item.category === "Accessories");
    // Itens com modelo próprio são montados no personagem pelo renderizador
    // do jogo. Não crie também a caixa colorida usada pelos itens clássicos.
    colors.hatColor = equippedHat && !equippedHat.style?.modelSrc ? equippedHat.style.color : null;
    colors.accessoryColor = equippedAccessory && !equippedAccessory.style?.modelSrc ? equippedAccessory.style.color : null;
    colors.equippedModels = equippedAccessories.filter((item) => item.style?.modelSrc).map((item) => ({
      id: item.id,
      category: item.category,
      modelSrc: item.style.modelSrc,
      modelFormat: item.style.modelFormat || "glb",
      placement: normalizePlacement(item.style?.placement, item.category === "Hats" ? "Head" : "Torso")
    }));
    return colors;
  }

  let gltfLoaderPromise = null;

  function ensureGltfLoader() {
    if (root?.THREE?.GLTFLoader) return Promise.resolve(root.THREE.GLTFLoader);
    if (!root?.document) return Promise.reject(new Error("Visualização de modelo 3D indisponível."));
    if (gltfLoaderPromise) return gltfLoaderPromise;
    gltfLoaderPromise = new Promise((resolve, reject) => {
      const source = "assets/vendor/GLTFLoader-r124.js";
      const existing = [...root.document.scripts].find((script) => script.src.endsWith(source));
      const script = existing || root.document.createElement("script");
      const done = () => root.THREE?.GLTFLoader ? resolve(root.THREE.GLTFLoader) : reject(new Error("Não foi possível preparar o carregador GLB/GLTF."));
      if (existing && root.THREE?.GLTFLoader) return done();
      script.addEventListener("load", done, { once: true });
      script.addEventListener("error", () => reject(new Error("Não foi possível carregar o suporte a GLB/GLTF.")), { once: true });
      if (!existing) { script.src = source; script.defer = true; root.document.head.appendChild(script); }
    }).catch((error) => { gltfLoaderPromise = null; throw error; });
    return gltfLoaderPromise;
  }

  function disposeObject3D(object) {
    object?.traverse?.((child) => {
      child.geometry?.dispose?.();
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      materials.filter(Boolean).forEach((material) => {
        Object.values(material).forEach((value) => value?.isTexture && value.dispose?.());
        material.dispose?.();
      });
    });
  }

  function mountEquippedModels(THREE, avatar, group, items, render) {
    if (!items.length) return;
    const anchors = {
      Head: [0, 5.55, 0], Face: [0, 4.82, .82], Torso: [0, 3, .62], Back: [0, 3, -.72],
      LeftHand: [-1.5, 2.15, 0], RightHand: [1.5, 2.15, 0], Waist: [0, 1.95, 0]
    };
    ensureGltfLoader().then(() => {
      items.forEach((item) => {
        const loader = new THREE.GLTFLoader();
        loader.load(item.style.modelSrc, (asset) => {
          const model = asset?.scene || asset?.scenes?.[0];
          if (!model) return;
          if (!group.parent || group.parent !== avatar) { disposeObject3D(model); return; }
          const placement = normalizePlacement(item.style?.placement, item.category === "Hats" ? "Head" : "Torso");
          const holder = new THREE.Group();
          holder.name = `EquippedCatalogModel-${item.id}`;
          const anchor = anchors[placement.attachment] || anchors.Head;
          holder.position.set(...anchor.map((value, index) => value + placement.position[index]));
          holder.rotation.set(...placement.rotation.map((value) => value * Math.PI / 180));
          holder.scale.set(...placement.scale);
          const bounds = new THREE.Box3().setFromObject(model);
          const size = bounds.getSize(new THREE.Vector3());
          const center = bounds.getCenter(new THREE.Vector3());
          if (placement.autoFit) {
            const maximum = Math.max(size.x, size.y, size.z, .0001);
            const targetSize = item.category === "Hats" ? 2 : 1.65;
            model.scale.setScalar(targetSize / maximum);
            model.position.set(-center.x * model.scale.x, -center.y * model.scale.y, -center.z * model.scale.z);
          }
          model.traverse((child) => {
            if (!child.isMesh) return;
            child.castShadow = placement.shadows;
            child.receiveShadow = placement.shadows;
          });
          holder.add(model);
          group.add(holder);
          render?.();
        }, undefined, () => {
          if (root?.document && typeof root.CustomEvent === "function") {
            root.document.dispatchEvent(new root.CustomEvent("grapocatalogmodelerror", { detail: { id: item.id } }));
          }
        });
      });
    }).catch(() => {});
  }

  function applyPreviewAppearance(THREE, avatar, data, render) {
    const dimensions = root?.GrapoBricks?.R6_DIMENSIONS || {
      headY: 4.82, faceScale: [1.15, 1.1, .025], faceY: 4.82, faceZ: .766,
      hatTopScale: [1.65, .3, 1.65], hatTopPosition: [0, 5.78, 0],
      hatBrimScale: [1.9, .12, 1.9], hatBrimPosition: [0, 5.59, .26]
    };
    const previous = avatar.getObjectByName("GrapoBrickEquippedItems");
    if (previous) {
      avatar.remove(previous);
      previous.traverse((object) => {
        object.geometry?.dispose?.();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.filter(Boolean).forEach((material) => { material.map?.dispose?.(); material.dispose?.(); });
      });
    }
    const group = new THREE.Group();
    group.name = "GrapoBrickEquippedItems";
    const box = new THREE.BoxGeometry(1, 1, 1);
    const materialFor = (item, fallback, regionName = "art") => {
      const material = new THREE.MeshStandardMaterial({ color: item?.style?.color || fallback, roughness: .8, metalness: 0 });
      const textureSource = item?.style?.texture || (item?.custom ? item.image : null);
      if (textureSource) {
        new THREE.TextureLoader().load(textureSource, (texture) => {
          const [x, y, width, height] = TEMPLATE_REGIONS[regionName] || TEMPLATE_REGIONS.art;
          texture.offset.set(x / 1024, 1 - ((y + height) / 1024));
          texture.repeat.set(width / 1024, height / 1024);
          material.map = texture;
          material.color.set("#ffffff");
          material.needsUpdate = true;
          render?.();
        });
      }
      return material;
    };
    const addBox = (name, size, position, material, part = null, center = position) => {
      const mesh = new THREE.Mesh(box, material);
      mesh.name = name;
      const transform = part ? data?.bodyTransforms?.[part] : null;
      if (transform) {
        const scale = Array.isArray(transform.scale) ? transform.scale : [1, 1, 1];
        const offset = Array.isArray(transform.position) ? transform.position : [0, 0, 0];
        const rotation = Array.isArray(transform.rotation) ? transform.rotation : [0, 0, 0];
        const euler = new THREE.Euler(...rotation.map((value) => Number(value || 0) * Math.PI / 180));
        const local = new THREE.Vector3(...position.map((value, index) => (value - center[index]) * (Number(scale[index]) || 1))).applyEuler(euler);
        mesh.scale.set(...size.map((value, index) => value * (Number(scale[index]) || 1)));
        mesh.position.set(...center.map((value, index) => value + (Number(offset[index]) || 0))).add(local);
        mesh.rotation.copy(euler);
      } else {
        mesh.scale.set(...size);
        mesh.position.set(...position);
      }
      mesh.castShadow = true;
      group.add(mesh);
      return mesh;
    };
    const shirt = itemById(data?.clothes?.shirt);
    const tShirt = itemById(data?.clothes?.tShirt);
    const lower = itemById(data?.clothes?.lower);
    if (shirt) {
      const torsoMaterials = ["torsoRight", "torsoLeft", "torsoUp", "torsoDown", "torsoFront", "torsoBack"]
        .map((region) => materialFor(shirt, "#2474b5", region));
      addBox("EquippedShirtTorso", [2.06, 2.06, 1.06], [0, 3, 0], torsoMaterials, "torso");
      addBox("EquippedShirtLeftSleeve", [1.06, 1.1, 1.06], [-1.5, 3.45, 0], materialFor(shirt, "#2474b5", "leftArm"), "leftArm", [-1.5, 3, 0]);
      addBox("EquippedShirtRightSleeve", [1.06, 1.1, 1.06], [1.5, 3.45, 0], materialFor(shirt, "#2474b5", "rightArm"), "rightArm", [1.5, 3, 0]);
    }
    if (tShirt) addBox("EquippedTShirt", [1.55, 1.05, .025], [0, 3, .516], materialFor(tShirt, "#6d28d9", "art"), "torso", [0, 3, 0]);
    if (lower) {
      const shorts = lower.category === "Shorts";
      const height = shorts ? 1 : 2.06;
      const y = shorts ? 1.5 : 1;
      addBox("EquippedLowerLeft", [1.06, height, 1.06], [-.5, y, 0], materialFor(lower, "#315caa", "leftLeg"), "leftLeg", [-.5, 1, 0]);
      addBox("EquippedLowerRight", [1.06, height, 1.06], [.5, y, 0], materialFor(lower, "#315caa", "rightLeg"), "rightLeg", [.5, 1, 0]);
    }
    const accessories = (data?.accessories || []).map(itemById).filter(Boolean);
    const hat = accessories.find((item) => item.category === "Hats");
    if (hat && !hat.style?.modelSrc) {
      const material = materialFor(hat, "#c43d32");
      addBox("EquippedHatTop", dimensions.hatTopScale, dimensions.hatTopPosition, material, "head", [0, dimensions.headY, 0]);
      addBox("EquippedHatBrim", dimensions.hatBrimScale, dimensions.hatBrimPosition, material, "head", [0, dimensions.headY, 0]);
    }
    const accessory = accessories.find((item) => item.category === "Accessories");
    if (accessory && !accessory.style?.modelSrc) addBox("EquippedAccessory", [1.75, 1.4, .4], [0, 3, -.72], materialFor(accessory, "#6d28d9"), "torso", [0, 3, 0]);
    const face = itemById(data?.face) || itemById(DEFAULT_FACE_ID);
    if (face) {
      const faceMaterial = materialFor(face, "#171717", "full");
      faceMaterial.transparent = true;
      faceMaterial.alphaTest = .04;
      faceMaterial.depthWrite = false;
      const placement = normalizePlacement(face.style?.placement, "Face");
      const facePosition = [0, dimensions.faceY, dimensions.faceZ].map((value, index) => value + placement.position[index]);
      const faceScale = dimensions.faceScale.map((value, index) => value * placement.scale[index]);
      const faceMesh = addBox("EquippedFacePng", faceScale, facePosition, faceMaterial, "head", [0, dimensions.headY, 0]);
      faceMesh.rotation.x += placement.rotation[0] * Math.PI / 180;
      faceMesh.rotation.y += placement.rotation[1] * Math.PI / 180;
      faceMesh.rotation.z += placement.rotation[2] * Math.PI / 180;
    }
    mountEquippedModels(THREE, avatar, group, accessories.filter((item) => item.style?.modelSrc), render);
    avatar.add(group);
  }

  function renderCatalog() {
    if (!root?.document) return;
    const grid = root.document.getElementById("grapoBricksCatalogGrid");
    if (!grid) return;
    const avatar = root.GrapoBricks?.UserAvatarData?.get?.() || {};
    const visible = catalogItems().filter((item) => activeCategory === "all" || item.category === activeCategory);
    grid.innerHTML = "";
    visible.forEach((item) => {
      const card = root.document.createElement("article");
      card.className = "grapo-bricks-catalog-card";
      if (equipped(avatar, item)) card.classList.add("equipped");
      if (item.custom) {
        const remove = root.document.createElement("button");
        remove.type = "button";
        remove.className = "grapo-bricks-catalog-delete";
        remove.textContent = "×";
        remove.setAttribute("aria-label", `Excluir ${item.name}`);
        const allowed = canDeleteCatalogItem(item);
        remove.disabled = !allowed;
        remove.title = allowed ? "Excluir item permanentemente" : "Somente o criador pode excluir este item";
        remove.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          deleteCatalogItem(item.id);
        });
        card.appendChild(remove);
      }
      const image = root.document.createElement("img");
      image.src = item.image;
      image.alt = item.name;
      const info = root.document.createElement("div");
      const name = root.document.createElement("strong");
      name.textContent = item.name;
      const creator = root.document.createElement("span");
      creator.textContent = `Creator: ${item.creator}`;
      const type = root.document.createElement("small");
      type.textContent = item.category;
      const actions = root.document.createElement("div");
      const view = root.document.createElement("button");
      view.type = "button";
      view.textContent = "View";
      view.addEventListener("click", () => showItem(item.id));
      const equip = root.document.createElement("button");
      equip.type = "button";
      equip.className = "primary";
      equip.textContent = equipped(avatar, item) ? "Unequip" : "Equip";
      equip.addEventListener("click", () => equipItem(item.id));
      actions.append(view, equip);
      info.append(name, creator, type, actions);
      card.append(image, info);
      grid.appendChild(card);
    });
    const empty = root.document.getElementById("grapoBricksCatalogEmpty");
    if (empty) empty.hidden = visible.length > 0;
    root.document.querySelectorAll("[data-grapo-catalog-category]").forEach((button) => {
      button.classList.toggle("active", button.dataset.grapoCatalogCategory === activeCategory);
    });
    if (selectedItemId) showItem(selectedItemId, false);
    renderAvatarWardrobe(avatar);
  }

  function showItem(id, scroll = true) {
    const item = itemById(id);
    const detail = root?.document?.getElementById("grapoBricksCatalogDetail");
    if (!item || !detail) return;
    selectedItemId = item.id;
    const isOn = equipped(root.GrapoBricks.UserAvatarData.get(), item);
    detail.hidden = false;
    detail.innerHTML = "";
    const image = root.document.createElement("img"); image.src = item.image; image.alt = item.name;
    const copy = root.document.createElement("div");
    const title = root.document.createElement("h2"); title.textContent = item.name;
    const meta = root.document.createElement("p"); meta.textContent = `${item.creator} · ${item.category}`;
    if (item.description) {
      const description = root.document.createElement("p");
      description.textContent = item.description;
      copy.append(description);
    }
    const price = root.document.createElement("small"); price.textContent = "Item gratuito · sistema de preços preparado para o futuro";
    const button = root.document.createElement("button"); button.type = "button"; button.className = "primary"; button.textContent = isOn ? "UNEQUIP" : "EQUIP"; button.addEventListener("click", () => equipItem(item.id));
    copy.prepend(title, meta); copy.append(price, button); detail.append(image, copy);
    if (scroll) detail.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  function drawTemplate(type) {
    const canvas = root.document.createElement("canvas");
    canvas.width = 1024; canvas.height = 1024;
    const context = canvas.getContext("2d");
    context.fillStyle = "#e9e9e7"; context.fillRect(0, 0, 1024, 1024);
    context.strokeStyle = "#c7c7c4"; context.lineWidth = 1;
    for (let value = 0; value <= 1024; value += 32) { context.beginPath(); context.moveTo(value, 0); context.lineTo(value, 1024); context.stroke(); context.beginPath(); context.moveTo(0, value); context.lineTo(1024, value); context.stroke(); }
    const area = (regionName, label, color) => {
      const [x, y, width, height] = TEMPLATE_REGIONS[regionName];
      context.fillStyle = color; context.fillRect(x, y, width, height);
      context.strokeStyle = "#263746"; context.lineWidth = 4; context.strokeRect(x, y, width, height);
      context.fillStyle = "rgba(255,255,255,.94)"; context.font = "bold 20px Arial";
      context.textAlign = "center"; context.textBaseline = "middle"; context.fillText(label, x + width / 2, y + height / 2);
    };
    context.fillStyle = "#263746"; context.textAlign = "left"; context.textBaseline = "alphabetic";
    context.font = "900 34px Arial"; context.fillText("GRAPOBRICK R6 CLOTHING TEMPLATE", 30, 36);
    context.font = "bold 18px Arial"; context.fillText(`${type.toUpperCase()} · 1024 × 1024 · CLASSIC UNFOLDED LAYOUT`, 550, 34);
    area("torsoUp", "UP", "#149be2");
    area("torsoRight", "RIGHT", "#10a84a");
    area("torsoFront", "FRONT / T-SHIRT", "#ee1f2d");
    area("torsoLeft", "LEFT", "#f3b70b");
    area("torsoBack", "BACK", "#087bb8");
    area("torsoDown", "DOWN", "#f47b16");
    area("rightArm", "RIGHT ARM", "#d9aa12");
    area("leftArm", "LEFT ARM", "#d9aa12");
    area("leftLeg", "LEFT LEG", "#268b54");
    area("rightLeg", "RIGHT LEG", "#268b54");
    [["rightArm", "R"], ["leftArm", "L"], ["leftLeg", "L"], ["rightLeg", "R"]].forEach(([regionName, prefix]) => {
      const [x, y, width, height] = TEMPLATE_REGIONS[regionName];
      const labels = [`${prefix} U`, `${prefix} F`, `${prefix} L`, `${prefix} B`, `${prefix} R`, `${prefix} D`];
      context.strokeStyle = "rgba(255,255,255,.75)"; context.lineWidth = 2;
      labels.forEach((label, index) => {
        const cellWidth = width / 3; const cellHeight = height / 2;
        const cellX = x + (index % 3) * cellWidth; const cellY = y + Math.floor(index / 3) * cellHeight;
        context.strokeRect(cellX, cellY, cellWidth, cellHeight);
        context.fillStyle = "rgba(255,255,255,.9)"; context.font = "bold 13px Arial"; context.fillText(label, cellX + cellWidth / 2, cellY + cellHeight / 2);
      });
    });
    context.textAlign = "left"; context.textBaseline = "alphabetic"; context.fillStyle = "#263746"; context.font = "15px Arial";
    context.fillText("Edite apenas as áreas coloridas. Frente, costas, lados, braços e pernas seguem o corpo R6 clássico.", 30, 995);
    return canvas;
  }

  function downloadTemplate() {
    if (!root?.document) return;
    const type = root.document.getElementById("grapoBricksTemplateType")?.value || "Shirt";
    drawTemplate(type).toBlob((blob) => {
      if (!blob) return;
      const link = root.document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `grapobrick-${type.toLowerCase().replace(/[^a-z]+/g, "-")}-template.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }, "image/png");
  }

  function categoryFromCreationType(type) {
    return { "T-Shirt": "T-Shirts", Shirt: "Shirts", Pants: "Pants", Shorts: "Shorts" }[type] || "Shirts";
  }

  function clothingDefinitions(mode, values = {}) {
    const definitions = [];
    if (mode !== "bottom") definitions.push({ part: "top", name: String(values.topName || ""), type: ["Shirt", "T-Shirt"].includes(values.topType) ? values.topType : "Shirt" });
    if (mode !== "top") definitions.push({ part: "bottom", name: String(values.bottomName || ""), type: ["Pants", "Shorts"].includes(values.bottomType) ? values.bottomType : "Pants" });
    return definitions;
  }

  function readFileData(file) {
    return new Promise((resolve, reject) => {
      const reader = new root.FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Não foi possível abrir esta imagem."));
      reader.readAsDataURL(file);
    });
  }

  function loadImage(source) {
    return new Promise((resolve, reject) => {
      const image = new root.Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("A imagem está corrompida ou não pode ser lida."));
      image.src = source;
    });
  }

  async function validateImageFile(file, { maximumBytes, exactSize = null, normalizeSize = null, label }) {
    if (!file) throw new Error(`Selecione ${label}.`);
    if (!/^image\/(png|jpeg|webp)$/i.test(file.type || "")) throw new Error(`${label} deve ser PNG, JPG ou WebP.`);
    if (file.size > maximumBytes) throw new Error(`${label} excede o limite de ${Math.round(maximumBytes / 1024 / 1024)} MB.`);
    let source = await readFileData(file);
    const image = await loadImage(source);
    const dimensions = { width: image.naturalWidth, height: image.naturalHeight };
    if (exactSize && (dimensions.width !== exactSize || dimensions.height !== exactSize)) {
      throw new Error(`${label} deve ter exatamente ${exactSize} × ${exactSize} pixels.`);
    }
    let resized = false;
    if (normalizeSize && (dimensions.width !== normalizeSize || dimensions.height !== normalizeSize)) {
      const canvas = root.document.createElement("canvas");
      canvas.width = normalizeSize;
      canvas.height = normalizeSize;
      const context = canvas.getContext("2d");
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.clearRect(0, 0, normalizeSize, normalizeSize);
      context.drawImage(image, 0, 0, normalizeSize, normalizeSize);
      source = canvas.toDataURL("image/webp", .94);
      if (!/^data:image\/webp/i.test(source)) source = canvas.toDataURL("image/png");
      resized = true;
    }
    return { source, ...dimensions, outputWidth: normalizeSize || dimensions.width, outputHeight: normalizeSize || dimensions.height, resized };
  }

  async function createClothingThumbnail(source, kind) {
    const image = await loadImage(source);
    const canvas = root.document.createElement("canvas");
    canvas.width = 480;
    canvas.height = 360;
    const context = canvas.getContext("2d");
    const panel = (region, destination) => context.drawImage(image, ...region, ...destination);
    context.fillStyle = "#c4d9e8";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#83ae61";
    context.fillRect(0, 300, canvas.width, 60);
    context.strokeStyle = "#33434d";
    context.lineWidth = 4;
    if (kind === "T-Shirt") {
      panel(TEMPLATE_REGIONS.art, [65, 28, 350, 270]);
      context.strokeRect(65, 28, 350, 270);
    } else if (kind === "Shirt") {
      panel(TEMPLATE_REGIONS.leftArm, [20, 82, 100, 184]);
      panel(TEMPLATE_REGIONS.torsoFront, [130, 32, 220, 230]);
      panel(TEMPLATE_REGIONS.rightArm, [360, 82, 100, 184]);
      context.strokeRect(20, 82, 100, 184); context.strokeRect(130, 32, 220, 230); context.strokeRect(360, 82, 100, 184);
    } else {
      panel(TEMPLATE_REGIONS.leftLeg, [80, 22, 145, 285]);
      panel(TEMPLATE_REGIONS.rightLeg, [255, 22, 145, 285]);
      context.strokeRect(80, 22, 145, 285); context.strokeRect(255, 22, 145, 285);
    }
    return canvas.toDataURL("image/webp", .9);
  }

  function setReviewItemOnData(data, item) {
    const reviewData = JSON.parse(JSON.stringify(data));
    if (item.slot === "tShirt") reviewData.clothes.tShirt = item.id;
    if (item.slot === "shirt") reviewData.clothes.shirt = item.id;
    if (item.slot === "lower") reviewData.clothes.lower = item.id;
    return reviewData;
  }

  function resetClothingDraft() {
    pendingReviewItems = [];
    pendingReviewData = null;
    const form = root?.document?.getElementById("grapoBricksClothingForm");
    form?.reset?.();
    const review = root?.document?.getElementById("grapoBricksClothingReview");
    if (review) review.hidden = true;
    const confirm = root?.document?.getElementById("grapoBricksConfirmClothingBtn");
    if (confirm) confirm.disabled = true;
    const status = root?.document?.getElementById("grapoBricksClothingStatus");
    if (status) {
      status.className = "";
      status.textContent = "Preencha os dados para gerar o preview.";
    }
    syncClothingPartFields();
  }

  function syncClothingPartFields() {
    const mode = root?.document?.getElementById("grapoBricksClothingPublishMode")?.value || "top";
    const top = root?.document?.getElementById("grapoBricksClothingTopFields");
    const bottom = root?.document?.getElementById("grapoBricksClothingBottomFields");
    if (top) top.hidden = mode === "bottom";
    if (bottom) bottom.hidden = mode === "top";
  }

  function openClothingDialog() {
    const overlay = root?.document?.getElementById("grapoBricksClothingOverlay");
    if (!overlay) return;
    resetClothingDraft();
    const selectedTemplate = root.document.getElementById("grapoBricksTemplateType")?.value;
    const mode = root.document.getElementById("grapoBricksClothingPublishMode");
    const topCategory = root.document.getElementById("grapoBricksClothingTopCategory");
    const bottomCategory = root.document.getElementById("grapoBricksClothingBottomCategory");
    if (["Pants", "Shorts"].includes(selectedTemplate)) {
      if (mode) mode.value = "bottom";
      if (bottomCategory) bottomCategory.value = selectedTemplate;
    } else {
      if (mode) mode.value = "top";
      if (topCategory && selectedTemplate) topCategory.value = selectedTemplate;
    }
    syncClothingPartFields();
    overlay.hidden = false;
    root.document.body.classList.add("grapo-bricks-dialog-open");
    root.document.getElementById(mode?.value === "bottom" ? "grapoBricksClothingBottomName" : "grapoBricksClothingTopName")?.focus();
  }

  function closeClothingDialog() {
    const overlay = root?.document?.getElementById("grapoBricksClothingOverlay");
    if (overlay) overlay.hidden = true;
    root?.document?.body?.classList.remove("grapo-bricks-dialog-open");
    resetClothingDraft();
  }

  async function prepareClothingReview(event) {
    event?.preventDefault?.();
    const status = root.document.getElementById("grapoBricksClothingStatus");
    const submit = root.document.getElementById("grapoBricksValidateClothingBtn");
    const mode = root.document.getElementById("grapoBricksClothingPublishMode")?.value || "top";
    const topName = root.document.getElementById("grapoBricksClothingTopName")?.value.trim() || "";
    const bottomName = root.document.getElementById("grapoBricksClothingBottomName")?.value.trim() || "";
    const description = root.document.getElementById("grapoBricksClothingDescription")?.value.trim() || "";
    const topType = root.document.getElementById("grapoBricksClothingTopCategory")?.value || "Shirt";
    const bottomType = root.document.getElementById("grapoBricksClothingBottomCategory")?.value || "Pants";
    const textureFile = root.document.getElementById("grapoBricksClothingTexture")?.files?.[0];
    const thumbnailFile = root.document.getElementById("grapoBricksClothingThumbnail")?.files?.[0];
    if (mode !== "bottom" && !topName) {
      if (status) { status.className = "error"; status.textContent = "Informe o nome da parte de cima."; }
      return null;
    }
    if (mode !== "top" && !bottomName) {
      if (status) { status.className = "error"; status.textContent = "Informe o nome da parte de baixo."; }
      return null;
    }
    if (submit) submit.disabled = true;
    if (status) { status.className = "working"; status.textContent = "Validando textura e gerando preview 3D…"; }
    try {
      const texture = await validateImageFile(textureFile, { maximumBytes: 4 * 1024 * 1024, normalizeSize: 1024, label: "A textura" });
      const thumbnail = thumbnailFile
        ? await validateImageFile(thumbnailFile, { maximumBytes: 2 * 1024 * 1024, label: "A thumbnail" })
        : null;
      const definitions = clothingDefinitions(mode, { topName, topType, bottomName, bottomType });
      const groupId = `upload-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      pendingReviewItems = [];
      for (const [index, definition] of definitions.entries()) {
        const category = categoryFromCreationType(definition.type);
        const autoThumbnail = thumbnail?.source || await createClothingThumbnail(texture.source, definition.type);
        pendingReviewItems.push(normalizeItem({
          id: `${groupId}-${definition.part}`,
          sourceGroupId: groupId,
          name: definition.name,
          description,
          creator: currentOwnerName(),
          ownerId: currentOwnerId(),
          category,
          image: autoThumbnail,
          style: {
            color: category === "Pants" ? "#315caa" : category === "Shorts" ? "#31835a" : category === "Shirts" ? "#2474b5" : "#6d28d9",
            texture: texture.source
          },
          custom: true
        }, true));
      }
      pendingReviewData = pendingReviewItems.reduce(setReviewItemOnData, root.GrapoBricks.UserAvatarData.get());
      const review = root.document.getElementById("grapoBricksClothingReview");
      const confirm = root.document.getElementById("grapoBricksConfirmClothingBtn");
      const reviewName = root.document.getElementById("grapoBricksClothingReviewName");
      if (review) review.hidden = false;
      if (confirm) confirm.disabled = false;
      if (reviewName) reviewName.textContent = pendingReviewItems.map((item) => `${item.name} · ${item.category}`).join(" + ");
      if (status) {
        status.className = "success";
        const normalized = texture.resized ? `Imagem ${texture.width} × ${texture.height} redimensionada para 1024 × 1024. ` : "Imagem validada em 1024 × 1024. ";
        status.textContent = `${normalized}${pendingReviewItems.length} ${pendingReviewItems.length === 1 ? "item pronto" : "itens separados prontos"}. Revise antes de confirmar.`;
      }
      const controller = await root.GrapoBricks.mountAvatarPreview("grapoBricksClothingReviewCanvas");
      controller?.updateColors?.(pendingReviewData);
      controller?.resize?.();
      return pendingReviewItems.length === 1 ? pendingReviewItems[0] : [...pendingReviewItems];
    } catch (error) {
      pendingReviewItems = [];
      pendingReviewData = null;
      if (status) { status.className = "error"; status.textContent = error?.message || "Não foi possível validar esta roupa."; }
      const review = root.document.getElementById("grapoBricksClothingReview");
      if (review) review.hidden = true;
      const confirm = root.document.getElementById("grapoBricksConfirmClothingBtn");
      if (confirm) confirm.disabled = true;
      return null;
    } finally {
      if (submit) submit.disabled = false;
    }
  }

  function confirmClothingPublication() {
    const status = root?.document?.getElementById("grapoBricksClothingStatus");
    if (!pendingReviewItems.length || !pendingReviewData) return false;
    const items = [...pendingReviewItems];
    const nextItems = [...customItems, ...items].slice(-40);
    try {
      persistCustomItems(nextItems);
    } catch {
      if (status) { status.className = "error"; status.textContent = "Sem espaço local para salvar. Use uma textura menor."; }
      return false;
    }
    customItems = nextItems;
    activeCategory = items.length > 1 ? "all" : items[0].category;
    selectedItemId = items[0].id;
    root.GrapoBricks.UserAvatarData.update(pendingReviewData);
    closeClothingDialog();
    renderCatalog();
    showItem(items[0].id, false);
    return items.length === 1 ? items[0] : items;
  }

  function creatorElement(id) {
    return root?.document?.getElementById(id) || null;
  }

  function setCreatorStatus(message, className = "") {
    const status = creatorElement("grapoBricksCreatorStatus");
    if (!status) return;
    status.className = className;
    status.textContent = message;
  }

  function placementFromCreatorForm() {
    const placement = {
      attachment: creatorMode === "face" ? "Face" : (creatorElement("grapoBricksCreatorAttachment")?.value || "Head"),
      position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
      autoFit: creatorMode === "model" ? creatorElement("grapoBricksCreatorAutoFit")?.checked !== false : false,
      shadows: creatorMode === "model" ? creatorElement("grapoBricksCreatorShadows")?.checked !== false : false
    };
    root?.document?.querySelectorAll("[data-grapo-item-transform]").forEach((input) => {
      const [kind, indexText] = input.dataset.grapoItemTransform.split(":");
      placement[kind][Number(indexText)] = Number(input.value);
    });
    return normalizePlacement(placement, creatorMode === "face" ? "Face" : "Head");
  }

  function writeCreatorPlacement(placement) {
    const normalized = normalizePlacement(placement, creatorMode === "face" ? "Face" : "Head");
    if (creatorMode === "model") {
      const attachment = creatorElement("grapoBricksCreatorAttachment");
      if (attachment) attachment.value = normalized.attachment;
    }
    root?.document?.querySelectorAll("[data-grapo-item-transform]").forEach((input) => {
      const [kind, indexText] = input.dataset.grapoItemTransform.split(":");
      input.value = String(normalized[kind][Number(indexText)]);
    });
    const autoFit = creatorElement("grapoBricksCreatorAutoFit");
    const shadows = creatorElement("grapoBricksCreatorShadows");
    if (autoFit) autoFit.checked = normalized.autoFit;
    if (shadows) shadows.checked = normalized.shadows;
    updateCreatorLivePreview();
  }

  function creatorPreset(name) {
    const presets = {
      hat: { attachment: "Head", position: [0, .85, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      back: { attachment: "Back", position: [0, 0, -.15], rotation: [0, 180, 0], scale: [1, 1, 1] },
      rightHand: { attachment: "RightHand", position: [0, -.15, 0], rotation: [0, 0, -90], scale: [.7, .7, .7] },
      torso: { attachment: "Torso", position: [0, 0, .15], rotation: [0, 0, 0], scale: [1, 1, 1] }
    };
    writeCreatorPlacement({ ...(presets[name] || presets.hat), autoFit: true, shadows: true });
  }

  function resetCreatorTransform() {
    writeCreatorPlacement({
      attachment: creatorMode === "face" ? "Face" : "Head",
      position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], autoFit: true, shadows: true
    });
  }

  function updateCreatorLivePreview() {
    if (!pendingCreatorItem || !pendingCreatorData) return;
    pendingCreatorItem.style.placement = placementFromCreatorForm();
    if (pendingCreatorItem.category !== "Faces") {
      pendingCreatorItem.category = creatorElement("grapoBricksCreatorModelCategory")?.value === "Hats" ? "Hats" : "Accessories";
      pendingCreatorItem.slot = "accessory";
      pendingCreatorData.accessories = [...(pendingCreatorData.accessories || []).filter((id) => {
        const item = itemById(id);
        return id === pendingCreatorItem.id || item?.category !== pendingCreatorItem.category;
      }).filter((id) => id !== pendingCreatorItem.id), pendingCreatorItem.id];
    }
    creatorPreviewController?.updateColors?.(pendingCreatorData);
  }

  function switchCreatorMode(mode) {
    creatorMode = mode === "model" ? "model" : "face";
    pendingCreatorItem = null;
    pendingCreatorData = null;
    creatorHasCustomThumbnail = false;
    const faceFields = creatorElement("grapoBricksCreatorFaceFields");
    const modelFields = creatorElement("grapoBricksCreatorModelFields");
    if (faceFields) faceFields.hidden = creatorMode !== "face";
    if (modelFields) modelFields.hidden = creatorMode !== "model";
    root?.document?.querySelectorAll("[data-grapo-creator-mode]").forEach((button) => {
      const active = button.dataset.grapoCreatorMode === creatorMode;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", String(active));
    });
    const title = creatorElement("grapoBricksCreatorModeTitle");
    const hint = creatorElement("grapoBricksCreatorModeHint");
    if (title) title.textContent = creatorMode === "face" ? "Novo rosto" : "Novo item 3D";
    if (hint) hint.textContent = creatorMode === "face"
      ? "Importe um PNG transparente e ajuste-o diretamente no avatar."
      : "Carregue um GLB/GLTF, escolha onde encaixar e refine cada eixo.";
    const publish = creatorElement("grapoBricksItemCreatorPublishBtn");
    if (publish) publish.disabled = true;
    const reviewName = creatorElement("grapoBricksCreatorReviewName");
    if (reviewName) reviewName.textContent = "Aguardando item";
    setCreatorStatus("Escolha um arquivo para começar.");
    resetCreatorTransform();
    creatorPreviewController?.updateColors?.(root.GrapoBricks.UserAvatarData.get());
  }

  function resetCreatorDraft() {
    creatorElement("grapoBricksItemCreatorForm")?.reset?.();
    pendingCreatorItem = null;
    pendingCreatorData = null;
    creatorHasCustomThumbnail = false;
    creatorMode = "face";
    switchCreatorMode("face");
  }

  async function openItemCreator() {
    const overlay = creatorElement("grapoBricksItemCreatorOverlay");
    if (!overlay) return;
    resetCreatorDraft();
    overlay.hidden = false;
    root.document.body.classList.add("grapo-bricks-dialog-open");
    creatorPreviewController = await root.GrapoBricks.mountAvatarPreview("grapoBricksItemCreatorCanvas");
    creatorPreviewController?.updateColors?.(root.GrapoBricks.UserAvatarData.get());
    creatorPreviewController?.resize?.();
    creatorElement("grapoBricksCreatorName")?.focus();
  }

  function closeItemCreator() {
    const overlay = creatorElement("grapoBricksItemCreatorOverlay");
    if (overlay) overlay.hidden = true;
    root?.document?.body?.classList.remove("grapo-bricks-dialog-open");
    if (creatorPreviewController) creatorPreviewController.updateColors(root.GrapoBricks.UserAvatarData.get());
    resetCreatorDraft();
  }

  async function transparentSquarePng(file, size = 420) {
    if (!file) throw new Error("Selecione a imagem do rosto.");
    if (!/^image\/png$/i.test(file.type || "") && !/\.png$/i.test(file.name || "")) throw new Error("O rosto deve ser um arquivo PNG transparente.");
    if (file.size > 2 * 1024 * 1024) throw new Error("A imagem do rosto excede o limite de 2 MB.");
    const source = await readFileData(file);
    const image = await loadImage(source);
    const canvas = root.document.createElement("canvas");
    canvas.width = size; canvas.height = size;
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, size, size);
    const ratio = Math.min(size / Math.max(1, image.naturalWidth), size / Math.max(1, image.naturalHeight));
    const width = image.naturalWidth * ratio; const height = image.naturalHeight * ratio;
    context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
    return { source: canvas.toDataURL("image/png"), width: image.naturalWidth, height: image.naturalHeight };
  }

  async function validateModelFile(file) {
    if (!file) throw new Error("Selecione um modelo GLB ou GLTF.");
    const extension = String(file.name || "").split(".").pop().toLowerCase();
    if (!["glb", "gltf"].includes(extension)) throw new Error("Use um arquivo .glb ou .gltf.");
    if (extension === "glb") {
      const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
      if (header.length < 12 || header[0] !== 0x67 || header[1] !== 0x6c || header[2] !== 0x54 || header[3] !== 0x46 || header[4] !== 2) {
        throw new Error("Este GLB é inválido ou não usa o formato glTF 2.0.");
      }
    } else {
      let model;
      try { model = JSON.parse(await file.text()); } catch { throw new Error("Este GLTF não contém JSON válido."); }
      if (String(model?.asset?.version || "").split(".")[0] !== "2") throw new Error("O modelo precisa usar glTF 2.0.");
      const external = [...(model.buffers || []), ...(model.images || [])].some((entry) => entry?.uri && !/^data:/i.test(entry.uri));
      if (external) throw new Error("Este GLTF usa arquivos externos. Exporte como GLB ou incorpore texturas e buffers.");
    }
    let source = await readFileData(file);
    if (!validModelSource(source)) {
      const base64 = source.includes(",") ? source.slice(source.indexOf(",") + 1) : "";
      source = `data:${extension === "glb" ? "model/gltf-binary" : "model/gltf+json"};base64,${base64}`;
    }
    return { source, format: extension, bytes: file.size };
  }

  async function prepareCreatorPreview(event) {
    event?.preventDefault?.();
    const submit = creatorElement("grapoBricksCreatorPreviewBtn");
    const name = creatorElement("grapoBricksCreatorName")?.value.trim() || "";
    const description = creatorElement("grapoBricksCreatorDescription")?.value.trim() || "";
    if (!name) { setCreatorStatus("Informe um nome para o item.", "error"); return null; }
    if (submit) submit.disabled = true;
    setCreatorStatus("Validando e preparando o preview 3D…", "working");
    try {
      const placement = placementFromCreatorForm();
      const id = `${creatorMode}-custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      if (creatorMode === "face") {
        const face = await transparentSquarePng(creatorElement("grapoBricksCreatorFaceFile")?.files?.[0]);
        pendingCreatorItem = normalizeItem({
          id, name, description, creator: currentOwnerName(), ownerId: currentOwnerId(), category: "Faces",
          image: face.source, style: { color: "#171717", texture: face.source, placement }, custom: true
        }, true);
        setCreatorStatus(`PNG ${face.width} × ${face.height} centralizado em 420 × 420. Ajuste e publique quando estiver pronto.`, "success");
      } else {
        const model = await validateModelFile(creatorElement("grapoBricksCreatorModelFile")?.files?.[0]);
        const thumbnailFile = creatorElement("grapoBricksCreatorThumbnail")?.files?.[0];
        const thumbnail = thumbnailFile ? await validateImageFile(thumbnailFile, { maximumBytes: 2 * 1024 * 1024, label: "A thumbnail" }) : null;
        const category = creatorElement("grapoBricksCreatorModelCategory")?.value === "Hats" ? "Hats" : "Accessories";
        creatorHasCustomThumbnail = Boolean(thumbnail);
        pendingCreatorItem = normalizeItem({
          id, name, description, creator: currentOwnerName(), ownerId: currentOwnerId(), category,
          image: thumbnail?.source || itemPreview(name, "#4f82ae", "#8fc36f", "3D"),
          style: { color: "#ffffff", modelSrc: model.source, modelFormat: model.format, placement }, custom: true
        }, true);
        setCreatorStatus(`${model.format.toUpperCase()} validado (${Math.max(1, Math.round(model.bytes / 1024))} KB). Ajuste o encaixe e publique.`, "success");
      }
      pendingCreatorData = root.GrapoBricks.UserAvatarData.get();
      if (pendingCreatorItem.category === "Faces") pendingCreatorData.face = pendingCreatorItem.id;
      else {
        const sameCategory = new Set(catalogItems().filter((item) => item.category === pendingCreatorItem.category).map((item) => item.id));
        pendingCreatorData.accessories = [...(pendingCreatorData.accessories || []).filter((id) => !sameCategory.has(id)), pendingCreatorItem.id];
      }
      const reviewName = creatorElement("grapoBricksCreatorReviewName");
      if (reviewName) reviewName.textContent = `${pendingCreatorItem.name} · ${pendingCreatorItem.category}`;
      const publish = creatorElement("grapoBricksItemCreatorPublishBtn");
      if (publish) publish.disabled = false;
      creatorPreviewController?.updateColors?.(pendingCreatorData);
      return pendingCreatorItem;
    } catch (error) {
      pendingCreatorItem = null;
      pendingCreatorData = null;
      const publish = creatorElement("grapoBricksItemCreatorPublishBtn");
      if (publish) publish.disabled = true;
      setCreatorStatus(error?.message || "Não foi possível preparar este item.", "error");
      creatorPreviewController?.updateColors?.(root.GrapoBricks.UserAvatarData.get());
      return null;
    } finally {
      if (submit) submit.disabled = false;
    }
  }

  async function publishCreatorItem() {
    if (!pendingCreatorItem || !pendingCreatorData) return false;
    pendingCreatorItem.style.placement = placementFromCreatorForm();
    if (pendingCreatorItem.style.modelSrc && !creatorHasCustomThumbnail) {
      try {
        const screenshot = creatorElement("grapoBricksItemCreatorCanvas")?.toDataURL?.("image/webp", .82);
        if (validTextureSource(screenshot)) pendingCreatorItem.image = screenshot;
      } catch { /* thumbnail genérica continua válida */ }
    }
    const item = normalizeItem(pendingCreatorItem, true);
    const publish = creatorElement("grapoBricksItemCreatorPublishBtn");
    if (publish) publish.disabled = true;
    let storedModelKey = null;
    if (item.style.modelSrc && root?.indexedDB) {
      storedModelKey = `catalog-model:${item.id}`;
      setCreatorStatus("Salvando o modelo 3D no armazenamento do navegador…", "working");
      try {
        await writeStoredModel(storedModelKey, item.style.modelSrc);
        item.style.modelStorageKey = storedModelKey;
      } catch (error) {
        if (publish) publish.disabled = false;
        setCreatorStatus(error?.message || "O navegador não conseguiu armazenar este modelo.", "error");
        return false;
      }
    }
    const nextItems = [...customItems, item].slice(-40);
    try { persistCustomItems(nextItems); }
    catch {
      if (storedModelKey) void deleteStoredModel(storedModelKey).catch(() => {});
      if (publish) publish.disabled = false;
      setCreatorStatus("O navegador não liberou espaço para salvar os dados deste item.", "error");
      return false;
    }
    customItems = nextItems;
    activeCategory = item.category;
    selectedItemId = item.id;
    closeItemCreator();
    equipItem(item.id);
    renderCatalog();
    showItem(item.id, false);
    return item;
  }

  function renderAvatarWardrobe(data = root?.GrapoBricks?.UserAvatarData?.get?.() || {}) {
    const target = root?.document?.getElementById("grapoBricksAvatarEquipped");
    if (!target) return;
    const ids = [data.clothes?.shirt, data.clothes?.tShirt, data.clothes?.lower, data.face, data.character, ...(data.accessories || [])].filter(Boolean);
    const items = ids.map(itemById).filter(Boolean);
    target.innerHTML = "";
    if (!items.length) {
      const empty = root.document.createElement("span");
      empty.className = "grapo-bricks-wardrobe-empty";
      empty.textContent = "Nenhum item equipado.";
      target.appendChild(empty);
      return;
    }
    items.forEach((item) => {
      const row = root.document.createElement("div");
      const copy = root.document.createElement("span");
      const name = root.document.createElement("strong"); name.textContent = item.name;
      const type = root.document.createElement("small"); type.textContent = item.category;
      copy.append(name, type);
      const remove = root.document.createElement("button"); remove.type = "button"; remove.textContent = "UNEQUIP";
      remove.addEventListener("click", () => unequipItem(item.id));
      row.append(copy, remove);
      target.appendChild(row);
    });
  }

  function mountPreview() {
    renderCatalog();
    return root?.GrapoBricks?.mountAvatarPreview?.("grapoBricksCatalogAvatarCanvas") || Promise.resolve(null);
  }

  function init() {
    if (!root?.document) return;
    root.document.querySelectorAll("[data-grapo-catalog-category]").forEach((button) => {
      button.addEventListener("click", () => { activeCategory = button.dataset.grapoCatalogCategory; selectedItemId = ""; const detail = root.document.getElementById("grapoBricksCatalogDetail"); if (detail) detail.hidden = true; renderCatalog(); });
    });
    root.document.getElementById("grapoBricksDownloadTemplateBtn")?.addEventListener("click", downloadTemplate);
    root.document.getElementById("grapoBricksPostClothingBtn")?.addEventListener("click", openClothingDialog);
    root.document.getElementById("grapoBricksOpenItemCreatorBtn")?.addEventListener("click", openItemCreator);
    root.document.querySelectorAll("[data-grapo-creator-mode]").forEach((button) => button.addEventListener("click", () => switchCreatorMode(button.dataset.grapoCreatorMode)));
    root.document.querySelectorAll("[data-grapo-item-preset]").forEach((button) => button.addEventListener("click", () => creatorPreset(button.dataset.grapoItemPreset)));
    root.document.querySelectorAll("[data-grapo-item-transform]").forEach((input) => input.addEventListener("input", updateCreatorLivePreview));
    ["grapoBricksCreatorAttachment", "grapoBricksCreatorModelCategory", "grapoBricksCreatorAutoFit", "grapoBricksCreatorShadows"].forEach((id) => {
      root.document.getElementById(id)?.addEventListener("change", updateCreatorLivePreview);
    });
    root.document.getElementById("grapoBricksCreatorUniformScaleBtn")?.addEventListener("click", () => {
      const first = root.document.querySelector('[data-grapo-item-transform="scale:0"]');
      root.document.querySelectorAll('[data-grapo-item-transform^="scale:"]').forEach((input) => { input.value = first?.value || "1"; });
      updateCreatorLivePreview();
    });
    root.document.getElementById("grapoBricksCreatorResetTransformBtn")?.addEventListener("click", resetCreatorTransform);
    root.document.getElementById("grapoBricksItemCreatorForm")?.addEventListener("submit", prepareCreatorPreview);
    root.document.getElementById("grapoBricksItemCreatorPublishBtn")?.addEventListener("click", publishCreatorItem);
    ["grapoBricksItemCreatorCloseBtn", "grapoBricksItemCreatorCancelBtn"].forEach((id) => root.document.getElementById(id)?.addEventListener("click", closeItemCreator));
    root.document.getElementById("grapoBricksItemCreatorOverlay")?.addEventListener("click", (event) => {
      if (event.target.id === "grapoBricksItemCreatorOverlay") closeItemCreator();
    });
    root.document.getElementById("grapoBricksClothingPublishMode")?.addEventListener("change", syncClothingPartFields);
    root.document.getElementById("grapoBricksClothingForm")?.addEventListener("submit", prepareClothingReview);
    root.document.getElementById("grapoBricksConfirmClothingBtn")?.addEventListener("click", confirmClothingPublication);
    ["grapoBricksClothingCloseBtn", "grapoBricksCancelClothingBtn"].forEach((id) => root.document.getElementById(id)?.addEventListener("click", closeClothingDialog));
    root.document.getElementById("grapoBricksClothingOverlay")?.addEventListener("click", (event) => {
      if (event.target.id === "grapoBricksClothingOverlay") closeClothingDialog();
    });
    root.document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !root.document.getElementById("grapoBricksClothingOverlay")?.hidden) closeClothingDialog();
      if (event.key === "Escape" && !root.document.getElementById("grapoBricksItemCreatorOverlay")?.hidden) closeItemCreator();
    });
    root.document.addEventListener("grapocatalogmodelerror", (event) => {
      if (event.detail?.id === pendingCreatorItem?.id) setCreatorStatus("O arquivo foi lido, mas o modelo não pôde ser exibido. Verifique texturas e buffers incorporados.", "error");
    });
    root.document.getElementById("grapoBricksCatalogOpenAvatarBtn")?.addEventListener("click", () => root.document.getElementById("grapoBricksAvatarTabBtn")?.click());
    root.document.getElementById("grapoBricksAvatarOpenCatalogBtn")?.addEventListener("click", () => root.document.getElementById("grapoBricksCatalogTabBtn")?.click());
    root.GrapoBricks?.UserAvatarData?.subscribe?.((data) => { renderCatalog(); renderAvatarWardrobe(data); });
    renderCatalog();
    renderAvatarWardrobe();
  }

  if (root?.document) {
    if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", init, { once: true });
    else init();
  }

  return {
    CUSTOM_STORAGE_KEY, CATEGORIES, TEMPLATE_REGIONS, catalogItems, itemById, equipItem, unequipItem, appearancePalette,
    applyPreviewAppearance, downloadTemplate, mountPreview, renderCatalog, renderAvatarWardrobe,
    categoryFromCreationType, clothingDefinitions, customItemsPayload, registerCustomFace, registerCustomClothing, registerCustomModel,
    canDeleteCatalogItem, deleteCatalogItem, validateImageFile, validateModelFile, normalizePlacement, drawTemplate,
    prepareClothingReview, confirmClothingPublication, prepareCreatorPreview, publishCreatorItem, init
  };
});
