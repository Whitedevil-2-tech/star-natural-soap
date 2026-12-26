// ============================================================================
// Star Natural Soap — Interactive Storefront, Account & Admin Client
// Connects strictly to /api/* (Netlify Functions v2 + @netlify/blobs DB)
// ============================================================================

const TOKEN_KEY = "sns_auth_token";
const CART_KEY = "sns_cart_v2";
const WISH_KEY = "sns_wishlist_v1";
const GUEST_SKIP_KEY = "sns_guest_skipped";

const state = {
  products: [],
  coupons: [],
  settings: {
    brandName: "Star Natural Soap",
    whatsappNumber: "919081294043",
    whatsappDisplay: "+91 90812 94043",
    deliveryFee: 50,
    freeDeliveryThreshold: 799,
  },
  user: null,
  token: localStorage.getItem(TOKEN_KEY) || "",
  cart: loadJSON(CART_KEY, []),
  wishlist: loadJSON(WISH_KEY, []),
  appliedCoupon: null, // { code, discount, waivesShipping, title }
  selectedVariants: {}, // { productId: variantIndex }
  filter: "all",
  sort: "featured",
  search: "",
  adminData: null,
  adminTab: "overview",
  pendingCheckoutAfterAuth: false,
  pendingAccountAfterAuth: false,
  pendingAdminAfterAuth: false,
};

// ----------------------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------------------
function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function rupee(n) {
  return `₹${Math.round(Number(n || 0)).toLocaleString("en-IN")}`;
}

function fmtDate(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  } catch {
    return "—";
  }
}

function fmtDateTime(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  } catch {
    return "—";
  }
}

function toast(msg, isError = false) {
  const stack = document.getElementById("toastStack");
  if (!stack) return;
  const el = document.createElement("div");
  el.className = `toast${isError ? " error" : ""}`;
  el.textContent = msg;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transition = "opacity 0.25s";
    setTimeout(() => el.remove(), 260);
  }, 3200);
}

async function api(path, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (opts.body && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
  if (state.token) headers["Authorization"] = `Bearer ${state.token}`;
  const res = await fetch(`/api/${path}`, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || data.reason || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

// ----------------------------------------------------------------------------
// Initialization
// ----------------------------------------------------------------------------
document.addEventListener("DOMContentLoaded", async () => {
  bindStaticEvents();
  updateCartBadge();

  try {
    const data = await api("storefront");
    state.products = data.products || [];
    state.coupons = data.coupons || [];
    if (data.settings) state.settings = { ...state.settings, ...data.settings };
  } catch (err) {
    toast("Could not reach server catalog. Please refresh.", true);
  }

  renderCouponsStrip();
  renderProducts();
  renderQuickCoupons();
  updateCartUI();

  // Always verify session token live against the database
  if (state.token) {
    try {
      const me = await api("auth/me");
      state.user = me.user;
      updateAuthNavUI();
    } catch {
      state.token = "";
      state.user = null;
      localStorage.removeItem(TOKEN_KEY);
      updateAuthNavUI();
    }
  }

  // Greet the user with the Login / Sign Up gateway at the beginning if not logged in
  if (!state.user && !sessionStorage.getItem(GUEST_SKIP_KEY)) {
    openAuthModal("login");
  }

  // Scroll header polish
  window.addEventListener("scroll", () => {
    document.getElementById("siteHeader")?.classList.toggle("scrolled", window.scrollY > 12);
  });
});

// ----------------------------------------------------------------------------
// Event Wiring
// ----------------------------------------------------------------------------
function bindStaticEvents() {
  // Brand home
  document.getElementById("brandHomeBtn")?.addEventListener("click", (e) => {
    e.preventDefault();
    showView("storefront");
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  // Nav category shortcuts
  document.querySelectorAll("[data-nav-cat]").forEach((link) => {
    link.addEventListener("click", () => {
      const cat = link.getAttribute("data-nav-cat");
      showView("storefront");
      setFilter(cat);
    });
  });

  // Search toggle
  const searchDrawer = document.getElementById("searchDrawer");
  const searchInput = document.getElementById("globalSearchInput");
  document.getElementById("searchToggleBtn")?.addEventListener("click", () => {
    const isHidden = searchDrawer.hidden;
    searchDrawer.hidden = !isHidden;
    if (isHidden) {
      showView("storefront");
      searchInput.focus();
    }
  });
  document.getElementById("searchCloseBtn")?.addEventListener("click", () => {
    searchDrawer.hidden = true;
    searchInput.value = "";
    state.search = "";
    renderProducts();
  });
  searchInput?.addEventListener("input", () => {
    state.search = searchInput.value.trim().toLowerCase();
    showView("storefront");
    renderProducts();
    if (state.search.length === 1) {
      document.getElementById("shop")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });

  // Filter chips & sort
  document.querySelectorAll(".filter-chip").forEach((chip) => {
    chip.addEventListener("click", () => setFilter(chip.getAttribute("data-filter")));
  });
  document.getElementById("sortSelect")?.addEventListener("change", (e) => {
    state.sort = e.target.value;
    renderProducts();
  });

  // Announcement copy coupon
  document.querySelectorAll("[data-copy-coupon]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const code = btn.getAttribute("data-copy-coupon");
      navigator.clipboard?.writeText(code).catch(() => {});
      applyCouponCode(code, true);
      toast(`Coupon ${code} copied & applied!`);
    });
  });

  // Header account / admin / cart buttons
  document.getElementById("accountNavBtn")?.addEventListener("click", () => {
    if (!state.user) {
      state.pendingAccountAfterAuth = true;
      openAuthModal("login");
    } else {
      openAccountView();
    }
  });
  document.getElementById("adminNavBtn")?.addEventListener("click", handleAdminEntry);
  document.getElementById("footerAdminBtn")?.addEventListener("click", handleAdminEntry);
  document.getElementById("footerAccountBtn")?.addEventListener("click", () => {
    if (!state.user) {
      state.pendingAccountAfterAuth = true;
      openAuthModal("login");
    } else {
      openAccountView();
    }
  });
  document.getElementById("footerLoginBtn")?.addEventListener("click", () => openAuthModal("login"));

  // Cart drawer
  document.getElementById("cartToggleBtn")?.addEventListener("click", openCartDrawer);
  document.getElementById("cartCloseBtn")?.addEventListener("click", closeCartDrawer);
  document.getElementById("cartBackdrop")?.addEventListener("click", closeCartDrawer);

  // Coupon apply
  document.getElementById("applyCouponBtn")?.addEventListener("click", () => {
    const code = document.getElementById("cartCouponInput").value.trim().toUpperCase();
    applyCouponCode(code, true);
  });
  document.getElementById("cartCouponInput")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      applyCouponCode(e.target.value.trim().toUpperCase(), true);
    }
  });

  // Checkout
  document.getElementById("proceedCheckoutBtn")?.addEventListener("click", startCheckout);
  document.getElementById("checkoutForm")?.addEventListener("submit", submitOrder);
  document.getElementById("viewOrderInAccountBtn")?.addEventListener("click", () => {
    closeModal("checkoutModal");
    openAccountView();
  });

  // Back to store buttons
  document.querySelectorAll("[data-go-store]").forEach((btn) => {
    btn.addEventListener("click", () => {
      showView("storefront");
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });

  // Auth modal bindings
  document.querySelectorAll(".auth-tab").forEach((tab) => {
    tab.addEventListener("click", () => switchAuthTab(tab.getAttribute("data-auth-mode")));
  });
  document.getElementById("authCloseBtn")?.addEventListener("click", dismissAuthAsGuest);
  document.getElementById("skipAuthBtn")?.addEventListener("click", dismissAuthAsGuest);
  document.getElementById("loginForm")?.addEventListener("submit", handleLogin);
  document.getElementById("signupForm")?.addEventListener("submit", handleSignup);
  document.getElementById("logoutBtn")?.addEventListener("click", handleLogout);

  // Password show/hide toggles
  document.querySelectorAll(".toggle-pass").forEach((btn) => {
    btn.addEventListener("click", () => {
      const inp = document.getElementById(btn.getAttribute("data-toggle-for"));
      if (!inp) return;
      const show = inp.type === "password";
      inp.type = show ? "text" : "password";
      btn.textContent = show ? "Hide" : "Show";
    });
  });

  // Password meter on signup
  document.getElementById("signupPassword")?.addEventListener("input", (e) => {
    const val = e.target.value;
    const bar = document.getElementById("passMeterBar");
    const hint = document.getElementById("passMeterHint");
    if (!bar || !hint) return;
    if (val.length === 0) {
      bar.style.width = "0%";
      hint.textContent = "Enter at least 6 characters";
    } else if (val.length < 6) {
      bar.style.width = `${(val.length / 6) * 45}%`;
      bar.style.background = "#b42318";
      hint.textContent = `${6 - val.length} more character(s) needed`;
    } else if (val.length < 9) {
      bar.style.width = "70%";
      bar.style.background = "#c69a4b";
      hint.textContent = "Good — meets 6-character minimum ✓";
    } else {
      bar.style.width = "100%";
      bar.style.background = "#2d6a4f";
      hint.textContent = "Strong password ✓";
    }
  });

  // Numeric-only mobile inputs
  ["loginMobile", "signupMobile", "coPhone", "coPincode", "profPincode"].forEach((id) => {
    document.getElementById(id)?.addEventListener("input", (e) => {
      e.target.value = e.target.value.replace(/\D/g, "");
    });
  });

  // Account profile editing
  document.getElementById("openEditProfileBtn")?.addEventListener("click", () => {
    document.getElementById("editProfileCard").hidden = false;
    document.getElementById("profName").value = state.user?.name || "";
    document.getElementById("profEmail").value = state.user?.email || "";
    document.getElementById("profAddress").value = state.user?.address || "";
    document.getElementById("profCity").value = state.user?.city || "";
    document.getElementById("profPincode").value = state.user?.pincode || "";
  });
  document.getElementById("cancelEditProfileBtn")?.addEventListener("click", () => {
    document.getElementById("editProfileCard").hidden = true;
  });
  document.getElementById("profileForm")?.addEventListener("submit", saveProfile);

  // Admin tabs & actions
  document.querySelectorAll(".admin-tab").forEach((tab) => {
    tab.addEventListener("click", () => switchAdminTab(tab.getAttribute("data-admin-tab")));
  });
  document.getElementById("adminRefreshBtn")?.addEventListener("click", loadAdminOverview);
  document.getElementById("exportOrdersCsvBtn")?.addEventListener("click", exportOrdersCsv);
  document.getElementById("admOrderSearch")?.addEventListener("input", renderAdminOrders);
  document.getElementById("admOrderStatusFilter")?.addEventListener("change", renderAdminOrders);
  document.getElementById("admUserSearch")?.addEventListener("input", renderAdminUsers);
  document.getElementById("admAddProductBtn")?.addEventListener("click", () => openProductEditor(null));
  document.getElementById("admProductForm")?.addEventListener("submit", saveAdminProduct);
  document.getElementById("admAddCouponBtn")?.addEventListener("click", () => openCouponEditor(null));
  document.getElementById("admCouponForm")?.addEventListener("submit", saveAdminCoupon);

  // Modal close handlers
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.getAttribute("data-close-modal")));
  });
  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal(backdrop.id);
    });
  });

  // Escape key closes overlays
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeCartDrawer();
      ["productModal", "checkoutModal", "admProductModal", "admCouponModal"].forEach(closeModal);
    }
  });
}

