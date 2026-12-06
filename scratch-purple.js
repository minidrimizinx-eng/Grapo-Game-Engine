(function () {
  "use strict";

  var THEME = "scratch purple";
  var W = 480;
  var H = 360;
  var root = document.documentElement;
  var paintEditor = null;

  function $(selector, scope) {
    return (scope || document).querySelector(selector);
  }

  function $$(selector, scope) {
    return Array.prototype.slice.call((scope || document).querySelectorAll(selector));
  }

  function api() {
    return window.GrapoScratchPurpleBridge;
  }

  function svgData(svg) {
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  function uid() {
    return "spp-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function number(value, fallback) {
    var n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function icon(name) {
    var paths = {
      select: '<path d="M5 3l12 9-6 1 3 6-3 1-3-6-4 4z"/>',
      reshape: '<path d="M4 17c4-8 8-10 16-10"/><circle cx="5" cy="17" r="2"/><circle cx="19" cy="7" r="2"/><path d="M10 12h4"/>',
      brush: '<path d="M5 16c2 0 4-1 4-4L17 4l3 3-8 8c-3 0-3 3-7 3z"/><path d="M4 20c3 0 5-1 6-3"/>',
      eraser: '<path d="M5 14l7-9 7 6-7 9H8z"/><path d="M12 20h8"/>',
      fill: '<path d="M6 5l7 7-5 5-5-5z"/><path d="M13 12l4-4"/><path d="M17 14c3 3 2 6 0 6s-3-3 0-6z"/>',
      eye: '<path d="M3 12s3-5 9-5 9 5 9 5-3 5-9 5-9-5-9-5z"/><circle cx="12" cy="12" r="2.5"/>',
      text: '<path d="M5 5h14M12 5v14M8 19h8"/>',
      line: '<path d="M5 19L19 5"/>',
      ellipse: '<ellipse cx="12" cy="12" rx="8" ry="6"/>',
      rect: '<rect x="5" y="6" width="14" height="12" rx="1"/>',
      undo: '<path d="M9 7H4V2"/><path d="M4 7c3-4 9-5 13-2 4 3 4 9 1 12-2 2-5 3-8 2"/>',
      redo: '<path d="M15 7h5V2"/><path d="M20 7c-3-4-9-5-13-2-4 3-4 9-1 12 2 2 5 3 8 2"/>',
      copy: '<rect x="8" y="8" width="11" height="11" rx="1"/><path d="M6 16H4V4h12v2"/>',
      paste: '<path d="M8 5h8v3H8z"/><rect x="5" y="7" width="14" height="13" rx="1"/>',
      trash: '<path d="M5 7h14M9 7V4h6v3M8 10v7M12 10v7M16 10v7M7 7l1 13h8l1-13"/>',
      group: '<rect x="4" y="5" width="7" height="7"/><rect x="13" y="12" width="7" height="7"/><path d="M11 9h3M10 14h3"/>',
      ungroup: '<rect x="3" y="4" width="7" height="7"/><rect x="14" y="13" width="7" height="7"/><path d="M12 6l3-3M12 18l-3 3"/>',
      flipH: '<path d="M12 3v18M4 7l6 5-6 5zM20 7l-6 5 6 5z"/>',
      flipV: '<path d="M3 12h18M7 4l5 6 5-6zM7 20l5-6 5 6z"/>',
      save: '<path d="M5 4h12l2 2v14H5z"/><path d="M8 4v6h8V4M8 20v-6h8v6"/>'
    };
    return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + (paths[name] || paths.select) + "</svg>";
  }

  function button(action, label, iconName, title) {
    return '<button class="spp-button" type="button" data-action="' + action + '" title="' + (title || label) + '">' + icon(iconName) + '<span class="spp-label">' + label + "</span></button>";
  }

  function toolButton(toolName, title, iconName) {
    return '<button class="spp-tool" type="button" data-tool="' + toolName + '" title="' + title + '">' + icon(iconName) + "</button>";
  }

  function PaintEditor(mount) {
    this.mount = mount;
    this.mode = "bitmap";
    this.tool = "select";
    this.zoom = 1;
    this.undo = [];
    this.redo = [];
    this.selection = [];
    this.pointer = null;
    this.clipboard = null;
    this.loadedKey = "";
    this.dirty = false;
    this.saveTimer = 0;
    this.build();
    this.bind();
  }

  PaintEditor.prototype.build = function () {
    this.mount.innerHTML =
      '<section class="scratch-purple-paint" tabindex="0" aria-label="ScratchLikePaintEditor">' +
        '<div class="spp-topbar">' +
          '<div class="spp-title-row">' +
            '<label>Fantasia <input class="spp-name" type="text" maxlength="80"></label>' +
            '<span style="flex:1"></span>' +
            button("undo", "", "undo", "Desfazer") +
            button("redo", "", "redo", "Refazer") +
            button("save", "Salvar", "save", "Salvar agora") +
          "</div>" +
          '<div class="spp-action-row">' +
            '<label class="spp-color-label">Fill <input class="spp-fill" type="color" value="#855cd6"></label>' +
            '<label class="spp-color-label">Outline <input class="spp-stroke" type="color" value="#394452"></label>' +
            '<label class="spp-color-label">Esp. <input class="spp-number spp-width" type="number" min="1" max="80" value="4"></label>' +
            button("copy", "", "copy", "Copiar") +
            button("paste", "", "paste", "Colar") +
            button("delete", "", "trash", "Excluir") +
            button("group", "", "group", "Agrupar") +
            button("ungroup", "", "ungroup", "Desagrupar") +
            '<button class="spp-button" data-action="forward" type="button">Avançar</button>' +
            '<button class="spp-button" data-action="backward" type="button">Recuar</button>' +
            '<button class="spp-button" data-action="front" type="button">Frente</button>' +
            '<button class="spp-button" data-action="back" type="button">Trás</button>' +
            button("flipH", "", "flipH", "Inverter horizontal") +
            button("flipV", "", "flipV", "Inverter vertical") +
            '<input class="spp-text-value" type="text" value="Texto" style="height:25px;width:80px;border:1px solid #ccd8e7;border-radius:12px;padding:0 7px">' +
            '<select class="spp-font" style="height:25px;border:1px solid #ccd8e7;border-radius:12px"><option>Arial</option><option>Verdana</option><option>Georgia</option><option>Comic Sans MS</option><option>Courier New</option></select>' +
          "</div>" +
        "</div>" +
        '<div class="spp-main">' +
          '<aside class="spp-tools">' +
            toolButton("select", "Selecionar", "select") +
            toolButton("reshape", "Editar pontos", "reshape") +
            toolButton("brush", "Pincel", "brush") +
            toolButton("eraser", "Borracha", "eraser") +
            toolButton("fill", "Preencher", "fill") +
            toolButton("eyedropper", "Conta-gotas", "eye") +
            toolButton("text", "Texto", "text") +
            toolButton("line", "Linha", "line") +
            toolButton("ellipse", "Elipse", "ellipse") +
            toolButton("rect", "Retângulo", "rect") +
          "</aside>" +
          '<div class="spp-canvas-shell"><div class="spp-canvas-stage">' +
            '<canvas class="spp-bitmap" width="' + W + '" height="' + H + '"></canvas>' +
            '<svg class="spp-vector" viewBox="0 0 ' + W + " " + H + '" xmlns="http://www.w3.org/2000/svg"></svg>' +
          "</div></div>" +
        "</div>" +
        '<footer class="spp-status">' +
          '<button class="spp-mode" data-mode="vector" type="button">Modo Vetor</button>' +
          '<button class="spp-mode active" data-mode="bitmap" type="button">Modo Bitmap</button>' +
          '<span class="grow spp-message">Pronto.</span>' +
          '<button class="spp-button" data-action="zoomOut" type="button">−</button>' +
          '<span class="spp-zoom">100%</span>' +
          '<button class="spp-button" data-action="zoomIn" type="button">+</button>' +
          '<button class="spp-button" data-action="zoomReset" type="button">1:1</button>' +
        "</footer>" +
      "</section>";

    this.el = $(".scratch-purple-paint", this.mount);
    this.canvas = $(".spp-bitmap", this.el);
    this.ctx = this.canvas.getContext("2d", { willReadFrequently: true });
    this.svg = $(".spp-vector", this.el);
    this.stage = $(".spp-canvas-stage", this.el);
    this.nameInput = $(".spp-name", this.el);
    this.fillInput = $(".spp-fill", this.el);
    this.strokeInput = $(".spp-stroke", this.el);
    this.widthInput = $(".spp-width", this.el);
    this.textInput = $(".spp-text-value", this.el);
    this.fontInput = $(".spp-font", this.el);
    this.message = $(".spp-message", this.el);
    this.zoomLabel = $(".spp-zoom", this.el);
    this.overlay = document.createElementNS("http://www.w3.org/2000/svg", "g");
    this.overlay.setAttribute("data-spp-ui", "overlay");
    this.svg.appendChild(this.overlay);
    this.setTool("select");
    this.setMode("bitmap", false);
  };

  PaintEditor.prototype.bind = function () {
    var self = this;
    this.el.addEventListener("click", function (event) {
      var tool = event.target.closest("[data-tool]");
      if (tool) {
        self.setTool(tool.dataset.tool);
        return;
      }
      var mode = event.target.closest("[data-mode]");
      if (mode) {
        self.convertMode(mode.dataset.mode);
        return;
      }
      var action = event.target.closest("[data-action]");
      if (action) self.action(action.dataset.action);
    });

    this.nameInput.addEventListener("change", function () {
      var bridge = api();
      var sprite = bridge && bridge.getSelectedSprite();
      if (!bridge || !sprite) return;
      var renamed = bridge.renameCostume(sprite.costumeIndex, self.nameInput.value);
      if (renamed) self.nameInput.value = renamed;
    });

    [this.canvas, this.svg].forEach(function (surface) {
      surface.addEventListener("pointerdown", function (event) { self.down(event); });
      surface.addEventListener("pointermove", function (event) { self.move(event); });
      surface.addEventListener("pointerup", function (event) { self.up(event); });
      surface.addEventListener("pointercancel", function (event) { self.up(event); });
    });

    this.el.addEventListener("keydown", function (event) {
      var key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && key === "z") {
        event.preventDefault();
        event.shiftKey ? self.redoStep() : self.undoStep();
      } else if ((event.ctrlKey || event.metaKey) && key === "y") {
        event.preventDefault(); self.redoStep();
      } else if ((event.ctrlKey || event.metaKey) && key === "c") {
        event.preventDefault(); self.copy();
      } else if ((event.ctrlKey || event.metaKey) && key === "v") {
        event.preventDefault(); self.paste();
      } else if ((event.key === "Delete" || event.key === "Backspace") && !event.target.matches("input,textarea")) {
        event.preventDefault(); self.removeSelection();
      }
    });
  };

  PaintEditor.prototype.status = function (text) {
    this.message.textContent = text;
  };

  PaintEditor.prototype.current = function () {
    var bridge = api();
    var sprite = bridge && bridge.getSelectedSprite();
    if (!bridge || !sprite) return null;
    return bridge.getCostumes().find(function (item) { return item.index === sprite.costumeIndex; }) || null;
  };

  PaintEditor.prototype.sync = function (force) {
    var bridge = api();
    if (!bridge || bridge.getTheme() !== THEME || bridge.getEditorMode() !== "costumes") return;
    var sprite = bridge.getSelectedSprite();
    var costume = this.current();
    if (!sprite || !costume || costume.is3D) {
      this.status(costume && costume.is3D ? "Fantasia 3D usa o editor 3D da Grapo." : "Selecione um sprite 2D.");
      return;
    }
    var key = sprite.id + ":" + costume.index + ":" + costume.src;
    if (force || (!this.dirty && key !== this.loadedKey)) {
      this.loadedKey = key;
      this.nameInput.value = costume.name;
      this.undo = [];
      this.redo = [];
      this.selection = [];
      this.load(costume.src || "");
    }
  };

  PaintEditor.prototype.load = function (src) {
    var self = this;
    this.ctx.clearRect(0, 0, W, H);
    this.clearVector();
    this.dirty = false;
    if (/^data:image\/svg\+xml/i.test(src)) {
      this.setMode("vector", false);
      try {
        var text = decodeURIComponent(src.slice(src.indexOf(",") + 1));
        var doc = new DOMParser().parseFromString(text, "image/svg+xml");
        Array.from(doc.documentElement.children).forEach(function (node) {
          if (/^(path|rect|circle|ellipse|line|polyline|polygon|text|g|image)$/i.test(node.tagName)) {
            var clone = document.importNode(node, true);
            self.sanitize(clone);
            clone.setAttribute("data-spp-object", uid());
            self.svg.insertBefore(clone, self.overlay);
          }
        });
      } catch (error) {
        this.addVectorImage(src);
      }
      this.updateSelection();
      return;
    }
    this.setMode("bitmap", false);
    if (!src) return;
    var image = new Image();
    image.onload = function () {
      var scale = Math.min(W / image.naturalWidth, H / image.naturalHeight, 1);
      var width = image.naturalWidth * scale;
      var height = image.naturalHeight * scale;
      self.ctx.clearRect(0, 0, W, H);
      self.ctx.drawImage(image, (W - width) / 2, (H - height) / 2, width, height);
    };
    image.src = src;
  };

  PaintEditor.prototype.sanitize = function (node) {
    Array.from(node.attributes || []).forEach(function (attr) {
      if (attr.name.toLowerCase().startsWith("on") || /^javascript:/i.test(attr.value)) node.removeAttribute(attr.name);
    });
    Array.from(node.children || []).forEach(this.sanitize.bind(this));
  };

  PaintEditor.prototype.clearVector = function () {
    $$(".spp-vector > :not([data-spp-ui])", this.el).forEach(function (node) { node.remove(); });
    if (!this.overlay.isConnected) this.svg.appendChild(this.overlay);
    this.overlay.innerHTML = "";
  };

  PaintEditor.prototype.addVectorImage = function (src) {
    var image = document.createElementNS("http://www.w3.org/2000/svg", "image");
    image.setAttribute("data-spp-object", uid());
    image.setAttribute("href", src);
    image.setAttribute("x", "0");
    image.setAttribute("y", "0");
    image.setAttribute("width", W);
    image.setAttribute("height", H);
    image.setAttribute("preserveAspectRatio", "xMidYMid meet");
    this.svg.insertBefore(image, this.overlay);
  };

  PaintEditor.prototype.setTool = function (toolName) {
    this.tool = toolName;
    $$("[data-tool]", this.el).forEach(function (item) {
      item.classList.toggle("active", item.dataset.tool === toolName);
    });
    this.canvas.style.cursor = toolName === "select" ? "default" : toolName === "text" ? "text" : "crosshair";
    this.svg.style.cursor = this.canvas.style.cursor;
    this.updateSelection();
  };

  PaintEditor.prototype.setMode = function (modeName, notify) {
    this.mode = modeName === "vector" ? "vector" : "bitmap";
    this.canvas.hidden = this.mode !== "bitmap";
    this.svg.hidden = this.mode !== "vector";
    $$("[data-mode]", this.el).forEach(function (item) {
      item.classList.toggle("active", item.dataset.mode === this.mode);
    }, this);
    this.selection = [];
    this.updateSelection();
    if (notify !== false) this.status(this.mode === "vector" ? "Modo vetor ativo." : "Modo bitmap ativo.");
  };

  PaintEditor.prototype.convertMode = function (modeName) {
    var self = this;
    if (modeName === this.mode) return;
    this.pushUndo();
    if (modeName === "vector") {
      var png = this.canvas.toDataURL("image/png");
      this.clearVector();
      this.addVectorImage(png);
      this.setMode("vector");
      this.changed("Convertido para vetor editável.");
    } else {
      var image = new Image();
      image.onload = function () {
        self.ctx.clearRect(0, 0, W, H);
        self.ctx.drawImage(image, 0, 0, W, H);
        self.setMode("bitmap");
        self.changed("Convertido para bitmap.");
      };
      image.src = svgData(this.serializeVector());
    }
  };

  PaintEditor.prototype.point = function (event) {
    var surface = this.mode === "vector" ? this.svg : this.canvas;
    var rect = surface.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / rect.width * W,
      y: (event.clientY - rect.top) / rect.height * H
    };
  };

  PaintEditor.prototype.down = function (event) {
    if (event.button !== 0) return;
    var p = this.point(event);
    if (this.mode === "vector") this.vectorDown(event, p);
    else this.bitmapDown(event, p);
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch (ignore) {}
  };

  PaintEditor.prototype.move = function (event) {
    if (!this.pointer) return;
    var p = this.point(event);
    if (this.mode === "vector") this.vectorMove(p);
    else this.bitmapMove(p);
  };

  PaintEditor.prototype.up = function (event) {
    if (!this.pointer) return;
    this.pointer = null;
    this.changed("Alteração aplicada.");
    try { event.currentTarget.releasePointerCapture(event.pointerId); } catch (ignore) {}
  };

  PaintEditor.prototype.bitmapDown = function (event, p) {
    if (this.tool === "eyedropper") {
      var pixel = this.ctx.getImageData(clamp(Math.round(p.x), 0, W - 1), clamp(Math.round(p.y), 0, H - 1), 1, 1).data;
      this.fillInput.value = "#" + [pixel[0], pixel[1], pixel[2]].map(function (v) { return v.toString(16).padStart(2, "0"); }).join("");
      return;
    }
    this.pushUndo();
    if (this.tool === "fill") {
      this.flood(Math.round(p.x), Math.round(p.y));
      this.changed("Preenchido.");
      return;
    }
    if (this.tool === "text") {
      this.ctx.save();
      this.ctx.fillStyle = this.fillInput.value;
      this.ctx.font = "bold " + Math.max(14, number(this.widthInput.value, 4) * 5) + "px " + this.fontInput.value;
      this.ctx.fillText(this.textInput.value || "Texto", p.x, p.y);
      this.ctx.restore();
      this.changed("Texto criado.");
      return;
    }
    this.pointer = { tool: this.tool, start: p, last: p, snapshot: this.ctx.getImageData(0, 0, W, H) };
    if (this.tool === "brush" || this.tool === "eraser") this.stroke(p, p, this.tool === "eraser");
  };

  PaintEditor.prototype.bitmapMove = function (p) {
    var q = this.pointer;
    if (!q) return;
    if (q.tool === "brush" || q.tool === "eraser") {
      this.stroke(q.last, p, q.tool === "eraser");
      q.last = p;
      return;
    }
    if (["line", "rect", "ellipse"].includes(q.tool)) {
      this.ctx.putImageData(q.snapshot, 0, 0);
      this.shapeBitmap(q.tool, q.start, p);
      return;
    }
    if (q.tool === "select") {
      var dx = p.x - q.start.x;
      var dy = p.y - q.start.y;
      this.ctx.putImageData(q.snapshot, 0, 0);
      var temp = document.createElement("canvas");
      temp.width = W; temp.height = H;
      temp.getContext("2d").putImageData(q.snapshot, 0, 0);
      this.ctx.clearRect(0, 0, W, H);
      this.ctx.drawImage(temp, dx, dy);
    }
  };

  PaintEditor.prototype.stroke = function (a, b, erase) {
    this.ctx.save();
    this.ctx.globalCompositeOperation = erase ? "destination-out" : "source-over";
    this.ctx.strokeStyle = this.fillInput.value;
    this.ctx.lineWidth = Math.max(1, number(this.widthInput.value, 4));
    this.ctx.lineCap = "round";
    this.ctx.lineJoin = "round";
    this.ctx.beginPath();
    this.ctx.moveTo(a.x, a.y);
    this.ctx.lineTo(b.x, b.y);
    this.ctx.stroke();
    this.ctx.restore();
  };

  PaintEditor.prototype.shapeBitmap = function (kind, a, b) {
    var x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
    var width = Math.abs(b.x - a.x), height = Math.abs(b.y - a.y);
    this.ctx.save();
    this.ctx.lineWidth = Math.max(1, number(this.widthInput.value, 4));
    this.ctx.strokeStyle = this.strokeInput.value;
    this.ctx.fillStyle = this.fillInput.value;
    if (kind === "line") {
      this.ctx.beginPath(); this.ctx.moveTo(a.x, a.y); this.ctx.lineTo(b.x, b.y); this.ctx.stroke();
    } else if (kind === "rect") {
      this.ctx.fillRect(x, y, width, height); this.ctx.strokeRect(x, y, width, height);
    } else {
      this.ctx.beginPath(); this.ctx.ellipse(x + width / 2, y + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2); this.ctx.fill(); this.ctx.stroke();
    }
    this.ctx.restore();
  };

  PaintEditor.prototype.flood = function (x, y) {
    var image = this.ctx.getImageData(0, 0, W, H);
    var data = image.data;
    var i = (y * W + x) * 4;
    if (i < 0 || i + 3 >= data.length) return;
    var target = [data[i], data[i + 1], data[i + 2], data[i + 3]];
    var hex = this.fillInput.value.replace("#", "");
    var fill = [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16), 255];
    if (target.every(function (value, index) { return value === fill[index]; })) return;
    var stack = [[x, y]];
    function same(px, py) {
      var j = (py * W + px) * 4;
      return data[j] === target[0] && data[j + 1] === target[1] && data[j + 2] === target[2] && data[j + 3] === target[3];
    }
    while (stack.length) {
      var item = stack.pop(), px = item[0], py = item[1];
      if (px < 0 || py < 0 || px >= W || py >= H || !same(px, py)) continue;
      var j = (py * W + px) * 4;
      data[j] = fill[0]; data[j + 1] = fill[1]; data[j + 2] = fill[2]; data[j + 3] = 255;
      stack.push([px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1]);
    }
    this.ctx.putImageData(image, 0, 0);
  };

  PaintEditor.prototype.svgNode = function (name, attrs) {
    var node = document.createElementNS("http://www.w3.org/2000/svg", name);
    Object.keys(attrs || {}).forEach(function (key) { node.setAttribute(key, attrs[key]); });
    node.setAttribute("data-spp-object", uid());
    return node;
  };

  PaintEditor.prototype.vectorDown = function (event, p) {
    var pointHandle = event.target.closest("[data-spp-node-index]");
    if (pointHandle && this.tool === "reshape" && this.selection.length === 1) {
      this.pushUndo();
      this.pointer = {
        tool: "reshape-point",
        object: this.selection[0],
        index: Number(pointHandle.dataset.sppNodeIndex)
      };
      return;
    }
    var object = event.target.closest("[data-spp-object]");
    var handle = event.target.closest("[data-spp-handle]");
    if (handle && this.selection.length) {
      this.pushUndo();
      this.pointer = { tool: "transform", handle: handle.dataset.sppHandle, start: p, box: this.bounds(), base: this.selection.map(function (node) { return [node, node.getAttribute("transform") || ""]; }) };
      return;
    }
    if (this.tool === "select" || this.tool === "reshape") {
      if (!object) {
        if (!event.shiftKey) this.selection = [];
        this.updateSelection();
        return;
      }
      if (event.shiftKey) {
        var index = this.selection.indexOf(object);
        if (index >= 0) this.selection.splice(index, 1); else this.selection.push(object);
      } else {
        this.selection = [object];
      }
      this.updateSelection();
      this.pushUndo();
      this.pointer = { tool: "move", start: p, base: this.selection.map(function (node) { return [node, node.getAttribute("transform") || ""]; }) };
      return;
    }
    if (this.tool === "eyedropper" && object) {
      var fill = object.getAttribute("fill"), stroke = object.getAttribute("stroke");
      if (/^#[0-9a-f]{6}$/i.test(fill || "")) this.fillInput.value = fill;
      if (/^#[0-9a-f]{6}$/i.test(stroke || "")) this.strokeInput.value = stroke;
      return;
    }
    this.pushUndo();
    if (this.tool === "fill" && object) {
      object.setAttribute("fill", this.fillInput.value);
      this.changed("Preenchimento alterado.");
      return;
    }
    if (this.tool === "eraser" && object) {
      object.remove(); this.selection = []; this.updateSelection(); this.changed("Objeto apagado."); return;
    }
    if (this.tool === "text") {
      var text = this.svgNode("text", { x: p.x, y: p.y, fill: this.fillInput.value, "font-family": this.fontInput.value, "font-size": Math.max(14, number(this.widthInput.value, 4) * 5) });
      text.textContent = this.textInput.value || "Texto";
      this.insertVector(text); this.selection = [text]; this.updateSelection(); this.changed("Texto vetorial criado."); return;
    }
    var common = { stroke: this.strokeInput.value, "stroke-width": Math.max(1, number(this.widthInput.value, 4)), "stroke-linecap": "round", "stroke-linejoin": "round" };
    var node = null;
    if (this.tool === "brush") {
      common.fill = "none"; common.d = "M " + p.x + " " + p.y; node = this.svgNode("path", common);
    } else if (this.tool === "line") {
      common.x1 = p.x; common.y1 = p.y; common.x2 = p.x; common.y2 = p.y; node = this.svgNode("line", common);
    } else if (this.tool === "rect") {
      common.fill = this.fillInput.value; common.x = p.x; common.y = p.y; common.width = 1; common.height = 1; node = this.svgNode("rect", common);
    } else if (this.tool === "ellipse") {
      common.fill = this.fillInput.value; common.cx = p.x; common.cy = p.y; common.rx = 1; common.ry = 1; node = this.svgNode("ellipse", common);
    }
    if (node) {
      this.insertVector(node);
      this.selection = [node];
      this.pointer = { tool: this.tool, start: p, object: node };
      this.updateSelection();
    }
  };

  PaintEditor.prototype.vectorMove = function (p) {
    var q = this.pointer;
    if (!q) return;
    if (q.tool === "reshape-point" && q.object) {
      var points = this.pathPoints(q.object);
      if (points[q.index]) {
        points[q.index] = { x: p.x, y: p.y };
        q.object.setAttribute("d", points.map(function (point, index) {
          return (index === 0 ? "M " : "L ") + point.x + " " + point.y;
        }).join(" "));
        this.updateSelection();
      }
      return;
    }
    if (q.tool === "move") {
      var dx = p.x - q.start.x, dy = p.y - q.start.y;
      q.base.forEach(function (item) { item[0].setAttribute("transform", "translate(" + dx + " " + dy + ") " + item[1]); });
      this.updateSelection();
      return;
    }
    if (q.tool === "transform" && q.box) {
      var box = q.box;
      var cx = box.x + box.width / 2, cy = box.y + box.height / 2;
      if (q.handle === "rotate") {
        var startAngle = Math.atan2(q.start.y - cy, q.start.x - cx);
        var angle = (Math.atan2(p.y - cy, p.x - cx) - startAngle) * 180 / Math.PI;
        q.base.forEach(function (item) { item[0].setAttribute("transform", "rotate(" + angle + " " + cx + " " + cy + ") " + item[1]); });
      } else {
        var sx = Math.max(0.05, Math.abs((p.x - box.x) / Math.max(1, q.start.x - box.x)));
        var sy = Math.max(0.05, Math.abs((p.y - box.y) / Math.max(1, q.start.y - box.y)));
        q.base.forEach(function (item) { item[0].setAttribute("transform", "translate(" + box.x + " " + box.y + ") scale(" + sx + " " + sy + ") translate(" + (-box.x) + " " + (-box.y) + ") " + item[1]); });
      }
      this.updateSelection();
      return;
    }
    var node = q.object;
    if (!node) return;
    var x = Math.min(q.start.x, p.x), y = Math.min(q.start.y, p.y);
    var width = Math.abs(p.x - q.start.x), height = Math.abs(p.y - q.start.y);
    if (q.tool === "brush") node.setAttribute("d", node.getAttribute("d") + " L " + p.x + " " + p.y);
    if (q.tool === "line") { node.setAttribute("x2", p.x); node.setAttribute("y2", p.y); }
    if (q.tool === "rect") { node.setAttribute("x", x); node.setAttribute("y", y); node.setAttribute("width", width); node.setAttribute("height", height); }
    if (q.tool === "ellipse") { node.setAttribute("cx", x + width / 2); node.setAttribute("cy", y + height / 2); node.setAttribute("rx", width / 2); node.setAttribute("ry", height / 2); }
    this.updateSelection();
  };

  PaintEditor.prototype.insertVector = function (node) {
    this.svg.insertBefore(node, this.overlay);
  };

  PaintEditor.prototype.bounds = function () {
    if (!this.selection.length) return null;
    var left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    this.selection.forEach(function (node) {
      try {
        var b = node.getBBox();
        left = Math.min(left, b.x); top = Math.min(top, b.y);
        right = Math.max(right, b.x + b.width); bottom = Math.max(bottom, b.y + b.height);
      } catch (ignore) {}
    });
    return Number.isFinite(left) ? { x: left, y: top, width: Math.max(1, right - left), height: Math.max(1, bottom - top) } : null;
  };

  PaintEditor.prototype.updateSelection = function () {
    if (!this.overlay) return;
    this.overlay.innerHTML = "";
    if (this.mode !== "vector") return;
    this.selection = this.selection.filter(function (node) { return node && node.isConnected; });
    var box = this.bounds();
    if (!box) return;
    var rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    rect.setAttribute("x", box.x); rect.setAttribute("y", box.y); rect.setAttribute("width", box.width); rect.setAttribute("height", box.height); rect.setAttribute("class", "spp-selection-box");
    this.overlay.appendChild(rect);
    var points = [["nw", box.x, box.y], ["ne", box.x + box.width, box.y], ["sw", box.x, box.y + box.height], ["se", box.x + box.width, box.y + box.height]];
    points.forEach(function (item) {
      var circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      circle.setAttribute("cx", item[1]); circle.setAttribute("cy", item[2]); circle.setAttribute("r", 4); circle.setAttribute("class", "spp-selection-handle"); circle.setAttribute("data-spp-handle", item[0]); circle.style.pointerEvents = "all";
      this.overlay.appendChild(circle);
    }, this);
    var rotate = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    rotate.setAttribute("cx", box.x + box.width / 2); rotate.setAttribute("cy", box.y - 16); rotate.setAttribute("r", 4); rotate.setAttribute("class", "spp-selection-handle"); rotate.setAttribute("data-spp-handle", "rotate"); rotate.style.pointerEvents = "all";
    this.overlay.appendChild(rotate);
    if (this.tool === "reshape" && this.selection.length === 1 && this.selection[0].tagName.toLowerCase() === "path") {
      this.pathPoints(this.selection[0]).forEach(function (point, index) {
        var node = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        node.setAttribute("cx", point.x);
        node.setAttribute("cy", point.y);
        node.setAttribute("r", 3.5);
        node.setAttribute("class", "spp-selection-handle");
        node.setAttribute("data-spp-node-index", index);
        node.style.pointerEvents = "all";
        this.overlay.appendChild(node);
      }, this);
    }
  };

  PaintEditor.prototype.pathPoints = function (path) {
    var d = path && path.getAttribute("d") || "";
    if (!/^[\sMLml0-9.,+-]+$/.test(d)) return [];
    var values = d.match(/-?\d*\.?\d+/g);
    if (!values) return [];
    values = values.map(Number);
    var points = [];
    for (var i = 0; i + 1 < values.length; i += 2) points.push({ x: values[i], y: values[i + 1] });
    return points;
  };

  PaintEditor.prototype.serializeVector = function () {
    var clone = this.svg.cloneNode(true);
    $$("[data-spp-ui]", clone).forEach(function (node) { node.remove(); });
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", W);
    clone.setAttribute("height", H);
    clone.setAttribute("viewBox", "0 0 " + W + " " + H);
    return new XMLSerializer().serializeToString(clone);
  };

  PaintEditor.prototype.snapshot = function () {
    return { mode: this.mode, bitmap: this.canvas.toDataURL("image/png"), vector: this.serializeVector() };
  };

  PaintEditor.prototype.pushUndo = function () {
    try {
      this.undo.push(this.snapshot());
      if (this.undo.length > 35) this.undo.shift();
      this.redo = [];
    } catch (ignore) {}
  };

  PaintEditor.prototype.restore = function (state) {
    if (!state) return;
    var self = this;
    this.ctx.clearRect(0, 0, W, H);
    this.clearVector();
    if (state.vector) {
      try {
        var doc = new DOMParser().parseFromString(state.vector, "image/svg+xml");
        Array.from(doc.documentElement.children).forEach(function (node) {
          if (!node.hasAttribute("data-spp-ui")) self.svg.insertBefore(document.importNode(node, true), self.overlay);
        });
      } catch (ignore) {}
    }
    var image = new Image();
    image.onload = function () { self.ctx.drawImage(image, 0, 0); };
    image.src = state.bitmap;
    this.setMode(state.mode, false);
    this.dirty = true;
    this.scheduleSave();
  };

  PaintEditor.prototype.undoStep = function () {
    if (!this.undo.length) return;
    this.redo.push(this.snapshot());
    this.restore(this.undo.pop());
    this.status("Desfeito.");
  };

  PaintEditor.prototype.redoStep = function () {
    if (!this.redo.length) return;
    this.undo.push(this.snapshot());
    this.restore(this.redo.pop());
    this.status("Refeito.");
  };

  PaintEditor.prototype.copy = function () {
    if (this.mode === "bitmap") {
      var canvas = document.createElement("canvas");
      canvas.width = W; canvas.height = H;
      canvas.getContext("2d").drawImage(this.canvas, 0, 0);
      this.clipboard = { mode: "bitmap", canvas: canvas };
    } else {
      this.clipboard = { mode: "vector", nodes: this.selection.map(function (node) { return node.cloneNode(true); }) };
    }
    this.status("Copiado.");
  };

  PaintEditor.prototype.paste = function () {
    if (!this.clipboard) return;
    this.pushUndo();
    if (this.mode === "bitmap" && this.clipboard.mode === "bitmap") {
      this.ctx.drawImage(this.clipboard.canvas, 10, 10);
    } else if (this.mode === "vector" && this.clipboard.mode === "vector") {
      var self = this;
      this.selection = [];
      this.clipboard.nodes.forEach(function (source) {
        var clone = source.cloneNode(true);
        clone.setAttribute("data-spp-object", uid());
        clone.setAttribute("transform", "translate(10 10) " + (clone.getAttribute("transform") || ""));
        self.insertVector(clone);
        self.selection.push(clone);
      });
      this.updateSelection();
    }
    this.changed("Colado.");
  };

  PaintEditor.prototype.removeSelection = function () {
    this.pushUndo();
    if (this.mode === "bitmap") {
      this.ctx.clearRect(0, 0, W, H);
    } else {
      this.selection.forEach(function (node) { node.remove(); });
      this.selection = [];
      this.updateSelection();
    }
    this.changed("Excluído.");
  };

  PaintEditor.prototype.group = function () {
    if (this.mode !== "vector" || this.selection.length < 2) return;
    this.pushUndo();
    var group = this.svgNode("g", {});
    this.svg.insertBefore(group, this.selection[0]);
    this.selection.forEach(function (node) {
      node.removeAttribute("data-spp-object");
      group.appendChild(node);
    });
    this.selection = [group];
    this.updateSelection();
    this.changed("Agrupado.");
  };

  PaintEditor.prototype.ungroup = function () {
    if (this.mode !== "vector" || this.selection.length !== 1 || this.selection[0].tagName.toLowerCase() !== "g") return;
    this.pushUndo();
    var group = this.selection[0], parent = group.parentNode;
    var children = Array.from(group.children);
    children.forEach(function (node) {
      node.setAttribute("data-spp-object", uid());
      parent.insertBefore(node, group);
    });
    group.remove();
    this.selection = children;
    this.updateSelection();
    this.changed("Desagrupado.");
  };

  PaintEditor.prototype.order = function (kind) {
    if (this.mode !== "vector" || !this.selection.length) return;
    this.pushUndo();
    var self = this;
    if (kind === "front") this.selection.forEach(function (node) { self.svg.insertBefore(node, self.overlay); });
    if (kind === "back") this.selection.slice().reverse().forEach(function (node) { self.svg.insertBefore(node, self.svg.firstChild); });
    if (kind === "forward") this.selection.forEach(function (node) { var next = node.nextElementSibling; if (next && next !== self.overlay) self.svg.insertBefore(next, node); });
    if (kind === "backward") this.selection.slice().reverse().forEach(function (node) { var prev = node.previousElementSibling; if (prev && !prev.hasAttribute("data-spp-ui")) self.svg.insertBefore(node, prev); });
    this.updateSelection();
    this.changed("Ordem alterada.");
  };

  PaintEditor.prototype.flip = function (axis) {
    this.pushUndo();
    if (this.mode === "bitmap") {
      var temp = document.createElement("canvas");
      temp.width = W; temp.height = H;
      temp.getContext("2d").drawImage(this.canvas, 0, 0);
      this.ctx.clearRect(0, 0, W, H);
      this.ctx.save();
      if (axis === "h") { this.ctx.translate(W, 0); this.ctx.scale(-1, 1); }
      else { this.ctx.translate(0, H); this.ctx.scale(1, -1); }
      this.ctx.drawImage(temp, 0, 0);
      this.ctx.restore();
    } else {
      var box = this.bounds();
      if (!box) return;
      var cx = box.x + box.width / 2, cy = box.y + box.height / 2;
      this.selection.forEach(function (node) {
        var base = node.getAttribute("transform") || "";
        node.setAttribute("transform", axis === "h" ? "translate(" + (2 * cx) + " 0) scale(-1 1) " + base : "translate(0 " + (2 * cy) + ") scale(1 -1) " + base);
      });
      this.updateSelection();
    }
    this.changed("Invertido.");
  };

  PaintEditor.prototype.action = function (name) {
    if (name === "undo") return this.undoStep();
    if (name === "redo") return this.redoStep();
    if (name === "save") return this.save(false);
    if (name === "copy") return this.copy();
    if (name === "paste") return this.paste();
    if (name === "delete") return this.removeSelection();
    if (name === "group") return this.group();
    if (name === "ungroup") return this.ungroup();
    if (["forward", "backward", "front", "back"].includes(name)) return this.order(name);
    if (name === "flipH") return this.flip("h");
    if (name === "flipV") return this.flip("v");
    if (name === "zoomIn") return this.setZoom(this.zoom + 0.25);
    if (name === "zoomOut") return this.setZoom(this.zoom - 0.25);
    if (name === "zoomReset") return this.setZoom(1);
  };

  PaintEditor.prototype.setZoom = function (value) {
    this.zoom = clamp(value, 0.25, 4);
    this.stage.style.transform = "scale(" + this.zoom + ")";
    this.zoomLabel.textContent = Math.round(this.zoom * 100) + "%";
  };

  PaintEditor.prototype.changed = function (message) {
    this.dirty = true;
    if (message) this.status(message);
    this.scheduleSave();
  };

  PaintEditor.prototype.scheduleSave = function () {
    var self = this;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(function () { self.save(true); }, 700);
  };

  PaintEditor.prototype.save = function (silent) {
    var bridge = api();
    var sprite = bridge && bridge.getSelectedSprite();
    if (!bridge || !sprite) return false;
    var src = this.mode === "vector" ? svgData(this.serializeVector()) : this.canvas.toDataURL("image/png");
    var ok = bridge.saveCostume(sprite.costumeIndex, src, {
      name: this.nameInput.value,
      mode: this.mode,
      historyLabel: "editar fantasia Scratch Purple"
    });
    if (ok) {
      this.dirty = false;
      var costume = this.current();
      if (costume) this.loadedKey = sprite.id + ":" + costume.index + ":" + costume.src;
      if (!silent) this.status("Fantasia salva na Grapo.");
    }
    return ok;
  };

  function installMenu() {
    var topbar = $(".topbar");
    if (!topbar || $(".scratch-purple-menu", topbar)) return;
    var menu = document.createElement("nav");
    menu.className = "scratch-purple-menu";
    menu.innerHTML =
      '<button type="button" data-scratch-menu="settings">⚙ Configurações</button>' +
      '<button type="button" data-scratch-menu="file">▣ Arquivo ▾</button>' +
      '<button type="button" data-scratch-menu="edit">✎ Editar ▾</button>' +
      '<button type="button" data-scratch-menu="tutorials">◉ Tutoriais</button>' +
      '<button type="button" data-scratch-menu="debug">⚙ Debug</button>' +
      '<div class="scratch-purple-popover" data-popover="file" hidden>' +
        '<button data-proxy="#newProjectBtn">Novo projeto</button><button data-proxy="#saveBtn">Salvar JSON</button><button data-proxy="#loadBtn">Abrir JSON</button><button data-proxy="#editorPublishBtn">Publicar</button>' +
      "</div>" +
      '<div class="scratch-purple-popover" data-popover="edit" hidden style="left:190px">' +
        '<button data-proxy="#undoBtn">Desfazer</button><button data-proxy="#copySpriteBtn">Copiar sprite</button><button data-proxy="#pasteSpriteBtn">Colar sprite</button><button data-proxy="#duplicateSpriteBtn">Duplicar sprite</button>' +
      "</div>";
    topbar.insertBefore(menu, $(".runbar", topbar));
    function close() {
      $$(".scratch-purple-popover", menu).forEach(function (item) { item.hidden = true; });
    }
    menu.addEventListener("click", function (event) {
      var proxy = event.target.closest("[data-proxy]");
      if (proxy) {
        var target = $(proxy.dataset.proxy);
        if (target) target.click();
        close();
        return;
      }
      var item = event.target.closest("[data-scratch-menu]");
      if (!item) return;
      var name = item.dataset.scratchMenu;
      if (name === "settings") { $("#settingsBtn").click(); close(); return; }
      if (name === "tutorials") { $("#assistantMascotBtn").click(); close(); return; }
      if (name === "debug") {
        var hud = $("#debugFpsHud");
        if (hud) hud.hidden = !hud.hidden;
        close();
        return;
      }
      var pop = $('[data-popover="' + name + '"]', menu);
      var opening = pop && pop.hidden;
      close();
      if (pop && opening) pop.hidden = false;
    });
    document.addEventListener("pointerdown", function (event) { if (!menu.contains(event.target)) close(); });
  }

  function installStageControls() {
    var panel = $(".stage-panel");
    if (!panel) return;
    if (!$(".scratch-purple-stage-tools", panel)) {
      var controls = document.createElement("div");
      controls.className = "scratch-purple-stage-tools";
      controls.innerHTML = '<button class="flag" data-stage-action="run" type="button">⚑</button><button class="stop" data-stage-action="stop" type="button">●</button><span class="spacer"></span><button data-stage-action="small" type="button">▣</button><button data-stage-action="large" type="button">▤</button><button data-stage-action="fullscreen" type="button">⛶</button>';
      panel.prepend(controls);
      controls.addEventListener("click", function (event) {
        var action = event.target.closest("[data-stage-action]");
        action = action && action.dataset.stageAction;
        if (action === "run") $("#runBtn").click();
        if (action === "stop") $("#stopBtn").click();
        if (action === "fullscreen") $("#fullscreenBtn").click();
        if (action === "small" || action === "large") root.dataset.scratchStageSize = action;
      });
    }
    if (!$(".scratch-purple-adders", panel)) {
      var adders = document.createElement("div");
      adders.className = "scratch-purple-adders";
      adders.innerHTML = '<button data-add="sprite" type="button" title="Adicionar sprite">＋</button><button data-add="backdrop" type="button" title="Adicionar cenário">▧</button>';
      panel.appendChild(adders);
      adders.addEventListener("click", function (event) {
        var kind = event.target.closest("[data-add]");
        kind = kind && kind.dataset.add;
        if (kind === "sprite") api().openSpriteImport();
        if (kind === "backdrop") api().openBackdropImport();
      });
    }
  }

  function installPaint() {
    var editor = $(".costume-editor");
    if (!editor) return;
    var mount = $(".scratch-purple-paint-mount", editor);
    if (!mount) {
      mount = document.createElement("div");
      mount.className = "scratch-purple-paint-mount";
      mount.style.cssText = "min-width:0;min-height:0;height:100%";
      editor.appendChild(mount);
    }
    if (!paintEditor) paintEditor = new PaintEditor(mount);
  }

  function blankCostumeData() {
    var canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    return canvas.toDataURL("image/png");
  }

  function installCostumeActions() {
    var sidebar = $(".costumes-sidebar");
    if (!sidebar || $(".scratch-purple-costume-actions", sidebar)) return;
    var actions = document.createElement("div");
    actions.className = "scratch-purple-costume-actions";
    actions.innerHTML =
      '<button type="button" data-costume-action="new">+ Nova</button>' +
      '<button type="button" data-costume-action="import">Importar</button>' +
      '<button type="button" data-costume-action="duplicate">Duplicar</button>' +
      '<button type="button" data-costume-action="delete">Excluir</button>';
    sidebar.appendChild(actions);
    actions.addEventListener("click", function (event) {
      var target = event.target.closest("[data-costume-action]");
      if (!target || !api()) return;
      var sprite = api().getSelectedSprite();
      if (!sprite) return;
      var action = target.dataset.costumeAction;
      if (action === "new") api().addCostume(blankCostumeData(), "fantasia");
      if (action === "import") api().openCostumeImport();
      if (action === "duplicate") api().duplicateCostume(sprite.costumeIndex);
      if (action === "delete") api().deleteCostume(sprite.costumeIndex);
      setTimeout(function () { if (paintEditor) paintEditor.sync(true); }, 0);
    });
  }

  function titleTheme() {
    var select = $("#engineThemeSelect");
    if (select) {
      Array.from(select.options).forEach(function (option) {
        if (option.value === THEME) option.textContent = "Scratch Purple";
      });
    }
    $$('.theme-card[data-theme-preview="scratch purple"] strong').forEach(function (label) { label.textContent = "Scratch Purple"; });
  }

  function sync(force) {
    installMenu();
    installStageControls();
    installPaint();
    installCostumeActions();
    titleTheme();
    if (root.dataset.theme !== THEME) return;
    if (!root.dataset.scratchStageSize) root.dataset.scratchStageSize = "small";
    if (paintEditor && root.dataset.editorMode === "costumes") paintEditor.sync(Boolean(force));
  }

  new MutationObserver(function (records) {
    if (records.some(function (record) { return record.attributeName === "data-theme" || record.attributeName === "data-editor-mode"; })) sync(true);
  }).observe(root, { attributes: true, attributeFilter: ["data-theme", "data-editor-mode"] });

  window.addEventListener("grapo:scratch-paint-open", function (event) {
    if (root.dataset.theme !== THEME) return;
    var index = Number(event.detail && event.detail.index);
    if (Number.isFinite(index)) api().selectCostume(index);
    if (paintEditor) paintEditor.sync(true);
  });

  document.addEventListener("click", function (event) {
    if (root.dataset.theme !== THEME) return;
    if (event.target.closest(".sprite-tile,.costume-tile,#costumesModeBtn,#codeModeBtn,#soundsModeBtn")) {
      setTimeout(function () { if (paintEditor) paintEditor.sync(true); }, 0);
    }
  });

  setInterval(function () {
    if (root.dataset.theme === THEME && root.dataset.editorMode === "costumes" && paintEditor) paintEditor.sync(false);
  }, 650);

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { sync(true); }, { once: true });
  else sync(true);
})();
