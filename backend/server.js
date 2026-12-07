'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const express = require('express');
const multer = require('multer');

const ROOT_DIR = path.resolve(__dirname, '..');

/**
 * Load key=value pairs from .env into process.env without overwriting
 * environment variables already supplied by the host environment.
 */
function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadEnvFile(path.join(ROOT_DIR, '.env'));

const PORT = Number.parseInt(process.env.PORT || '3000', 10);
const SITE_URL = (process.env.SITE_URL || 'https://timelessbeautyperth.com.au').replace(/\/+$/, '');
const DB_PATH = path.resolve(ROOT_DIR, process.env.DB_PATH || './database/timeless_beauty.db');
const UPLOAD_DIR = path.resolve(ROOT_DIR, process.env.UPLOAD_DIR || './uploads');
const MAX_UPLOAD_BYTES = Math.max(1, Number.parseInt(process.env.MAX_UPLOAD_MB || '5', 10)) * 1024 * 1024;
const SESSION_TTL_HOURS = Math.max(1, Number.parseInt(process.env.SESSION_TTL_HOURS || '24', 10));
const SESSION_COOKIE_NAME = 'tb_admin_session';
const INITIAL_ADMIN_USERNAME = (process.env.ADMIN_INITIAL_USERNAME || 'TB2026').trim();
const INITIAL_ADMIN_PASSWORD = process.env.ADMIN_INITIAL_PASSWORD || 'TB@2026';

// Ensure required directories exist
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
fs.mkdirSync(path.join(UPLOAD_DIR, 'services'), { recursive: true });
fs.mkdirSync(path.join(UPLOAD_DIR, 'gallery'), { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

const schemaSql = fs.readFileSync(path.join(ROOT_DIR, 'database', 'schema.sql'), 'utf8');
db.exec(schemaSql);

// ------------------------- Security Helpers -------------------------

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, originalHex] = parts;
  const originalBuf = Buffer.from(originalHex, 'hex');
  const candidateBuf = crypto.scryptSync(password, salt, 64);
  if (originalBuf.length !== candidateBuf.length) return false;
  return crypto.timingSafeEqual(originalBuf, candidateBuf);
}

function hashSessionToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function parseCookies(cookieHeader) {
  const out = Object.create(null);
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    out[key] = val;
  }
  return out;
}