// ----------------------------------------------------------------------------
// Views & Modals
// ----------------------------------------------------------------------------
function showView(view) {
  document.getElementById("storefrontView").hidden = view !== "storefront";
  document.getElementById("accountView").hidden = view !== "account";
  document.getElementById("adminView").hidden = view !== "admin";
  document.getElementById("siteFooter").hidden = view === "admin";
}

function openModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.hidden = false;
  document.body.classList.add("modal-open");
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.hidden = true;
  if (
    document.getElementById("authOverlay").hidden &&
    document.getElementById("cartDrawer").hidden &&
    Array.from(document.querySelectorAll(".modal-backdrop")).every((m) => m.hidden)
  ) {
    document.body.classList.remove("modal-open");
  }
}

// ----------------------------------------------------------------------------
// Auth Flow (Strictly Database-Verified Every Time)
// ----------------------------------------------------------------------------
function openAuthModal(mode = "login", message = "", isSuccess = false) {
  const overlay = document.getElementById("authOverlay");
  overlay.hidden = false;
  document.body.classList.add("modal-open");
  switchAuthTab(mode);
  const alertEl = document.getElementById("authAlert");
  if (message) {
    alertEl.textContent = message;
    alertEl.className = `auth-alert${isSuccess ? " success" : ""}`;
    alertEl.hidden = false;
  } else {
    alertEl.hidden = true;
  }
}

function closeAuthModal() {
  document.getElementById("authOverlay").hidden = true;
  document.body.classList.remove("modal-open");
}

function dismissAuthAsGuest() {
  sessionStorage.setItem(GUEST_SKIP_KEY, "1");
  state.pendingCheckoutAfterAuth = false;
  state.pendingAccountAfterAuth = false;
  state.pendingAdminAfterAuth = false;
  closeAuthModal();
}

function switchAuthTab(mode) {
  const isLogin = mode === "login";
  document.querySelectorAll(".auth-tab").forEach((t) => {
    const active = t.getAttribute("data-auth-mode") === mode;
    t.classList.toggle("active", active);
    t.setAttribute("aria-selected", active ? "true" : "false");
  });
  document.getElementById("loginForm").hidden = !isLogin;
  document.getElementById("signupForm").hidden = isLogin;
  document.getElementById("authTitle").textContent = isLogin ? "Welcome Back" : "Join Star Natural Soap";
  document.getElementById("authSubtitle").textContent = isLogin
    ? "Verified directly from our secure customer database using your mobile number ID."
    : "Use your 10-digit mobile number as your ID and pick a password of 6+ characters.";
  document.getElementById("authAlert").hidden = true;
}

function showAuthError(msg) {
  const el = document.getElementById("authAlert");
  el.textContent = msg;
  el.className = "auth-alert";
  el.hidden = false;
}

function updateAuthNavUI() {
  const label = document.getElementById("accountNavLabel");
  const adminBtn = document.getElementById("adminNavBtn");
  if (state.user) {
    const first = String(state.user.name || "Account").split(" ")[0];
    label.textContent = first;
    adminBtn?.classList.toggle("is-admin", state.user.role === "admin");
  } else {
    label.textContent = "Sign In";
    adminBtn?.classList.remove("is-admin");
  }
}

