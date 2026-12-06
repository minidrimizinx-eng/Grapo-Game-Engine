(function (root) {
  "use strict";

  const STORAGE_PREFIX = "grapo-engine:grapocoin-wallet:v1:";
  const SESSION_KEY = "realms-engine:auth-session";
  const COIN_IMAGE = "assets/engine/grapocoin.png";
  const MIN_CUSTOM_GP = 175;
  const PACKAGES = Object.freeze([
    { gp: 220, price: 2.20, label: "Pacote Inicial" },
    { gp: 300, price: 2.90, label: "Pacote Mini" },
    { gp: 700, price: 6.50, label: "Pacote Popular", featured: true },
    { gp: 1000, price: 8.90, label: "Pacote Pro" },
    { gp: 1500, price: 12.90, label: "Pacote Master" }
  ]);
  const CHECKOUT_COUPONS = Object.freeze({
    GRAPO10: { type: "discount", value: 0.10, label: "10% de desconto simulado" },
    GP50: { type: "bonus", value: 50, label: "+50 GP de bônus" }
  });
  const PROMO_CODES = Object.freeze({
    GRAPO2026: { gp: 75, label: "Presente Grapo 2026" },
    PAINTGP: { gp: 25, label: "Moedinha Paint" }
  });

  const money = (value) => Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const integer = (value) => Math.max(0, Math.floor(Number(value) || 0));
  const uid = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[char]));

  function customPrice(gp) {
    const amount = Math.max(MIN_CUSTOM_GP, integer(gp));
    return Math.max(1.75, Math.round(amount * 0.0095 * 100) / 100);
  }

  function normalizeWallet(value) {
    const wallet = value && typeof value === "object" ? value : {};
    return {
      balance: integer(wallet.balance),
      cart: Array.isArray(wallet.cart) ? wallet.cart.map((item) => ({
        id: String(item.id || uid("cart")),
        gp: Math.max(1, integer(item.gp)),
        price: Math.max(0, Number(item.price) || 0),
        label: String(item.label || "GrapoCoin")
      })).filter((item) => item.gp > 0) : [],
      cards: Array.isArray(wallet.cards) ? wallet.cards.map((card) => ({
        id: String(card.id || uid("card")),
        nickname: String(card.nickname || "Cartão de teste").slice(0, 32),
        last4: String(card.last4 || "0000").replace(/\D/g, "").slice(-4).padStart(4, "0")
      })).slice(0, 6) : [],
      transactions: Array.isArray(wallet.transactions) ? wallet.transactions.slice(0, 30) : [],
      redeemedCodes: Array.isArray(wallet.redeemedCodes) ? wallet.redeemedCodes.map(String) : [],
      selectedCardId: String(wallet.selectedCardId || ""),
      checkoutCoupon: String(wallet.checkoutCoupon || "")
    };
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { PACKAGES, MIN_CUSTOM_GP, CHECKOUT_COUPONS, PROMO_CODES, customPrice, normalizeWallet };
  }
  if (!root?.document) return;

  let account = currentAccount();
  let wallet = loadWallet(account.id);
  let activeTab = "buy";
  let checkoutOpen = false;
  let checkoutCoupon = wallet.checkoutCoupon || "";

  function currentAccount() {
    try {
      const raw = root.localStorage.getItem(SESSION_KEY);
      const session = raw ? JSON.parse(raw) : null;
      if (session && typeof session === "object" && session.id) {
        return { id: String(session.id), username: String(session.username || "Jogador") };
      }
    } catch {}
    return { id: "guest", username: "Convidado" };
  }

  function storageKey(accountId) {
    return `${STORAGE_PREFIX}${encodeURIComponent(String(accountId || "guest"))}`;
  }

  function loadWallet(accountId) {
    try {
      const raw = root.localStorage.getItem(storageKey(accountId));
      return normalizeWallet(raw ? JSON.parse(raw) : null);
    } catch {
      return normalizeWallet(null);
    }
  }

  function saveWallet() {
    wallet.checkoutCoupon = checkoutCoupon;
    try { root.localStorage.setItem(storageKey(account.id), JSON.stringify(wallet)); } catch {}
    renderBalance();
    root.document.dispatchEvent(new CustomEvent("grapocoinchange", { detail: { balance: wallet.balance, account: account.username } }));
  }

  function syncAccount() {
    const next = currentAccount();
    if (next.id === account.id && next.username === account.username) return false;
    account = next;
    wallet = loadWallet(account.id);
    checkoutCoupon = wallet.checkoutCoupon || "";
    renderBalance();
    if (dialog()?.classList.contains("open")) renderDialog();
    return true;
  }

  function cartTotals() {
    const gp = wallet.cart.reduce((sum, item) => sum + integer(item.gp), 0);
    const subtotal = wallet.cart.reduce((sum, item) => sum + Math.max(0, Number(item.price) || 0), 0);
    const coupon = CHECKOUT_COUPONS[checkoutCoupon] || null;
    const discount = coupon?.type === "discount" ? subtotal * coupon.value : 0;
    const bonus = coupon?.type === "bonus" ? integer(coupon.value) : 0;
    return { gp, subtotal, discount, total: Math.max(0, subtotal - discount), bonus };
  }

  function addCart(gp, price, label) {
    wallet.cart.push({ id: uid("cart"), gp: integer(gp), price: Number(price) || 0, label: String(label || "GrapoCoin") });
    activeTab = "cart";
    saveWallet();
    renderDialog();
    toast(`${integer(gp)} GP entrou no carrinho.`);
  }

  function removeCart(id) {
    wallet.cart = wallet.cart.filter((item) => item.id !== id);
    if (!wallet.cart.length) checkoutOpen = false;
    saveWallet();
    renderDialog();
  }

  function addTransaction(kind, gp, note, extra = {}) {
    wallet.transactions.unshift({
      id: uid("tx"),
      kind,
      gp: integer(gp),
      note: String(note || ""),
      createdAt: Date.now(),
      ...extra
    });
    wallet.transactions = wallet.transactions.slice(0, 30);
  }

  function redeemPromo(code) {
    const normalized = String(code || "").trim().toUpperCase();
    const promo = PROMO_CODES[normalized];
    if (!promo) return { ok: false, message: "Código promocional inválido." };
    if (wallet.redeemedCodes.includes(normalized)) return { ok: false, message: "Esse código já foi usado nesta conta." };
    wallet.redeemedCodes.push(normalized);
    wallet.balance += promo.gp;
    addTransaction("promo", promo.gp, `${promo.label} · ${normalized}`);
    saveWallet();
    return { ok: true, message: `${promo.gp} GP adicionados ao seu saldo!` };
  }

  function applyCoupon(code) {
    const normalized = String(code || "").trim().toUpperCase();
    if (!CHECKOUT_COUPONS[normalized]) return { ok: false, message: "Cupom de checkout inválido." };
    checkoutCoupon = normalized;
    saveWallet();
    return { ok: true, message: CHECKOUT_COUPONS[normalized].label };
  }

  function addCard(nickname, last4) {
    const digits = String(last4 || "").replace(/\D/g, "").slice(-4);
    const name = String(nickname || "").trim();
    if (name.length < 2 || digits.length !== 4) return { ok: false, message: "Use um apelido e exatamente 4 dígitos fictícios." };
    const card = { id: uid("card"), nickname: name.slice(0, 32), last4: digits };
    wallet.cards.push(card);
    wallet.cards = wallet.cards.slice(-6);
    wallet.selectedCardId = card.id;
    saveWallet();
    return { ok: true, card };
  }

  function completeCheckout() {
    const totals = cartTotals();
    if (!wallet.cart.length) return { ok: false, message: "Seu carrinho está vazio." };
    const card = wallet.cards.find((item) => item.id === wallet.selectedCardId);
    if (!card) return { ok: false, message: "Cadastre ou selecione um cartão fictício." };
    const totalGp = totals.gp + totals.bonus;
    wallet.balance += totalGp;
    addTransaction("purchase", totalGp, `${wallet.cart.length} item(ns) · cartão •••• ${card.last4}`, {
      simulatedPrice: Number(totals.total.toFixed(2)), coupon: checkoutCoupon || ""
    });
    wallet.cart = [];
    checkoutCoupon = "";
    checkoutOpen = false;
    saveWallet();
    activeTab = "account";
    renderDialog();
    toast(`Compra simulada concluída: +${totalGp} GP.`);
    return { ok: true };
  }

  function button() {
    return root.document.getElementById("grapoCoinTopbarBtn");
  }

  function dialog() {
    return root.document.getElementById("grapoCoinOverlay");
  }

  function renderBalance() {
    const balance = root.document.getElementById("grapoCoinBalance");
    const count = root.document.getElementById("grapoCoinCartCount");
    if (balance) balance.textContent = wallet.balance.toLocaleString("pt-BR");
    if (count) {
      count.textContent = String(wallet.cart.length);
      count.hidden = wallet.cart.length === 0;
    }
  }

  function mount() {
    if (button()) return;
    const nav = root.document.querySelector(".community-nav");
    if (!nav) return;
    const topButton = root.document.createElement("button");
    topButton.id = "grapoCoinTopbarBtn";
    topButton.className = "grapo-coin-topbar";
    topButton.type = "button";
    topButton.title = "Abrir GrapoCoin";
    topButton.innerHTML = `<img src="${COIN_IMAGE}" alt=""><strong><span id="grapoCoinBalance">0</span> GP</strong><b id="grapoCoinCartCount" hidden>0</b><i>+</i>`;
    const loginButton = root.document.getElementById("communityLoginTabBtn");
    nav.insertBefore(topButton, loginButton || null);
    topButton.addEventListener("click", openShop);

    const overlay = root.document.createElement("div");
    overlay.id = "grapoCoinOverlay";
    overlay.className = "grapo-coin-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Loja GrapoCoin");
    overlay.innerHTML = `<section class="grapo-coin-window"><header><div class="gp-brand"><img src="${COIN_IMAGE}" alt=""><span><strong>GrapoCoin</strong><small>GP · moeda virtual da Grapo Engine</small></span></div><button class="gp-close" type="button" aria-label="Fechar">×</button></header><div class="gp-body"></div></section><div class="gp-toast" aria-live="polite"></div>`;
    root.document.body.appendChild(overlay);
    overlay.querySelector(".gp-close").addEventListener("click", closeShop);
    overlay.addEventListener("click", (event) => { if (event.target === overlay) closeShop(); });
    overlay.querySelector(".gp-body").addEventListener("click", handleClick);
    overlay.querySelector(".gp-body").addEventListener("submit", handleSubmit);
    overlay.querySelector(".gp-body").addEventListener("change", handleChange);
    root.document.addEventListener("keydown", (event) => { if (event.key === "Escape" && overlay.classList.contains("open")) closeShop(); });
    root.addEventListener("storage", (event) => { if (event.key === SESSION_KEY || event.key === storageKey(account.id)) syncAccount(); });
    const topbar = root.document.querySelector(".community-topbar");
    if (topbar && root.MutationObserver) {
      new root.MutationObserver(() => syncAccount()).observe(topbar, { subtree: true, childList: true, attributes: true, characterData: true });
    }
    renderBalance();
  }

  function openShop(tab = "buy") {
    syncAccount();
    activeTab = ["buy", "cart", "codes", "account"].includes(tab) ? tab : "buy";
    dialog()?.classList.add("open");
    root.document.body.classList.add("gp-modal-open");
    renderDialog();
  }

  function closeShop() {
    dialog()?.classList.remove("open");
    root.document.body.classList.remove("gp-modal-open");
  }

  function tabsHtml() {
    const items = [["buy", "Comprar GP"], ["cart", `Carrinho${wallet.cart.length ? ` (${wallet.cart.length})` : ""}`], ["codes", "Códigos"], ["account", "Conta"]];
    return `<nav class="gp-tabs" aria-label="Navegação GrapoCoin">${items.map(([id, label]) => `<button type="button" data-gp-tab="${id}" class="${activeTab === id ? "active" : ""}">${label}</button>`).join("")}</nav>`;
  }

  function buyHtml() {
    return `<div class="gp-page gp-buy-page">
      <section class="gp-hero"><div><span class="gp-kicker">MOEDA DA ENGINE</span><h2>Escolha seus GrapoCoins</h2><p>Compre GP em uma simulação local. Nada aqui faz cobrança real.</p></div><div class="gp-big-balance"><img src="${COIN_IMAGE}" alt=""><span>Seu saldo</span><strong>${wallet.balance.toLocaleString("pt-BR")} GP</strong></div></section>
      <div class="gp-packages">${PACKAGES.map((pack) => `<article class="gp-package ${pack.featured ? "featured" : ""}">${pack.featured ? "<em>MAIS ESCOLHIDO</em>" : ""}<img src="${COIN_IMAGE}" alt=""><strong>${pack.gp.toLocaleString("pt-BR")} GP</strong><span>${escapeHtml(pack.label)}</span><small>${money(pack.price)} <b>simulado</b></small><button type="button" data-gp-add="${pack.gp}">Adicionar</button></article>`).join("")}</div>
      <section class="gp-custom"><div><strong>Quantidade personalizada</strong><small>Mínimo de ${MIN_CUSTOM_GP} GP</small></div><form data-gp-form="custom"><label><input name="amount" type="number" min="${MIN_CUSTOM_GP}" step="1" value="${MIN_CUSTOM_GP}" required><span>GP</span></label><button type="submit">Adicionar personalizado</button></form></section>
      <section class="gp-note"><strong>🪙 Sobre o GP</strong><span>GrapoCoin (GP) é uma moeda fictícia deste projeto. O saldo fica salvo apenas neste navegador e separado por conta.</span></section>
    </div>`;
  }

  function cartHtml() {
    if (!wallet.cart.length) return `<div class="gp-page gp-empty"><img src="${COIN_IMAGE}" alt=""><h2>Seu carrinho está vazio</h2><p>Escolha um pacote de GP para começar.</p><button type="button" data-gp-tab="buy">Ver pacotes</button></div>`;
    const totals = cartTotals();
    const card = wallet.cards.find((item) => item.id === wallet.selectedCardId);
    return `<div class="gp-page"><div class="gp-page-title"><div><span class="gp-kicker">CHECKOUT</span><h2>${checkoutOpen ? "Finalizar compra simulada" : "Seu carrinho"}</h2></div><strong>${totals.gp + totals.bonus} GP</strong></div>
      <div class="gp-checkout-grid"><section class="gp-cart-list">${wallet.cart.map((item) => `<article><img src="${COIN_IMAGE}" alt=""><span><strong>${item.gp} GP</strong><small>${escapeHtml(item.label)}</small></span><b>${money(item.price)}</b><button type="button" data-gp-remove="${escapeHtml(item.id)}" aria-label="Remover">×</button></article>`).join("")}</section>
      <aside class="gp-summary"><h3>Resumo</h3><div><span>GrapoCoins</span><strong>${totals.gp} GP</strong></div>${totals.bonus ? `<div class="bonus"><span>Bônus do cupom</span><strong>+${totals.bonus} GP</strong></div>` : ""}<div><span>Subtotal fictício</span><strong>${money(totals.subtotal)}</strong></div>${totals.discount ? `<div class="bonus"><span>Desconto</span><strong>-${money(totals.discount)}</strong></div>` : ""}<div class="total"><span>Total fictício</span><strong>${money(totals.total)}</strong></div><form data-gp-form="coupon" class="gp-coupon"><input name="code" placeholder="Cupom: GRAPO10" value="${escapeHtml(checkoutCoupon)}"><button type="submit">Aplicar</button></form>${checkoutCoupon ? `<small class="gp-coupon-ok">✓ ${escapeHtml(CHECKOUT_COUPONS[checkoutCoupon]?.label || checkoutCoupon)}</small>` : ""}${checkoutOpen ? `<div class="gp-payment"><span>Pagamento de teste</span>${wallet.cards.length ? `<label>Cartão salvo<select data-gp-card-select>${wallet.cards.map((item) => `<option value="${escapeHtml(item.id)}" ${item.id === wallet.selectedCardId ? "selected" : ""}>${escapeHtml(item.nickname)} · •••• ${item.last4}</option>`).join("")}</select></label>` : `<p>Você ainda não cadastrou um cartão fictício.</p>`}<button type="button" class="secondary" data-gp-tab="account">Cadastrar cartão</button>${card ? `<button type="button" class="gp-confirm" data-gp-confirm>Confirmar compra falsa</button>` : ""}<small>Nenhum dado real é enviado. Não use cartão verdadeiro.</small></div>` : `<button type="button" class="gp-checkout" data-gp-checkout>Ir para checkout</button>`}</aside></div></div>`;
  }

  function codesHtml() {
    return `<div class="gp-page"><div class="gp-page-title"><div><span class="gp-kicker">PROMO</span><h2>Resgatar código</h2><p>Códigos falsos, válidos uma vez por conta local.</p></div></div><section class="gp-code-card"><img src="${COIN_IMAGE}" alt=""><form data-gp-form="promo"><label>Código promocional<input name="code" autocomplete="off" placeholder="Digite o código"></label><button type="submit">Resgatar</button><p class="gp-form-status" data-gp-status></p></form></section><section class="gp-code-hints"><strong>Códigos de demonstração</strong><button type="button" data-gp-copy-code="GRAPO2026"><span>GRAPO2026</span><small>+75 GP</small></button><button type="button" data-gp-copy-code="PAINTGP"><span>PAINTGP</span><small>+25 GP</small></button></section></div>`;
  }

  function accountHtml() {
    return `<div class="gp-page"><div class="gp-account-head"><img src="${COIN_IMAGE}" alt=""><span><small>Carteira de</small><h2>${escapeHtml(account.username)}</h2><strong>${wallet.balance.toLocaleString("pt-BR")} GP</strong></span></div><div class="gp-account-grid"><section><h3>Cartões fictícios</h3><p>Guarde apenas apelido e 4 dígitos inventados. O sistema não salva número completo nem CVV.</p><form data-gp-form="card" class="gp-card-form"><label>Apelido<input name="nickname" maxlength="32" placeholder="Ex: Cartão azul" required></label><label>Últimos 4 dígitos fictícios<input name="last4" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" placeholder="1234" required></label><button type="submit">Cadastrar cartão de teste</button><p class="gp-form-status" data-gp-status></p></form><div class="gp-saved-cards">${wallet.cards.length ? wallet.cards.map((card) => `<article class="${card.id === wallet.selectedCardId ? "selected" : ""}"><span>GP</span><div><strong>${escapeHtml(card.nickname)}</strong><small>•••• ${card.last4}</small></div><button type="button" data-gp-select-card="${escapeHtml(card.id)}">${card.id === wallet.selectedCardId ? "Selecionado" : "Usar"}</button><button type="button" data-gp-delete-card="${escapeHtml(card.id)}" aria-label="Excluir">×</button></article>`).join("") : `<small>Nenhum cartão de teste cadastrado.</small>`}</div></section><section><h3>Histórico</h3><div class="gp-history">${wallet.transactions.length ? wallet.transactions.map((tx) => { const amount = Number(tx.gp) || 0; const label = tx.kind === "purchase" ? "COMPRA" : tx.kind === "spend" ? "GASTO" : "CÓDIGO"; return `<article><span class="${tx.kind}">${label}</span><div><strong>${amount >= 0 ? "+" : "-"}${Math.abs(Math.floor(amount))} GP</strong><small>${escapeHtml(tx.note)}</small></div><time>${new Date(tx.createdAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</time></article>`; }).join("") : `<div class="gp-history-empty">Ainda não há movimentações.</div>`}</div></section></div></div>`;
  }

  function renderDialog() {
    const body = dialog()?.querySelector(".gp-body");
    if (!body) return;
    const pages = { buy: buyHtml, cart: cartHtml, codes: codesHtml, account: accountHtml };
    body.innerHTML = `${tabsHtml()}${(pages[activeTab] || buyHtml)()}`;
    renderBalance();
  }

  function handleClick(event) {
    const tab = event.target.closest("[data-gp-tab]");
    if (tab) {
      activeTab = tab.dataset.gpTab;
      if (activeTab !== "cart") checkoutOpen = false;
      renderDialog();
      return;
    }
    const add = event.target.closest("[data-gp-add]");
    if (add) {
      const pack = PACKAGES.find((item) => item.gp === integer(add.dataset.gpAdd));
      if (pack) addCart(pack.gp, pack.price, pack.label);
      return;
    }
    const remove = event.target.closest("[data-gp-remove]");
    if (remove) return removeCart(remove.dataset.gpRemove);
    const checkout = event.target.closest("[data-gp-checkout]");
    if (checkout) { checkoutOpen = true; renderDialog(); return; }
    const confirm = event.target.closest("[data-gp-confirm]");
    if (confirm) { const result = completeCheckout(); if (!result.ok) toast(result.message, true); return; }
    const select = event.target.closest("[data-gp-select-card]");
    if (select) { wallet.selectedCardId = select.dataset.gpSelectCard; saveWallet(); renderDialog(); return; }
    const del = event.target.closest("[data-gp-delete-card]");
    if (del) {
      wallet.cards = wallet.cards.filter((item) => item.id !== del.dataset.gpDeleteCard);
      if (!wallet.cards.some((item) => item.id === wallet.selectedCardId)) wallet.selectedCardId = wallet.cards[0]?.id || "";
      saveWallet(); renderDialog(); return;
    }
    const copy = event.target.closest("[data-gp-copy-code]");
    if (copy) {
      const input = root.document.querySelector('[data-gp-form="promo"] input[name="code"]');
      if (input) { input.value = copy.dataset.gpCopyCode; input.focus(); }
    }
  }

  function handleSubmit(event) {
    const form = event.target.closest("form[data-gp-form]");
    if (!form) return;
    event.preventDefault();
    const data = new FormData(form);
    if (form.dataset.gpForm === "custom") {
      const amount = integer(data.get("amount"));
      if (amount < MIN_CUSTOM_GP) return toast(`O mínimo personalizado é ${MIN_CUSTOM_GP} GP.`, true);
      addCart(amount, customPrice(amount), "Quantidade personalizada");
      return;
    }
    if (form.dataset.gpForm === "coupon") {
      const result = applyCoupon(data.get("code"));
      toast(result.message, !result.ok);
      renderDialog();
      return;
    }
    if (form.dataset.gpForm === "promo") {
      const result = redeemPromo(data.get("code"));
      const status = form.querySelector("[data-gp-status]");
      if (status) { status.textContent = result.message; status.className = `gp-form-status ${result.ok ? "success" : "error"}`; }
      renderBalance();
      return;
    }
    if (form.dataset.gpForm === "card") {
      const result = addCard(data.get("nickname"), data.get("last4"));
      if (!result.ok) {
        const status = form.querySelector("[data-gp-status]");
        if (status) { status.textContent = result.message; status.className = "gp-form-status error"; }
        return;
      }
      toast("Cartão fictício cadastrado.");
      renderDialog();
    }
  }

  function handleChange(event) {
    if (event.target.matches("[data-gp-card-select]")) {
      wallet.selectedCardId = event.target.value;
      saveWallet();
    }
  }

  let toastTimer = 0;
  function toast(message, danger = false) {
    const target = dialog()?.querySelector(".gp-toast");
    if (!target) return;
    root.clearTimeout(toastTimer);
    target.textContent = message;
    target.className = `gp-toast show${danger ? " danger" : ""}`;
    toastTimer = root.setTimeout(() => { target.className = "gp-toast"; }, 2600);
  }

  root.GrapoCoin = Object.freeze({
    openShop,
    getBalance: () => { syncAccount(); return wallet.balance; },
    add(amount, note = "Recompensa do jogo") {
      syncAccount();
      const gp = integer(amount);
      wallet.balance += gp;
      addTransaction("promo", gp, note);
      saveWallet();
      return wallet.balance;
    },
    spend(amount, note = "Compra no jogo") {
      syncAccount();
      const gp = integer(amount);
      if (gp > wallet.balance) return false;
      wallet.balance -= gp;
      wallet.transactions.unshift({ id: uid("tx"), kind: "spend", gp: -gp, note, createdAt: Date.now() });
      saveWallet();
      return true;
    }
  });

  if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
})(typeof window !== "undefined" ? window : globalThis);
