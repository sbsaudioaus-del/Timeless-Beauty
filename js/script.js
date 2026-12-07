'use strict';

(function () {
  const DEFAULT_WHATSAPP = '61408423617';
  let activeWhatsappNumber = DEFAULT_WHATSAPP;
  let allGalleryImages = [];
  let filteredGalleryImages = [];
  let currentLightboxIndex = 0;

  // Embedded fallback dataset used ONLY when opened directly via file:// without the Node server
  const FALLBACK_SITE_DATA = {
    settings: {
      whatsapp_number: '61408423617',
      whatsapp_display: '+61 408 423 617',
      contact_email: 'bookings@timelessbeautyperth.com.au',
      service_area: 'Perth & Surrounding Suburbs, Western Australia (Mobile Home Visit Service)',
    },
    services: [
      {
        id: 1,
        name: 'Bridal Makeup',
        category: 'makeup',
        price: '$260',
        duration: '75–90 mins',
        description: 'Luminous, photo-ready bridal complexion artistry tailored for Perth lighting, designed to last seamlessly from morning champagne through the evening reception.',
        image_url: 'assets/images/services/bridal-makeup.jpg',
      },
      {
        id: 2,
        name: 'Party Makeup',
        category: 'makeup',
        price: '$165',
        duration: '60 mins',
        description: 'Radiant, statement-making event glam with sculpted glow, lifted eyes, and comfortable long-wear lip colour for Perth birthdays, galas, and milestone nights.',
        image_url: 'assets/images/services/party-makeup.jpg',
      },
      {
        id: 3,
        name: 'Engagement Makeup',
        category: 'makeup',
        price: '$185',
        duration: '60–75 mins',
        description: 'Romantic soft-focus skin, delicate champagne shimmer, and effortless definition crafted for pre-wedding celebrations, engagement dinners, and sunset photography.',
        image_url: 'assets/images/services/engagement-makeup.jpg',
      },
      {
        id: 4,
        name: 'Natural Makeup',
        category: 'makeup',
        price: '$145',
        duration: '45–60 mins',
        description: 'Breathable, skin-first luxury finish that enhances your natural bone structure with sheer warmth, feathered brows, and a healthy lit-from-within sheen.',
        image_url: 'assets/images/services/natural-makeup.jpg',
      },
      {
        id: 5,
        name: 'Glam Makeup',
        category: 'makeup',
        price: '$180',
        duration: '60–75 mins',
        description: 'Red-carpet definition featuring smoky dimension, seamless contour, radiant champagne highlight, and individual luxury lash accents.',
        image_url: 'assets/images/services/glam-makeup.jpg',
      },
      {
        id: 6,
        name: 'Event Makeup',
        category: 'makeup',
        price: '$160',
        duration: '60 mins',
        description: 'Polished editorial makeup for race days, corporate black-tie galas, graduations, and formal occasions across Perth, delivered in your own home.',
        image_url: 'assets/images/services/event-makeup.jpg',
      },
      {
        id: 7,
        name: 'Bridal Hair Styling',
        category: 'hair',
        price: '$210',
        duration: '60–75 mins',
        description: 'Timeless chignons, sculpted low buns, or romantic half-up bridal silhouettes crafted with veil placement and humidity-resistant luxury hold.',
        image_url: 'assets/images/services/bridal-hair.jpg',
      },
      {
        id: 8,
        name: 'Professional Hair Styling',
        category: 'hair',
        price: '$135',
        duration: '45–60 mins',
        description: 'Sleek editorial blowouts, polished ponytails, and structured updos tailored to complement your neckline, outfit, and occasion.',
        image_url: 'assets/images/services/professional-hair.jpg',
      },
      {
        id: 9,
        name: 'Curls & Waves',
        category: 'hair',
        price: '$125',
        duration: '45 mins',
        description: 'Velvety Hollywood waves, bouncy salon curls, or modern textured movement with luminous shine and touchable hold.',
        image_url: 'assets/images/services/curls-waves.jpg',
      },
      {
        id: 10,
        name: 'Special Occasion Hair Styling',
        category: 'hair',
        price: '$145',
        duration: '50–60 mins',
        description: 'Custom occasion hair artistry for bridesmaids, formal balls, photoshoots, and milestone celebrations with personalised accessory styling.',
        image_url: 'assets/images/services/occasion-hair.jpg',
      },
    ],
    galleryCategories: [
      { id: 1, name: 'Bridal Makeup' },
      { id: 2, name: 'Party & Event Glam' },
      { id: 3, name: 'Natural & Editorial' },
      { id: 4, name: 'Bridal Hair' },
      { id: 5, name: 'Curls & Styling' },
    ],
    galleryImages: [
      { id: 1, title: 'Luminous Silk Bridal Finish', category: 'Bridal Makeup', description: 'Soft-focus bridal complexion with champagne shimmer and delicate rose lip.', image_url: 'assets/images/gallery/gallery-1.jpg' },
      { id: 2, title: 'Evening Champagne Glam', category: 'Party & Event Glam', description: 'Warm bronze smoky eye and radiant skin prepared for a Perth gala evening.', image_url: 'assets/images/gallery/gallery-2.jpg' },
      { id: 3, title: 'Sculpted Bridal Chignon', category: 'Bridal Hair', description: 'Timeless textured low updo designed for effortless veil and pin placement.', image_url: 'assets/images/gallery/gallery-3.jpg' },
      { id: 4, title: 'Romantic Engagement Glow', category: 'Natural & Editorial', description: 'Peachy-nude editorial warmth crafted for golden-hour engagement portraits.', image_url: 'assets/images/gallery/gallery-4.jpg' },
      { id: 5, title: 'Velvet Hollywood Waves', category: 'Curls & Styling', description: 'Glossy brushed waves with luminous shine and weightless movement.', image_url: 'assets/images/gallery/gallery-5.jpg' },
      { id: 6, title: 'Skin-First Editorial Radiance', category: 'Natural & Editorial', description: 'Dewy complexion, feathered brows, and soft satin neutral tones.', image_url: 'assets/images/gallery/gallery-6.jpg' },
      { id: 7, title: 'Bridal Morning Preparation', category: 'Bridal Makeup', description: 'Calm luxury at-home bridal preparation across Perth metropolitan suburbs.', image_url: 'assets/images/gallery/gallery-7.jpg' },
      { id: 8, title: 'Soft Textured Half-Up Waves', category: 'Curls & Styling', description: 'Romantic pinned curls styled for bridesmaids and evening celebrations.', image_url: 'assets/images/gallery/gallery-8.jpg' },
    ],
    testimonials: [
      {
        client_name: 'Sophia M.',
        service_name: 'Bridal Makeup & Hair Styling',
        suburb: 'Cottesloe, Perth',
        quote: 'Having Timeless Beauty come directly to our Cottesloe home on my wedding morning made the entire morning calm and effortless. My makeup stayed luminous through twelve hours of celebrations and photographs.',
      },
      {
        client_name: 'Isabelle R.',
        service_name: 'Engagement Makeup',
        suburb: 'Subiaco, Perth',
        quote: 'I wanted soft, elevated skin that still felt like me. The complexion work was weightless, flattering in natural sunlight, and lasted beautifully right through our engagement dinner.',
      },
      {
        client_name: 'Chloe T.',
        service_name: 'Glam Makeup & Hollywood Waves',
        suburb: 'South Perth, WA',
        quote: 'Every brush and product felt thoughtfully curated and spotless. My Hollywood waves held their bounce all night and the rose-champagne eye look received endless compliments.',
      },
      {
        client_name: 'Amara K.',
        service_name: 'Party Makeup & Curls',
        suburb: 'Nedlands, Perth',
        quote: 'So convenient being styled at home before my sister’s 30th celebration. Punctual, attentive, and genuinely luxurious from prep skincare through the final setting mist.',
      },
    ],
  };

  // -----------------------------------------------------------------------
  // Helpers
  // -----------------------------------------------------------------------
  function normalizeAssetUrl(url) {
    if (!url || typeof url !== 'string') return '';
    if (url.startsWith('/assets/') || url.startsWith('/uploads/')) {
      return url.slice(1);
    }
    return url;
  }

  function buildWhatsAppUrl(message) {
    const cleanNum = String(activeWhatsappNumber || DEFAULT_WHATSAPP).replace(/[^\d]/g, '') || DEFAULT_WHATSAPP;
    return `https://wa.me/${cleanNum}?text=${encodeURIComponent(message)}`;
  }

  function refreshAllWhatsAppLinks() {
    document.querySelectorAll('.js-wa-link').forEach((el) => {
      const msg =
        el.dataset.waMessage ||
        'Hi Timeless Beauty, I would like to enquire about booking an appointment in Perth.';
      el.setAttribute('href', buildWhatsAppUrl(msg));
    });
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // -----------------------------------------------------------------------
  // Scroll Reveal Observer
  // -----------------------------------------------------------------------
  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          revealObserver.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
  );

  function observeReveals(root = document) {
    root.querySelectorAll('.reveal-up:not(.is-visible)').forEach((el) => {
      revealObserver.observe(el);
    });
  }

  // -----------------------------------------------------------------------
  // Navigation & Mobile Drawer
  // -----------------------------------------------------------------------
  function initNavigation() {
    const header = document.getElementById('site-header');
    const toggle = document.getElementById('nav-toggle');
    const drawer = document.getElementById('mobile-drawer');

    window.addEventListener(
      'scroll',
      () => {
        if (window.scrollY > 28) {
          header?.classList.add('is-scrolled');
        } else {
          header?.classList.remove('is-scrolled');
        }
      },
      { passive: true }
    );

    if (toggle && drawer) {
      toggle.addEventListener('click', () => {
        const isOpen = drawer.classList.toggle('is-open');
        toggle.setAttribute('aria-expanded', String(isOpen));
        drawer.setAttribute('aria-hidden', String(!isOpen));
      });

      drawer.querySelectorAll('a').forEach((link) => {
        link.addEventListener('click', () => {
          drawer.classList.remove('is-open');
          toggle.setAttribute('aria-expanded', 'false');
          drawer.setAttribute('aria-hidden', 'true');
        });
      });
    }
  }

  // -----------------------------------------------------------------------
  // Scroll-Driven Falling Colourful Makeup Products (Top -> Bottom, Fading Opacity)
  // -----------------------------------------------------------------------
  function initFallingCosmetics() {
    const bgStage = document.getElementById('falling-cosmetics-layer');
    const fgStage = document.getElementById('falling-cosmetics-fg');
    if (!bgStage || !fgStage) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const assets = [
      'assets/images/floating/lipstick-red.png',
      'assets/images/floating/lipgloss-pink.png',
      'assets/images/floating/lipstick-coral.png',
      'assets/images/floating/brush-powder-gold.png',
      'assets/images/floating/brush-contour-gold.png',
      'assets/images/floating/foundation-bottle.png',
      'assets/images/floating/palette-rose-gold.png',
      'assets/images/floating/blush-marbled-pink.png',
      'assets/images/floating/highlighter-compact.png',
      'assets/images/floating/sponge-purple.png',
      'assets/images/floating/sponge-pink.png',
    ];

    const isMobile = window.innerWidth < 768;
    const items = [];

    // 1) Outer framing stream (higher visibility, strictly outside content margins)
    const outerCount = isMobile ? 6 : 10;
    for (let i = 0; i < outerCount; i++) {
      const isLeft = i % 2 === 0;
      const laneX = isLeft
        ? (isMobile ? 1 + (i % 3) * 2.2 : 1.0 + (i % 4) * 2.3)
        : (isMobile ? 84 + (i % 3) * 2.4 : 88.5 + (i % 4) * 2.1);

      const sizePx = isMobile ? 36 + (i % 3) * 8 : 52 + (i % 4) * 12;
      const wrap = document.createElement('div');
      wrap.className = 'falling-product';
      wrap.style.width = `${sizePx}px`;
      wrap.style.left = `${laneX}%`;

      const img = document.createElement('img');
      img.src = assets[i % assets.length];
      img.alt = '';
      img.decoding = 'async';
      wrap.appendChild(img);
      fgStage.appendChild(wrap);

      items.push({
        el: wrap,
        baseOffset: i / outerCount,
        speed: 0.72 + (i % 4) * 0.22,
        peakOpacity: 0.72,
        swayAmp: isMobile ? 6 : 14 + (i % 3) * 5,
        swayFreq: 0.001 + (i % 3) * 0.00035,
        rotBase: (i % 2 === 0 ? 1 : -1) * (10 + (i % 4) * 5),
        rotSpin: (i % 2 === 0 ? 1 : -1) * (95 + (i % 3) * 40),
        scale: 0.85 + (i % 3) * 0.1,
        phase: i * 1.1,
      });
    }

    // 2) Full-width soft atmospheric stream (behind .content-layer, low gentle opacity fading down)
    const centerCount = isMobile ? 6 : 12;
    for (let j = 0; j < centerCount; j++) {
      const laneX = 12 + ((j * 73) % 74); // spread across 12%..86%
      const sizePx = isMobile ? 42 + (j % 3) * 10 : 58 + (j % 4) * 14;
      const wrap = document.createElement('div');
      wrap.className = 'falling-product is-atmospheric';
      wrap.style.width = `${sizePx}px`;
      wrap.style.left = `${laneX}%`;

      const img = document.createElement('img');
      img.src = assets[(j + 3) % assets.length];
      img.alt = '';
      img.decoding = 'async';
      wrap.appendChild(img);
      bgStage.appendChild(wrap);

      items.push({
        el: wrap,
        baseOffset: (j + 0.5) / centerCount,
        speed: 0.95 + (j % 5) * 0.26,
        peakOpacity: 0.34, // subtle translucent veil so content always stays dominant
        swayAmp: isMobile ? 10 : 20 + (j % 3) * 6,
        swayFreq: 0.0008 + (j % 4) * 0.00025,
        rotBase: (j % 2 === 0 ? -1 : 1) * (12 + (j % 3) * 8),
        rotSpin: (j % 2 === 0 ? -1 : 1) * (120 + (j % 4) * 35),
        scale: 0.8 + (j % 4) * 0.09,
        phase: j * 1.7,
      });
    }

    let smoothScrollY = window.scrollY || 0;
    let rafId = null;

    function renderFrame(timeMs) {
      const vh = window.innerHeight || 900;
      const targetScrollY = window.scrollY || 0;
      // Smooth spring-like scroll tracking so falling motion glides organically when scrolling down
      smoothScrollY += (targetScrollY - smoothScrollY) * 0.14;

      const maxScroll = Math.max(1, document.documentElement.scrollHeight - vh);
      const scrollNorm = smoothScrollY / maxScroll;

      for (const item of items) {
        // As user scrolls down, items fall top -> bottom with gentle continuous drift
        const cycle = (scrollNorm * item.speed * 3.8 + item.baseOffset + timeMs * 0.000024) % 1.0;
        const yPx = cycle * (vh + 240) - 140;
        const xPx = Math.sin(timeMs * item.swayFreq + item.phase + scrollNorm * 7) * item.swayAmp;
        const rotDeg = item.rotBase + cycle * item.rotSpin + Math.sin(timeMs * 0.0007 + item.phase) * 14;

        // Opacity curve: quick fade in at top (0 -> 0.12), then smoothly fade opacity DOWN as item falls toward bottom!
        let alphaFactor = 1;
        if (cycle < 0.12) {
          alphaFactor = cycle / 0.12;
        } else {
          // Gradually tapers opacity down from 100% -> 0% over the downward fall
          alphaFactor = Math.max(0, 1 - Math.pow((cycle - 0.12) / 0.88, 1.35));
        }

        const finalOpacity = item.peakOpacity * alphaFactor;
        item.el.style.opacity = finalOpacity.toFixed(3);
        item.el.style.transform = `translate3d(${xPx.toFixed(1)}px, ${yPx.toFixed(1)}px, 0) rotate(${rotDeg.toFixed(1)}deg) scale(${item.scale})`;
      }

      rafId = window.requestAnimationFrame(renderFrame);
    }

    rafId = window.requestAnimationFrame(renderFrame);

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      } else if (!document.hidden && !rafId) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    });
  }

  // -----------------------------------------------------------------------
  // Dynamic Content Rendering
  // -----------------------------------------------------------------------
  function applySettings(settings) {
    if (!settings) return;
    if (settings.whatsapp_number) {
      activeWhatsappNumber = settings.whatsapp_number;
    }

    document.querySelectorAll('[data-setting]').forEach((el) => {
      const key = el.dataset.setting;
      if (settings[key] !== undefined && settings[key] !== '') {
        el.textContent = settings[key];
      }
    });

    const emailLink = document.getElementById('contact-email-link');
    if (emailLink && settings.contact_email) {
      emailLink.setAttribute('href', `mailto:${settings.contact_email}`);
    }

    const socials = [
      { key: 'instagram_url', label: 'Instagram' },
      { key: 'facebook_url', label: 'Facebook' },
      { key: 'tiktok_url', label: 'TikTok' },
      { key: 'pinterest_url', label: 'Pinterest' },
    ].filter((s) => settings[s.key] && /^https?:\/\//i.test(settings[s.key]));

    const contactSocials = document.getElementById('contact-socials');
    const footerSocials = document.getElementById('footer-socials');
    if (contactSocials) {
      contactSocials.innerHTML = socials
        .map(
          (s) =>
            `<a href="${escapeHtml(settings[s.key])}" target="_blank" rel="noopener noreferrer" class="social-pill">${escapeHtml(s.label)}</a>`
        )
        .join('');
    }
    if (footerSocials) {
      footerSocials.innerHTML = socials
        .map(
          (s) =>
            `<a href="${escapeHtml(settings[s.key])}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.label)}</a>`
        )
        .join('');
    }

    if (settings.seo_title) {
      document.title = settings.seo_title;
    }

    refreshAllWhatsAppLinks();
  }

  function createServiceCardHtml(service, idx) {
    const waMsg = `Hi Timeless Beauty, I would like to enquire about booking ${service.name} in Perth.`;
    const durationHtml = service.duration ? ` • ${escapeHtml(service.duration)}` : '';
    const categoryLabel = service.category === 'hair' ? 'Hair Styling' : 'Makeup Artistry';
    const delay = Math.min(idx * 70, 350);
    const imgSrc = normalizeAssetUrl(service.image_url);

    return `
      <article class="service-card reveal-up" style="transition-delay: ${delay}ms">
        <div class="service-card-media">
          <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(service.name)} in Perth by Timeless Beauty" loading="lazy">
          <span class="service-price-badge">${escapeHtml(service.price)}</span>
        </div>
        <div class="service-card-body">
          <div class="service-meta">${categoryLabel}${durationHtml}</div>
          <h3>${escapeHtml(service.name)}</h3>
          <p>${escapeHtml(service.description)}</p>
          <a href="${buildWhatsAppUrl(waMsg)}"
             target="_blank"
             rel="noopener noreferrer"
             class="btn btn-gold btn-sm btn-block js-wa-link"
             data-wa-message="${escapeHtml(waMsg)}">
            Book ${escapeHtml(service.name)}
          </a>
        </div>
      </article>
    `;
  }

  function renderServices(services) {
    const makeupGrid = document.getElementById('makeup-services-grid');
    const hairGrid = document.getElementById('hair-services-grid');
    const selectEl = document.getElementById('f-service');

    const makeupServices = (services || []).filter((s) => s.category === 'makeup');
    const hairServices = (services || []).filter((s) => s.category === 'hair');

    if (makeupGrid) {
      makeupGrid.innerHTML = makeupServices.length
        ? makeupServices.map((s, idx) => createServiceCardHtml(s, idx)).join('')
        : '<p class="loading-skeleton">No makeup services currently published.</p>';
      observeReveals(makeupGrid);
    }

    if (hairGrid) {
      hairGrid.innerHTML = hairServices.length
        ? hairServices.map((s, idx) => createServiceCardHtml(s, idx)).join('')
        : '<p class="loading-skeleton">No hair styling services currently published.</p>';
      observeReveals(hairGrid);
    }

    if (selectEl) {
      const options = ['<option value="">Select a service...</option>'];
      (services || []).forEach((s) => {
        options.push(`<option value="${escapeHtml(s.name)}">${escapeHtml(s.name)} (${escapeHtml(s.price)})</option>`);
      });
      options.push('<option value="Home Visit Makeup & Hair Package">Home Visit Makeup &amp; Hair Package</option>');
      selectEl.innerHTML = options.join('');
    }
  }

  function renderGallery(categories, images) {
    allGalleryImages = (images || []).map((img) => ({
      ...img,
      image_url: normalizeAssetUrl(img.image_url),
    }));
    const filtersEl = document.getElementById('gallery-filters');

    if (filtersEl) {
      const buttons = ['<button type="button" class="filter-btn is-active" data-category="all">All Looks</button>'];
      (categories || []).forEach((cat) => {
        buttons.push(
          `<button type="button" class="filter-btn" data-category="${escapeHtml(cat.name)}">${escapeHtml(cat.name)}</button>`
        );
      });
      filtersEl.innerHTML = buttons.join('');

      filtersEl.querySelectorAll('.filter-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          filtersEl.querySelectorAll('.filter-btn').forEach((b) => b.classList.remove('is-active'));
          btn.classList.add('is-active');
          filterGallery(btn.dataset.category);
        });
      });
    }

    filterGallery('all');
  }

  function filterGallery(category) {
    const grid = document.getElementById('gallery-grid');
    if (!grid) return;

    filteredGalleryImages =
      category === 'all'
        ? allGalleryImages
        : allGalleryImages.filter((img) => img.category === category);

    if (filteredGalleryImages.length === 0) {
      grid.innerHTML = '<p class="loading-skeleton">No photographs in this category yet.</p>';
      return;
    }

    grid.innerHTML = filteredGalleryImages
      .map(
        (img, idx) => `
      <figure class="gallery-item reveal-up" tabindex="0" data-index="${idx}" role="button" aria-label="View ${escapeHtml(img.title)}">
        <img src="${escapeHtml(img.image_url)}" alt="${escapeHtml(img.title)} - ${escapeHtml(img.category)}" loading="lazy">
        <figcaption class="gallery-overlay">
          <span>${escapeHtml(img.category)}</span>
          <h3>${escapeHtml(img.title)}</h3>
        </figcaption>
      </figure>
    `
      )
      .join('');

    observeReveals(grid);

    grid.querySelectorAll('.gallery-item').forEach((card) => {
      const openHandler = () => openLightbox(Number.parseInt(card.dataset.index, 10));
      card.addEventListener('click', openHandler);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openHandler();
        }
      });
    });
  }

  function renderTestimonials(testimonials) {
    const grid = document.getElementById('testimonials-grid');
    if (!grid) return;

    if (!testimonials || testimonials.length === 0) {
      grid.innerHTML = '<p class="loading-skeleton">Client reviews coming soon.</p>';
      return;
    }

    grid.innerHTML = testimonials
      .map(
        (t) => `
      <article class="testimonial-card reveal-up">
        <div>
          <div class="testimonial-quote-mark" aria-hidden="true">&ldquo;</div>
          <p class="testimonial-text">${escapeHtml(t.quote)}</p>
        </div>
        <div class="testimonial-author">
          <div>
            <strong>${escapeHtml(t.client_name)}</strong>
            ${t.service_name ? `<div><span>${escapeHtml(t.service_name)}</span></div>` : ''}
          </div>
          <span>${escapeHtml(t.suburb || 'Perth, WA')}</span>
        </div>
      </article>
    `
      )
      .join('');

    observeReveals(grid);
  }

  // -----------------------------------------------------------------------
  // Lightbox Modal
  // -----------------------------------------------------------------------
  function openLightbox(index) {
    if (!filteredGalleryImages.length) return;
    currentLightboxIndex = (index + filteredGalleryImages.length) % filteredGalleryImages.length;
    const item = filteredGalleryImages[currentLightboxIndex];
    const modal = document.getElementById('lightbox-modal');
    if (!modal || !item) return;

    document.getElementById('lightbox-img').src = item.image_url;
    document.getElementById('lightbox-img').alt = item.title;
    document.getElementById('lightbox-cat').textContent = item.category;
    document.getElementById('lightbox-title').textContent = item.title;
    document.getElementById('lightbox-desc').textContent = item.description || '';
    document.getElementById('lightbox-wa').href = buildWhatsAppUrl(
      `Hi Timeless Beauty, I loved the "${item.title}" look in your portfolio and would like to book a similar style in Perth.`
    );

    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  function closeLightbox() {
    const modal = document.getElementById('lightbox-modal');
    if (!modal) return;
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  function initLightbox() {
    const modal = document.getElementById('lightbox-modal');
    document.getElementById('lightbox-close')?.addEventListener('click', closeLightbox);
    document.getElementById('lightbox-prev')?.addEventListener('click', () => openLightbox(currentLightboxIndex - 1));
    document.getElementById('lightbox-next')?.addEventListener('click', () => openLightbox(currentLightboxIndex + 1));

    modal?.addEventListener('click', (e) => {
      if (e.target === modal) closeLightbox();
    });

    document.addEventListener('keydown', (e) => {
      if (!modal?.classList.contains('is-open')) return;
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowLeft') openLightbox(currentLightboxIndex - 1);
      if (e.key === 'ArrowRight') openLightbox(currentLightboxIndex + 1);
    });
  }

  // -----------------------------------------------------------------------
  // Contact Form -> WhatsApp Validation & Submission
  // -----------------------------------------------------------------------
  function initBookingForm() {
    const form = document.getElementById('booking-form');
    const feedback = document.getElementById('form-feedback');
    const dateInput = document.getElementById('f-date');
    if (dateInput) {
      dateInput.min = new Date().toISOString().split('T')[0];
    }

    if (!form) return;

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (feedback) {
        feedback.className = 'form-feedback';
        feedback.textContent = '';
      }

      const name = document.getElementById('f-name').value.trim();
      const phone = document.getElementById('f-phone').value.trim();
      const email = document.getElementById('f-email').value.trim();
      const service = document.getElementById('f-service').value.trim();
      const date = document.getElementById('f-date').value.trim();
      const suburb = document.getElementById('f-suburb').value.trim();
      const message = document.getElementById('f-message').value.trim();

      if (!name || !phone || !email || !service || !date || !suburb) {
        feedback.className = 'form-feedback is-error';
        feedback.textContent = 'Please complete all required booking fields marked with *.';
        return;
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        feedback.className = 'form-feedback is-error';
        feedback.textContent = 'Please enter a valid email address.';
        return;
      }

      const waText = [
        'Hello Timeless Beauty Perth,',
        'I would like to request a booking enquiry:',
        `• Name: ${name}`,
        `• Phone: ${phone}`,
        `• Email: ${email}`,
        `• Service: ${service}`,
        `• Preferred Date: ${date}`,
        `• Perth Suburb: ${suburb}`,
        message ? `• Message: ${message}` : null,
      ]
        .filter(Boolean)
        .join('\n');

      const waUrl = buildWhatsAppUrl(waText);
      window.open(waUrl, '_blank', 'noopener,noreferrer');

      feedback.className = 'form-feedback is-success';
      feedback.innerHTML = `Your enquiry is ready! If WhatsApp did not open automatically, <a href="${escapeHtml(waUrl)}" target="_blank" rel="noopener noreferrer" style="text-decoration:underline;font-weight:600;">tap here to send via WhatsApp</a>.`;
    });
  }

  // -----------------------------------------------------------------------
  // Load Dynamic Site Data (Express API with static file:// fallback)
  // -----------------------------------------------------------------------
  async function loadPublicSiteData() {
    let data = null;
    if (window.location.protocol !== 'file:') {
      try {
        const res = await fetch('/api/public/site-data', { cache: 'no-store' });
        if (res.ok) {
          data = await res.json();
        }
      } catch {
        // Fallback below if backend is offline
      }
    }

    if (!data) {
      data = FALLBACK_SITE_DATA;
    }

    applySettings(data.settings);
    renderServices(data.services);
    renderGallery(data.galleryCategories, data.galleryImages);
    renderTestimonials(data.testimonials);
  }

  // -----------------------------------------------------------------------
  // Init
  // -----------------------------------------------------------------------
  document.addEventListener('DOMContentLoaded', () => {
    const yearEl = document.getElementById('current-year');
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());

    initNavigation();
    observeReveals();
    initFallingCosmetics();
    initLightbox();
    initBookingForm();
    loadPublicSiteData();
  });
})();