async function handleLogin(e) {
  e.preventDefault();
  const mobile = document.getElementById("loginMobile").value.trim();
  const password = document.getElementById("loginPassword").value;
  if (!/^[6-9]\d{9}$/.test(mobile)) return showAuthError("Enter a valid 10-digit Indian mobile number.");
  if (password.length < 6) return showAuthError("Password must be at least 6 characters.");

  const btn = document.getElementById("loginSubmitBtn");
  btn.disabled = true;
  btn.textContent = "Checking database...";
  try {
    const data = await api("auth/login", {
      method: "POST",
      body: JSON.stringify({ mobile, password }),
    });
    state.token = data.token;
    state.user = data.user;
    localStorage.setItem(TOKEN_KEY, data.token);
    updateAuthNavUI();
    closeAuthModal();
    toast(`Welcome back, ${data.user.name}!`);
    continuePendingAction();
  } catch (err) {
    showAuthError(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Sign In Securely";
  }
}

async function handleSignup(e) {
  e.preventDefault();
  const name = document.getElementById("signupName").value.trim();
  const mobile = document.getElementById("signupMobile").value.trim();
  const password = document.getElementById("signupPassword").value;
  const city = document.getElementById("signupCity").value.trim();

  if (name.length < 2) return showAuthError("Please enter your full name.");
  if (!/^[6-9]\d{9}$/.test(mobile)) return showAuthError("Enter a valid 10-digit Indian mobile number.");
  if (password.length < 6) return showAuthError("Password must be at least 6 characters long.");

  const btn = document.getElementById("signupSubmitBtn");
  btn.disabled = true;
  btn.textContent = "Creating account...";
  try {
    const data = await api("auth/signup", {
      method: "POST",
      body: JSON.stringify({ name, mobile, password, city }),
    });
    state.token = data.token;
    state.user = data.user;
    localStorage.setItem(TOKEN_KEY, data.token);
    updateAuthNavUI();
    closeAuthModal();
    toast(`Account created! Welcome, ${data.user.name}. Use FIRST50 on your first order!`);
    continuePendingAction();
  } catch (err) {
    showAuthError(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Create My Account";
  }
}

function continuePendingAction() {
  if (state.pendingAdminAfterAuth) {
    state.pendingAdminAfterAuth = false;
    if (state.user?.role === "admin") openAdminView();
    else toast("Signed in, but this account does not have Admin access.", true);
  } else if (state.pendingCheckoutAfterAuth) {
    state.pendingCheckoutAfterAuth = false;
    openCheckoutModal();
  } else if (state.pendingAccountAfterAuth) {
    state.pendingAccountAfterAuth = false;
    openAccountView();
  }
}

async function handleLogout() {
  try {
    await api("auth/logout", { method: "POST" });
  } catch {}
  state.token = "";
  state.user = null;
  localStorage.removeItem(TOKEN_KEY);
  updateAuthNavUI();
  showView("storefront");
  toast("Signed out securely.");
}

// ----------------------------------------------------------------------------
// Storefront Rendering: Coupons & Products
// ----------------------------------------------------------------------------
function renderCouponsStrip() {
  const el = document.getElementById("couponsStrip");
  if (!el) return;
  if (!state.coupons.length) {
    el.innerHTML = `<p style="color:var(--muted)">Check back soon for fresh herbal offers.</p>`;
    return;
  }
  el.innerHTML = state.coupons
    .map(
      (c) => `
      <article class="coupon-card${c.featured ? " featured" : ""}">
        <span class="coupon-badge">${c.firstOrderOnly ? "New Member Gift" : c.featured ? "Most Popular" : "Special Offer"}</span>
        <div class="coupon-title">${esc(c.title)}</div>
        <div class="coupon-desc">${esc(c.description)}</div>
        <div class="coupon-code-row">
          <code>${esc(c.code)}</code>
          <button type="button" class="coupon-apply-btn" data-coupon-card="${esc(c.code)}">Apply</button>
        </div>
      </article>`
    )
    .join("");

  el.querySelectorAll("[data-coupon-card]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const code = btn.getAttribute("data-coupon-card");
      navigator.clipboard?.writeText(code).catch(() => {});
      if (state.cart.length === 0) {
        toast(`Code ${code} copied! Add products to bag to apply it.`);
      } else {
        openCartDrawer();
        applyCouponCode(code, true);
      }
    });
  });
}

function setFilter(filter) {
  state.filter = filter || "all";
  document.querySelectorAll(".filter-chip").forEach((c) => {
    c.classList.toggle("active", c.getAttribute("data-filter") === state.filter);
  });
  renderProducts();
}

function getFilteredProducts() {
  let list = [...state.products];
  if (state.filter !== "all") {
    if (["soaps", "hair-oil", "shampoo"].includes(state.filter)) {
      list = list.filter((p) => p.category === state.filter);
    } else {
      list = list.filter((p) => (p.concerns || []).includes(state.filter));
    }
  }
  if (state.search) {
    list = list.filter((p) => {
      const blob = `${p.name} ${p.shortDesc} ${p.category} ${(p.ingredients || []).join(" ")} ${p.skinType}`.toLowerCase();
      return blob.includes(state.search);
    });
  }
  if (state.sort === "price-asc") list.sort((a, b) => (a.variants?.[0]?.price || 0) - (b.variants?.[0]?.price || 0));
  else if (state.sort === "price-desc") list.sort((a, b) => (b.variants?.[0]?.price || 0) - (a.variants?.[0]?.price || 0));
  else if (state.sort === "rating") list.sort((a, b) => (b.rating || 0) - (a.rating || 0));
  else list.sort((a, b) => Number(b.featured) - Number(a.featured));
  return list;
}

function catLabel(cat) {
  if (cat === "hair-oil") return "Hair Oil";
  if (cat === "shampoo") return "Shampoo";
  return "Artisan Soap";
}

function renderProducts() {
  const grid = document.getElementById("productsGrid");
  const countEl = document.getElementById("catalogCountText");
  if (!grid) return;

  const list = getFilteredProducts();
  if (countEl) countEl.textContent = `Showing ${list.length} authentic herbal product${list.length === 1 ? "" : "s"}`;

  if (!list.length) {
    grid.innerHTML = `<div class="panel-card" style="grid-column:1/-1;text-align:center;padding:3rem">
      <h3>No matching products</h3>
      <p>Try clearing your search or selecting "All Products".</p>
      <button type="button" class="btn btn-secondary" style="margin-top:1rem" id="resetFilterBtn">Show All Products</button>
    </div>`;
    document.getElementById("resetFilterBtn")?.addEventListener("click", () => {
      state.search = "";
      document.getElementById("globalSearchInput").value = "";
      setFilter("all");
    });
    return;
  }

  grid.innerHTML = list
    .map((p) => {
      const vIdx = Math.min(state.selectedVariants[p.id] ?? (p.variants.length > 1 && p.id === "herbal-hair-oil" ? 1 : 0), p.variants.length - 1);
      const v = p.variants[vIdx] || p.variants[0];
      const off = v.mrp > v.price ? Math.round(((v.mrp - v.price) / v.mrp) * 100) : 0;
      const wished = state.wishlist.includes(p.id);
      return `
        <article class="product-card" data-pid="${esc(p.id)}">
          <div class="product-media" data-qv="${esc(p.id)}">
            <img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" />
            ${p.badge ? `<span class="product-badge">${esc(p.badge)}</span>` : ""}
            <button type="button" class="wish-btn${wished ? " active" : ""}" data-wish="${esc(p.id)}" aria-label="Save to wishlist">
              ${wished ? "♥" : "♡"}
            </button>
          </div>
          <div class="product-body">
            <div class="product-meta-row">
              <span class="product-cat">${esc(catLabel(p.category))}</span>
              <span class="product-rating">★ ${Number(p.rating || 4.8).toFixed(1)} (${Number(p.reviewsCount || 45)})</span>
            </div>
            <h3 class="product-title" data-qv="${esc(p.id)}">${esc(p.name)}</h3>
            <p class="product-desc">${esc(p.shortDesc)}</p>
            ${
              p.variants.length > 1
                ? `<div class="variant-pills">${p.variants
                    .map(
                      (vr, i) =>
                        `<button type="button" class="variant-pill${i === vIdx ? " active" : ""}" data-var-prod="${esc(p.id)}" data-var-idx="${i}">${esc(vr.label)}</button>`
                    )
                    .join("")}</div>`
                : `<div class="variant-pills"><span class="variant-pill active" style="cursor:default">${esc(v.label)}</span></div>`
            }
            <div class="product-price-row">
              <span class="price-now">${rupee(v.price)}</span>
              ${v.mrp > v.price ? `<span class="price-mrp">${rupee(v.mrp)}</span>` : ""}
              ${off > 0 ? `<span class="price-off">${off}% OFF</span>` : ""}
            </div>
            <button type="button" class="add-btn" data-add="${esc(p.id)}" data-vidx="${vIdx}">Add to Bag</button>
          </div>
        </article>`;
    })
    .join("");

  grid.querySelectorAll("[data-var-prod]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.selectedVariants[btn.getAttribute("data-var-prod")] = Number(btn.getAttribute("data-var-idx"));
      renderProducts();
    });
  });

  grid.querySelectorAll("[data-add]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const pid = btn.getAttribute("data-add");
      const vIdx = Number(btn.getAttribute("data-vidx"));
      addToCart(pid, vIdx);
      btn.textContent = "Added ✓";
      btn.classList.add("added");
      setTimeout(() => {
        btn.textContent = "Add to Bag";
        btn.classList.remove("added");
      }, 950);
    });
  });

  grid.querySelectorAll("[data-qv]").forEach((el) => {
    el.addEventListener("click", (e) => {
      if (e.target.closest("[data-wish]")) return;
      openQuickView(el.getAttribute("data-qv"));
    });
  });

  grid.querySelectorAll("[data-wish]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleWishlist(btn.getAttribute("data-wish"));
    });
  });
}

