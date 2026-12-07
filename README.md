# Timeless Beauty — Luxury Perth Makeup & Hair Styling Website

A complete, responsive luxury website and admin CMS for **Timeless Beauty** (Perth, Western Australia), built with **HTML5**, **CSS3**, **Vanilla JavaScript**, and a lightweight **Node.js + Express + SQLite** backend for secure admin authentication, database persistence, and image uploads.

## Features

- **Pure HTML5 / CSS3 / Vanilla JS Public Website** (`index.html`, `css/style.css`, `js/script.js`):
  - Luxury champagne gold, ivory, cream, nude pink, beige, deep brown, and black editorial design.
  - Scroll-driven **falling colourful makeup products animation** using transparent PNG cutouts (`assets/images/floating/`) rendered above backgrounds without covering text, headings, buttons, or navigation.
  - Dynamic **Makeup Services** and **Hair Styling Services** loaded from SQLite via `/api/public/site-data`.
  - **Vertical Scrolling Makeup Products Showcase** (10 editorial spreads).
  - **Home Visit Services** section & full **Perth WhatsApp Integration** (`+61 408 423 617`) across all booking CTAs, floating FAB, sticky mobile bar, and validated enquiry form.
  - **Portfolio Gallery** with dynamic categories, category filtering, and interactive lightbox modal.
  - **SEO Optimised** for Perth, WA (`robots.txt`, `sitemap.xml`, Open Graph, canonical URL, `BeautySalon` JSON-LD schema).
- **Secure Admin Panel** (`/admin/login.html`, `/admin/dashboard.html`):
  - Server-side `scrypt` password hashing, `HttpOnly` session cookies stored in SQLite, login rate limiting, and same-origin CSRF checks.
  - **Service Management**: Add, edit, delete, reorder, publish/unpublish, and upload service images.
  - **Gallery Management**: Multi-image upload, category management (add/rename/delete), edit metadata/images, reorder, delete.
  - **Testimonial Management**: Add, edit, delete, publish/unpublish.
  - **Website Settings**: Update homepage copy, WhatsApp number, contact details, social links, and SEO metadata.
  - **Account Security**: Change admin username and password after first login.

## Requirements

- **Node.js 22.5.0 or higher** (uses built-in `node:sqlite` — tested on Node `v26.13.0`)
- **npm**

## Setup & Run Instructions

1. **Install dependencies**:
   ```bash
   npm install
   ```
   *(On Windows PowerShell if script execution policy blocks `npm`, run `npm.cmd install`.)*

2. **Configure environment variables**:
   Copy `.env.example` to `.env` (already pre-configured for local development) and update `SESSION_SECRET` and `SITE_URL` for production:
   ```bash
   copy .env.example .env
   ```

3. **Start the server**:
   ```bash
   npm start
   ```
   Or for development with auto-reload:
   ```bash
   npm run dev
   ```

4. **Open in browser**:
   - Public website: `http://localhost:3000/`
   - Admin login: `http://localhost:3000/admin/login.html`

## Initial Admin Credentials

- **Username**: `TB2026`
- **Password**: `TB@2026`

> **Important Security Notice:** Sign in at `/admin/login.html` and immediately update your password under **Account Security** in the dashboard.

## Replacing the Official Logo

Swap your official logo files directly into:
- `assets/logo/logo.svg` (light-background header & login)
- `assets/logo/logo-light.svg` (dark-background footer & admin sidebar)
