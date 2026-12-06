(function (root) {
  "use strict";

  const PURCHASE_DURATION = 5000;
  const processes = new Map();
  let activeProcessId = "";
  let lastProcessId = "";
  let processSequence = 0;
  let progressTimer = 0;

  const integer = (value) => Math.max(0, Math.floor(Number(value) || 0));
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);

  function purchaseId() {
    processSequence = (processSequence + 1) % 100000;
    return `purchase_${Date.now().toString(36)}_${processSequence.toString(36)}`;
  }

  function bridge() {
    return root.GrapoPurchaseBridge || {};
  }

  function coinApi() {
    return root.GrapoCoin || null;
  }

  function getBalance() {
    return integer(coinApi()?.getBalance?.() ?? 0);
  }

  function normalizeProduct(value) {
    if (!value) return null;
    return {
      id: String(value.id || value.productId || ""),
      name: String(value.name || "Produto").slice(0, 120),
      image: String(value.image || value.src || ""),
      price: integer(value.price)
    };
  }

  function getProduct(productId) {
    const id = String(productId || "").trim();
    if (!id) return null;
    return normalizeProduct(bridge().getProduct?.(id));
  }

  function productExists(productId) {
    return Boolean(getProduct(productId));
  }

  function ownsProduct(productId) {
    const id = String(productId || "").trim();
    return Boolean(id && bridge().ownsProduct?.(id));
  }

  function snapshot(record) {
    if (!record) return null;
    return Object.freeze({
      processId: record.processId,
      productId: record.productId,
      name: record.name,
      image: record.image,
      price: record.price,
      status: record.status,
      gpBefore: record.gpBefore,
      gpAfter: record.gpAfter,
      reason: record.reason || "",
      createdAt: record.createdAt,
      completedAt: record.completedAt || 0
    });
  }

  function getProcess(processId) {
    return snapshot(processes.get(String(processId || "")));
  }

  function emit(record) {
    const detail = snapshot(record);
    if (!detail || !root.document) return;
    root.document.dispatchEvent(new CustomEvent("grapopurchase", { detail }));
  }

  function settle(record, status, reason = "") {
    if (!record || !["aguardando", "comprando"].includes(record.status)) return snapshot(record);
    if (progressTimer) {
      root.clearInterval(progressTimer);
      progressTimer = 0;
    }
    record.status = status;
    record.reason = String(reason || "");
    record.completedAt = Date.now();
    record.gpAfter = getBalance();
    render(record);
    const result = snapshot(record);
    emit(record);
    try {
      if (status === "concluido") record.onSuccess?.(result);
      else if (status === "cancelado") record.onCancel?.(result);
      else if (status === "falhou") record.onFailure?.(result);
    } catch (error) {
      console.error("GrapoPurchases callback:", error);
    }
    record.resolve?.(result);
    return result;
  }

  function mount() {
    if (!root.document || root.document.getElementById("grapoPurchaseOverlay")) return;
    const overlay = root.document.createElement("div");
    overlay.id = "grapoPurchaseOverlay";
    overlay.className = "grapo-purchase-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Compra com GrapoCoin");
    overlay.innerHTML = '<section class="grapo-purchase-card" data-purchase-card></section>';
    root.document.body.appendChild(overlay);
    overlay.addEventListener("click", handleClick);
  }

  function activeRecord() {
    return processes.get(activeProcessId) || null;
  }

  function close() {
    const record = activeRecord();
    if (record && ["aguardando", "comprando"].includes(record.status)) return false;
    root.document?.getElementById("grapoPurchaseOverlay")?.classList.remove("open");
    activeProcessId = "";
    return true;
  }

  function formatGp(value) {
    return `${integer(value).toLocaleString("pt-BR")} GP`;
  }

  function render(record) {
    mount();
    const overlay = root.document?.getElementById("grapoPurchaseOverlay");
    const card = overlay?.querySelector("[data-purchase-card]");
    if (!overlay || !card || !record) return;
    overlay.classList.add("open");

    const image = record.image
      ? `<img class="gp-purchase-image" src="${escapeHtml(record.image)}" alt="">`
      : '<div class="gp-purchase-image gp-purchase-placeholder">GP</div>';
    const lacks = Math.max(0, record.price - record.gpBefore);
    const after = Math.max(0, record.gpBefore - record.price);

    if (record.status === "concluido") {
      card.innerHTML = `
        <div class="gp-purchase-success-mark" aria-hidden="true">✓</div>
        <span class="gp-purchase-eyebrow">COMPRA CONCLUÍDA</span>
        <h2>Compra concluída!</h2>
        <div class="gp-purchase-product compact">${image}<div><strong>${escapeHtml(record.name)}</strong><small>-${formatGp(record.price)}</small></div></div>
        <div class="gp-purchase-balance-line"><span>Saldo atual</span><strong>${formatGp(record.gpAfter)}</strong></div>
        <button class="gp-purchase-main" type="button" data-purchase-close>Fechar</button>
      `;
      return;
    }

    if (record.status === "cancelado" || record.status === "falhou") {
      const failed = record.status === "falhou";
      card.innerHTML = `
        <div class="gp-purchase-result-icon ${failed ? "failed" : "cancelled"}" aria-hidden="true">${failed ? "!" : "×"}</div>
        <span class="gp-purchase-eyebrow">${failed ? "COMPRA NÃO CONCLUÍDA" : "COMPRA CANCELADA"}</span>
        <h2>${failed ? "Não foi possível comprar" : "Compra cancelada"}</h2>
        <p class="gp-purchase-result-reason">${escapeHtml(record.reason || (failed ? "Tente novamente." : "Nenhum GP foi descontado."))}</p>
        <div class="gp-purchase-product compact">${image}<div><strong>${escapeHtml(record.name)}</strong><small>${formatGp(record.price)}</small></div></div>
        <button class="gp-purchase-main" type="button" data-purchase-close>Fechar</button>
      `;
      return;
    }

    const buying = record.status === "comprando";
    card.innerHTML = `
      <span class="gp-purchase-eyebrow">GRAPOBRICK MARKET</span>
      <h2>${buying ? "Confirmando compra..." : "Comprar item"}</h2>
      <div class="gp-purchase-product">${image}<div><strong>${escapeHtml(record.name)}</strong><small>${record.price === 0 ? "GRÁTIS" : formatGp(record.price)}</small></div></div>
      <div class="gp-purchase-summary">
        <div><span>Preço</span><strong>${record.price === 0 ? "GRÁTIS" : formatGp(record.price)}</strong></div>
        <div><span>Você possui</span><strong>${formatGp(record.gpBefore)}</strong></div>
        <div><span>Depois da compra</span><strong class="${lacks ? "danger" : ""}">${lacks ? `Faltam ${formatGp(lacks)}` : formatGp(after)}</strong></div>
      </div>
      ${buying ? '<div class="gp-purchase-progress"><i data-purchase-progress></i></div><small class="gp-purchase-countdown" data-purchase-countdown>5,0 s</small>' : ""}
      <div class="gp-purchase-actions">
        <button type="button" data-purchase-cancel>Cancelar</button>
        ${buying ? "" : `<button class="gp-purchase-main" type="button" data-purchase-confirm>${record.price === 0 ? "Obter grátis" : "Comprar"}</button>`}
      </div>
      ${lacks && !buying ? `<p class="gp-purchase-warning">Você precisa de mais ${formatGp(lacks)} para concluir.</p>` : ""}
    `;
  }

  function createRecord(options = {}) {
    const requestedProduct = options.productId ? getProduct(options.productId) : null;
    const productMissing = Boolean(options.productId && !requestedProduct);
    const product = requestedProduct || normalizeProduct(options) || { id: "", name: "Compra", image: "", price: 0 };
    const processId = purchaseId();
    const gpBefore = getBalance();
    let resolve;
    const result = new Promise((done) => { resolve = done; });
    const record = {
      processId,
      productId: String(product.id || options.productId || ""),
      name: String(product.name || options.name || "Compra"),
      image: String(product.image || options.image || ""),
      price: integer(product.price ?? options.price),
      status: "aguardando",
      gpBefore,
      gpAfter: Math.max(0, gpBefore - integer(product.price ?? options.price)),
      reason: "",
      createdAt: Date.now(),
      completedAt: 0,
      onSuccess: typeof options.onSuccess === "function" ? options.onSuccess : null,
      onCancel: typeof options.onCancel === "function" ? options.onCancel : null,
      onFailure: typeof options.onFailure === "function" ? options.onFailure : null,
      resolve,
      result
    };
    processes.set(processId, record);
    lastProcessId = processId;
    activeProcessId = processId;
    if (productMissing) {
      render(record);
      settle(record, "falhou", "Produto não encontrado no Mercado de Assets.");
    } else if (record.productId && ownsProduct(record.productId)) {
      render(record);
      settle(record, "falhou", "Você já possui este produto.");
    } else {
      render(record);
    }
    return record;
  }

  function openPurchase(options = {}) {
    const record = createRecord(options);
    return { processId: record.processId, result: record.result };
  }

  function buyProduct(productId) {
    return openPurchase({ productId: String(productId || "") });
  }

  function startConfirmation(record) {
    if (!record || record.status !== "aguardando") return;
    record.gpBefore = getBalance();
    record.gpAfter = Math.max(0, record.gpBefore - record.price);
    if (record.price > record.gpBefore) {
      settle(record, "falhou", `Faltam ${formatGp(record.price - record.gpBefore)}.`);
      return;
    }
    record.status = "comprando";
    const startedAt = performance.now();
    render(record);
    progressTimer = root.setInterval(() => {
      if (record.status !== "comprando") {
        root.clearInterval(progressTimer);
        progressTimer = 0;
        return;
      }
      const elapsed = performance.now() - startedAt;
      const progress = Math.min(1, elapsed / PURCHASE_DURATION);
      const overlay = root.document?.getElementById("grapoPurchaseOverlay");
      const bar = overlay?.querySelector("[data-purchase-progress]");
      const countdown = overlay?.querySelector("[data-purchase-countdown]");
      if (bar) bar.style.width = `${Math.round(progress * 100)}%`;
      if (countdown) countdown.textContent = `${Math.max(0, (PURCHASE_DURATION - elapsed) / 1000).toFixed(1).replace(".", ",")} s`;
      if (progress < 1) return;
      root.clearInterval(progressTimer);
      progressTimer = 0;
      finishConfirmation(record);
    }, 50);
  }

  function finishConfirmation(record) {
    if (!record || record.status !== "comprando") return;
    const balance = getBalance();
    if (record.price > balance) {
      settle(record, "falhou", `Saldo insuficiente. Faltam ${formatGp(record.price - balance)}.`);
      return;
    }
    const spent = record.price === 0 || coinApi()?.spend?.(record.price, `Compra: ${record.name}`) === true;
    if (!spent) {
      settle(record, "falhou", "Não foi possível descontar o GP.");
      return;
    }
    if (record.productId) bridge().grantProduct?.(snapshot(record));
    record.gpAfter = getBalance();
    settle(record, "concluido");
  }

  function cancelProcess(processId) {
    const record = processes.get(String(processId || ""));
    if (!record || !["aguardando", "comprando"].includes(record.status)) return false;
    settle(record, "cancelado", "Nenhum GP foi descontado.");
    return true;
  }

  function handleClick(event) {
    const record = activeRecord();
    if (!record) return;
    if (event.target.closest("[data-purchase-confirm]")) return startConfirmation(record);
    if (event.target.closest("[data-purchase-cancel]")) return cancelProcess(record.processId);
    if (event.target.closest("[data-purchase-close]")) return close();
  }

  function status(processId) {
    return processes.get(String(processId || ""))?.status || "";
  }

  function isBuying(processId) {
    return status(processId) === "comprando";
  }

  const api = Object.freeze({
    PURCHASE_DURATION,
    openPurchase,
    buyProduct,
    cancelProcess,
    getProcess,
    getLastProcessId: () => lastProcessId,
    getBalance,
    getProduct,
    productExists,
    ownsProduct,
    status,
    isBuying,
    missingForProduct(productId) {
      const product = getProduct(productId);
      return product ? Math.max(0, product.price - getBalance()) : 0;
    },
    remainderForProduct(productId) {
      const product = getProduct(productId);
      return product ? Math.max(0, getBalance() - product.price) : 0;
    },
    close
  });

  root.GrapoPurchases = api;
  if (root.document?.readyState === "loading") root.document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
})(typeof window !== "undefined" ? window : globalThis);