function toggleWishlist(pid) {
  const idx = state.wishlist.indexOf(pid);
  if (idx >= 0) {
    state.wishlist.splice(idx, 1);
    toast("Removed from wishlist.");
  } else {
    state.wishlist.push(pid);
    toast("Saved to your wishlist ♥");
  }
  saveJSON(WISH_KEY, state.wishlist);
  renderProducts();
}

function openQuickView(pid) {
  const p = state.products.find((x) => x.id === pid);
  if (!p) return;
  let vIdx = Math.min(state.selectedVariants[p.id] ?? (p.variants.length > 1 && p.id === "herbal-hair-oil" ? 1 : 0), p.variants.length - 1);

  const renderInner = () => {
    const v = p.variants[vIdx] || p.variants[0];
    document.getElementById("productModalContent").innerHTML = `
      <div class="qv-grid">
        <div class="qv-media"><img src="${esc(p.image)}" alt="${esc(p.name)}" /></div>
        <div class="qv-body">
          <span class="eyebrow">${esc(catLabel(p.category))} • ★ ${Number(p.rating || 4.8).toFixed(1)}</span>
          <h2>${esc(p.name)}</h2>
          <p style="color:var(--muted);font-size:0.9rem;margin:0 0 0.9rem">${esc(p.fullDesc || p.shortDesc)}</p>
          <div class="qv-tags">
            <span>${esc(p.skinType || "All Skin Types")}</span>
            <span>Chemical-Free</span>
            <span>Small Batch</span>
          </div>
          <div class="variant-pills" style="margin-top:1rem">
            ${p.variants
              .map(
                (vr, i) =>
                  `<button type="button" class="variant-pill${i === vIdx ? " active" : ""}" data-qv-var="${i}">${esc(vr.label)} — ${rupee(vr.price)}</button>`
              )
              .join("")}
          </div>
          <div class="product-price-row">
            <span class="price-now">${rupee(v.price)}</span>
            ${v.mrp > v.price ? `<span class="price-mrp">${rupee(v.mrp)}</span>` : ""}
          </div>
          <button type="button" class="btn btn-primary btn-block" id="qvAddBtn">Add ${esc(v.label)} to Bag</button>
          <div class="qv-block">
            <h4>Key Herbal Ingredients</h4>
            <p>${esc((p.ingredients || []).join(" • "))}</p>
          </div>
          <div class="qv-block">
            <h4>How to Use</h4>
            <p>${esc(p.howToUse || "Use gently daily for best natural results.")}</p>
          </div>
        </div>
      </div>`;

    document.querySelectorAll("[data-qv-var]").forEach((btn) => {
      btn.addEventListener("click", () => {
        vIdx = Number(btn.getAttribute("data-qv-var"));
        state.selectedVariants[p.id] = vIdx;
        renderInner();
      });
    });
    document.getElementById("qvAddBtn")?.addEventListener("click", () => {
      addToCart(p.id, vIdx);
      closeModal("productModal");
      openCartDrawer();
    });
  };

  renderInner();
  openModal("productModal");
}

// ----------------------------------------------------------------------------
// Shopping Bag, Delivery Progress & Coupons
// ----------------------------------------------------------------------------
function addToCart(productId, variantIdx = 0, qty = 1) {
  const prod = state.products.find((p) => p.id === productId);
  if (!prod) return;
  const variant = prod.variants[variantIdx] || prod.variants[0];
  const key = `${prod.id}::${variant.label}`;
  const existing = state.cart.find((item) => item.key === key);
  if (existing) {
    existing.qty = Math.min(20, existing.qty + qty);
    existing.price = variant.price;
  } else {
    state.cart.push({
      key,
      productId: prod.id,
      name: prod.name,
      variantLabel: variant.label,
      price: Number(variant.price),
      image: prod.image,
      qty,
    });
  }
  saveJSON(CART_KEY, state.cart);
  updateCartBadge(true);
  updateCartUI();
  toast(`${prod.name} (${variant.label}) added to bag`);
}

function updateCartQty(key, delta) {
  const idx = state.cart.findIndex((i) => i.key === key);
  if (idx < 0) return;
  state.cart[idx].qty += delta;
  if (state.cart[idx].qty <= 0) state.cart.splice(idx, 1);
  saveJSON(CART_KEY, state.cart);
  updateCartBadge();
  updateCartUI();
}

function removeFromCart(key) {
  state.cart = state.cart.filter((i) => i.key !== key);
  saveJSON(CART_KEY, state.cart);
  updateCartBadge();
  updateCartUI();
}

function getCartSubtotal() {
  return state.cart.reduce((s, item) => s + Number(item.price) * Number(item.qty), 0);
}

function getCartTotals() {
  const subtotal = getCartSubtotal();
  const thresh = state.settings.freeDeliveryThreshold ?? 799;
  const baseFee = state.settings.deliveryFee ?? 50;
  let delivery = subtotal === 0 ? 0 : subtotal > thresh ? 0 : baseFee;
  let discount = 0;
  let couponLabel = "";

  if (state.appliedCoupon && subtotal > 0) {
    const c = state.coupons.find((x) => x.code === state.appliedCoupon.code) || state.appliedCoupon;
    if (subtotal > (c.minOrder || 0)) {
      if (c.type === "freeship") {
        if (delivery > 0) {
          discount = baseFee;
          delivery = 0;
          couponLabel = `Free Delivery (${c.code})`;
        }
      } else if (c.type === "percent") {
        const pct = Math.round((subtotal * Number(c.value || 0)) / 100);
        discount = Math.min(c.maxDiscount ? Math.min(pct, c.maxDiscount) : pct, subtotal);
        couponLabel = `Coupon ${c.code}`;
      } else {
        discount = Math.min(Number(c.value || state.appliedCoupon.discount || 0), subtotal);
        couponLabel = `Coupon ${c.code}`;
      }
    }
  }

  const productDiscount = state.appliedCoupon?.type === "freeship" ? 0 : discount;
  const total = Math.max(0, subtotal - productDiscount + delivery);
  return { subtotal, delivery, discount, total, couponLabel, freeThresh: thresh };
}

function updateCartBadge(pulse = false) {
  const totalQty = state.cart.reduce((s, i) => s + i.qty, 0);
  const badge = document.getElementById("cartBadge");
  if (!badge) return;
  badge.textContent = String(totalQty);
  if (pulse) {
    badge.classList.remove("pulse");
    void badge.offsetWidth;
    badge.classList.add("pulse");
  }
}

function renderQuickCoupons() {
  const el = document.getElementById("quickCouponsRow");
  if (!el) return;
  el.innerHTML = state.coupons
    .slice(0, 4)
    .map((c) => `<button type="button" class="quick-coupon-pill" data-quick-coupon="${esc(c.code)}">${esc(c.code)}</button>`)
    .join("");
  el.querySelectorAll("[data-quick-coupon]").forEach((btn) => {
    btn.addEventListener("click", () => applyCouponCode(btn.getAttribute("data-quick-coupon"), true));
  });
}

