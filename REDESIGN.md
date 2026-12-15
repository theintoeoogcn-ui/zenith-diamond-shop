# Zenith Esports — premium redesign (app layout, v2)

**v2 (15 Dec 2026): Theme A "Clarity", app-style on phones, light and dark mode.**

- On phones and tablets (980px wide or less) the site works like an app: a bottom tab bar (Home · Top up · Orders · Events · More) replaces the menu, and checkout opens as a bottom sheet.
- Computers keep a normal website layout with the top menu.
- Light / Dark mode: the moon/sun button in the header switches it, and the More page has Light · Dark · Auto. Auto follows the phone's setting. The choice is saved in the browser (`zenith-theme`).
- Languages: MM / EN / TH in the header and on the More page. New app strings are in `js/zenith-i18n-app.js`.
- After a payment is sent, the "Verifying payment" screen shows a progress ring and a 4-step timeline, and it updates by itself.
- The browser remembers the Player ID and in-game name the customer last checked, plus their order numbers. Nothing extra is sent to the server. Customers can remove the saved player on the More page, and the privacy draft says this.
- New page: `more.html`. `order-status.html` is now the **Orders** tab: it tracks by order number and lists the orders placed on this phone.

White canvas, black type, soft grey surfaces and a diamond-blue accent that only
appears where a visitor is choosing or focusing. All seven existing pages were
redesigned and three were added. Your backend (`server/`) is unchanged — every
page still talks to the same `/api/...` endpoints.

## In this branch

All pages in `public/` were rebuilt on top of the code from 14 Sep 2026. Every
feature added since then is kept: vouchers and voucher emails, Ads (with the
Manage Ads panel and the pop-up), Follow Zenith links, Rules & Regulations,
Game ID for players, bracket auto-advance, the data-wipe fix, clean URLs and
the News media endpoint. The server is unchanged.

`css/theme.css` and `js/app-shared.js` are no longer used by any page. They are
left in place so nothing breaks if you roll back. Delete them once you're happy
with the new site.

New front-end files: `css/zenith.css`, `css/fonts.css`, `assets/fonts/`,
`assets/img/`, and `js/zenith-*.js`. New pages: `order-status`, `more`, `terms`
and `privacy`.

## What's where

| File | What it controls |
|---|---|
| `js/zenith-config.js` | **Edit this first.** Store mode (live / demo), fallback package prices, the "Most popular" package, small package labels, payment accounts, QR images, payment instructions, order-status wording map, Telegram/Viber contacts. |
| `js/zenith-i18n.js` | All interface text in English, Burmese and Thai (450 keys). Change wording on the right-hand side only. |
| `js/zenith-i18n-site.js` | Text for the features added in Aug–Sep (ads, vouchers, rules, Game ID, bracket…), copied from the live site in all three languages. |
| `js/zenith-i18n-app.js` | Text for the app layout: tab bar, light/dark, home greeting, Orders, Verifying screen, Support, More (EN/MM/TH). |
| `js/zenith-core.js` | Language switch, light/dark theme, header and tab bar, icons, things saved on the phone (`Zenith.store`), the order-status component. |
| `css/zenith.css` | The design system. Light colours are at the top under `:root` and dark colours under `:root[data-theme="dark"]`, so to change a colour you edit it in both places. |
| `css/fonts.css`, `assets/fonts/` | Self-hosted Manrope, Noto Sans Myanmar and Noto Sans Thai (no Google Fonts request). |
| `assets/img/` | Diamond, gift and package images cut from the asset pack, plus black/white versions of the Zenith mark. |

## Pages

- `index.html` — 3D diamond hero, trust row, package preview, promotion, how it works, about + stats + tournaments, FAQ
- `diamond-plan.html` — package grid (Diamonds / Double diamonds / Weekly pass) and a 4-step checkout: package → Player ID & Zone ID (validated, in-game name check) → payment (account, copy button, proof upload) → order confirmation with live status
- `order-status.html` — **new.** Track an order by its number (`?code=ZE-1234` works too)
- `tournament.html`, `tournament-detail.html`, `register.html`, `news.html` — restyled; all admin tools kept
- `customer-service.html` — rebuilt
- `terms.html`, `privacy.html` — **new drafts** written from how the site actually works. Have them reviewed before relying on them.

## Prices

The admin price editor still saves to `/api/diamond-pricing`, and that is what
customers see. `zenith-config.js` holds the fallback list used only when the
backend has no prices saved, plus the presentation details (badge, labels,
images by size).

## Live and demo mode

- `mode: 'live'` (default) — orders go to `POST /api/orders` and are verified by an admin as before. If the backend can't be reached, the checkout says so and ordering is paused; nothing pretends to succeed.
- `mode: 'demo'` — nothing is sent. The checkout shows a clearly labelled demo order so you can preview the flow.

Order statuses shown to customers: Pending → Verifying → Processing → Completed
(or Failed). Your backend's `pending / confirmed / rejected` are mapped in
`orderStatusMap`. If you later add a `processing` status on the server, it will
show up automatically.

## Things to check before going live

- **"24/7 Support"** is used because the brief asked for it. If your team isn't available around the clock, change `trust.support.title` in `js/zenith-i18n.js`.
- **"Most popular"** is set on 343 diamonds (the tournament-entry minimum). Change `diamond.featured` in the config.
- **Logo** — the header and footer use a black version of your Zenith mark (`assets/img/zenith-mark-black.png`) to fit the palette. Your original `zenith-logo.png` is untouched; to use the purple one, save it over `assets/img/zenith-mark-black.png`.
- The asset pack's Mobile Legends logos and hero character were **not** used — only generic diamonds and the gift.
- Admin login is unchanged: tap the logo five times.
