# Star Natural Soap

Modern Ayurvedic & handmade herbal skincare e-commerce storefront built for real-time shoppers, featuring mobile-ID authentication backed by a cloud database, dynamic cart & coupon engine, WhatsApp checkout, customer account insights, and a full Admin Portal.

## Key Features
- **Database-Verified Auth (Mobile ID + 6+ Char Password):** Sign In / Sign Up gateway at launch; credentials verified against server-side salted `scrypt` hashes in Netlify Blobs (`@netlify/blobs` with strong consistency).
- **Authentic Herbal Catalog with Variants:**
  - **Herbal Hair Oil** — `100 ml` (₹110*), `200 ml` (₹180), `500 ml` (₹499*)
  - **Herbal Shampoo** — `100 ml` (₹150), `200 ml` (₹249*), `500 ml` (₹450*)
  - **Honey Soap** — ₹200
  - **Charcoal & Multani Mitti Soap** — ₹250
  - **Besan Soap** — ₹180
  - **Star Glow Soap** — ₹299
  - **Aloe Vera Soap** — ₹220
  - **Milk Soap** — ₹240
  *(Prices marked `*` are editable anytime inside the Admin Portal.)*
- **Delivery & Coupons:**
  - Flat ₹50 delivery; **FREE** strictly on orders above **₹799** with live progress bar.
  - `STAR69` — Flat ₹69 off on shopping above ₹499
  - `FIRST50` — Flat ₹50 off on first order above ₹299
  - `FREESHIP` — Free delivery above ₹399
  - `NATURAL15` — 15% off (up to ₹150) above ₹699
  - `GLOW100` — Flat ₹100 off above ₹999
- **WhatsApp Checkout (`+91 90812 94043`):** Saves every order server-side first, generates an Order ID (`SNS-YYMMDD-XXXX`), displays a confirmation screen, and launches WhatsApp with a formatted summary.
- **Customer Account Page ("My Page"):** Saved profile/address, KPI summary, **Most Ordered Products** with one-click Buy Again, **Previously Ordered** with live status tracking & Reorder All, and saved Wishlist.
- **Admin Portal:** Analytics overview, Orders manager (live status updates, direct WhatsApp follow-up, CSV export), Registered Customers database, Products & Variant Pricing CRUD, and Coupons manager.

## Environment Variables (Netlify)
- `ADMIN_MOBILE` (optional, defaults to `9081294043`)
- `ADMIN_PASSWORD` (recommended to set in Netlify UI → Environment variables for production security; minimum 6 characters)

## Architecture
- Static zero-build frontend (`index.html`, `styles.css`, `app.js`, `images/`)
- Netlify Functions v2 API (`netlify/functions/api.mjs` routed at `/api/*`)
- Cloud persistence via `@netlify/blobs` (strong consistency)