async function applyCouponCode(rawCode, showFeedback = true) {
  const code = String(rawCode || "").trim().toUpperCase();
  const feedback = document.getElementById("couponFeedback");
  const input = document.getElementById("cartCouponInput");
  if (input) input.value = code;

  if (!code) {
    state.appliedCoupon = null;
    if (feedback) feedback.hidden = true;
    updateCartUI();
    return;
  }

  const subtotal = getCartSubtotal();
  try {
    const res = await api("coupons/validate", {
      method: "POST",
      body: JSON.stringify({ code, subtotal }),
    });
    state.appliedCoupon = { ...res.coupon, discount: res.discount, waivesShipping: res.waivesShipping };
    if (feedback) {
      feedback.textContent = `✓ ${code} applied — you save ${rupee(res.discount)}!`;
      feedback.className = "coupon-feedback ok";
      feedback.hidden = false;
    }
    if (showFeedback) toast(`Coupon ${code} applied! Saved ${rupee(res.discount)}.`);
  } catch (err) {
    state.appliedCoupon = null;
    if (feedback) {
      feedback.textContent = err.message;
      feedback.className = "coupon-feedback";
      feedback.hidden = false;
    }
    if (showFeedback) toast(err.message, true);
  }
  updateCartUI();
}

function updateCartUI() {
  const body = document.getElementById("cartItemsBody");
  const footer = document.getElementById("cartDrawerFooter");
  const countLabel = document.getElementById("cartItemCountLabel");
  if (!body || !footer) return;

  const totalQty = state.cart.reduce((s, i) => s + i.qty, 0);
  countLabel.textContent = `${totalQty} item${totalQty === 1 ? "" : "s"}`;

  // Shipping progress bar
  const { subtotal, delivery, discount, total, couponLabel, freeThresh } = getCartTotals();
  const target = freeThresh + 1; // strictly above ₹799
  const pct = Math.min(100, Math.round((subtotal / target) * 100));
  document.getElementById("shippingBarFill").style.width = `${pct}%`;
  const meterText = document.getElementById("shippingMeterText");
  if (subtotal > freeThresh) {
    meterText.innerHTML = `🎉 <strong>Congrats!</strong> You unlocked <strong>FREE Delivery</strong>!`;
  } else {
    meterText.innerHTML = `Add <strong>${rupee(target - subtotal)}</strong> more for <strong>FREE Delivery</strong> (above ₹${freeThresh})`;
  }

  if (state.cart.length === 0) {
    body.innerHTML = `
      <div class="cart-empty">
        <div class="cart-empty-icon">🧺</div>
        <h4 style="color:var(--primary);margin:0 0 0.3rem">Your bag is empty</h4>
        <p style="font-size:0.86rem;margin:0 0 1rem">Explore our handcrafted soaps, herbal hair oil &amp; sulfate-free shampoo.</p>
        <button type="button" class="btn btn-primary" id="emptyShopBtn">Browse Products</button>
      </div>`;
    document.getElementById("emptyShopBtn")?.addEventListener("click", () => {
      closeCartDrawer();
      showView("storefront");
      document.getElementById("shop")?.scrollIntoView({ behavior: "smooth" });
    });
    footer.hidden = true;
    return;
  }

  footer.hidden = false;
  body.innerHTML = state.cart
    .map(
      (item) => `
      <div class="cart-item-row">
        <img src="${esc(item.image)}" alt="${esc(item.name)}" />
        <div class="cart-item-info">
          <h4>${esc(item.name)}</h4>
          <div class="cart-item-variant">${esc(item.variantLabel)} • ${rupee(item.price)} each</div>
          <div class="cart-item-bottom">
            <div class="qty-stepper">
              <button type="button" data-qty-minus="${esc(item.key)}">−</button>
              <span>${item.qty}</span>
              <button type="button" data-qty-plus="${esc(item.key)}">+</button>
            </div>
            <div>
              <span class="cart-item-price">${rupee(item.price * item.qty)}</span>
              <button type="button" class="cart-remove-btn" data-qty-rem="${esc(item.key)}" title="Remove">✕</button>
            </div>
          </div>
        </div>
      </div>`
    )
    .join("");

  body.querySelectorAll("[data-qty-minus]").forEach((b) => b.addEventListener("click", () => updateCartQty(b.getAttribute("data-qty-minus"), -1)));
  body.querySelectorAll("[data-qty-plus]").forEach((b) => b.addEventListener("click", () => updateCartQty(b.getAttribute("data-qty-plus"), 1)));
  body.querySelectorAll("[data-qty-rem]").forEach((b) => b.addEventListener("click", () => removeFromCart(b.getAttribute("data-qty-rem"))));

  // Re-evaluate discount row visibility
  const discRow = document.getElementById("billDiscountRow");
  if (discount > 0 && couponLabel) {
    discRow.hidden = false;
    document.getElementById("billDiscountLabel").textContent = couponLabel;
    document.getElementById("billDiscount").textContent = `-${rupee(discount)}`;
  } else {
    discRow.hidden = true;
  }
  document.getElementById("billSubtotal").textContent = rupee(subtotal);
  document.getElementById("billDelivery").textContent = delivery === 0 ? "FREE" : rupee(delivery);
  document.getElementById("billTotal").textContent = rupee(total);
}

function openCartDrawer() {
  document.getElementById("cartBackdrop").hidden = false;
  document.getElementById("cartDrawer").hidden = false;
  document.body.classList.add("modal-open");
  updateCartUI();
}

function closeCartDrawer() {
  document.getElementById("cartBackdrop").hidden = true;
  document.getElementById("cartDrawer").hidden = true;
  if (
    document.getElementById("authOverlay").hidden &&
    Array.from(document.querySelectorAll(".modal-backdrop")).every((m) => m.hidden)
  ) {
    document.body.classList.remove("modal-open");
  }
}

// ----------------------------------------------------------------------------
// WhatsApp Checkout Flow
// ----------------------------------------------------------------------------
function startCheckout() {
  if (state.cart.length === 0) return toast("Your bag is empty.", true);
  closeCartDrawer();
  if (!state.user) {
    state.pendingCheckoutAfterAuth = true;
    openAuthModal("login", "Please sign in with your mobile ID so we can save this order to your account.");
    return;
  }
  openCheckoutModal();
}

function openCheckoutModal() {
  document.getElementById("checkoutFormStep").hidden = false;
  document.getElementById("checkoutSuccessStep").hidden = true;
  document.getElementById("coName").value = state.user?.name || "";
  document.getElementById("coPhone").value = state.user?.mobile || "";
  document.getElementById("coAddress").value = state.user?.address || "";
  document.getElementById("coCity").value = state.user?.city || "";
  document.getElementById("coPincode").value = state.user?.pincode || "";
  document.getElementById("coNotes").value = "";

  const t = getCartTotals();
  document.getElementById("checkoutMiniSummary").innerHTML = `
    <span><strong>${state.cart.reduce((s, i) => s + i.qty, 0)} item(s)</strong> • Subtotal ${rupee(t.subtotal)}${t.discount > 0 ? ` • Saved ${rupee(t.discount)}` : ""} • Delivery ${t.delivery === 0 ? "FREE" : rupee(t.delivery)}</span>
    <strong style="font-size:1.08rem;color:var(--primary)">Total: ${rupee(t.total)}</strong>
  `;
  openModal("checkoutModal");
}

