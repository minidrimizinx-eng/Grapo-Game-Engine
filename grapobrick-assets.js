(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.GrapoBrickAssets = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  const COLORS = Object.freeze({
    red: "#d9362b", blue: "#2878c8", green: "#389447", lime: "#68ad45",
    yellow: "#f3cf35", orange: "#e9782d", white: "#f4f1df", black: "#24282d",
    gray: "#767d83", darkGray: "#40464d", brown: "#86522f", tan: "#d4b77a",
    glass: "#86c9e8", road: "#454a50"
  });
  const PREVIEW_ROOT = "assets/grapobrick/build-previews";

  const box = (name, position, scale, color, rotation) => ({ shape: "box", name, position, scale, color, rotation });
  const cylinder = (name, position, scale, color, rotation) => ({ shape: "cylinder", name, position, scale, color, rotation });
  const wedge = (name, position, scale, color, rotation) => ({ shape: "wedge", name, position, scale, color, rotation });

  function studs(width, depth, y, color, spacing = 1) {
    const result = [];
    const columns = Math.max(1, Math.round(width / spacing));
    const rows = Math.max(1, Math.round(depth / spacing));
    for (let x = 0; x < columns; x += 1) {
      for (let z = 0; z < rows; z += 1) {
        result.push(cylinder(`Stud ${x + 1}-${z + 1}`, [
          (x - (columns - 1) / 2) * spacing,
          y,
          (z - (rows - 1) / 2) * spacing
        ], [.34, .12, .34], color));
      }
    }
    return result;
  }

  const DEFINITIONS = [
    {
      id: "brick-2x2", name: "Bloco Brick 2x2", category: "Formas básicas", color: COLORS.red,
      description: "Bloco clássico modular com quatro pinos.",
      parts: [box("Bloco", [0, .45, 0], [2, .9, 2], COLORS.red), ...studs(2, 2, .96, COLORS.red)]
    },
    {
      id: "brick-2x4", name: "Bloco Brick 2x4", category: "Formas básicas", color: COLORS.blue,
      description: "Bloco longo modular com oito pinos.",
      parts: [box("Bloco", [0, .45, 0], [2, .9, 4], COLORS.blue), ...studs(2, 4, .96, COLORS.blue)]
    },
    {
      id: "brick-baseplate", name: "Base Brick 8x8", category: "Formas básicas", color: COLORS.green,
      description: "Base de construção detalhada com grade de pinos.",
      parts: [box("Base", [0, .12, 0], [8, .24, 8], COLORS.green), ...studs(8, 8, .3, COLORS.green)]
    },
    {
      id: "brick-cylinder", name: "Cilindro Brick", category: "Formas básicas", color: COLORS.yellow,
      description: "Peça cilíndrica empilhável.",
      parts: [cylinder("Cilindro", [0, .6, 0], [1.8, 1.2, 1.8], COLORS.yellow), cylinder("Pino", [0, 1.27, 0], [.72, .16, .72], COLORS.yellow)]
    },
    {
      id: "brick-wedge", name: "Rampa Brick", category: "Formas básicas", color: COLORS.orange,
      description: "Peça inclinada para telhados e rampas.",
      parts: [wedge("Rampa", [0, .6, 0], [3, 1.2, 4], COLORS.orange), ...studs(3, 1, 1.27, COLORS.orange)]
    },
    {
      id: "classic-tree", name: "Árvore Brick Clássica", category: "Árvores", color: COLORS.green,
      description: "Árvore blocada com tronco, copa e pequenos detalhes.",
      parts: [
        box("Tronco", [0, 1.4, 0], [1, 2.8, 1], COLORS.brown),
        box("Copa inferior", [0, 3.2, 0], [4, 1.6, 3.5], COLORS.green),
        box("Copa superior", [0, 4.35, 0], [2.8, 1.2, 2.6], COLORS.lime),
        ...studs(3, 2, 5.02, COLORS.lime)
      ]
    },
    {
      id: "pine-tree", name: "Pinheiro Brick", category: "Árvores", color: COLORS.green,
      description: "Pinheiro em camadas para cenários clássicos.",
      parts: [
        box("Tronco", [0, 1.5, 0], [.8, 3, .8], COLORS.brown),
        wedge("Galhos baixos A", [0, 2.2, 0], [4.4, 1.5, 3.8], COLORS.green),
        wedge("Galhos baixos B", [0, 2.2, 0], [4.4, 1.5, 3.8], COLORS.green, [0, Math.PI, 0]),
        wedge("Galhos altos A", [0, 3.45, 0], [3.1, 1.45, 2.8], COLORS.lime),
        wedge("Galhos altos B", [0, 3.45, 0], [3.1, 1.45, 2.8], COLORS.lime, [0, Math.PI, 0])
      ]
    },
    {
      id: "starter-house", name: "Casa Brick Inicial", category: "Casas", color: COLORS.red,
      description: "Casa pronta com porta, janelas, chaminé e telhado Brick.",
      parts: [
        box("Piso", [0, .15, 0], [8, .3, 7], COLORS.green),
        box("Parede frontal", [0, 2.15, 2.6], [7, 4, .4], COLORS.tan),
        box("Parede traseira", [0, 2.15, -2.6], [7, 4, .4], COLORS.tan),
        box("Parede esquerda", [-3.3, 2.15, 0], [.4, 4, 5.6], COLORS.tan),
        box("Parede direita", [3.3, 2.15, 0], [.4, 4, 5.6], COLORS.tan),
        box("Porta", [0, 1.45, 2.84], [1.5, 2.7, .12], COLORS.brown),
        box("Janela esquerda", [-2.15, 2.35, 2.84], [1.25, 1.4, .12], COLORS.glass),
        box("Janela direita", [2.15, 2.35, 2.84], [1.25, 1.4, .12], COLORS.glass),
        wedge("Telhado A", [0, 4.65, 0], [7.8, 2.2, 6.5], COLORS.red),
        wedge("Telhado B", [0, 4.65, 0], [7.8, 2.2, 6.5], COLORS.red, [0, Math.PI, 0]),
        box("Chaminé", [2, 5.75, -.5], [.75, 2.2, .75], COLORS.darkGray)
      ]
    },
    {
      id: "brick-shop", name: "Loja Brick", category: "Casas", color: COLORS.blue,
      description: "Construção urbana com toldo, vitrines e placa.",
      parts: [
        box("Prédio", [0, 2.6, 0], [8, 5.2, 6], COLORS.white),
        box("Cobertura", [0, 5.35, 0], [8.5, .35, 6.5], COLORS.blue),
        box("Vitrine esquerda", [-2.15, 2, 3.06], [2.6, 2.7, .12], COLORS.glass),
        box("Vitrine direita", [2.15, 2, 3.06], [2.6, 2.7, .12], COLORS.glass),
        box("Porta", [0, 1.55, 3.13], [1.1, 3.1, .15], COLORS.brown),
        box("Toldo", [0, 3.85, 3.45], [7.4, .35, 1.2], COLORS.red, [.18, 0, 0]),
        box("Placa", [0, 4.65, 3.2], [4.6, .8, .2], COLORS.yellow)
      ]
    },
    {
      id: "road-straight", name: "Rua Brick Reta", category: "Ruas", color: COLORS.road,
      description: "Trecho modular de rua com calçadas e faixas.",
      parts: [
        box("Asfalto", [0, .1, 0], [8, .2, 12], COLORS.road),
        box("Calçada esquerda", [-4.6, .24, 0], [1.2, .48, 12], COLORS.gray),
        box("Calçada direita", [4.6, .24, 0], [1.2, .48, 12], COLORS.gray),
        ...[-4, 0, 4].map((z, i) => box(`Faixa ${i + 1}`, [0, .22, z], [.28, .05, 2.2], COLORS.yellow))
      ]
    },
    {
      id: "road-corner", name: "Rua Brick Curva", category: "Ruas", color: COLORS.road,
      description: "Curva modular com marcação e calçada.",
      parts: [
        box("Asfalto A", [0, .1, -2], [9, .2, 5], COLORS.road),
        box("Asfalto B", [2, .1, 2], [5, .2, 5], COLORS.road),
        box("Calçada externa A", [-5, .24, -2], [1, .48, 5], COLORS.gray),
        box("Calçada externa B", [2, .24, 5], [5, .48, 1], COLORS.gray),
        box("Faixa A", [0, .22, -2], [.28, .05, 3.6], COLORS.yellow),
        box("Faixa B", [2, .22, 0], [3.6, .05, .28], COLORS.yellow)
      ]
    },
    {
      id: "road-intersection", name: "Cruzamento Brick", category: "Ruas", color: COLORS.road,
      description: "Cruzamento modular de quatro vias.",
      parts: [
        box("Asfalto vertical", [0, .1, 0], [8, .2, 14], COLORS.road),
        box("Asfalto horizontal", [0, .11, 0], [14, .2, 8], COLORS.road),
        ...[-5, 5].flatMap((n, i) => [
          box(`Faixa V ${i}`, [0, .23, n], [.26, .05, 2.2], COLORS.yellow),
          box(`Faixa H ${i}`, [n, .23, 0], [2.2, .05, .26], COLORS.yellow)
        ])
      ]
    },
    {
      id: "classic-car", name: "Carro Brick Clássico", category: "Carros", color: COLORS.red, car: true,
      description: "Carro dirigível com rodas, bancos, faróis e comportamento 3D.",
      parts: [
        box("Chassi", [0, .8, 0], [3.8, .7, 6.2], COLORS.red),
        box("Cabine", [0, 1.55, .15], [3.3, 1.1, 3.1], COLORS.red),
        box("Para-brisa", [0, 1.65, 1.74], [2.75, .72, .08], COLORS.glass, [-.18, 0, 0]),
        box("Vidro traseiro", [0, 1.65, -1.46], [2.75, .72, .08], COLORS.glass, [.18, 0, 0]),
        box("Banco", [0, 1.35, -.3], [2.7, .35, 1.1], COLORS.black),
        ...[-1.95, 1.95].flatMap((x) => [-1.9, 1.9].map((z) => cylinder("Roda", [x, .62, z], [.7, .42, .7], COLORS.black, [0, 0, Math.PI / 2]))),
        ...[-1.15, 1.15].map((x) => cylinder("Farol", [x, .82, 3.14], [.32, .12, .32], COLORS.yellow, [Math.PI / 2, 0, 0]))
      ]
    },
    {
      id: "brick-pickup", name: "Pickup Brick", category: "Carros", color: COLORS.blue, car: true,
      description: "Pickup dirigível com caçamba, para-choques e rodas detalhadas.",
      parts: [
        box("Chassi", [0, .85, 0], [4.2, .75, 7.2], COLORS.blue),
        box("Cabine", [0, 1.7, 1.35], [3.6, 1.35, 2.8], COLORS.blue),
        box("Para-brisa", [0, 1.82, 2.78], [3, .82, .09], COLORS.glass, [-.16, 0, 0]),
        box("Caçamba", [0, 1.4, -2], [3.7, .85, 2.5], COLORS.blue),
        box("Interior da caçamba", [0, 1.86, -2], [3.1, .12, 1.9], COLORS.darkGray),
        box("Para-choque", [0, .65, -3.72], [4.4, .35, .28], COLORS.gray),
        ...[-2.15, 2.15].flatMap((x) => [-2.25, 2.25].map((z) => cylinder("Roda", [x, .65, z], [.82, .46, .82], COLORS.black, [0, 0, Math.PI / 2]))),
        ...[-1.25, 1.25].map((x) => cylinder("Farol", [x, .9, 3.65], [.34, .13, .34], COLORS.yellow, [Math.PI / 2, 0, 0]))
      ]
    }
  ];

  function rgba(hex) {
    const clean = String(hex || "#ffffff").replace("#", "");
    return [parseInt(clean.slice(0, 2), 16) / 255, parseInt(clean.slice(2, 4), 16) / 255, parseInt(clean.slice(4, 6), 16) / 255, 1];
  }

  function bytesToBase64(bytes) {
    if (typeof Buffer !== "undefined") return Buffer.from(bytes).toString("base64");
    let binary = "";
    bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
    return btoa(binary);
  }

  function textToBase64(text) {
    if (typeof Buffer !== "undefined") return Buffer.from(text, "utf8").toString("base64");
    return btoa(unescape(encodeURIComponent(text)));
  }

  function geometryData(shape) {
    if (shape === "cylinder") {
      const segments = 16;
      const positions = [], normals = [], indices = [];
      for (let i = 0; i < segments; i += 1) {
        const angle = i / segments * Math.PI * 2;
        const x = Math.cos(angle) * .5, z = Math.sin(angle) * .5;
        positions.push(x, -.5, z, x, .5, z); normals.push(x * 2, 0, z * 2, x * 2, 0, z * 2);
      }
      for (let i = 0; i < segments; i += 1) {
        const next = (i + 1) % segments;
        indices.push(i * 2, next * 2, i * 2 + 1, next * 2, next * 2 + 1, i * 2 + 1);
      }
      const bottomCenter = positions.length / 3;
      positions.push(0, -.5, 0); normals.push(0, -1, 0);
      const topCenter = positions.length / 3;
      positions.push(0, .5, 0); normals.push(0, 1, 0);
      for (let i = 0; i < segments; i += 1) {
        const next = (i + 1) % segments;
        indices.push(bottomCenter, next * 2, i * 2, topCenter, i * 2 + 1, next * 2 + 1);
      }
      return { positions, normals, indices };
    }
    if (shape === "wedge") {
      const positions = [
        -.5,-.5,-.5, .5,-.5,-.5, -.5,-.5,.5, .5,-.5,.5,
        -.5,.5,-.5, .5,.5,-.5
      ];
      const indices = [0,2,1,1,2,3, 0,1,4,1,5,4, 0,4,2, 2,4,3, 3,4,5, 1,3,5];
      const normals = new Array(positions.length).fill(0);
      for (let i = 0; i < indices.length; i += 3) {
        const ia = indices[i] * 3, ib = indices[i + 1] * 3, ic = indices[i + 2] * 3;
        const ab = [positions[ib]-positions[ia], positions[ib+1]-positions[ia+1], positions[ib+2]-positions[ia+2]];
        const ac = [positions[ic]-positions[ia], positions[ic+1]-positions[ia+1], positions[ic+2]-positions[ia+2]];
        const n = [ab[1]*ac[2]-ab[2]*ac[1], ab[2]*ac[0]-ab[0]*ac[2], ab[0]*ac[1]-ab[1]*ac[0]];
        const length = Math.hypot(...n) || 1;
        [indices[i], indices[i + 1], indices[i + 2]].forEach((vertex) => { normals[vertex*3] += n[0]/length; normals[vertex*3+1] += n[1]/length; normals[vertex*3+2] += n[2]/length; });
      }
      return { positions, normals, indices };
    }
    const positions = [
      -.5,-.5,.5, .5,-.5,.5, .5,.5,.5, -.5,.5,.5,
      .5,-.5,-.5, -.5,-.5,-.5, -.5,.5,-.5, .5,.5,-.5,
      -.5,.5,.5, .5,.5,.5, .5,.5,-.5, -.5,.5,-.5,
      -.5,-.5,-.5, .5,-.5,-.5, .5,-.5,.5, -.5,-.5,.5,
      .5,-.5,.5, .5,-.5,-.5, .5,.5,-.5, .5,.5,.5,
      -.5,-.5,-.5, -.5,-.5,.5, -.5,.5,.5, -.5,.5,-.5
    ];
    const normals = [
      0,0,1, 0,0,1, 0,0,1, 0,0,1, 0,0,-1, 0,0,-1, 0,0,-1, 0,0,-1,
      0,1,0, 0,1,0, 0,1,0, 0,1,0, 0,-1,0, 0,-1,0, 0,-1,0, 0,-1,0,
      1,0,0, 1,0,0, 1,0,0, 1,0,0, -1,0,0, -1,0,0, -1,0,0, -1,0,0
    ];
    const indices = [];
    for (let face = 0; face < 6; face += 1) { const n = face * 4; indices.push(n,n+1,n+2,n,n+2,n+3); }
    return { positions, normals, indices };
  }

  function buildModel(definition) {
    const binary = [];
    const bufferViews = [];
    const accessors = [];
    const append = (typed, target) => {
      while (binary.length % 4) binary.push(0);
      const offset = binary.length;
      new Uint8Array(typed.buffer).forEach((value) => binary.push(value));
      bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: typed.byteLength, target });
      return bufferViews.length - 1;
    };
    const meshes = [];
    const meshByShape = new Map();
    ["box", "cylinder", "wedge"].forEach((shape) => {
      if (!definition.parts.some((part) => part.shape === shape)) return;
      const geometry = geometryData(shape);
      const positions = new Float32Array(geometry.positions);
      const normals = new Float32Array(geometry.normals);
      const indices = new Uint16Array(geometry.indices);
      const positionView = append(positions, 34962), normalView = append(normals, 34962), indexView = append(indices, 34963);
      const positionAccessor = accessors.push({ bufferView: positionView, componentType: 5126, count: positions.length / 3, type: "VEC3", min: [-.5,-.5,-.5], max: [.5,.5,.5] }) - 1;
      const normalAccessor = accessors.push({ bufferView: normalView, componentType: 5126, count: normals.length / 3, type: "VEC3" }) - 1;
      const indexAccessor = accessors.push({ bufferView: indexView, componentType: 5123, count: indices.length, type: "SCALAR" }) - 1;
      meshByShape.set(shape, meshes.length);
      meshes.push({ primitives: [{ attributes: { POSITION: positionAccessor, NORMAL: normalAccessor }, indices: indexAccessor }] });
    });
    const colorList = [...new Set(definition.parts.map((part) => part.color || definition.color))];
    const materials = colorList.map((value) => ({ name: `Brick ${value}`, pbrMetallicRoughness: { baseColorFactor: rgba(value), metallicFactor: 0, roughnessFactor: .72 } }));
    const nodes = definition.parts.map((part, index) => ({
      name: part.name || `Peça ${index + 1}`,
      mesh: meshByShape.get(part.shape || "box"),
      translation: part.position || [0, 0, 0],
      scale: part.scale || [1, 1, 1],
      rotation: part.rotation ? eulerQuaternion(part.rotation) : undefined,
      extras: { grapoBrickPart: true, color: part.color || definition.color }
    }));
    nodes.forEach((node, index) => { meshes[node.mesh].primitives = meshes[node.mesh].primitives || []; node.extras.material = colorList.indexOf(definition.parts[index].color || definition.color); });
    // Um mesh por material mantém as cores de todas as peças após a importação.
    const materialMeshes = [];
    const keyedMeshes = new Map();
    nodes.forEach((node, index) => {
      const key = `${definition.parts[index].shape || "box"}:${node.extras.material}`;
      if (!keyedMeshes.has(key)) {
        const source = meshes[meshByShape.get(definition.parts[index].shape || "box")];
        keyedMeshes.set(key, materialMeshes.length);
        materialMeshes.push({ primitives: source.primitives.map((primitive) => ({ ...primitive, material: node.extras.material })) });
      }
      node.mesh = keyedMeshes.get(key);
    });
    const gltf = {
      asset: { version: "2.0", generator: "GrapoBrick Asset Builder" },
      scene: 0, scenes: [{ nodes: nodes.map((_, index) => index) }], nodes,
      meshes: materialMeshes, materials, accessors, bufferViews,
      buffers: [{ byteLength: binary.length, uri: `data:application/octet-stream;base64,${bytesToBase64(new Uint8Array(binary))}` }]
    };
    return `data:model/gltf+json;base64,${textToBase64(JSON.stringify(gltf))}`;
  }

  function eulerQuaternion(rotation) {
    const [x, y, z] = rotation || [0, 0, 0];
    const cx=Math.cos(x/2), sx=Math.sin(x/2), cy=Math.cos(y/2), sy=Math.sin(y/2), cz=Math.cos(z/2), sz=Math.sin(z/2);
    return [sx*cy*cz-cx*sy*sz, cx*sy*cz+sx*cy*sz, cx*cy*sz-sx*sy*cz, cx*cy*cz+sx*sy*sz];
  }

  function escapeXml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[character]));
  }

  function previewSvg(definition) {
    const visible = definition.parts.slice().sort((a, b) => (a.position?.[2] || 0) - (b.position?.[2] || 0)).slice(0, 70);
    const shapes = visible.map((part) => {
      const [x,y,z] = part.position || [0,0,0];
      const [sx,sy,sz] = part.scale || [1,1,1];
      const px = 128 + x * 13 - z * 7;
      const py = 154 - y * 15 + z * 4;
      const width = Math.max(3, sx * 13 + sz * 5);
      const height = Math.max(2, sy * 14 + sz * 2);
      const color = part.color || definition.color;
      if (part.shape === "cylinder") return `<ellipse cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" rx="${(width/2).toFixed(1)}" ry="${Math.max(2,height/3).toFixed(1)}" fill="${color}" stroke="#263746" stroke-width="1"/>`;
      return `<rect x="${(px-width/2).toFixed(1)}" y="${(py-height).toFixed(1)}" width="${width.toFixed(1)}" height="${height.toFixed(1)}" rx="${part.shape === "wedge" ? 1 : 2}" fill="${color}" stroke="#263746" stroke-width="1"/>`;
    }).join("");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 256 256"><defs><linearGradient id="bg" x2="0" y2="1"><stop stop-color="#dff3ff"/><stop offset="1" stop-color="#f7fbfd"/></linearGradient></defs><rect width="256" height="256" fill="url(#bg)"/><path d="M0 178L128 116L256 178L128 240Z" fill="#a9c58c"/><g>${shapes}</g><rect x="13" y="13" width="65" height="24" rx="3" fill="#e3322b" stroke="#901714"/><text x="45.5" y="30" text-anchor="middle" font-family="Arial,sans-serif" font-weight="900" font-size="14" fill="white">BRICK</text><text x="128" y="247" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="12" fill="#24313d">${escapeXml(definition.name)}</text></svg>`;
    return `data:image/svg+xml;base64,${textToBase64(svg)}`;
  }

  let cachedAssets = null;
  function assets() {
    if (!cachedAssets) cachedAssets = DEFINITIONS.map((definition) => ({
      ...definition,
      preview: `${PREVIEW_ROOT}/${definition.id}.png`,
      previewFallback: previewSvg(definition),
      modelSrc: buildModel(definition),
      tags: ["BRICK", "GrapoBrick", "3D", definition.category, ...(definition.car ? ["FUNCIONAL", "CARRO"] : [])]
    }));
    return cachedAssets;
  }

  return { version: 1, COLORS, definitions: () => DEFINITIONS.map((definition) => ({
    ...definition,
    parts: definition.parts.map((part) => ({
      ...part,
      position: [...(part.position || [0, 0, 0])],
      scale: [...(part.scale || [1, 1, 1])],
      rotation: part.rotation ? [...part.rotation] : undefined
    }))
  })), assets, buildModel, previewSvg, PREVIEW_ROOT };
});
