import { getStore } from "@netlify/blobs";
import crypto from "node:crypto";

// ---------------------------------------------------------------------------
// Star Natural Soap — Serverless API & Cloud Database (Netlify Functions v2)
// Backed by @netlify/blobs with strong consistency.
// All auth checks, pricing, coupon math, and admin mutations execute server-side.
// ---------------------------------------------------------------------------

const STORE_OPTIONS = { consistency: "strong" };
const usersStore = () => getStore({ name: "sns-users", ...STORE_OPTIONS });
const sessionsStore = () => getStore({ name: "sns-sessions", ...STORE_OPTIONS });
const ordersStore = () => getStore({ name: "sns-orders", ...STORE_OPTIONS });
const configStore = () => getStore({ name: "sns-config", ...STORE_OPTIONS });

const WHATSAPP_NUMBER = "919081294043";
const DELIVERY_FEE = 50;
const FREE_DELIVERY_THRESHOLD = 799; // Orders strictly above ₹799 (i.e. >= ₹800) ship free
const ADMIN_MOBILE = (Netlify.env.get("ADMIN_MOBILE") || "9081294043").replace(/\D/g, "").slice(-10);
const ADMIN_PASSWORD_SEED = Netlify.env.get("ADMIN_PASSWORD") || "star90"; // 6-char default; override via Netlify env var
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