async function submitOrder(e) {
  e.preventDefault();
  const btn = document.getElementById("confirmOrderBtn");
  const paymentMethod = document.querySelector('input[name="payMethod"]:checked')?.value || "Cash on Delivery (COD)";
  const payload = {
    customerName: document.getElementById("coName").value.trim(),
    phone: document.getElementById("coPhone").value.trim(),
    address: document.getElementById("coAddress").value.trim(),
    city: document.getElementById("coCity").value.trim(),
    pincode: document.getElementById("coPincode").value.trim(),
    notes: document.getElementById("coNotes").value.trim(),
    paymentMethod,
    couponCode: state.appliedCoupon?.code || "",
    items: state.cart.map((i) => ({ productId: i.productId, variantLabel: i.variantLabel, qty: i.qty })),
  };

  btn.disabled = true;
  btn.textContent = "Saving order & preparing WhatsApp...";
  try {
    const res = await api("orders", { method: "POST", body: JSON.stringify(payload) });
    state.user = res.user;
    state.cart = [];
    state.appliedCoupon = null;
    saveJSON(CART_KEY, []);
    document.getElementById("cartCouponInput").value = "";
    document.getElementById("couponFeedback").hidden = true;
    updateCartBadge();
    updateCartUI();

    document.getElementById("confirmedOrderId").textContent = res.order.orderId;
    document.getElementById("confirmedWaLink").href = res.whatsappUrl;
    document.getElementById("checkoutFormStep").hidden = true;
    document.getElementById("checkoutSuccessStep").hidden = false;

    // Open WhatsApp automatically in new tab
    window.open(res.whatsappUrl, "_blank", "noopener");
    toast(`Order ${res.order.orderId} saved! Redirecting to WhatsApp...`);
  } catch (err) {
    toast(err.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = "Confirm & Send Order on WhatsApp";
  }
}

// ----------------------------------------------------------------------------
// Customer Account Page ("Their Own Page": Most Ordered, History, Reorder)
// ----------------------------------------------------------------------------
async function openAccountView() {
  showView("account");
  window.scrollTo({ top: 0, behavior: "smooth" });
  document.getElementById("mostOrderedGrid").innerHTML = `<p style="color:var(--muted)">Loading your orders...</p>`;
  document.getElementById("myOrdersList").innerHTML = "";

  try {
    const data = await api("account/dashboard");
    state.user = data.user;
    const { user, orders, insights } = data;
    updateAuthNavUI();

    const initials = (user.name || "S").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
    document.getElementById("accountAvatar").textContent = initials;
    document.getElementById("accountNameHeading").textContent = `Hello, ${user.name}`;
    document.getElementById("accountMobileSub").textContent = `Mobile ID: +91 ${user.mobile} • Member since ${fmtDate(user.joinedAt)}`;

    document.getElementById("kpiMyOrders").textContent = String(insights.totalOrders);
    document.getElementById("kpiMySpent").textContent = rupee(insights.totalSpent);
    document.getElementById("kpiMyFav").textContent = insights.favoriteProduct || "—";
    document.getElementById("kpiMySaved").textContent = rupee(insights.totalSaved);

    // Most Ordered
    const moEl = document.getElementById("mostOrderedGrid");
    if (!insights.mostOrdered.length) {
      moEl.innerHTML = `<p style="color:var(--muted);grid-column:1/-1">Place your first order to see your most-loved products appear here automatically!</p>`;
    } else {
      moEl.innerHTML = insights.mostOrdered
        .slice(0, 6)
        .map(
          (m) => `
          <div class="mini-prod-card">
            <div class="mini-prod-top">
              <img src="${esc(m.image || "/images/star-glow-soap.jpg")}" alt="${esc(m.name)}" />
              <div>
                <strong>${esc(m.name)}</strong>
                <span>${esc(m.variantLabel)} • ${rupee(m.price)}</span>
              </div>
            </div>
            <div class="mini-prod-stats">Ordered ${m.totalQty} time(s) • Last: ${fmtDate(m.lastOrderedAt)}</div>
            <button type="button" class="btn btn-secondary" data-buy-again-pid="${esc(m.productId)}" data-buy-again-var="${esc(m.variantLabel)}">Buy Again</button>
          </div>`
        )
        .join("");

      moEl.querySelectorAll("[data-buy-again-pid]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const prod = state.products.find((p) => p.id === btn.getAttribute("data-buy-again-pid"));
          if (!prod) return;
          const vIdx = Math.max(0, prod.variants.findIndex((v) => v.label === btn.getAttribute("data-buy-again-var")));
          addToCart(prod.id, vIdx);
          openCartDrawer();
        });
      });
    }

    // Previously Ordered
    const ordEl = document.getElementById("myOrdersList");
    if (!orders.length) {
      ordEl.innerHTML = `<p style="color:var(--muted)">You haven't placed any orders yet. Use <strong>FIRST50</strong> for ₹50 off your first order above ₹299!</p>`;
    } else {
      ordEl.innerHTML = orders
        .map(
          (o) => `
          <article class="order-card">
            <div class="order-card-head">
              <div>
                <div class="order-id">${esc(o.orderId)}</div>
                <div class="order-date">${fmtDateTime(o.createdAt)} • ${esc(o.paymentMethod || "COD")}</div>
              </div>
              <span class="status-pill status-${esc(o.status)}">${esc(o.status)}</span>
            </div>
            <div class="order-items-mini">
              ${(o.items || []).map((i) => `<div>• <strong>${esc(i.name)}</strong> (${esc(i.variantLabel)}) × ${i.qty} — ${rupee(i.lineTotal)}</div>`).join("")}
            </div>
            <div class="order-card-foot">
              <div>
                <strong>Total: ${rupee(o.total)}</strong>
                ${o.couponCode ? `<span style="color:var(--emerald);margin-left:0.5rem;font-weight:600">Coupon ${esc(o.couponCode)} (-${rupee(o.couponDiscount)})</span>` : ""}
              </div>
              <div class="order-card-actions">
                <button type="button" class="btn btn-secondary" data-reorder-id="${esc(o.orderId)}">Reorder All</button>
                <a class="btn btn-ghost" href="https://wa.me/${state.settings.whatsappNumber}?text=${encodeURIComponent(`Hi Star Natural Soap! Status update for Order ${o.orderId} please.`)}" target="_blank" rel="noopener">Track on WhatsApp</a>
              </div>
            </div>
          </article>`
        )
        .join("");

      ordEl.querySelectorAll("[data-reorder-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const found = orders.find((x) => x.orderId === btn.getAttribute("data-reorder-id"));
          if (!found) return;
          for (const item of found.items || []) {
            const prod = state.products.find((p) => p.id === item.productId);
            if (!prod) continue;
            const vIdx = Math.max(0, prod.variants.findIndex((v) => v.label === item.variantLabel));
            addToCart(prod.id, vIdx, item.qty);
          }
          openCartDrawer();
        });
      });
    }

    // Wishlist
    const wEl = document.getElementById("wishlistGrid");
    const wishedProds = state.products.filter((p) => state.wishlist.includes(p.id));
    if (!wishedProds.length) {
      wEl.innerHTML = `<p style="color:var(--muted)">Tap the heart icon on any product to save it here.</p>`;
    } else {
      wEl.innerHTML = wishedProds
        .map(
          (p) => `
          <div class="mini-prod-card">
            <div class="mini-prod-top">
              <img src="${esc(p.image)}" alt="${esc(p.name)}" />
              <div><strong>${esc(p.name)}</strong><span>From ${rupee(p.variants[0]?.price)}</span></div>
            </div>
            <button type="button" class="btn btn-primary" data-wish-add="${esc(p.id)}">Add to Bag</button>
          </div>`
        )
        .join("");
      wEl.querySelectorAll("[data-wish-add]").forEach((btn) => {
        btn.addEventListener("click", () => {
          addToCart(btn.getAttribute("data-wish-add"), 0);
          openCartDrawer();
        });
      });
    }
  } catch (err) {
    toast(err.message, true);
  }
}

async function saveProfile(e) {
  e.preventDefault();
  try {
    const res = await api("account/profile", {
      method: "PUT",
      body: JSON.stringify({
        name: document.getElementById("profName").value.trim(),
        email: document.getElementById("profEmail").value.trim(),
        address: document.getElementById("profAddress").value.trim(),
        city: document.getElementById("profCity").value.trim(),
        pincode: document.getElementById("profPincode").value.trim(),
      }),
    });
    state.user = res.user;
    document.getElementById("editProfileCard").hidden = true;
    toast("Profile saved to database!");
    openAccountView();
  } catch (err) {
    toast(err.message, true);
  }
}

// ----------------------------------------------------------------------------
// Admin Portal (Database Analytics, Orders, Customers, Products, Coupons)
// ----------------------------------------------------------------------------
function handleAdminEntry() {
  if (state.user?.role === "admin") {
    openAdminView();
  } else {
    state.pendingAdminAfterAuth = true;
    openAuthModal("login", "Sign in with the Star Natural Soap Admin mobile ID to open the Admin Portal.");
  }
}