function slugify(input) {
  return String(input || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `item-${Date.now()}`;
}

function uniqueServiceSlug(baseName, excludeId = null) {
  const base = slugify(baseName);
  let candidate = base;
  let counter = 2;
  while (true) {
    const row = excludeId
      ? db.prepare('SELECT id FROM services WHERE slug = ? AND id != ?').get(candidate, excludeId)
      : db.prepare('SELECT id FROM services WHERE slug = ?').get(candidate);
    if (!row) return candidate;
    candidate = `${base}-${counter}`;
    counter += 1;
  }
}

function uniqueCategorySlug(baseName, excludeId = null) {
  const base = slugify(baseName);
  let candidate = base;
  let counter = 2;
  while (true) {
    const row = excludeId
      ? db.prepare('SELECT id FROM gallery_categories WHERE slug = ? AND id != ?').get(candidate, excludeId)
      : db.prepare('SELECT id FROM gallery_categories WHERE slug = ?').get(candidate);
    if (!row) return candidate;
    candidate = `${base}-${counter}`;
    counter += 1;
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeImagePath(urlPath) {
  if (typeof urlPath !== 'string' || !urlPath.trim()) return false;
  const trimmed = urlPath.trim();
  if (trimmed.startsWith('/assets/') || trimmed.startsWith('/uploads/')) return true;
  if (/^https?:\/\//i.test(trimmed)) return true;
  return false;
}

function deleteLocalUploadIfManaged(urlPath) {
  if (!urlPath || typeof urlPath !== 'string') return;
  if (!urlPath.startsWith('/uploads/')) return;
  const rel = urlPath.replace(/^\/uploads\//, '');
  const resolved = path.resolve(UPLOAD_DIR, rel);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep)) return;
  if (fs.existsSync(resolved)) {
    try {
      fs.unlinkSync(resolved);
    } catch {
      // Ignore file unlink issues on missing or locked files
    }
  }
}

/**
 * Inspect file header bytes to ensure uploaded files truly match JPEG, PNG, or WEBP.
 */
function hasValidImageSignature(filePath) {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(16);
    const bytesRead = fs.readSync(fd, buf, 0, 16, 0);
    fs.closeSync(fd);
    if (bytesRead < 12) return false;

    // JPEG: FF D8 FF
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;

    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    ) {
      return true;
    }

    // WEBP: "RIFF" .... "WEBP"
    if (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return true;
    }

    return false;
  } catch {
    return false;
  }
}

// ------------------------- Seed Initial Data -------------------------

function seedDatabase() {
  const adminCount = db.prepare('SELECT COUNT(*) AS cnt FROM admins').get().cnt;
  if (adminCount === 0) {
    db.prepare(
      'INSERT INTO admins (username, password_hash, must_change_password) VALUES (?, ?, 1)'
    ).run(INITIAL_ADMIN_USERNAME, hashPassword(INITIAL_ADMIN_PASSWORD));
  }

  const serviceCount = db.prepare('SELECT COUNT(*) AS cnt FROM services').get().cnt;
  if (serviceCount === 0) {
    const defaultServices = [
      {
        name: 'Bridal Makeup',
        category: 'makeup',
        description:
          'Luminous, photo-ready bridal complexion artistry tailored for Perth lighting, designed to last seamlessly from morning champagne through the evening reception.',
        price: '$260',
        duration: '75–90 mins',
        image_url: '/assets/images/services/bridal-makeup.jpg',
        sort_order: 1,
      },
      {
        name: 'Party Makeup',
        category: 'makeup',
        description:
          'Radiant, statement-making event glam with sculpted glow, lifted eyes, and comfortable long-wear lip colour for Perth birthdays, galas, and milestone nights.',
        price: '$165',
        duration: '60 mins',
        image_url: '/assets/images/services/party-makeup.jpg',
        sort_order: 2,
      },
      {
        name: 'Engagement Makeup',
        category: 'makeup',
        description:
          'Romantic soft-focus skin, delicate champagne shimmer, and effortless definition crafted for pre-wedding celebrations, engagement dinners, and sunset photography.',
        price: '$185',
        duration: '60–75 mins',
        image_url: '/assets/images/services/engagement-makeup.jpg',
        sort_order: 3,
      },
      {
        name: 'Natural Makeup',
        category: 'makeup',
        description:
          'Breathable, skin-first luxury finish that enhances your natural bone structure with sheer warmth, feathered brows, and a healthy lit-from-within sheen.',
        price: '$145',
        duration: '45–60 mins',
        image_url: '/assets/images/services/natural-makeup.jpg',
        sort_order: 4,
      },
      {
        name: 'Glam Makeup',
        category: 'makeup',
        description:
          'Red-carpet definition featuring smoky dimension, seamless contour, radiant champagne highlight, and individual luxury lash accents.',
        price: '$180',
        duration: '60–75 mins',
        image_url: '/assets/images/services/glam-makeup.jpg',
        sort_order: 5,
      },
      {
        name: 'Event Makeup',
        category: 'makeup',
        description:
          'Polished editorial makeup for race days, corporate black-tie galas, graduations, and formal occasions across Perth, delivered in your own home.',
        price: '$160',
        duration: '60 mins',
        image_url: '/assets/images/services/event-makeup.jpg',
        sort_order: 6,
      },
      {
        name: 'Bridal Hair Styling',
        category: 'hair',
        description:
          'Timeless chignons, sculpted low buns, or romantic half-up bridal silhouettes crafted with veil placement and humidity-resistant luxury hold.',
        price: '$210',
        duration: '60–75 mins',
        image_url: '/assets/images/services/bridal-hair.jpg',
        sort_order: 7,
      },
      {
        name: 'Professional Hair Styling',
        category: 'hair',
        description:
          'Sleek editorial blowouts, polished ponytails, and structured updos tailored to complement your neckline, outfit, and occasion.',
        price: '$135',
        duration: '45–60 mins',
        image_url: '/assets/images/services/professional-hair.jpg',
        sort_order: 8,
      },
      {
        name: 'Curls & Waves',
        category: 'hair',
        description:
          'Velvety Hollywood waves, bouncy salon curls, or modern textured movement with luminous shine and touchable hold.',
        price: '$125',
        duration: '45 mins',
        image_url: '/assets/images/services/curls-waves.jpg',
        sort_order: 9,
      },
      {
        name: 'Special Occasion Hair Styling',
        category: 'hair',
        description:
          'Custom occasion hair artistry for bridesmaids, formal balls, photoshoots, and milestone celebrations with personalised accessory styling.',
        price: '$145',
        duration: '50–60 mins',
        image_url: '/assets/images/services/occasion-hair.jpg',
        sort_order: 10,
      },
    ];

    const stmt = db.prepare(`
      INSERT INTO services (name, slug, category, description, price, duration, image_url, is_published, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    for (const s of defaultServices) {
      stmt.run(s.name, slugify(s.name), s.category, s.description, s.price, s.duration, s.image_url, s.sort_order);
    }
  }

  const catCount = db.prepare('SELECT COUNT(*) AS cnt FROM gallery_categories').get().cnt;
  if (catCount === 0) {
    const categories = [
      'Bridal Makeup',
      'Party & Event Glam',
      'Natural & Editorial',
      'Bridal Hair',
      'Curls & Styling',
    ];
    const catStmt = db.prepare(
      'INSERT INTO gallery_categories (name, slug, sort_order) VALUES (?, ?, ?)'
    );
    categories.forEach((name, idx) => {
      catStmt.run(name, slugify(name), idx + 1);
    });
  }

  const galleryCount = db.prepare('SELECT COUNT(*) AS cnt FROM gallery_images').get().cnt;
  if (galleryCount === 0) {
    const defaultGallery = [
      {
        title: 'Luminous Silk Bridal Finish',
        description: 'Soft-focus bridal complexion with champagne shimmer and delicate rose lip.',
        category: 'Bridal Makeup',
        image_url: '/assets/images/gallery/gallery-1.jpg',
        sort_order: 1,
      },
      {
        title: 'Evening Champagne Glam',
        description: 'Warm bronze smoky eye and radiant skin prepared for a Perth gala evening.',
        category: 'Party & Event Glam',
        image_url: '/assets/images/gallery/gallery-2.jpg',
        sort_order: 2,
      },
      {
        title: 'Sculpted Bridal Chignon',
        description: 'Timeless textured low updo designed for effortless veil and pin placement.',
        category: 'Bridal Hair',
        image_url: '/assets/images/gallery/gallery-3.jpg',
        sort_order: 3,
      },
      {
        title: 'Romantic Engagement Glow',
        description: 'Peachy-nude editorial warmth crafted for golden-hour engagement portraits.',
        category: 'Natural & Editorial',
        image_url: '/assets/images/gallery/gallery-4.jpg',
        sort_order: 4,
      },
      {
        title: 'Velvet Hollywood Waves',
        description: 'Glossy brushed waves with luminous shine and weightless movement.',
        category: 'Curls & Styling',
        image_url: '/assets/images/gallery/gallery-5.jpg',
        sort_order: 5,
      },
      {
        title: 'Skin-First Editorial Radiance',
        description: 'Dewy complexion, feathered brows, and soft satin neutral tones.',
        category: 'Natural & Editorial',
        image_url: '/assets/images/gallery/gallery-6.jpg',
        sort_order: 6,
      },
      {
        title: 'Bridal Morning Preparation',
        description: 'Calm luxury at-home bridal preparation across Perth metropolitan suburbs.',
        category: 'Bridal Makeup',
        image_url: '/assets/images/gallery/gallery-7.jpg',
        sort_order: 7,
      },
      {
        title: 'Soft Textured Half-Up Waves',
        description: 'Romantic pinned curls styled for bridesmaids and evening celebrations.',
        category: 'Curls & Styling',
        image_url: '/assets/images/gallery/gallery-8.jpg',
        sort_order: 8,
      },
    ];
    const gStmt = db.prepare(`
      INSERT INTO gallery_images (title, description, category, image_url, is_published, sort_order)
      VALUES (?, ?, ?, ?, 1, ?)
    `);
    for (const item of defaultGallery) {
      gStmt.run(item.title, item.description, item.category, item.image_url, item.sort_order);
    }
  }

  const testCount = db.prepare('SELECT COUNT(*) AS cnt FROM testimonials').get().cnt;
  if (testCount === 0) {
    const defaultTestimonials = [
      {
        client_name: 'Sophia M.',
        service_name: 'Bridal Makeup & Hair Styling',
        suburb: 'Cottesloe, Perth',
        quote:
          'Having Timeless Beauty come directly to our Cottesloe home on my wedding morning made the entire morning calm and effortless. My makeup stayed luminous through twelve hours of celebrations and photographs.',
        sort_order: 1,
      },
      {
        client_name: 'Isabelle R.',
        service_name: 'Engagement Makeup',
        suburb: 'Subiaco, Perth',
        quote:
          'I wanted soft, elevated skin that still felt like me. The complexion work was weightless, flattering in natural sunlight, and lasted beautifully right through our engagement dinner.',
        sort_order: 2,
      },
      {
        client_name: 'Chloe T.',
        service_name: 'Glam Makeup & Hollywood Waves',
        suburb: 'South Perth, WA',
        quote:
          'Every brush and product felt thoughtfully curated and spotless. My Hollywood waves held their bounce all night and the rose-champagne eye look received endless compliments.',
        sort_order: 3,
      },
      {
        client_name: 'Amara K.',
        service_name: 'Party Makeup & Curls',
        suburb: 'Nedlands, Perth',
        quote:
          'So convenient being styled at home before my sister’s 30th celebration. Punctual, attentive, and genuinely luxurious from prep skincare through the final setting mist.',
        sort_order: 4,
      },
    ];
    const tStmt = db.prepare(`
      INSERT INTO testimonials (client_name, service_name, suburb, quote, is_published, sort_order)
      VALUES (?, ?, ?, ?, 1, ?)
    `);
    for (const t of defaultTestimonials) {
      tStmt.run(t.client_name, t.service_name, t.suburb, t.quote, t.sort_order);
    }
  }

  const defaultSettings = {
    hero_eyebrow: 'Perth, Western Australia • Luxury Mobile Artistry',
    hero_heading: 'Enhance Your Beauty. Feel Timeless.',
    hero_description:
      'Professional Makeup & Hair Styling in Perth. Experience luxury beauty services in the comfort of your own home.',
    hero_cta_primary: 'Book Your Appointment',
    hero_cta_secondary: 'Explore Our Services',
    about_eyebrow: 'The Timeless Beauty Philosophy',
    about_heading: 'Refined Artistry, Created Around You',
    about_body:
      'Based in Perth, Western Australia, Timeless Beauty brings editorial-calibre makeup artistry and bespoke hair styling straight to your private space. Using prestige international formulations, meticulous brush hygiene, and skin-first preparation, every look is tailored to photograph flawlessly while feeling weightless from morning preparation to final toast.',
    home_visit_eyebrow: 'Perth-Wide At-Home Studio',
    home_visit_heading: 'Luxury Beauty, Delivered to Your Doorstep',
    home_visit_description:
      'Skip salon traffic and early-morning rushing. Our mobile makeup and hair styling experience arrives at your Perth residence, bridal suite, or hotel fully equipped with studio lighting, curated luxury cosmetics, and professional styling tools.',
    booking_cta_heading: 'Ready to Elevate Your Next Occasion?',
    booking_cta_description:
      'Reserve your mobile makeup and hair appointment anywhere across Perth, Western Australia directly via WhatsApp.',
    whatsapp_number: '61408423617',
    whatsapp_display: '+61 408 423 617',
    contact_email: 'bookings@timelessbeautyperth.com.au',
    service_area: 'Perth & Surrounding Suburbs, Western Australia (Mobile Home Visit Service)',
    instagram_url: 'https://www.instagram.com/',
    facebook_url: 'https://www.facebook.com/',
    tiktok_url: 'https://www.tiktok.com/',
    pinterest_url: '',
    seo_title: 'Timeless Beauty | Luxury Makeup Artist & Hair Styling Perth, WA',
    seo_description:
      'Professional mobile makeup artist and hair styling in Perth, Western Australia. Bridal makeup, party glam, engagement makeup, curls & waves delivered to your home.',
    seo_keywords:
      'Makeup Artist Perth, Bridal Makeup Perth, Mobile Makeup Artist Perth, Hair Styling Perth, Mobile Hair Styling Perth, Professional Makeup Artist Perth, Party Makeup Perth, At Home Makeup Artist Perth, Makeup and Hair Styling Perth',
    seo_canonical_url: `${SITE_URL}/`,
    seo_og_title: 'Timeless Beauty | Luxury Perth Makeup & Hair Styling',
    seo_og_description:
      'Enhance Your Beauty. Feel Timeless. Luxury mobile makeup & hair styling across Perth, Western Australia.',
    seo_og_image: '/assets/images/hero/hero-bridal.jpg',
    footer_tagline:
      'Luxury mobile makeup artistry and hair styling delivered across Perth, Western Australia.',
  };

  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO site_settings (setting_key, setting_value) VALUES (?, ?)'
  );
  for (const [k, v] of Object.entries(defaultSettings)) {
    insertSetting.run(k, v);
  }
}

seedDatabase();

function getSettingsMap() {
  const rows = db.prepare('SELECT setting_key, setting_value FROM site_settings').all();
  const map = {};
  for (const row of rows) {
    map[row.setting_key] = row.setting_value;
  }
  return map;
}

// ------------------------- Express App & Middleware -------------------------

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// Basic security headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Simple login rate limiter (max 10 attempts per 15 min per IP)
const loginAttempts = new Map();
function checkLoginRateLimit(req, res, next) {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const record = loginAttempts.get(ip);
  if (record && now - record.firstAttempt < windowMs) {
    if (record.count >= 10) {
      return res.status(429).json({
        error: 'Too many login attempts. Please wait 15 minutes and try again.',
      });
    }
  } else if (record && now - record.firstAttempt >= windowMs) {
    loginAttempts.delete(ip);
  }
  next();
}

function recordFailedLogin(ip) {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const existing = loginAttempts.get(ip);
  if (!existing || now - existing.firstAttempt >= windowMs) {
    loginAttempts.set(ip, { count: 1, firstAttempt: now });
  } else {
    existing.count += 1;
  }
}

function clearLoginFailures(ip) {
  loginAttempts.delete(ip);
}

// Same-origin CSRF check for mutating API requests
function verifySameOrigin(req, res, next) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next();
  }
  const host = req.get('host');
  const origin = req.get('origin');
  const referer = req.get('referer');

  if (origin) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) {
        return res.status(403).json({ error: 'Cross-origin request rejected.' });
      }
    } catch {
      return res.status(403).json({ error: 'Invalid origin header.' });
    }
  } else if (referer) {
    try {
      const refHost = new URL(referer).host;
      if (refHost !== host) {
        return res.status(403).json({ error: 'Cross-origin referer rejected.' });
      }
    } catch {
      return res.status(403).json({ error: 'Invalid referer header.' });
    }
  }
  next();
}

app.use('/api/admin', verifySameOrigin);
app.use('/api/auth', verifySameOrigin);

function getSessionAdmin(req) {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken || rawToken.length < 32) return null;

  const tokenHash = hashSessionToken(rawToken);
  const row = db
    .prepare(
      `SELECT s.token_hash, s.expires_at, a.id AS admin_id, a.username, a.must_change_password
       FROM sessions s
       JOIN admins a ON a.id = s.admin_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash);

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  return {
    tokenHash: row.token_hash,
    id: row.admin_id,
    username: row.username,
    mustChangePassword: Boolean(row.must_change_password),
  };
}

function requireAdmin(req, res, next) {
  const admin = getSessionAdmin(req);
  if (!admin) {
    return res.status(401).json({ error: 'Authentication required. Please log in.' });
  }
  req.admin = admin;
  next();
}

function setSessionCookie(req, res, rawToken, expiresAtDate) {
  const isHttps = req.secure || req.get('x-forwarded-proto') === 'https';
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Expires=${expiresAtDate.toUTCString()}`,
  ];
  if (isHttps) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res) {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Expires=Thu, 01 Jan 1970 00:00:00 GMT`
  );
}

// ------------------------- Multer Upload Setup -------------------------

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const ALLOWED_MIMETYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function createUploadMiddleware(subFolder) {
  const targetDir = path.join(UPLOAD_DIR, subFolder);
  fs.mkdirSync(targetDir, { recursive: true });

  const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, targetDir),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '.jpg';
      const uniqueName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${safeExt}`;
      cb(null, uniqueName);
    },
  });

  return multer({
    storage,
    limits: {
      fileSize: MAX_UPLOAD_BYTES,
      files: 20,
    },
    fileFilter: (req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIMETYPES.has(file.mimetype)) {
        return cb(new Error('Only JPG, PNG, and WEBP image files are permitted.'));
      }
      cb(null, true);
    },
  });
}

const uploadServiceImage = createUploadMiddleware('services');
const uploadGalleryImages = createUploadMiddleware('gallery');

function validateUploadedFiles(files) {
  const valid = [];
  const invalid = [];
  for (const file of files) {
    if (hasValidImageSignature(file.path)) {
      valid.push(file);
    } else {
      invalid.push(file);
      try {
        fs.unlinkSync(file.path);
      } catch {
        // Ignore cleanup failure
      }
    }
  }
  return { valid, invalid };
}

// ------------------------- Auth Routes -------------------------

app.post('/api/auth/login', checkLoginRateLimit, (req, res) => {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const ip = req.ip || req.socket.remoteAddress || 'unknown';

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }

  const admin = db
    .prepare('SELECT id, username, password_hash, must_change_password FROM admins WHERE username = ?')
    .get(username);

  if (!admin || !verifyPassword(password, admin.password_hash)) {
    recordFailedLogin(ip);
    return res.status(401).json({ error: 'Invalid username or password.' });
  }

  clearLoginFailures(ip);

  // Clean expired sessions opportunistically
  db.prepare("DELETE FROM sessions WHERE datetime(expires_at) <= datetime('now')").run();

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 3600 * 1000);

  db.prepare('INSERT INTO sessions (token_hash, admin_id, expires_at) VALUES (?, ?, ?)').run(
    tokenHash,
    admin.id,
    expiresAt.toISOString()
  );

  setSessionCookie(req, res, rawToken, expiresAt);
  res.json({
    authenticated: true,
    admin: {
      id: admin.id,
      username: admin.username,
      mustChangePassword: Boolean(admin.must_change_password),
    },
  });
});

app.post('/api/auth/logout', (req, res) => {
  const admin = getSessionAdmin(req);
  if (admin) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(admin.tokenHash);
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.get('/api/auth/session', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const admin = getSessionAdmin(req);
  if (!admin) {
    return res.status(401).json({ authenticated: false });
  }
  res.json({
    authenticated: true,
    admin: {
      id: admin.id,
      username: admin.username,
      mustChangePassword: admin.mustChangePassword,
    },
  });
});

app.post('/api/auth/change-password', requireAdmin, (req, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newUsername = String(req.body?.newUsername || req.admin.username).trim();
  const newPassword = String(req.body?.newPassword || '');

  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'Current password and new password are required.' });
  }
  if (newPassword.length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
  }
  if (newUsername.length < 3 || newUsername.length > 40 || !/^[a-zA-Z0-9._-]+$/.test(newUsername)) {
    return res.status(400).json({
      error: 'Username must be 3–40 characters (letters, numbers, dot, underscore, hyphen).',
    });
  }

  const adminRow = db.prepare('SELECT id, password_hash FROM admins WHERE id = ?').get(req.admin.id);
  if (!adminRow || !verifyPassword(currentPassword, adminRow.password_hash)) {
    return res.status(401).json({ error: 'Current password is incorrect.' });
  }

  const conflict = db
    .prepare('SELECT id FROM admins WHERE username = ? AND id != ?')
    .get(newUsername, req.admin.id);
  if (conflict) {
    return res.status(409).json({ error: 'Username is already taken.' });
  }

  const updatedHash = hashPassword(newPassword);
  db.prepare(
    "UPDATE admins SET username = ?, password_hash = ?, must_change_password = 0, updated_at = datetime('now') WHERE id = ?"
  ).run(newUsername, updatedHash, req.admin.id);

  // Invalidate any older sessions except current one
  db.prepare('DELETE FROM sessions WHERE admin_id = ? AND token_hash != ?').run(
    req.admin.id,
    req.admin.tokenHash
  );

  res.json({
    ok: true,
    admin: {
      id: req.admin.id,
      username: newUsername,
      mustChangePassword: false,
    },
  });
});

// ------------------------- Public API Routes -------------------------

app.get('/api/health', (req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

app.get('/api/public/site-data', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const settings = getSettingsMap();
  const services = db
    .prepare(
      'SELECT id, name, slug, category, description, price, duration, image_url, sort_order FROM services WHERE is_published = 1 ORDER BY sort_order ASC, id ASC'
    )
    .all();
  const galleryCategories = db
    .prepare('SELECT id, name, slug, sort_order FROM gallery_categories ORDER BY sort_order ASC, id ASC')
    .all();
  const galleryImages = db
    .prepare(
      'SELECT id, title, description, category, image_url, sort_order FROM gallery_images WHERE is_published = 1 ORDER BY sort_order ASC, id ASC'
    )
    .all();
  const testimonials = db
    .prepare(
      'SELECT id, client_name, service_name, suburb, quote, sort_order FROM testimonials WHERE is_published = 1 ORDER BY sort_order ASC, id ASC'
    )
    .all();

  res.json({
    settings,
    services,
    galleryCategories,
    galleryImages,
    testimonials,
  });
});

app.get('/api/public/services', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const services = db
    .prepare(
      'SELECT id, name, slug, category, description, price, duration, image_url, sort_order FROM services WHERE is_published = 1 ORDER BY sort_order ASC, id ASC'
    )
    .all();
  res.json({ services });
});

app.get('/api/public/gallery', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const categories = db
    .prepare('SELECT id, name, slug, sort_order FROM gallery_categories ORDER BY sort_order ASC, id ASC')
    .all();
  const images = db
    .prepare(
      'SELECT id, title, description, category, image_url, sort_order FROM gallery_images WHERE is_published = 1 ORDER BY sort_order ASC, id ASC'
    )
    .all();
  res.json({ categories, images });
});

app.get('/api/public/testimonials', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const testimonials = db
    .prepare(
      'SELECT id, client_name, service_name, suburb, quote, sort_order FROM testimonials WHERE is_published = 1 ORDER BY sort_order ASC, id ASC'
    )
    .all();
  res.json({ testimonials });
});

app.get('/api/public/settings', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ settings: getSettingsMap() });
});

// ------------------------- Admin: Services -------------------------

app.get('/api/admin/services', requireAdmin, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const services = db
    .prepare('SELECT * FROM services ORDER BY sort_order ASC, id ASC')
    .all();
  res.json({ services });
});

app.post('/api/admin/services', requireAdmin, uploadServiceImage.single('image'), (req, res) => {
  if (req.file) {
    const { valid } = validateUploadedFiles([req.file]);
    if (valid.length === 0) {
      return res.status(400).json({ error: 'Uploaded file is not a valid JPG, PNG, or WEBP image.' });
    }
  }

  const name = String(req.body?.name || '').trim();
  const category = String(req.body?.category || 'makeup').trim().toLowerCase();
  const description = String(req.body?.description || '').trim();
  const price = String(req.body?.price || 'Enquire for Price').trim();
  const duration = String(req.body?.duration || '').trim();
  const isPublished =
    req.body?.is_published === '0' || req.body?.is_published === false || req.body?.is_published === 'false'
      ? 0
      : 1;
  let sortOrder = Number.parseInt(req.body?.sort_order, 10);

  if (!name || !description) {
    if (req.file) fs.unlinkSync(req.file.path);
    return res.status(400).json({ error: 'Service name and description are required.' });
  }
  if (!['makeup', 'hair'].includes(category)) {
    if (req.file) fs.unlinkSync(req.file.path);
    return res.status(400).json({ error: 'Category must be either "makeup" or "hair".' });
  }

  let imageUrl = '';
  if (req.file) {
    imageUrl = `/uploads/services/${req.file.filename}`;
  } else if (isSafeImagePath(req.body?.image_url)) {
    imageUrl = req.body.image_url.trim();
  } else {
    imageUrl =
      category === 'hair'
        ? '/assets/images/services/professional-hair.jpg'
        : '/assets/images/services/bridal-makeup.jpg';
  }

  if (Number.isNaN(sortOrder)) {
    const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM services').get().m;
    sortOrder = maxOrder + 1;
  }

  const slug = uniqueServiceSlug(name);
  const info = db
    .prepare(
      `INSERT INTO services (name, slug, category, description, price, duration, image_url, is_published, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(name, slug, category, description, price, duration, imageUrl, isPublished, sortOrder);

  const created = db.prepare('SELECT * FROM services WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json({ service: created });
});

app.put('/api/admin/services/:id', requireAdmin, uploadServiceImage.single('image'), (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM services WHERE id = ?').get(id);
  if (!existing) {
    if (req.file) fs.unlinkSync(req.file.path);
    return res.status(404).json({ error: 'Service not found.' });
  }

  if (req.file) {
    const { valid } = validateUploadedFiles([req.file]);
    if (valid.length === 0) {
      return res.status(400).json({ error: 'Uploaded file is not a valid JPG, PNG, or WEBP image.' });
    }
  }

  const name = String(req.body?.name ?? existing.name).trim();
  const category = String(req.body?.category ?? existing.category).trim().toLowerCase();
  const description = String(req.body?.description ?? existing.description).trim();
  const price = String(req.body?.price ?? existing.price).trim();
  const duration = String(req.body?.duration ?? existing.duration).trim();
  const isPublished =
    req.body?.is_published === undefined
      ? existing.is_published
      : req.body.is_published === '0' || req.body.is_published === false || req.body.is_published === 'false'
        ? 0
        : 1;
  const parsedSort = Number.parseInt(req.body?.sort_order, 10);
  const sortOrder = Number.isNaN(parsedSort) ? existing.sort_order : parsedSort;

  if (!name || !description) {
    if (req.file) fs.unlinkSync(req.file.path);
    return res.status(400).json({ error: 'Service name and description are required.' });
  }
  if (!['makeup', 'hair'].includes(category)) {
    if (req.file) fs.unlinkSync(req.file.path);
    return res.status(400).json({ error: 'Category must be "makeup" or "hair".' });
  }

  let imageUrl = existing.image_url;
  if (req.file) {
    imageUrl = `/uploads/services/${req.file.filename}`;
    deleteLocalUploadIfManaged(existing.image_url);
  } else if (req.body?.image_url && isSafeImagePath(req.body.image_url)) {
    const incomingUrl = req.body.image_url.trim();
    if (incomingUrl !== existing.image_url) {
      deleteLocalUploadIfManaged(existing.image_url);
      imageUrl = incomingUrl;
    }
  }

  const slug = name === existing.name ? existing.slug : uniqueServiceSlug(name, id);

  db.prepare(
    `UPDATE services
     SET name = ?, slug = ?, category = ?, description = ?, price = ?, duration = ?, image_url = ?, is_published = ?, sort_order = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(name, slug, category, description, price, duration, imageUrl, isPublished, sortOrder, id);

  const updated = db.prepare('SELECT * FROM services WHERE id = ?').get(id);
  res.json({ service: updated });
});

app.patch('/api/admin/services/reorder', requireAdmin, (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : null;
  if (!items) {
    return res.status(400).json({ error: 'Expected items array.' });
  }

  const updateStmt = db.prepare(
    "UPDATE services SET sort_order = ?, updated_at = datetime('now') WHERE id = ?"
  );
  db.exec('BEGIN');
  try {
    for (const item of items) {
      const id = Number.parseInt(item.id, 10);
      const sortOrder = Number.parseInt(item.sort_order, 10);
      if (!Number.isNaN(id) && !Number.isNaN(sortOrder)) {
        updateStmt.run(sortOrder, id);
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    return res.status(500).json({ error: 'Failed to reorder services.' });
  }

  const services = db.prepare('SELECT * FROM services ORDER BY sort_order ASC, id ASC').all();
  res.json({ services });
});

app.patch('/api/admin/services/:id/publish', requireAdmin, (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM services WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Service not found.' });

  const nextState =
    req.body?.is_published === undefined
      ? existing.is_published
        ? 0
        : 1
      : req.body.is_published
        ? 1
        : 0;

  db.prepare("UPDATE services SET is_published = ?, updated_at = datetime('now') WHERE id = ?").run(
    nextState,
    id
  );
  const updated = db.prepare('SELECT * FROM services WHERE id = ?').get(id);
  res.json({ service: updated });
});

app.delete('/api/admin/services/:id', requireAdmin, (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM services WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Service not found.' });

  db.prepare('DELETE FROM services WHERE id = ?').run(id);
  deleteLocalUploadIfManaged(existing.image_url);
  res.json({ ok: true });
});

// ------------------------- Admin: Gallery Categories -------------------------

app.get('/api/admin/gallery/categories', requireAdmin, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const categories = db
    .prepare('SELECT * FROM gallery_categories ORDER BY sort_order ASC, id ASC')
    .all();
  res.json({ categories });
});

app.post('/api/admin/gallery/categories', requireAdmin, (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Category name is required.' });

  const exists = db.prepare('SELECT id FROM gallery_categories WHERE lower(name) = lower(?)').get(name);
  if (exists) return res.status(409).json({ error: 'Category already exists.' });

  const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM gallery_categories').get().m;
  const slug = uniqueCategorySlug(name);
  const info = db
    .prepare('INSERT INTO gallery_categories (name, slug, sort_order) VALUES (?, ?, ?)')
    .run(name, slug, maxOrder + 1);

  const category = db.prepare('SELECT * FROM gallery_categories WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json({ category });
});

app.put('/api/admin/gallery/categories/:id', requireAdmin, (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM gallery_categories WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Category not found.' });

  const name = String(req.body?.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Category name is required.' });

  const conflict = db
    .prepare('SELECT id FROM gallery_categories WHERE lower(name) = lower(?) AND id != ?')
    .get(name, id);
  if (conflict) return res.status(409).json({ error: 'Another category already has this name.' });

  const slug = uniqueCategorySlug(name, id);
  db.exec('BEGIN');
  try {
    db.prepare('UPDATE gallery_categories SET name = ?, slug = ? WHERE id = ?').run(name, slug, id);
    db.prepare("UPDATE gallery_images SET category = ?, updated_at = datetime('now') WHERE category = ?").run(
      name,
      existing.name
    );
    db.exec('COMMIT');
  } catch {
    db.exec('ROLLBACK');
    return res.status(500).json({ error: 'Failed to update category.' });
  }

  const updated = db.prepare('SELECT * FROM gallery_categories WHERE id = ?').get(id);
  res.json({ category: updated });
});

app.delete('/api/admin/gallery/categories/:id', requireAdmin, (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM gallery_categories WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Category not found.' });

  const remaining = db
    .prepare('SELECT name FROM gallery_categories WHERE id != ? ORDER BY sort_order ASC, id ASC LIMIT 1')
    .get(id);
  const fallbackCategory = remaining ? remaining.name : 'Portfolio';

  db.exec('BEGIN');
  try {
    db.prepare("UPDATE gallery_images SET category = ?, updated_at = datetime('now') WHERE category = ?").run(
      fallbackCategory,
      existing.name
    );
    db.prepare('DELETE FROM gallery_categories WHERE id = ?').run(id);
    db.exec('COMMIT');
  } catch {
    db.exec('ROLLBACK');
    return res.status(500).json({ error: 'Failed to delete category.' });
  }

  res.json({ ok: true, reassignedTo: fallbackCategory });
});

// ------------------------- Admin: Gallery Images -------------------------

app.get('/api/admin/gallery', requireAdmin, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const images = db
    .prepare('SELECT * FROM gallery_images ORDER BY sort_order ASC, id ASC')
    .all();
  res.json({ images });
});

app.post('/api/admin/gallery', requireAdmin, uploadGalleryImages.array('images', 20), (req, res) => {
  const files = Array.isArray(req.files) ? req.files : [];
  if (files.length === 0) {
    return res.status(400).json({ error: 'Please upload at least one JPG, PNG, or WEBP image.' });
  }

  const { valid, invalid } = validateUploadedFiles(files);
  if (valid.length === 0) {
    return res.status(400).json({ error: 'No valid JPG, PNG, or WEBP files were uploaded.' });
  }

  const category = String(req.body?.category || 'Bridal Makeup').trim() || 'Bridal Makeup';
  const baseTitle = String(req.body?.title || '').trim();
  const description = String(req.body?.description || '').trim();
  const isPublished =
    req.body?.is_published === '0' || req.body?.is_published === false || req.body?.is_published === 'false'
      ? 0
      : 1;

  // Ensure category exists in gallery_categories if user supplied a new one
  const catExists = db.prepare('SELECT id FROM gallery_categories WHERE lower(name) = lower(?)').get(category);
  if (!catExists) {
    const maxCat = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM gallery_categories').get().m;
    db.prepare('INSERT INTO gallery_categories (name, slug, sort_order) VALUES (?, ?, ?)').run(
      category,
      uniqueCategorySlug(category),
      maxCat + 1
    );
  }

  let maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM gallery_images').get().m;
  const insertStmt = db.prepare(`
    INSERT INTO gallery_images (title, description, category, image_url, is_published, sort_order)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const createdItems = [];
  valid.forEach((file, index) => {
    maxOrder += 1;
    const cleanOrig = path
      .basename(file.originalname || '', path.extname(file.originalname || ''))
      .replace(/[-_]+/g, ' ')
      .trim();
    const title = baseTitle
      ? valid.length > 1
        ? `${baseTitle} (${index + 1})`
        : baseTitle
      : cleanOrig || `${category} Look ${maxOrder}`;
    const imageUrl = `/uploads/gallery/${file.filename}`;
    const info = insertStmt.run(title, description, category, imageUrl, isPublished, maxOrder);
    createdItems.push(db.prepare('SELECT * FROM gallery_images WHERE id = ?').get(info.lastInsertRowid));
  });

  res.status(201).json({
    images: createdItems,
    rejectedCount: invalid.length,
  });
});

app.put('/api/admin/gallery/:id', requireAdmin, uploadGalleryImages.single('image'), (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM gallery_images WHERE id = ?').get(id);
  if (!existing) {
    if (req.file) fs.unlinkSync(req.file.path);
    return res.status(404).json({ error: 'Gallery photograph not found.' });
  }

  if (req.file) {
    const { valid } = validateUploadedFiles([req.file]);
    if (valid.length === 0) {
      return res.status(400).json({ error: 'Uploaded file is not a valid JPG, PNG, or WEBP image.' });
    }
  }

  const title = String(req.body?.title ?? existing.title).trim();
  const description = String(req.body?.description ?? existing.description).trim();
  const category = String(req.body?.category ?? existing.category).trim() || existing.category;
  const isPublished =
    req.body?.is_published === undefined
      ? existing.is_published
      : req.body.is_published === '0' || req.body.is_published === false || req.body.is_published === 'false'
        ? 0
        : 1;
  const parsedSort = Number.parseInt(req.body?.sort_order, 10);
  const sortOrder = Number.isNaN(parsedSort) ? existing.sort_order : parsedSort;

  if (!title) {
    if (req.file) fs.unlinkSync(req.file.path);
    return res.status(400).json({ error: 'Image title is required.' });
  }

  let imageUrl = existing.image_url;
  if (req.file) {
    imageUrl = `/uploads/gallery/${req.file.filename}`;
    deleteLocalUploadIfManaged(existing.image_url);
  }

  db.prepare(
    `UPDATE gallery_images
     SET title = ?, description = ?, category = ?, image_url = ?, is_published = ?, sort_order = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(title, description, category, imageUrl, isPublished, sortOrder, id);

  const updated = db.prepare('SELECT * FROM gallery_images WHERE id = ?').get(id);
  res.json({ image: updated });
});

app.patch('/api/admin/gallery/reorder', requireAdmin, (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : null;
  if (!items) return res.status(400).json({ error: 'Expected items array.' });

  const updateStmt = db.prepare(
    "UPDATE gallery_images SET sort_order = ?, updated_at = datetime('now') WHERE id = ?"
  );
  db.exec('BEGIN');
  try {
    for (const item of items) {
      const id = Number.parseInt(item.id, 10);
      const sortOrder = Number.parseInt(item.sort_order, 10);
      if (!Number.isNaN(id) && !Number.isNaN(sortOrder)) {
        updateStmt.run(sortOrder, id);
      }
    }
    db.exec('COMMIT');
  } catch {
    db.exec('ROLLBACK');
    return res.status(500).json({ error: 'Failed to reorder gallery photographs.' });
  }

  const images = db.prepare('SELECT * FROM gallery_images ORDER BY sort_order ASC, id ASC').all();
  res.json({ images });
});

app.delete('/api/admin/gallery/:id', requireAdmin, (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM gallery_images WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Gallery photograph not found.' });

  db.prepare('DELETE FROM gallery_images WHERE id = ?').run(id);
  deleteLocalUploadIfManaged(existing.image_url);
  res.json({ ok: true });
});

// ------------------------- Admin: Testimonials -------------------------

app.get('/api/admin/testimonials', requireAdmin, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const testimonials = db
    .prepare('SELECT * FROM testimonials ORDER BY sort_order ASC, id ASC')
    .all();
  res.json({ testimonials });
});

app.post('/api/admin/testimonials', requireAdmin, (req, res) => {
  const clientName = String(req.body?.client_name || '').trim();
  const serviceName = String(req.body?.service_name || '').trim();
  const suburb = String(req.body?.suburb || 'Perth, WA').trim();
  const quote = String(req.body?.quote || '').trim();
  const isPublished = req.body?.is_published === false || req.body?.is_published === 0 ? 0 : 1;
  let sortOrder = Number.parseInt(req.body?.sort_order, 10);

  if (!clientName || !quote) {
    return res.status(400).json({ error: 'Client name and testimonial quote are required.' });
  }

  if (Number.isNaN(sortOrder)) {
    const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM testimonials').get().m;
    sortOrder = maxOrder + 1;
  }

  const info = db
    .prepare(
      `INSERT INTO testimonials (client_name, service_name, suburb, quote, is_published, sort_order)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(clientName, serviceName, suburb, quote, isPublished, sortOrder);

  const created = db.prepare('SELECT * FROM testimonials WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json({ testimonial: created });
});

app.put('/api/admin/testimonials/:id', requireAdmin, (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM testimonials WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Testimonial not found.' });

  const clientName = String(req.body?.client_name ?? existing.client_name).trim();
  const serviceName = String(req.body?.service_name ?? existing.service_name).trim();
  const suburb = String(req.body?.suburb ?? existing.suburb).trim();
  const quote = String(req.body?.quote ?? existing.quote).trim();
  const isPublished =
    req.body?.is_published === undefined
      ? existing.is_published
      : req.body.is_published
        ? 1
        : 0;
  const parsedSort = Number.parseInt(req.body?.sort_order, 10);
  const sortOrder = Number.isNaN(parsedSort) ? existing.sort_order : parsedSort;

  if (!clientName || !quote) {
    return res.status(400).json({ error: 'Client name and testimonial quote are required.' });
  }

  db.prepare(
    `UPDATE testimonials
     SET client_name = ?, service_name = ?, suburb = ?, quote = ?, is_published = ?, sort_order = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(clientName, serviceName, suburb, quote, isPublished, sortOrder, id);

  const updated = db.prepare('SELECT * FROM testimonials WHERE id = ?').get(id);
  res.json({ testimonial: updated });
});

app.patch('/api/admin/testimonials/:id/publish', requireAdmin, (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM testimonials WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Testimonial not found.' });

  const nextState =
    req.body?.is_published === undefined
      ? existing.is_published
        ? 0
        : 1
      : req.body.is_published
        ? 1
        : 0;

  db.prepare("UPDATE testimonials SET is_published = ?, updated_at = datetime('now') WHERE id = ?").run(
    nextState,
    id
  );
  const updated = db.prepare('SELECT * FROM testimonials WHERE id = ?').get(id);
  res.json({ testimonial: updated });
});

app.delete('/api/admin/testimonials/:id', requireAdmin, (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM testimonials WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Testimonial not found.' });

  db.prepare('DELETE FROM testimonials WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ------------------------- Admin: Website Settings -------------------------

const ALLOWED_SETTING_KEYS = new Set([
  'hero_eyebrow',
  'hero_heading',
  'hero_description',
  'hero_cta_primary',
  'hero_cta_secondary',
  'about_eyebrow',
  'about_heading',
  'about_body',
  'home_visit_eyebrow',
  'home_visit_heading',
  'home_visit_description',
  'booking_cta_heading',
  'booking_cta_description',
  'whatsapp_number',
  'whatsapp_display',
  'contact_email',
  'service_area',
  'instagram_url',
  'facebook_url',
  'tiktok_url',
  'pinterest_url',
  'seo_title',
  'seo_description',
  'seo_keywords',
  'seo_canonical_url',
  'seo_og_title',
  'seo_og_description',
  'seo_og_image',
  'footer_tagline',
]);

app.get('/api/admin/settings', requireAdmin, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ settings: getSettingsMap() });
});

app.put('/api/admin/settings', requireAdmin, (req, res) => {
  const incoming = req.body?.settings && typeof req.body.settings === 'object' ? req.body.settings : req.body;
  if (!incoming || typeof incoming !== 'object') {
    return res.status(400).json({ error: 'Invalid settings payload.' });
  }

  const upsert = db.prepare(`
    INSERT INTO site_settings (setting_key, setting_value, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(setting_key) DO UPDATE SET
      setting_value = excluded.setting_value,
      updated_at = datetime('now')
  `);

  db.exec('BEGIN');
  try {
    for (const [key, value] of Object.entries(incoming)) {
      if (!ALLOWED_SETTING_KEYS.has(key)) continue;
      let cleanVal = String(value ?? '').trim();
      if (key === 'whatsapp_number') {
        cleanVal = cleanVal.replace(/[^\d]/g, '') || '61408423617';
      }
      upsert.run(key, cleanVal);
    }
    db.exec('COMMIT');
  } catch {
    db.exec('ROLLBACK');
    return res.status(500).json({ error: 'Failed to save website settings.' });
  }

  res.json({ settings: getSettingsMap() });
});

// ------------------------- Dynamic SEO & HTML Routes -------------------------

function getCanonicalBase(settings) {
  const raw = (settings.seo_canonical_url || SITE_URL || 'https://timelessbeautyperth.com.au').trim();
  return raw.replace(/\/+$/, '');
}

app.get(['/', '/index.html'], (req, res, next) => {
  const indexPath = path.join(ROOT_DIR, 'index.html');
  if (!fs.existsSync(indexPath)) return next();

  try {
    const settings = getSettingsMap();
    const canonicalBase = getCanonicalBase(settings);
    const canonicalUrl = settings.seo_canonical_url || `${canonicalBase}/`;
    const ogImg = settings.seo_og_image || '/assets/images/hero/hero-bridal.jpg';
    const fullOgImg = /^https?:\/\//i.test(ogImg) ? ogImg : `${canonicalBase}${ogImg}`;

    let html = fs.readFileSync(indexPath, 'utf8');
    html = html
      .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(settings.seo_title)}</title>`)
      .replace(
        /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
        `<meta name="description" content="${escapeHtml(settings.seo_description)}">`
      )
      .replace(
        /<meta\s+name="keywords"\s+content="[^"]*"\s*\/?>/i,
        `<meta name="keywords" content="${escapeHtml(settings.seo_keywords)}">`
      )
      .replace(
        /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
        `<link rel="canonical" href="${escapeHtml(canonicalUrl)}">`
      )
      .replace(
        /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
        `<meta property="og:title" content="${escapeHtml(settings.seo_og_title || settings.seo_title)}">`
      )
      .replace(
        /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
        `<meta property="og:description" content="${escapeHtml(settings.seo_og_description || settings.seo_description)}">`
      )
      .replace(
        /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
        `<meta property="og:url" content="${escapeHtml(canonicalUrl)}">`
      )
      .replace(
        /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
        `<meta property="og:image" content="${escapeHtml(fullOgImg)}">`
      );

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    return res.send(html);
  } catch {
    return res.sendFile(indexPath);
  }
});

app.get('/robots.txt', (req, res) => {
  const settings = getSettingsMap();
  const base = getCanonicalBase(settings);
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.send(
    `User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /api/\n\nSitemap: ${base}/sitemap.xml\n`
  );
});

app.get('/sitemap.xml', (req, res) => {
  const settings = getSettingsMap();
  const base = getCanonicalBase(settings);
  const today = new Date().toISOString().split('T')[0];
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${escapeHtml(base)}/</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>
`);
});

// Protect direct admin HTML routes from caching
app.use('/admin', (req, res, next) => {
  if (req.path.endsWith('.html') || req.path === '/' || req.path === '') {
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
});

app.get(['/admin', '/admin/'], (req, res) => {
  const admin = getSessionAdmin(req);
  return res.redirect(admin ? '/admin/dashboard.html' : '/admin/login.html');
});

// Static mounts (strictly whitelist public directories, never exposing backend/, database/, .env, etc.)
app.use('/css', express.static(path.join(ROOT_DIR, 'css')));
app.use('/js', express.static(path.join(ROOT_DIR, 'js')));
app.use('/assets', express.static(path.join(ROOT_DIR, 'assets')));
app.use('/uploads', express.static(UPLOAD_DIR));
app.use('/admin', express.static(path.join(ROOT_DIR, 'admin')));

// Error handler (including Multer file size / filter errors)
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        error: `Image exceeds the maximum upload size of ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))}MB.`,
      });
    }
    return res.status(400).json({ error: err.message });
  }
  if (err) {
    return res.status(400).json({ error: err.message || 'Request error.' });
  }
  next();
});

app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API endpoint not found.' });
  }
  res.status(404).sendFile(path.join(ROOT_DIR, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Timeless Beauty server listening at http://localhost:${PORT}`);
});
