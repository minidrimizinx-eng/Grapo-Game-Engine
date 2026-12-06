(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.GrapoAssetPacks = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  const PACK_TYPE = "grapo-asset-pack";
  const PACK_VERSION = 2;
  const RUNTIME_KEYS = new Set(["image", "audioBuffer", "blob", "_decodePromise", "_rt", "pluginJoystickMovement"]);

  function cloneSerializable(value) {
    if (value === undefined) return undefined;
    return JSON.parse(JSON.stringify(value, (key, item) => RUNTIME_KEYS.has(key) ? undefined : item));
  }

  function normalizeIds(ids) {
    return new Set(Array.from(ids || [], (id) => String(id)));
  }

  function familyIdsForSprites(sprites) {
    const ids = new Set();
    sprites.forEach((sprite) => {
      if (sprite.familyId) ids.add(String(sprite.familyId));
      (sprite.workspaces || []).forEach((workspace) => {
        if (workspace.familyId) ids.add(String(workspace.familyId));
      });
    });
    return ids;
  }

  function folderIdsForSprites(sprites, folders = []) {
    const byId = new Map((folders || []).map((folder) => [String(folder?.id || ""), folder]));
    const ids = new Set();
    sprites.forEach((sprite) => {
      let folderId = String(sprite?.folderId || "home");
      const seen = new Set();
      while (folderId && folderId !== "home" && !seen.has(folderId)) {
        seen.add(folderId);
        ids.add(folderId);
        folderId = String(byId.get(folderId)?.parentId || "home");
      }
    });
    return ids;
  }

  function projectSettings(project) {
    return Object.fromEntries(Object.entries(project || {})
      .filter(([key]) => /^(plugin|inventory|equipment3D)/.test(key))
      .map(([key, value]) => [key, cloneSerializable(value)]));
  }

  function sanitizeSprite(sprite) {
    const copy = cloneSerializable(sprite || {});
    copy.id = String(copy.id || "asset-sprite");
    copy.name = String(copy.name || "Asset sem nome").slice(0, 80);
    copy.isClone = false;
    copy.cloneSource = null;
    return copy;
  }

  function stripSpriteScripts(sprite) {
    const copy = sanitizeSprite(sprite);
    copy.scripts = [];
    copy.workspaces = [];
    copy.activeWorkspaceId = "";
    return copy;
  }

  function buildPack(project, selectedIds, metadata = {}) {
    const ids = normalizeIds(selectedIds);
    const scriptsIncluded = metadata.includeScripts !== false;
    const sprites = (project?.sprites || [])
      .filter((sprite) => !sprite?.isClone && ids.has(String(sprite?.id)))
      .map((sprite) => scriptsIncluded ? sanitizeSprite(sprite) : stripSpriteScripts(sprite));
    const familyIds = familyIdsForSprites(sprites);
    const folderIds = folderIdsForSprites(sprites, project?.spriteFolders || []);
    return {
      type: PACK_TYPE,
      version: PACK_VERSION,
      name: String(metadata.name || project?.name || "Pack de Assets").slice(0, 60),
      sourceProject: String(project?.name || "Projeto").slice(0, 80),
      createdAt: Number(metadata.createdAt) || Date.now(),
      scriptsIncluded,
      assets: sprites,
      dependencies: {
        variables: cloneSerializable(project?.variables || {}),
        variableVisibility: cloneSerializable(project?.variableVisibility || {}),
        variableStyles: cloneSerializable(project?.variableStyles || {}),
        lists: cloneSerializable(project?.lists || {}),
        listVisibility: cloneSerializable(project?.listVisibility || {}),
        broadcasts: cloneSerializable(project?.broadcasts || []),
        families: cloneSerializable((project?.families || []).filter((family) => familyIds.has(String(family.id)))),
        spriteFolders: cloneSerializable((project?.spriteFolders || []).filter((folder) => folderIds.has(String(folder.id)))),
        plugins: cloneSerializable(project?.plugins || []),
        customPlugins: scriptsIncluded
          ? cloneSerializable((project?.customPlugins || []).filter((plugin) => (project?.plugins || []).includes(plugin.id)))
          : [],
        scriptLibrary: scriptsIncluded ? cloneSerializable(project?.scriptLibrary || []) : [],
        projectSettings: projectSettings(project)
      }
    };
  }

  function normalizePack(value) {
    const source = value?.packData || value?.asset?.packData || value;
    if (!source || source.type !== PACK_TYPE || !Array.isArray(source.assets)) return null;
    const scriptsIncluded = source.scriptsIncluded !== false;
    return {
      type: PACK_TYPE,
      version: Math.max(1, Number(source.version) || 1),
      name: String(source.name || "Pack de Assets").slice(0, 60),
      sourceProject: String(source.sourceProject || "Projeto").slice(0, 80),
      createdAt: Number(source.createdAt) || Date.now(),
      scriptsIncluded,
      assets: source.assets.filter(Boolean).map((sprite) => scriptsIncluded ? sanitizeSprite(sprite) : stripSpriteScripts(sprite)),
      dependencies: {
        variables: cloneSerializable(source.dependencies?.variables || {}),
        variableVisibility: cloneSerializable(source.dependencies?.variableVisibility || {}),
        variableStyles: cloneSerializable(source.dependencies?.variableStyles || {}),
        lists: cloneSerializable(source.dependencies?.lists || {}),
        listVisibility: cloneSerializable(source.dependencies?.listVisibility || {}),
        broadcasts: cloneSerializable(source.dependencies?.broadcasts || []),
        families: cloneSerializable(source.dependencies?.families || []),
        spriteFolders: cloneSerializable(source.dependencies?.spriteFolders || []),
        plugins: cloneSerializable(source.dependencies?.plugins || []),
        customPlugins: scriptsIncluded ? cloneSerializable(source.dependencies?.customPlugins || []) : [],
        scriptLibrary: scriptsIncluded ? cloneSerializable(source.dependencies?.scriptLibrary || []) : [],
        projectSettings: cloneSerializable(source.dependencies?.projectSettings || {})
      }
    };
  }

  function countBlock(block) {
    if (!block || typeof block !== "object") return 0;
    let count = 1;
    Object.values(block.inputs || {}).forEach((cell) => { count += countBlock(cell?.block); });
    Object.values(block.children || {}).forEach((blocks) => { count += (blocks || []).reduce((sum, child) => sum + countBlock(child), 0); });
    return count;
  }

  function summarizeSprite(sprite) {
    const workspaces = Array.isArray(sprite?.workspaces) ? sprite.workspaces : [];
    const groups = workspaces.flatMap((workspace) => workspace.groups || []);
    const legacy = Array.isArray(sprite?.scripts) ? sprite.scripts : [];
    const blocks = groups.reduce((sum, group) => sum + (group.blocks || []).reduce((total, block) => total + countBlock(block), 0), 0)
      + legacy.reduce((sum, block) => sum + countBlock(block), 0);
    return {
      dimension: sprite?.threeD?.type ? "3D" : "2D",
      scripts: groups.length + (legacy.length ? 1 : 0),
      blocks,
      components: (sprite?.components || []).length,
      behaviors: (sprite?.behaviors || []).length,
      scriptNames: groups.map((group, index) => String(group.title || group.name || `Script ${index + 1}`))
    };
  }

  function previewForSprite(sprite, fallback) {
    const costume = (sprite?.costumes || [])[Number(sprite?.costumeIndex) || 0] || (sprite?.costumes || [])[0];
    if (!sprite?.threeD?.type && costume?.src) return String(costume.src);
    if (costume?.src && !String(costume.src).startsWith("data:model")) return String(costume.src);
    return fallback || "assets/default-sprite.svg";
  }

  function remapExact(value, replacements) {
    const map = replacements instanceof Map ? replacements : new Map(Object.entries(replacements || {}));
    const visit = (item) => {
      if (typeof item === "string") return map.has(item) ? map.get(item) : item;
      if (Array.isArray(item)) return item.map(visit);
      if (!item || typeof item !== "object") return item;
      return Object.fromEntries(Object.entries(item).map(([key, child]) => [key, visit(child)]));
    };
    return visit(value);
  }

  return { PACK_TYPE, PACK_VERSION, buildPack, normalizePack, sanitizeSprite, summarizeSprite, previewForSprite, remapExact };
});