async function openAdminView() {
  showView("admin");
  window.scrollTo({ top: 0, behavior: "smooth" });
  await loadAdminOverview();
}

function switchAdminTab(tab) {
  state.adminTab = tab;
  document.querySelectorAll(".admin-tab").forEach((t) => t.classList.toggle("active", t.getAttribute("data-admin-tab") === tab));
  document.getElementById("adminPaneOverview").hidden = tab !== "overview";
  document.getElementById("adminPaneOrders").hidden = tab !== "orders";
  document.getElementById("adminPaneCustomers").hidden = tab !== "customers";
  document.getElementById("adminPaneProducts").hidden = tab !== "products";
  document.getElementById("adminPaneCoupons").hidden = tab !== "coupons";
}

async function loadAdminOverview() {
  try {
    const data = await api("admin/overview");
    state.adminData = data;
    document.getElementById("admRevenue").textContent = rupee(data.stats.totalRevenue);
    document.getElementById("admOrders").textContent = String(data.stats.totalOrders);
    document.getElementById("admPending").textContent = String(data.stats.pendingOrders);
    document.getElementById("admCustomers").textContent = String(data.stats.totalCustomers);
    document.getElementById("admAov").textContent = rupee(data.stats.avgOrderValue);

    // Top products bar chart
    const topEl = document.getElementById("admTopProducts");
    if (!data.topProducts.length) {
      topEl.innerHTML = `<p style="color:var(--muted)">No orders yet — product rankings will appear automatically after the first order.</p>`;
    } else {
      const maxQty = Math.max(...data.topProducts.map((p) => p.qty), 1);
      topEl.innerHTML = data.topProducts
        .map(
          (p) => `
          <div>
            <div class="bar-row-top"><span>${esc(p.name)}</span><span>${p.qty} sold • ${rupee(p.revenue)}</span></div>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.round((p.qty / maxQty) * 100)}%"></div></div>
          </div>`
        )
        .join("");
    }

    // Recent orders
    const recEl = document.getElementById("admRecentOrders");
    if (!data.orders.length) {
      recEl.innerHTML = `<p style="color:var(--muted)">No orders recorded yet.</p>`;
    } else {
      recEl.innerHTML = data.orders
        .slice(0, 6)
        .map(
          (o) => `
          <div class="compact-row">
            <div><strong>${esc(o.orderId)}</strong><br/><span style="color:var(--muted);font-size:0.78rem">${esc(o.customerName)} • +91 ${esc(o.mobile)}</span></div>
            <div style="text-align:right"><strong>${rupee(o.total)}</strong><br/><span class="status-pill status-${esc(o.status)}">${esc(o.status)}</span></div>
          </div>`
        )
        .join("");
    }

    renderAdminOrders();
    renderAdminUsers();
    renderAdminProducts();
    renderAdminCoupons();
  } catch (err) {
    toast(err.message, true);
  }
}

function renderAdminOrders() {
  if (!state.adminData) return;
  const q = (document.getElementById("admOrderSearch")?.value || "").trim().toLowerCase();
  const st = document.getElementById("admOrderStatusFilter")?.value || "all";
  let list = state.adminData.orders || [];
  if (st !== "all") list = list.filter((o) => o.status === st);
  if (q) list = list.filter((o) => `${o.orderId} ${o.customerName} ${o.mobile} ${o.city}`.toLowerCase().includes(q));

  const tbody = document.getElementById("admOrdersTbody");
  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:2rem">No orders match this filter.</td></tr>`;
    return;
  }

  tbody.innerHTML = list
    .map(
      (o) => `
      <tr>
        <td><strong>${esc(o.orderId)}</strong><br/><span style="color:var(--muted);font-size:0.74rem">${fmtDateTime(o.createdAt)}</span></td>
        <td><strong>${esc(o.customerName)}</strong><br/><span style="color:var(--muted);font-size:0.76rem">+91 ${esc(o.mobile)} • ${esc(o.city || "")}</span></td>
        <td style="font-size:0.78rem">${(o.items || []).map((i) => `${esc(i.name)} (${esc(i.variantLabel)}) ×${i.qty}`).join("<br/>")}</td>
        <td><strong>${rupee(o.total)}</strong><br/><span style="color:var(--muted);font-size:0.72rem">${o.deliveryCharge === 0 ? "Free ship" : "₹50 ship"}</span></td>
        <td>${o.couponCode ? `<code>${esc(o.couponCode)}</code><br/><span style="color:var(--emerald);font-size:0.74rem">-${rupee(o.couponDiscount)}</span>` : "—"}</td>
        <td>
          <select data-ord-status="${esc(o.orderId)}">
            ${["Pending", "Confirmed", "Packed", "Shipped", "Delivered", "Cancelled"]
              .map((s) => `<option value="${s}"${o.status === s ? " selected" : ""}>${s}</option>`)
              .join("")}
          </select>
        </td>
        <td>
          <a class="btn btn-secondary" style="padding:0.35rem 0.7rem;font-size:0.75rem" href="https://wa.me/91${esc(o.phone || o.mobile)}?text=${encodeURIComponent(`Hello ${o.customerName}, update for your Star Natural Soap Order ${o.orderId}: status is now ${o.status}.`)}" target="_blank" rel="noopener">WhatsApp</a>
        </td>
      </tr>`
    )
    .join("");

  tbody.querySelectorAll("[data-ord-status]").forEach((sel) => {
    sel.addEventListener("change", async () => {
      const orderId = sel.getAttribute("data-ord-status");
      try {
        await api(`admin/orders/${encodeURIComponent(orderId)}`, {
          method: "PATCH",
          body: JSON.stringify({ status: sel.value }),
        });
        toast(`Order ${orderId} updated to ${sel.value}`);
        await loadAdminOverview();
      } catch (err) {
        toast(err.message, true);
      }
    });
  });
}

function renderAdminUsers() {
  if (!state.adminData) return;
  const q = (document.getElementById("admUserSearch")?.value || "").trim().toLowerCase();
  let list = state.adminData.users || [];
  if (q) list = list.filter((u) => `${u.name} ${u.mobile} ${u.city}`.toLowerCase().includes(q));
  const tbody = document.getElementById("admUsersTbody");
  tbody.innerHTML = list
    .map(
      (u) => `
      <tr>
        <td><strong>${esc(u.name)}</strong>${u.role === "admin" ? ' <span class="status-pill status-Confirmed">Admin</span>' : ""}</td>
        <td>+91 ${esc(u.mobile)}</td>
        <td>${esc(u.city || "—")}</td>
        <td><strong>${u.orderCount || 0}</strong></td>
        <td><strong>${rupee(u.lifetimeSpend || 0)}</strong></td>
        <td>${esc(u.favoriteProduct || "—")}</td>
        <td style="font-size:0.76rem;color:var(--muted)">${fmtDateTime(u.lastLogin)}</td>
        <td><a class="btn btn-ghost" style="padding:0.32rem 0.65rem;font-size:0.74rem" href="https://wa.me/91${esc(u.mobile)}" target="_blank" rel="noopener">Chat</a></td>
      </tr>`
    )
    .join("");
}

function renderAdminProducts() {
  if (!state.adminData) return;
  const el = document.getElementById("admProductsList");
  el.innerHTML = (state.adminData.products || [])
    .map(
      (p) => `
      <div class="adm-item-card">
        <div class="adm-item-head">
          <img src="${esc(p.image)}" alt="${esc(p.name)}" />
          <div>
            <strong>${esc(p.name)}</strong>
            <span>${esc(catLabel(p.category))} • Stock: ${p.stock ?? 50} • ${p.active !== false ? "Live" : "Hidden"}</span>
          </div>
        </div>
        <div class="adm-variants">${(p.variants || []).map((v) => `<span>${esc(v.label)}: ${rupee(v.price)}</span>`).join("")}</div>
        <div class="adm-card-actions">
          <button type="button" class="btn btn-secondary" style="flex:1;padding:0.45rem" data-edit-prod="${esc(p.id)}">Edit Price / Info</button>
          <button type="button" class="btn btn-outline-danger" style="padding:0.45rem 0.75rem" data-del-prod="${esc(p.id)}">Delete</button>
        </div>
      </div>`
    )
    .join("");

  el.querySelectorAll("[data-edit-prod]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const prod = state.adminData.products.find((x) => x.id === btn.getAttribute("data-edit-prod"));
      openProductEditor(prod);
    });
  });
  el.querySelectorAll("[data-del-prod]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.getAttribute("data-del-prod");
      if (!confirm("Delete this product from the store database?")) return;
      try {
        await api(`admin/products/${encodeURIComponent(id)}`, { method: "DELETE" });
        toast("Product deleted.");
        await refreshPublicAndAdmin();
      } catch (err) {
        toast(err.message, true);
      }
    });
  });
}