// ---------------------------------------------------------------------------
// Default Seed Catalog (matches user's products & exact prices; editable in Admin)
// ---------------------------------------------------------------------------
const SEED_PRODUCTS = [
  {
    id: "star-glow-soap",
    name: "Star Glow Soap",
    category: "soaps",
    badge: "Bestseller",
    concerns: ["glow", "dry", "normal"],
    shortDesc: "Our signature radiance bar infused with saffron strands, rose petals & sandalwood.",
    fullDesc:
      "Handcrafted in small batches using cold-process botanical oils, pure Kashmiri saffron threads, damask rose petals, and warm sandalwood. Gently lifts dullness, softens uneven texture, and leaves skin luminous with every bath.",
    ingredients: ["Saffron Strands", "Damask Rose", "Sandalwood", "Cold-Pressed Coconut Oil", "Shea Butter", "Vitamin E"],
    howToUse: "Lather gently between wet palms and massage over face and body in circular motions for 30 seconds. Rinse with lukewarm water and pat dry.",
    skinType: "All Skin Types • Dull Skin",
    weight: "100 g bar",
    image: "/images/star-glow-soap.jpg",
    rating: 4.9,
    reviewsCount: 186,
    stock: 60,
    featured: true,
    active: true,
    variants: [{ label: "100 g Bar", price: 299, mrp: 360 }],
  },
  {
    id: "honey-soap",
    name: "Honey Soap",
    category: "soaps",
    badge: "Pure Raw",
    concerns: ["dry", "glow", "normal"],
    shortDesc: "Deeply moisturizing cold-process soap enriched with raw forest honey & chamomile.",
    fullDesc:
      "Rich golden humectant honey draws moisture deep into thirsty skin while calming chamomile extracts soothe dryness and irritation. Creates a velvety, cream-soft lather without stripping your natural barrier.",
    ingredients: ["Raw Forest Honey", "Chamomile Extract", "Sweet Almond Oil", "Olive Oil", "Glycerin"],
    howToUse: "Massage creamy lather onto damp skin daily. Ideal for morning and evening cleansing on face and body.",
    skinType: "Dry & Sensitive Skin",
    weight: "100 g bar",
    image: "/images/honey-soap.jpg",
    rating: 4.8,
    reviewsCount: 142,
    stock: 55,
    featured: true,
    active: true,
    variants: [{ label: "100 g Bar", price: 200, mrp: 250 }],
  },
  {
    id: "charcoal-multani-soap",
    name: "Charcoal & Multani Mitti Soap",
    category: "soaps",
    badge: "Deep Detox",
    concerns: ["oily", "detox", "normal"],
    shortDesc: "Activated bamboo charcoal paired with cooling Multani Mitti to unclog pores.",
    fullDesc:
      "Dual-clay purifying soap formulated to pull out excess sebum, pollution buildup, and stubborn blackheads while traditional fuller's earth (Multani Mitti) tightens pores and balances oil without over-drying.",
    ingredients: ["Activated Bamboo Charcoal", "Multani Mitti Clay", "Tea Tree Oil", "Neem Extract", "Coconut Oil"],
    howToUse: "Work into a soft lather and focus on T-zone, forehead, and acne-prone areas. Rinse thoroughly with cool water.",
    skinType: "Oily & Acne-Prone Skin",
    weight: "100 g bar",
    image: "/images/charcoal-soap.jpg",
    rating: 4.9,
    reviewsCount: 164,
    stock: 48,
    featured: true,
    active: true,
    variants: [{ label: "100 g Bar", price: 250, mrp: 310 }],
  },
  {
    id: "besan-soap",
    name: "Besan Soap",
    category: "soaps",
    badge: "Traditional",
    concerns: ["glow", "oily", "normal"],
    shortDesc: "Heritage gram flour & raw turmeric ubtan bar for gentle tan removal and glow.",
    fullDesc:
      "Inspired by timeless Indian home ubtan rituals. Fine roasted besan gently exfoliates dead skin cells while haldi (turmeric) brightens sun-tanned, tired skin for an unmistakable natural clarity.",
    ingredients: ["Roasted Besan (Gram Flour)", "Wild Turmeric", "Sandalwood Powder", "Sesame Oil", "Raw Milk Extract"],
    howToUse: "Massage gently across damp face and arms to remove tan and dead cells. Rinse well and follow with a light moisturizer.",
    skinType: "Normal & Combination Skin",
    weight: "100 g bar",
    image: "/images/besan-soap.jpg",
    rating: 4.7,
    reviewsCount: 98,
    stock: 70,
    featured: false,
    active: true,
    variants: [{ label: "100 g Bar", price: 180, mrp: 225 }],
  },
  {
    id: "aloe-vera-soap",
    name: "Aloe Vera Soap",
    category: "soaps",
    badge: "Cooling",
    concerns: ["dry", "oily", "normal"],
    shortDesc: "Soothing translucent green aloe gel bar for daily freshness and sun-calm relief.",
    fullDesc:
      "Crafted with freshly cold-extracted aloe vera leaf pulp to instantly cool, calm redness, and restore lasting hydration. Mild enough for everyday face cleansing, even after sunny outdoor days.",
    ingredients: ["Pure Aloe Vera Pulp", "Cucumber Hydrosol", "Basil (Tulsi) Extract", "Vegetable Glycerin", "Vitamin E"],
    howToUse: "Use daily on damp skin during morning or post-sun shower for instant cooling freshness.",
    skinType: "All Skin Types • Sensitive",
    weight: "100 g bar",
    image: "/images/aloe-vera-soap.jpg",
    rating: 4.8,
    reviewsCount: 119,
    stock: 65,
    featured: false,
    active: true,
    variants: [{ label: "100 g Bar", price: 220, mrp: 270 }],
  },
  {
    id: "milk-soap",
    name: "Milk Soap",
    category: "soaps",
    badge: "Ultra Gentle",
    concerns: ["dry", "glow", "normal"],
    shortDesc: "Velvety creamy milk & colloidal oat soap for baby-soft, nourished skin.",
    fullDesc:
      "Slow-cured with farm-fresh milk proteins, finely milled oats, and jasmine blossom oil. Gently cleanses delicate skin while replenishing natural lipids for silky smooth touch all day long.",
    ingredients: ["Fresh Milk Proteins", "Colloidal Oatmeal", "Shea Butter", "Sweet Almond Oil", "Jasmine Essence"],
    howToUse: "Lather softly in wet hands and apply smoothly to face and body. Rinse gently with cool or lukewarm water.",
    skinType: "Dry, Delicate & Sensitive Skin",
    weight: "100 g bar",
    image: "/images/milk-soap.jpg",
    rating: 4.8,
    reviewsCount: 131,
    stock: 50,
    featured: true,
    active: true,
    variants: [{ label: "100 g Bar", price: 240, mrp: 295 }],
  },
  {
    id: "herbal-hair-oil",
    name: "Herbal Hair Oil",
    category: "hair-oil",
    badge: "Root Strength",
    concerns: ["hair", "normal"],
    shortDesc: "Slow-infused Ayurvedic blend of Bhringraj, Amla, Hibiscus & Almond oil.",
    fullDesc:
      "Prepared via traditional slow herbal infusion to preserve potent nutrients. Strengthens hair follicles from the root, curbs hair fall, deeply nourishes dry scalps, and restores glossy natural volume.",
    ingredients: ["Bhringraj", "Amla Berry", "Red Hibiscus", "Brahmi", "Rosemary", "Cold-Pressed Sesame & Almond Oil"],
    howToUse: "Warm a few drops, massage gently onto scalp with fingertips for 10 minutes. Leave overnight or for 2 hours, then wash with Star Herbal Shampoo.",
    skinType: "All Hair Types • Hair Fall Control",
    weight: "100 ml / 200 ml / 500 ml",
    image: "/images/herbal-hair-oil.jpg",
    rating: 4.9,
    reviewsCount: 215,
    stock: 80,
    featured: true,
    active: true,
    variants: [
      { label: "100 ml", price: 110, mrp: 140 },
      { label: "200 ml", price: 180, mrp: 240 },
      { label: "500 ml", price: 499, mrp: 620 },
    ],
  },
  {
    id: "herbal-shampoo",
    name: "Herbal Shampoo",
    category: "shampoo",
    badge: "Sulfate-Free",
    concerns: ["hair", "detox"],
    shortDesc: "Gentle Reetha, Shikakai & Neem cleanser for silky, bouncy, dandruff-free hair.",
    fullDesc:
      "Zero sulfates, zero parabens, zero harsh silicones. Naturally foaming soapnut (Reetha) cleanses oil and buildup while Shikakai detangles and Neem keeps the scalp calm, flake-free, and healthy.",
    ingredients: ["Reetha (Soapnut)", "Shikakai", "Neem Leaf", "Aloe Vera Juice", "Amla Extract", "Bhringraj"],
    howToUse: "Apply evenly onto wet scalp and hair length. Massage into a mild herbal lather for 1–2 minutes and rinse cleanly. Use 2–3 times weekly.",
    skinType: "All Hair Types • Gentle Daily Care",
    weight: "100 ml / 200 ml / 500 ml",
    image: "/images/herbal-shampoo.jpg",
    rating: 4.8,
    reviewsCount: 174,
    stock: 75,
    featured: true,
    active: true,
    variants: [
      { label: "100 ml", price: 150, mrp: 195 },
      { label: "200 ml", price: 249, mrp: 320 },
      { label: "500 ml", price: 450, mrp: 580 },
    ],
  },
];

