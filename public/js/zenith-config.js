/* =====================================================================
   ZENITH — central site configuration
   ---------------------------------------------------------------------
   Everything a non-developer is likely to change lives in this one file:
   store mode, package defaults, prices, bonus labels, payment accounts,
   QR images and contact details. Pages read from window.ZENITH_CONFIG and
   never hard-code these values.

   PRICES
   The backend (/api/diamond-pricing) is the live source of truth, because
   admins edit prices from the site itself. The packs below are the
   defaults the store falls back to when the backend has no pricing saved
   yet. Featured / bonus labels and images are always taken from here.

   SECURITY
   Never put API secrets, bot tokens or passcodes in this file — it is
   downloaded by every visitor. Secrets belong in server/.env only.
   ===================================================================== */
window.ZENITH_CONFIG = {

  /* 'live'  — orders are sent to the backend (/api/orders) and verified
               by an admin before diamonds are delivered.
     'demo'  — nothing is sent anywhere. The checkout shows a clearly
               labelled demo order so the flow can be previewed safely. */
  mode: 'live',

  brand: {
    name: 'Zenith Esports',
    short: 'Zenith',
    founded: 2026,
    logoDark: 'assets/img/zenith-mark-black.png',   // used in the header and footer
    logoLight: 'assets/img/zenith-mark-white.png',  // on black backgrounds
  },

  /* Integration points. Change these if the backend moves. */
  api: {
    pricing: '/api/diamond-pricing',        // GET, PUT (admin)
    ign: '/api/ign',                        // GET ?id=&server=  → { success, name }
    orders: '/api/orders',                  // POST create, GET /:code status
    homeStats: '/api/home-stats',           // GET, PUT (admin)
    tournaments: '/api/tournaments',        // GET list
    verifyAdmin: '/api/tournaments/verify', // POST, header x-admin-passcode
  },

  currency: { suffix: ' Ks', locale: 'en-US' },

  diamond: {
    /* Fallback packages (used only if the backend has none saved).
       amt "50 + 50" means 50 diamonds plus a 50 diamond first-top-up bonus. */
    packs: [
      { amt: '86', price: 5500 },   { amt: '172', price: 11000 }, { amt: '257', price: 15500 },
      { amt: '343', price: 20700 }, { amt: '429', price: 25800 }, { amt: '514', price: 31000 },
      { amt: '600', price: 36000 }, { amt: '706', price: 41200 }, { amt: '792', price: 46350 },
      { amt: '878', price: 51500 }, { amt: '963', price: 56650 }, { amt: '1049', price: 62000 },
    ],
    doublePacks: [
      { amt: '50 + 50', price: 3500 },   { amt: '150 + 150', price: 10500 },
      { amt: '250 + 250', price: 17500 }, { amt: '500 + 500', price: 35000 },
    ],
    weeklyPassPrice: 35000,
    weeklyPassTag: '+445%',

    /* One package per tab gets the "Most popular" badge. Match on amt. */
    featured: { diamond: '343', double: '150 + 150' },

    /* Optional small labels under a package, keyed "<tab>:<amt>".
       The value is a translation key (see js/zenith-i18n.js) or plain text. */
    labels: {
      'diamond:343': 'pack.label.tournament',
    },

    /* Product image by total diamond count (first tier whose max fits). */
    imageTiers: [
      { max: 100,  img: 'assets/img/pack-1.webp' },
      { max: 200,  img: 'assets/img/pack-2.webp' },
      { max: 350,  img: 'assets/img/pack-3.webp' },
      { max: 600,  img: 'assets/img/pack-4.webp' },
      { max: 1000, img: 'assets/img/pack-5.webp' },
      { max: Infinity, img: 'assets/img/pack-6.webp' },
    ],

    /* Player account validation (MLBB IDs are numeric). */
    playerIdDigits: [5, 12],
    zoneIdDigits: [3, 5],
  },

  /* Payment methods shown at checkout.
     type:   'wallet' (digital wallet) | 'qr' (QR payment) | 'bank' (bank transfer)
     name:   sent to the backend as paymentMethod — keep stable once live.
     qr:     optional image path; shown under the account when set.
     instructions: optional text per language (en / mm / th).
     enabled: false hides a method without deleting it. */
  payments: [
    {
      id: 'kbz', type: 'wallet', enabled: true,
      name: 'KBZ Pay', logo: 'assets/kbz-pay.png',
      accountName: 'Wai Yan Htet', accountNumber: '09663105576',
      qr: null,
      instructions: {
        en: 'Send the exact total to this KBZ Pay number, then upload the screenshot of the successful transfer.',
        mm: 'စုစုပေါင်းငွေပမာဏအတိအကျကို ဤ KBZ Pay နံပါတ်သို့ လွှဲပြီး ငွေလွှဲအောင်မြင်ကြောင်း screenshot ကို တင်ပေးပါ။',
        th: 'โอนยอดรวมตามจำนวนที่แสดงไปยังหมายเลข KBZ Pay นี้ แล้วอัปโหลดภาพหน้าจอการโอนที่สำเร็จ',
      },
    },
    {
      id: 'wave', type: 'wallet', enabled: true,
      name: 'Wave Pay', logo: 'assets/wave-money.png',
      accountName: 'Thandar Soe', accountNumber: '09989961930',
      qr: null,
      instructions: {
        en: 'Send the exact total to this Wave Pay number, then upload the screenshot of the successful transfer.',
        mm: 'စုစုပေါင်းငွေပမာဏအတိအကျကို ဤ Wave Pay နံပါတ်သို့ လွှဲပြီး ငွေလွှဲအောင်မြင်ကြောင်း screenshot ကို တင်ပေးပါ။',
        th: 'โอนยอดรวมตามจำนวนที่แสดงไปยังหมายเลข Wave Pay นี้ แล้วอัปโหลดภาพหน้าจอการโอนที่สำเร็จ',
      },
    },
    {
      id: 'aya', type: 'wallet', enabled: true,
      name: 'AYA Pay', logo: 'assets/aya-pay.png',
      accountName: 'Wai Yan Htet', accountNumber: '09663105576',
      qr: null,
      instructions: {
        en: 'Send the exact total to this AYA Pay number, then upload the screenshot of the successful transfer.',
        mm: 'စုစုပေါင်းငွေပမာဏအတိအကျကို ဤ AYA Pay နံပါတ်သို့ လွှဲပြီး ငွေလွှဲအောင်မြင်ကြောင်း screenshot ကို တင်ပေးပါ။',
        th: 'โอนยอดรวมตามจำนวนที่แสดงไปยังหมายเลข AYA Pay นี้ แล้วอัปโหลดภาพหน้าจอการโอนที่สำเร็จ',
      },
    },
    /* Example of a QR or bank method — set enabled: true and fill in to use.
    {
      id: 'kbz-qr', type: 'qr', enabled: false,
      name: 'KBZ Pay QR', logo: 'assets/kbz-pay.png',
      accountName: 'Zenith Esports', accountNumber: '',
      qr: 'assets/qr/kbz-qr.png',
      instructions: { en: 'Scan the QR code with KBZ Pay and pay the exact total.' },
    },
    {
      id: 'kbz-bank', type: 'bank', enabled: false,
      name: 'KBZ Bank', logo: 'assets/kbz-bank.png',
      accountName: 'Zenith Esports', accountNumber: '000-000-00000000',
      qr: null,
      instructions: { en: 'Transfer the exact total and include your order code in the note.' },
    },
    */
  ],

  /* Backend status → status shown to customers.
     Customer statuses: pending · verifying · processing · completed · failed */
  orderStatusMap: {
    pending: 'verifying',     // payment proof received, admin is checking it
    notified: 'verifying',    // admin has been alerted on Telegram
    verifying: 'verifying',
    processing: 'processing',
    confirmed: 'completed',
    completed: 'completed',
    rejected: 'failed',
    failed: 'failed',
  },
  orderPollMs: 3000,

  /* the address printed and encoded (QR) on payment vouchers */
  siteUrl: 'https://zenithwbf.com',

  contact: {
    telegram: 'Zenithdiamond2026',
    viberDisplay: '09 698 376 511',
    viberLink: 'viber://chat?number=%2B959698376511',
  },
};