function openProductEditor(prod) {
  document.getElementById("admProdModalTitle").textContent = prod ? `Edit — ${prod.name}` : "Add New Herbal Product";
  document.getElementById("apId").value = prod?.id || "";
  document.getElementById("apName").value = prod?.name || "";
  document.getElementById("apCategory").value = prod?.category || "soaps";
  document.getElementById("apBadge").value = prod?.badge || "";
  document.getElementById("apStock").value = prod?.stock ?? 50;
  document.getElementById("apImage").value = prod?.image || "/images/star-glow-soap.jpg";
  document.getElementById("apShortDesc").value = prod?.shortDesc || "";
  document.getElementById("apIngredients").value = (prod?.ingredients || []).join(", ");
  document.getElementById("apSkinType").value = prod?.skinType || "All Skin Types";
  document.getElementById("apFeatured").checked = Boolean(prod?.featured);
  document.getElementById("apActive").checked = prod ? prod.active !== false : true;
  document.getElementById("apVariants").value = (prod?.variants || [{ label: "100 g Bar", price: 200, mrp: 250 }])
    .map((v) => `${v.label} | ${v.price} | ${v.mrp || Math.round(v.price * 1.2)}`)
    .join("\n");
  openModal("admProductModal");
}

async function saveAdminProduct(e) {
  e.preventDefault();
  const variants = document
    .getElementById("apVariants")
    .value.split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [label, price, mrp] = line.split("|").map((x) => x.trim());
      return { label: label || "Standard", price: Number(price || 100), mrp: Number(mrp || price || 120) };
    });

  const product = {
    id: document.getElementById("apId").value.trim() || undefined,
    name: document.getElementById("apName").value.trim(),
    category: document.getElementById("apCategory").value,
    badge: document.getElementById("apBadge").value.trim(),
    stock: Number(document.getElementById("apStock").value || 0),
    image: document.getElementById("apImage").value.trim(),
    shortDesc: document.getElementById("apShortDesc").value.trim(),
    fullDesc: document.getElementById("apShortDesc").value.trim(),
    ingredients: document.getElementById("apIngredients").value.split(",").map((s) => s.trim()).filter(Boolean),
    skinType: document.getElementById("apSkinType").value.trim(),
    featured: document.getElementById("apFeatured").checked,
    active: document.getElementById("apActive").checked,
    variants,
  };

  try {
    await api("admin/products", { method: "PUT", body: JSON.stringify({ product }) });
    closeModal("admProductModal");
    toast(`${product.name} saved to database!`);
    await refreshPublicAndAdmin();
  } catch (err) {
    toast(err.message, true);
  }
}

function renderAdminCoupons() {
  if (!state.adminData) return;
  const el = document.getElementById("admCouponsList");
  el.innerHTML = (state.adminData.coupons || [])
    .map(
      (c) => `
      <div class="adm-item-card">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <strong style="font-size:1.1rem;color:var(--primary)">${esc(c.code)}</strong>
          <span class="status-pill ${c.active !== false ? "status-Delivered" : "status-Cancelled"}">${c.active !== false ? "Active" : "Paused"}</span>
        </div>
        <div style="font-weight:700;font-size:0.88rem">${esc(c.title)}</div>
        <div style="font-size:0.78rem;color:var(--muted)">${esc(c.description)} • Min above ₹${c.minOrder}</div>
        <div class="adm-card-actions">
          <button type="button" class="btn btn-secondary" style="flex:1;padding:0.45rem" data-edit-coupon="${esc(c.code)}">Edit</button>
          <button type="button" class="btn btn-outline-danger" style="padding:0.45rem 0.75rem" data-del-coupon="${esc(c.code)}">Delete</button>
        </div>
      </div>`
    )
    .join("");

  el.querySelectorAll("[data-edit-coupon]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const c = state.adminData.coupons.find((x) => x.code === btn.getAttribute("data-edit-coupon"));
      openCouponEditor(c);
    });
  });
  el.querySelectorAll("[data-del-coupon]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const code = btn.getAttribute("data-del-coupon");
      if (!confirm(`Delete coupon ${code}?`)) return;
      try {
        await api(`admin/coupons/${encodeURIComponent(code)}`, { method: "DELETE" });
        toast(`Coupon ${code} deleted.`);
        await refreshPublicAndAdmin();
      } catch (err) {
        toast(err.message, true);
      }
    });
  });
}

function openCouponEditor(c) {
  document.getElementById("admCouponModalTitle").textContent = c ? `Edit Coupon — ${c.code}` : "Create Coupon Code";
  document.getElementById("acCode").value = c?.code || "";
  document.getElementById("acTitle").value = c?.title || "";
  document.getElementById("acDesc").value = c?.description || "";
  document.getElementById("acType").value = c?.type || "flat";
  document.getElementById("acValue").value = c?.value ?? 69;
  document.getElementById("acMinOrder").value = c?.minOrder ?? 499;
  document.getElementById("acMaxDiscount").value = c?.maxDiscount ?? 69;
  document.getElementById("acFirstOnly").checked = Boolean(c?.firstOrderOnly);
  document.getElementById("acFeatured").checked = Boolean(c?.featured);
  document.getElementById("acActive").checked = c ? c.active !== false : true;
  openModal("admCouponModal");
}

async function saveAdminCoupon(e) {
  e.preventDefault();
  const coupon = {
    code: document.getElementById("acCode").value.trim().toUpperCase(),
    title: document.getElementById("acTitle").value.trim(),
    description: document.getElementById("acDesc").value.trim(),
    type: document.getElementById("acType").value,
    value: Number(document.getElementById("acValue").value || 0),
    minOrder: Number(document.getElementById("acMinOrder").value || 0),
    maxDiscount: Number(document.getElementById("acMaxDiscount").value || 0),
    firstOrderOnly: document.getElementById("acFirstOnly").checked,
    featured: document.getElementById("acFeatured").checked,
    active: document.getElementById("acActive").checked,
  };
  try {
    await api("admin/coupons", { method: "PUT", body: JSON.stringify({ coupon }) });
    closeModal("admCouponModal");
    toast(`Coupon ${coupon.code} saved!`);
    await refreshPublicAndAdmin();
  } catch (err) {
    toast(err.message, true);
  }
}

async function refreshPublicAndAdmin() {
  const pub = await api("storefront");
  state.products = pub.products || [];
  state.coupons = pub.coupons || [];
  renderProducts();
  renderCouponsStrip();
  renderQuickCoupons();
  await loadAdminOverview();
}

function exportOrdersCsv() {
  const orders = state.adminData?.orders || [];
  if (!orders.length) return toast("No orders to export yet.", true);
  const headers = ["OrderID", "Date", "Customer", "Mobile", "City", "Pincode", "Items", "Subtotal", "Coupon", "Discount", "Delivery", "Total", "Status"];
  const rows = orders.map((o) => [
    o.orderId,
    o.createdAt,
    o.customerName,
    o.mobile,
    o.city,
    o.pincode,
    (o.items || []).map((i) => `${i.name} (${i.variantLabel}) x${i.qty}`).join("; "),
    o.subtotal,
    o.couponCode || "",
    o.couponDiscount || 0,
    o.deliveryCharge,
    o.total,
    o.status,
  ]);
  const csv = [headers, ...rows].map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `star-natural-soap-orders-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  toast("Orders CSV downloaded!");
}