const SEED_COUPONS = [
  {
    code: "STAR69",
    title: "Flat ₹69 Off",
    description: "Save flat ₹69 on shopping above ₹499",
    type: "flat",
    value: 69,
    minOrder: 499,
    maxDiscount: 69,
    firstOrderOnly: false,
    active: true,
    featured: true,
  },
  {
    code: "FIRST50",
    title: "₹50 Welcome Gift",
    description: "Flat ₹50 off on your very first order above ₹299",
    type: "flat",
    value: 50,
    minOrder: 299,
    maxDiscount: 50,
    firstOrderOnly: true,
    active: true,
    featured: false,
  },
  {
    code: "FREESHIP",
    title: "Free Delivery",
    description: "Waive the ₹50 shipping charge on orders above ₹399",
    type: "freeship",
    value: 50,
    minOrder: 399,
    maxDiscount: 50,
    firstOrderOnly: false,
    active: true,
    featured: false,
  },
  {
    code: "NATURAL15",
    title: "15% Herbal Savings",
    description: "15% off (up to ₹150) on orders above ₹699",
    type: "percent",
    value: 15,
    minOrder: 699,
    maxDiscount: 150,
    firstOrderOnly: false,
    active: true,
    featured: false,
  },
  {
    code: "GLOW100",
    title: "Flat ₹100 Off",
    description: "Flat ₹100 off on ritual orders above ₹999",
    type: "flat",
    value: 100,
    minOrder: 999,
    maxDiscount: 100,
    firstOrderOnly: false,
    active: true,
    featured: true,
  },
];

// ---------------------------------------------------------------------------
// Crypto & Helper Utilities
// ---------------------------------------------------------------------------
function normalizeMobile(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  return digits;
}

function isValidMobile(m) {
  return /^[6-9]\d{9}$/.test(m);
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const derived = crypto.scryptSync(String(password), salt, 32).toString("hex");
  return { salt, hash: derived };
}

function verifyPassword(password, salt, expectedHash) {
  if (!salt || !expectedHash) return false;
  const derived = crypto.scryptSync(String(password), salt, 32);
  const expected = Buffer.from(expectedHash, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

function sanitizeUser(u) {
  if (!u) return null;
  const { passwordHash, salt, ...safe } = u;
  return safe;
}

function generateOrderId() {
  const now = new Date();
  const yymmdd = `${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  const rand = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `SNS-${yymmdd}-${rand}`;
}

async function ensureSeeded() {
  const cfg = configStore();
  const [products, coupons, adminUser] = await Promise.all([
    cfg.get("products", { type: "json" }),
    cfg.get("coupons", { type: "json" }),
    usersStore().get(`u:${ADMIN_MOBILE}`, { type: "json" }),
  ]);

  if (!products || !Array.isArray(products) || products.length === 0) {
    await cfg.setJSON("products", SEED_PRODUCTS);
  }
  if (!coupons || !Array.isArray(coupons) || coupons.length === 0) {
    await cfg.setJSON("coupons", SEED_COUPONS);
  }
  if (!adminUser) {
    const { salt, hash } = hashPassword(ADMIN_PASSWORD_SEED);
    await usersStore().setJSON(
      `u:${ADMIN_MOBILE}`,
      {
        mobile: ADMIN_MOBILE,
        name: "Star Natural Admin",
        email: "care@starnaturalsoap.in",
        role: "admin",
        address: "Star Natural Soap Studio",
        city: "Ahmedabad",
        pincode: "380001",
        passwordHash: hash,
        salt,
        joinedAt: new Date().toISOString(),
        lastLogin: new Date().toISOString(),
        totalOrders: 0,
        totalSpent: 0,
      },
      { onlyIfNew: true }
    );
  }
}

async function getSession(req) {
  const auth = req.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return null;
  const session = await sessionsStore().get(`s:${token}`, { type: "json" });
  if (!session) return null;
  if (session.expiresAt && session.expiresAt < Date.now()) {
    await sessionsStore().delete(`s:${token}`);
    return null;
  }
  const user = await usersStore().get(`u:${session.mobile}`, { type: "json" });
  if (!user) return null;
  return { token, session, user };
}

async function createSession(user) {
  const token = crypto.randomBytes(24).toString("hex");
  const session = {
    mobile: user.mobile,
    role: user.role || "customer",
    createdAt: Date.now(),
    expiresAt: Date.now() + SESSION_TTL_MS,
  };
  await sessionsStore().setJSON(`s:${token}`, session);
  return token;
}

async function listAllOrders() {
  const store = ordersStore();
  const { blobs } = await store.list({ prefix: "o:" });
  const results = await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" })));
  return results.filter(Boolean).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

async function listAllUsers() {
  const store = usersStore();
  const { blobs } = await store.list({ prefix: "u:" });
  const results = await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" })));
  return results.filter(Boolean).sort((a, b) => new Date(b.joinedAt) - new Date(a.joinedAt));
}

function evaluateCoupon(coupon, subtotal, userOrdersCount) {
  if (!coupon || !coupon.active) {
    return { valid: false, reason: "This coupon code is inactive or expired." };
  }
  if (coupon.firstOrderOnly && userOrdersCount > 0) {
    return { valid: false, reason: `${coupon.code} is valid only on your first order.` };
  }
  if (subtotal <= coupon.minOrder) {
    const needed = coupon.minOrder + 1 - subtotal;
    return {
      valid: false,
      reason: `Add ₹${needed} more to unlock ${coupon.code} (valid above ₹${coupon.minOrder}).`,
    };
  }
  const rawDelivery = subtotal > FREE_DELIVERY_THRESHOLD ? 0 : DELIVERY_FEE;
  if (coupon.type === "freeship") {
    if (rawDelivery === 0) {
      return { valid: false, reason: "Your order already qualifies for FREE delivery!" };
    }
    return { valid: true, discount: DELIVERY_FEE, waivesShipping: true };
  }
  if (coupon.type === "percent") {
    const pct = Math.round((subtotal * Number(coupon.value || 0)) / 100);
    const capped = coupon.maxDiscount ? Math.min(pct, Number(coupon.maxDiscount)) : pct;
    return { valid: true, discount: Math.min(capped, subtotal), waivesShipping: false };
  }
  const flat = Math.min(Number(coupon.value || 0), subtotal);
  return { valid: true, discount: flat, waivesShipping: false };
}

function buildUserOrderInsights(orders) {
  const productMap = new Map();
  let totalSpent = 0;
  let totalSaved = 0;
  for (const ord of orders) {
    if (ord.status !== "Cancelled") {
      totalSpent += Number(ord.total || 0);
      totalSaved += Number(ord.couponDiscount || 0) + (ord.subtotal > FREE_DELIVERY_THRESHOLD ? DELIVERY_FEE : 0);
    }
    for (const item of ord.items || []) {
      const key = `${item.productId}::${item.variantLabel}`;
      const existing = productMap.get(key) || {
        productId: item.productId,
        name: item.name,
        variantLabel: item.variantLabel,
        price: item.price,
        image: item.image,
        totalQty: 0,
        orderCount: 0,
        lastOrderedAt: ord.createdAt,
      };
      existing.totalQty += Number(item.qty || 1);
      existing.orderCount += 1;
      if (new Date(ord.createdAt) > new Date(existing.lastOrderedAt)) {
        existing.lastOrderedAt = ord.createdAt;
        existing.price = item.price;
      }
      productMap.set(key, existing);
    }
  }
  const mostOrdered = Array.from(productMap.values()).sort((a, b) => b.totalQty - a.totalQty || b.orderCount - a.orderCount);
  return {
    totalOrders: orders.length,
    totalSpent,
    totalSaved,
    favoriteProduct: mostOrdered[0]?.name || null,
    mostOrdered,
  };
}

// ---------------------------------------------------------------------------
// Main Request Router
// ---------------------------------------------------------------------------
export default async (req, context) => {
  try {
    await ensureSeeded();

    const url = new URL(req.url);
    const path = url.pathname.replace(/^\/api\/?/, "").replace(/\/+$/, "");
    const method = req.method.toUpperCase();

    // 1. Health check
    if (path === "health" && method === "GET") {
      return json({ ok: true, service: "star-natural-soap-api", db: "netlify-blobs", ts: new Date().toISOString() });
    }

    // 2. Public Storefront Bootstrap (Products, Active Coupons, Settings)
    if (path === "storefront" && method === "GET") {
      const cfg = configStore();
      const [products, coupons] = await Promise.all([
        cfg.get("products", { type: "json" }),
        cfg.get("coupons", { type: "json" }),
      ]);
      const activeProducts = (products || SEED_PRODUCTS).filter((p) => p.active !== false);
      const activeCoupons = (coupons || SEED_COUPONS).filter((c) => c.active !== false);
      return json({
        products: activeProducts,
        coupons: activeCoupons,
        settings: {
          brandName: "Star Natural Soap",
          whatsappNumber: WHATSAPP_NUMBER,
          whatsappDisplay: "+91 90812 94043",
          deliveryFee: DELIVERY_FEE,
          freeDeliveryThreshold: FREE_DELIVERY_THRESHOLD,
        },
      });
    }

    // 3. Auth: Signup (POST /api/auth/signup)
    if (path === "auth/signup" && method === "POST") {
      const body = await req.json().catch(() => ({}));
      const name = String(body.name || "").trim();
      const mobile = normalizeMobile(body.mobile);
      const password = String(body.password || "");
      const email = String(body.email || "").trim();

      if (name.length < 2) return json({ error: "Please enter your full name." }, 400);
      if (!isValidMobile(mobile)) return json({ error: "Please enter a valid 10-digit Indian mobile number." }, 400);
      if (password.length < 6) return json({ error: "Password must be at least 6 characters long." }, 400);

      const { salt, hash } = hashPassword(password);
      const now = new Date().toISOString();
      const newUser = {
        mobile,
        name,
        email,
        role: "customer",
        address: String(body.address || "").trim(),
        city: String(body.city || "").trim(),
        pincode: String(body.pincode || "").trim(),
        passwordHash: hash,
        salt,
        joinedAt: now,
        lastLogin: now,
        totalOrders: 0,
        totalSpent: 0,
      };

      const res = await usersStore().setJSON(`u:${mobile}`, newUser, { onlyIfNew: true });
      if (!res.modified) {
        return json({ error: "This mobile number is already registered. Please sign in instead." }, 409);
      }
      const token = await createSession(newUser);
      return json({ token, user: sanitizeUser(newUser), message: "Account created successfully!" }, 201);
    }

    // 4. Auth: Login (POST /api/auth/login) — always verified against database!
    if (path === "auth/login" && method === "POST") {
      const body = await req.json().catch(() => ({}));
      const mobile = normalizeMobile(body.mobile);
      const password = String(body.password || "");

      if (!isValidMobile(mobile)) return json({ error: "Please enter a valid 10-digit mobile number." }, 400);
      if (password.length < 6) return json({ error: "Password must be at least 6 characters long." }, 400);

      const user = await usersStore().get(`u:${mobile}`, { type: "json" });
      if (!user) {
        return json({ error: "No account found with this mobile number. Please sign up first." }, 401);
      }
      if (!verifyPassword(password, user.salt, user.passwordHash)) {
        return json({ error: "Incorrect password. Please try again." }, 401);
      }

      user.lastLogin = new Date().toISOString();
      await usersStore().setJSON(`u:${mobile}`, user);
      const token = await createSession(user);
      return json({ token, user: sanitizeUser(user), message: `Welcome back, ${user.name}!` });
    }

    // 5. Auth: Logout (POST /api/auth/logout)
    if (path === "auth/logout" && method === "POST") {
      const auth = req.headers.get("authorization") || "";
      const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
      if (token) await sessionsStore().delete(`s:${token}`);
      return json({ ok: true });
    }

    // 6. Auth: Me (GET /api/auth/me)
    if (path === "auth/me" && method === "GET") {
      const auth = await getSession(req);
      if (!auth) return json({ error: "Not authenticated" }, 401);
      return json({ user: sanitizeUser(auth.user) });
    }

    // 7. Account: Profile & Order History + Most Ordered (GET /api/account/dashboard)
    if (path === "account/dashboard" && method === "GET") {
      const auth = await getSession(req);
      if (!auth) return json({ error: "Please sign in to view your account." }, 401);
      const allOrders = await listAllOrders();
      const myOrders = allOrders.filter((o) => o.mobile === auth.user.mobile);
      const insights = buildUserOrderInsights(myOrders);
      return json({
        user: sanitizeUser(auth.user),
        orders: myOrders,
        insights,
      });
    }

    // 8. Account: Update Profile (PUT /api/account/profile)
    if (path === "account/profile" && method === "PUT") {
      const auth = await getSession(req);
      if (!auth) return json({ error: "Please sign in first." }, 401);
      const body = await req.json().catch(() => ({}));
      const user = auth.user;
      if (body.name && String(body.name).trim().length >= 2) user.name = String(body.name).trim();
      if (typeof body.email === "string") user.email = body.email.trim();
      if (typeof body.address === "string") user.address = body.address.trim();
      if (typeof body.city === "string") user.city = body.city.trim();
      if (typeof body.pincode === "string") user.pincode = body.pincode.replace(/\D/g, "").slice(0, 6);
      await usersStore().setJSON(`u:${user.mobile}`, user);
      return json({ user: sanitizeUser(user), message: "Profile updated!" });
    }

    // 9. Validate Coupon (POST /api/coupons/validate)
    if (path === "coupons/validate" && method === "POST") {
      const body = await req.json().catch(() => ({}));
      const code = String(body.code || "").trim().toUpperCase();
      const subtotal = Math.max(0, Math.round(Number(body.subtotal || 0)));
      if (!code) return json({ valid: false, reason: "Enter a coupon code." }, 400);

      const coupons = (await configStore().get("coupons", { type: "json" })) || SEED_COUPONS;
      const coupon = coupons.find((c) => c.code.toUpperCase() === code);
      if (!coupon) return json({ valid: false, reason: `Coupon "${code}" not found.` }, 404);

      let userOrdersCount = 0;
      const auth = await getSession(req);
      if (auth) {
        const allOrders = await listAllOrders();
        userOrdersCount = allOrders.filter((o) => o.mobile === auth.user.mobile).length;
      }

      const result = evaluateCoupon(coupon, subtotal, userOrdersCount);
      if (!result.valid) return json({ valid: false, reason: result.reason }, 400);
      return json({ valid: true, coupon, ...result });
    }

    // 10. Place Order (POST /api/orders) — server recomputes all totals from DB!
    if (path === "orders" && method === "POST") {
      const auth = await getSession(req);
      if (!auth) return json({ error: "Please sign in with your mobile number to place an order." }, 401);

      const body = await req.json().catch(() => ({}));
      const rawItems = Array.isArray(body.items) ? body.items : [];
      if (rawItems.length === 0) return json({ error: "Your cart is empty." }, 400);

      const customerName = String(body.customerName || auth.user.name || "").trim();
      const phone = normalizeMobile(body.phone || auth.user.mobile);
      const address = String(body.address || "").trim();
      const city = String(body.city || "").trim();
      const pincode = String(body.pincode || "").replace(/\D/g, "").slice(0, 6);
      const notes = String(body.notes || "").trim();
      const paymentMethod = String(body.paymentMethod || "COD / WhatsApp Confirm").trim();

      if (customerName.length < 2) return json({ error: "Please enter the recipient name." }, 400);
      if (!isValidMobile(phone)) return json({ error: "Please enter a valid 10-digit contact number." }, 400);
      if (address.length < 8) return json({ error: "Please enter a complete delivery address." }, 400);

      const cfg = configStore();
      const [products, coupons] = await Promise.all([
        cfg.get("products", { type: "json" }),
        cfg.get("coupons", { type: "json" }),
      ]);
      const catalog = products || SEED_PRODUCTS;
      const couponList = coupons || SEED_COUPONS;

      const verifiedItems = [];
      let subtotal = 0;
      for (const reqItem of rawItems) {
        const prod = catalog.find((p) => p.id === reqItem.productId);
        if (!prod) continue;
        const variant = (prod.variants || []).find((v) => v.label === reqItem.variantLabel) || prod.variants?.[0];
        if (!variant) continue;
        const qty = Math.max(1, Math.min(20, Math.round(Number(reqItem.qty || 1))));
        const lineTotal = Number(variant.price) * qty;
        subtotal += lineTotal;
        verifiedItems.push({
          productId: prod.id,
          name: prod.name,
          variantLabel: variant.label,
          price: Number(variant.price),
          qty,
          lineTotal,
          image: prod.image,
        });
      }
      if (verifiedItems.length === 0) return json({ error: "No valid products in cart." }, 400);

      // Recompute user's previous order count for FIRST50 check
      const allOrders = await listAllOrders();
      const userOrdersCount = allOrders.filter((o) => o.mobile === auth.user.mobile).length;

      // Recompute delivery & coupon
      let deliveryCharge = subtotal > FREE_DELIVERY_THRESHOLD ? 0 : DELIVERY_FEE;
      let appliedCoupon = null;
      let couponDiscount = 0;

      const requestedCode = String(body.couponCode || "").trim().toUpperCase();
      if (requestedCode) {
        const found = couponList.find((c) => c.code.toUpperCase() === requestedCode);
        const evalRes = evaluateCoupon(found, subtotal, userOrdersCount);
        if (evalRes.valid) {
          appliedCoupon = found.code;
          couponDiscount = evalRes.discount;
          if (evalRes.waivesShipping) {
            deliveryCharge = 0;
          }
        }
      }

      const productDiscount = appliedCoupon && deliveryCharge === 0 && couponList.find((c) => c.code === appliedCoupon)?.type === "freeship" ? 0 : couponDiscount;
      const total = Math.max(0, subtotal - productDiscount + deliveryCharge);

      const orderId = generateOrderId();
      const now = new Date().toISOString();
      const order = {
        orderId,
        mobile: auth.user.mobile,
        customerName,
        phone,
        address,
        city,
        pincode,
        notes,
        paymentMethod,
        items: verifiedItems,
        subtotal,
        couponCode: appliedCoupon,
        couponDiscount,
        deliveryCharge,
        total,
        status: "Pending",
        createdAt: now,
        updatedAt: now,
      };

      await ordersStore().setJSON(`o:${orderId}`, order);

      // Update user stats + saved address
      const user = auth.user;
      user.address = address;
      if (city) user.city = city;
      if (pincode) user.pincode = pincode;
      user.totalOrders = userOrdersCount + 1;
      user.totalSpent = Number(user.totalSpent || 0) + total;
      await usersStore().setJSON(`u:${user.mobile}`, user);

      // Build WhatsApp message
      const itemLines = verifiedItems
        .map((i) => `• ${i.name} (${i.variantLabel}) x${i.qty} = ₹${i.lineTotal}`)
        .join("\n");
      const msg = [
        `🌿 *NEW ORDER — Star Natural Soap*`,
        `Order ID: *${orderId}*`,
        ``,
        `👤 *Customer:* ${customerName}`,
        `📱 *User ID / Mobile:* ${auth.user.mobile}`,
        `📞 *Contact:* ${phone}`,
        `📍 *Address:* ${address}${city ? ", " + city : ""}${pincode ? " - " + pincode : ""}`,
        notes ? `📝 *Notes:* ${notes}` : null,
        `💳 *Payment:* ${paymentMethod}`,
        ``,
        `🛒 *Items Ordered:*`,
        itemLines,
        ``,
        `Subtotal: ₹${subtotal}`,
        appliedCoupon ? `Coupon (${appliedCoupon}): -₹${couponDiscount}` : null,
        `Delivery: ${deliveryCharge === 0 ? "FREE 🎉" : "₹" + deliveryCharge}`,
        `💰 *Grand Total: ₹${total}*`,
        ``,
        `Please confirm my order. Thank you! ✨`,
      ]
        .filter((l) => l !== null)
        .join("\n");

      const whatsappUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`;
      return json({ order, whatsappUrl, user: sanitizeUser(user) }, 201);
    }

    // =======================================================================
    // ADMIN ROUTES (Protected — role === 'admin' required)
    // =======================================================================
    if (path.startsWith("admin/")) {
      const auth = await getSession(req);
      if (!auth || auth.user.role !== "admin") {
        return json({ error: "Admin access required. Please sign in with the admin account." }, 403);
      }

      // Admin Overview / Data dump (GET /api/admin/overview)
      if (path === "admin/overview" && method === "GET") {
        const [users, orders, products, coupons] = await Promise.all([
          listAllUsers(),
          listAllOrders(),
          configStore().get("products", { type: "json" }),
          configStore().get("coupons", { type: "json" }),
        ]);

        const safeUsers = users.map((u) => {
          const uOrders = orders.filter((o) => o.mobile === u.mobile);
          const insights = buildUserOrderInsights(uOrders);
          return {
            ...sanitizeUser(u),
            orderCount: insights.totalOrders,
            lifetimeSpend: insights.totalSpent,
            favoriteProduct: insights.favoriteProduct,
          };
        });

        const validOrders = orders.filter((o) => o.status !== "Cancelled");
        const totalRevenue = validOrders.reduce((s, o) => s + Number(o.total || 0), 0);
        const pendingOrders = orders.filter((o) => o.status === "Pending").length;
        const avgOrderValue = validOrders.length ? Math.round(totalRevenue / validOrders.length) : 0;

        // Top-selling products globally
        const salesMap = new Map();
        for (const o of validOrders) {
          for (const i of o.items || []) {
            const cur = salesMap.get(i.name) || { name: i.name, qty: 0, revenue: 0 };
            cur.qty += Number(i.qty || 1);
            cur.revenue += Number(i.lineTotal || i.price * i.qty || 0);
            salesMap.set(i.name, cur);
          }
        }
        const topProducts = Array.from(salesMap.values()).sort((a, b) => b.qty - a.qty).slice(0, 8);

        return json({
          stats: {
            totalRevenue,
            totalOrders: orders.length,
            pendingOrders,
            totalCustomers: safeUsers.filter((u) => u.role !== "admin").length,
            avgOrderValue,
          },
          topProducts,
          users: safeUsers,
          orders,
          products: products || SEED_PRODUCTS,
          coupons: coupons || SEED_COUPONS,
        });
      }

      // Admin: Update order status (PATCH /api/admin/orders/:orderId)
      if (path.startsWith("admin/orders/") && method === "PATCH") {
        const orderId = decodeURIComponent(path.split("/")[2] || "");
        const body = await req.json().catch(() => ({}));
        const allowed = ["Pending", "Confirmed", "Packed", "Shipped", "Delivered", "Cancelled"];
        if (!allowed.includes(body.status)) return json({ error: "Invalid order status." }, 400);
        const ord = await ordersStore().get(`o:${orderId}`, { type: "json" });
        if (!ord) return json({ error: "Order not found." }, 404);
        ord.status = body.status;
        ord.updatedAt = new Date().toISOString();
        await ordersStore().setJSON(`o:${orderId}`, ord);
        return json({ order: ord });
      }

      // Admin: Save product (create or update) (PUT /api/admin/products)
      if (path === "admin/products" && method === "PUT") {
        const body = await req.json().catch(() => ({}));
        const p = body.product;
        if (!p || !p.name || !Array.isArray(p.variants) || p.variants.length === 0) {
          return json({ error: "Product name and at least one price variant are required." }, 400);
        }
        const products = (await configStore().get("products", { type: "json" })) || [...SEED_PRODUCTS];
        const id = p.id || p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        const clean = {
          id,
          name: String(p.name).trim(),
          category: p.category || "soaps",
          badge: String(p.badge || "").trim(),
          concerns: Array.isArray(p.concerns) ? p.concerns : ["normal"],
          shortDesc: String(p.shortDesc || "").trim(),
          fullDesc: String(p.fullDesc || p.shortDesc || "").trim(),
          ingredients: Array.isArray(p.ingredients)
            ? p.ingredients
            : String(p.ingredients || "").split(",").map((s) => s.trim()).filter(Boolean),
          howToUse: String(p.howToUse || "Use daily as part of your herbal ritual.").trim(),
          skinType: String(p.skinType || "All Skin Types").trim(),
          weight: String(p.weight || p.variants[0]?.label || "100 g").trim(),
          image: String(p.image || "/images/star-glow-soap.jpg").trim(),
          rating: Number(p.rating || 4.8),
          reviewsCount: Number(p.reviewsCount || 12),
          stock: Math.max(0, Number(p.stock ?? 50)),
          featured: Boolean(p.featured),
          active: p.active !== false,
          variants: p.variants.map((v) => ({
            label: String(v.label || "Standard").trim(),
            price: Math.max(1, Math.round(Number(v.price || 100))),
            mrp: Math.max(Math.round(Number(v.price || 100)), Math.round(Number(v.mrp || Number(v.price || 100) * 1.2))),
          })),
        };
        const idx = products.findIndex((x) => x.id === id);
        if (idx >= 0) products[idx] = clean;
        else products.push(clean);
        await configStore().setJSON("products", products);
        return json({ products, saved: clean });
      }

      // Admin: Delete product (DELETE /api/admin/products/:id)
      if (path.startsWith("admin/products/") && method === "DELETE") {
        const id = decodeURIComponent(path.split("/")[2] || "");
        const products = (await configStore().get("products", { type: "json" })) || [];
        const next = products.filter((x) => x.id !== id);
        await configStore().setJSON("products", next);
        return json({ products: next });
      }

      // Admin: Save coupon (PUT /api/admin/coupons)
      if (path === "admin/coupons" && method === "PUT") {
        const body = await req.json().catch(() => ({}));
        const c = body.coupon;
        if (!c || !c.code) return json({ error: "Coupon code is required." }, 400);
        const code = String(c.code).trim().toUpperCase().replace(/\s+/g, "");
        const coupons = (await configStore().get("coupons", { type: "json" })) || [...SEED_COUPONS];
        const clean = {
          code,
          title: String(c.title || code).trim(),
          description: String(c.description || "").trim(),
          type: ["flat", "percent", "freeship"].includes(c.type) ? c.type : "flat",
          value: Math.max(0, Number(c.value || 0)),
          minOrder: Math.max(0, Number(c.minOrder || 0)),
          maxDiscount: Math.max(0, Number(c.maxDiscount || c.value || 0)),
          firstOrderOnly: Boolean(c.firstOrderOnly),
          active: c.active !== false,
          featured: Boolean(c.featured),
        };
        const idx = coupons.findIndex((x) => x.code.toUpperCase() === code);
        if (idx >= 0) coupons[idx] = clean;
        else coupons.push(clean);
        await configStore().setJSON("coupons", coupons);
        return json({ coupons, saved: clean });
      }

      // Admin: Delete coupon (DELETE /api/admin/coupons/:code)
      if (path.startsWith("admin/coupons/") && method === "DELETE") {
        const code = decodeURIComponent(path.split("/")[2] || "").toUpperCase();
        const coupons = (await configStore().get("coupons", { type: "json" })) || [];
        const next = coupons.filter((x) => x.code.toUpperCase() !== code);
        await configStore().setJSON("coupons", next);
        return json({ coupons: next });
      }
    }

    return json({ error: `Route not found: ${method} /api/${path}` }, 404);
  } catch (err) {
    console.error("Star Natural Soap API error:", err);
    return json({ error: err?.message || "Internal server error" }, 500);
  }
};

export const config = {
  path: "/api/*",
};
