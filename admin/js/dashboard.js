'use strict';

(function () {
  let state = {
    admin: null,
    services: [],
    categories: [],
    gallery: [],
    testimonials: [],
    settings: {},
  };

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showAlert(message, type = 'success') {
    const box = document.getElementById('dashboard-alert');
    if (!box) return;
    box.className = `alert ${type === 'error' ? 'alert-error' : 'alert-success'}`;
    box.textContent = message;
    box.style.display = 'block';
    setTimeout(() => {
      box.style.display = 'none';
    }, 5000);
  }

  async function apiFetch(url, options = {}) {
    const res = await fetch(url, { cache: 'no-store', ...options });
    if (res.status === 401) {
      window.location.replace('/admin/login.html');
      throw new Error('Unauthorized');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Request failed');
    }
    return data;
  }

  function openModal(id) {
    document.getElementById(id)?.classList.add('is-open');
  }

  function closeModal(id) {
    document.getElementById(id)?.classList.remove('is-open');
  }

  function switchTab(tabName) {
    document.querySelectorAll('.tab-btn').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.tab === tabName);
    });
    document.querySelectorAll('.tab-panel').forEach((p) => {
      p.classList.toggle('is-active', p.id === `tab-${tabName}`);
    });
    document.getElementById('admin-sidebar')?.classList.remove('is-open');
  }

  // -----------------------------------------------------------------------
  // Render Services
  // -----------------------------------------------------------------------
  function renderServices() {
    const list = document.getElementById('services-list');
    if (!list) return;

    if (!state.services.length) {
      list.innerHTML = '<div class="card">No services yet. Click "+ Add Service" to create one.</div>';
      return;
    }

    list.innerHTML = state.services
      .map(
        (s, idx) => `
      <div class="admin-item-row">
        <img src="${escapeHtml(s.image_url)}" alt="${escapeHtml(s.name)}">
        <div>
          <div class="item-title-line">
            <strong>${escapeHtml(s.name)}</strong>
            <span class="badge badge-cat">${escapeHtml(s.category)}</span>
            <span class="badge ${s.is_published ? 'badge-pub' : 'badge-draft'}">${s.is_published ? 'Published' : 'Draft'}</span>
            <span style="font-weight:600;color:var(--champagne-dark);">${escapeHtml(s.price)}</span>
          </div>
          <div style="font-size:0.86rem;color:var(--muted);">${escapeHtml(s.description)}</div>
        </div>
        <div class="item-actions">
          <button type="button" class="btn btn-outline btn-sm" data-move-srv="${s.id}" data-dir="-1" ${idx === 0 ? 'disabled' : ''}>&uarr;</button>
          <button type="button" class="btn btn-outline btn-sm" data-move-srv="${s.id}" data-dir="1" ${idx === state.services.length - 1 ? 'disabled' : ''}>&darr;</button>
          <button type="button" class="btn btn-outline btn-sm" data-toggle-srv="${s.id}">${s.is_published ? 'Unpublish' : 'Publish'}</button>
          <button type="button" class="btn btn-dark btn-sm" data-edit-srv="${s.id}">Edit</button>
          <button type="button" class="btn btn-danger btn-sm" data-del-srv="${s.id}">Delete</button>
        </div>
      </div>
    `
      )
      .join('');
  }

  // -----------------------------------------------------------------------
  // Render Gallery & Categories
  // -----------------------------------------------------------------------
  function renderCategories() {
    const chips = document.getElementById('categories-list');
    const selects = [document.getElementById('g-category'), document.getElementById('ge-category')];

    if (chips) {
      chips.innerHTML = state.categories
        .map(
          (c) => `
        <span class="cat-chip">
          <span>${escapeHtml(c.name)}</span>
          <button type="button" title="Rename category" data-rename-cat="${c.id}" data-cat-name="${escapeHtml(c.name)}">&#9998;</button>
          <button type="button" title="Delete category" data-del-cat="${c.id}">&times;</button>
        </span>
      `
        )
        .join('');
    }

    selects.forEach((sel) => {
      if (!sel) return;
      const current = sel.value;
      sel.innerHTML = state.categories
        .map((c) => `<option value="${escapeHtml(c.name)}">${escapeHtml(c.name)}</option>`)
        .join('');
      if (current && state.categories.some((c) => c.name === current)) {
        sel.value = current;
      }
    });
  }

  function renderGallery() {
    const grid = document.getElementById('gallery-admin-grid');
    if (!grid) return;

    if (!state.gallery.length) {
      grid.innerHTML = '<div class="card">No portfolio photographs yet.</div>';
      return;
    }

    grid.innerHTML = state.gallery
      .map(
        (img, idx) => `
      <div class="admin-gallery-card">
        <img src="${escapeHtml(img.image_url)}" alt="${escapeHtml(img.title)}">
        <div class="admin-gallery-card-body">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;">
            <span class="badge badge-cat">${escapeHtml(img.category)}</span>
            <span class="badge ${img.is_published ? 'badge-pub' : 'badge-draft'}">${img.is_published ? 'Live' : 'Hidden'}</span>
          </div>
          <strong>${escapeHtml(img.title)}</strong>
          <div style="font-size:0.82rem;color:var(--muted);flex:1;">${escapeHtml(img.description)}</div>
          <div class="item-actions">
            <button type="button" class="btn btn-outline btn-sm" data-move-gal="${img.id}" data-dir="-1" ${idx === 0 ? 'disabled' : ''}>&larr;</button>
            <button type="button" class="btn btn-outline btn-sm" data-move-gal="${img.id}" data-dir="1" ${idx === state.gallery.length - 1 ? 'disabled' : ''}>&rarr;</button>
            <button type="button" class="btn btn-dark btn-sm" data-edit-gal="${img.id}">Edit</button>
            <button type="button" class="btn btn-danger btn-sm" data-del-gal="${img.id}">Delete</button>
          </div>
        </div>
      </div>
    `
      )
      .join('');
  }

  // -----------------------------------------------------------------------
  // Render Testimonials
  // -----------------------------------------------------------------------
  function renderTestimonials() {
    const list = document.getElementById('testimonials-list');
    if (!list) return;

    if (!state.testimonials.length) {
      list.innerHTML = '<div class="card">No testimonials yet.</div>';
      return;
    }

    list.innerHTML = state.testimonials
      .map(
        (t) => `
      <div class="admin-item-row" style="grid-template-columns:1fr auto;">
        <div>
          <div class="item-title-line">
            <strong>${escapeHtml(t.client_name)}</strong>
            <span class="badge badge-cat">${escapeHtml(t.suburb || 'Perth, WA')}</span>
            <span class="badge ${t.is_published ? 'badge-pub' : 'badge-draft'}">${t.is_published ? 'Published' : 'Hidden'}</span>
          </div>
          <div style="font-size:0.86rem;color:var(--muted);font-style:italic;">"${escapeHtml(t.quote)}"</div>
        </div>
        <div class="item-actions">
          <button type="button" class="btn btn-outline btn-sm" data-toggle-tst="${t.id}">${t.is_published ? 'Unpublish' : 'Publish'}</button>
          <button type="button" class="btn btn-dark btn-sm" data-edit-tst="${t.id}">Edit</button>
          <button type="button" class="btn btn-danger btn-sm" data-del-tst="${t.id}">Delete</button>
        </div>
      </div>
    `
      )
      .join('');
  }

  // -----------------------------------------------------------------------
  // Render Settings
  // -----------------------------------------------------------------------
  function renderSettings() {
    const form = document.getElementById('settings-form');
    if (!form) return;
    Object.entries(state.settings || {}).forEach(([k, v]) => {
      const input = form.elements.namedItem(k);
      if (input) input.value = v ?? '';
    });
  }

  // -----------------------------------------------------------------------
  // Data Loader
  // -----------------------------------------------------------------------
  async function loadAllData() {
    const [srvRes, catRes, galRes, tstRes, setRes] = await Promise.all([
      apiFetch('/api/admin/services'),
      apiFetch('/api/admin/gallery/categories'),
      apiFetch('/api/admin/gallery'),
      apiFetch('/api/admin/testimonials'),
      apiFetch('/api/admin/settings'),
    ]);
    state.services = srvRes.services || [];
    state.categories = catRes.categories || [];
    state.gallery = galRes.images || [];
    state.testimonials = tstRes.testimonials || [];
    state.settings = setRes.settings || {};

    renderServices();
    renderCategories();
    renderGallery();
    renderTestimonials();
    renderSettings();
  }

  // -----------------------------------------------------------------------
  // Event Wiring
  // -----------------------------------------------------------------------
  document.addEventListener('DOMContentLoaded', async () => {
    try {
      const session = await apiFetch('/api/auth/session');
      state.admin = session.admin;
      document.getElementById('admin-greeting').textContent = `Signed in as ${session.admin.username}`;
      document.getElementById('sec-username').value = session.admin.username;
      if (session.admin.mustChangePassword) {
        document.getElementById('security-warning').style.display = 'flex';
      }
      await loadAllData();
    } catch {
      return;
    }

    // Tabs & Sidebar
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
    document.getElementById('goto-security-btn')?.addEventListener('click', () => switchTab('security'));
    document.getElementById('sidebar-toggle')?.addEventListener('click', () => {
      document.getElementById('admin-sidebar')?.classList.toggle('is-open');
    });

    // Modal close buttons
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });

    // Logout
    document.getElementById('logout-btn')?.addEventListener('click', async () => {
      await fetch('/api/auth/logout', { method: 'POST' });
      window.location.replace('/admin/login.html');
    });

    // Add Service
    document.getElementById('add-service-btn')?.addEventListener('click', () => {
      document.getElementById('service-modal-title').textContent = 'Add Service';
      document.getElementById('service-form').reset();
      document.getElementById('srv-id').value = '';
      document.getElementById('srv-order').value = String(state.services.length + 1);
      openModal('service-modal');
    });

    document.getElementById('service-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.target;
      const id = document.getElementById('srv-id').value;
      const fd = new FormData(form);
      try {
        if (id) {
          await apiFetch(`/api/admin/services/${id}`, { method: 'PUT', body: fd });
          showAlert('Service updated successfully.');
        } else {
          await apiFetch('/api/admin/services', { method: 'POST', body: fd });
          showAlert('New service added.');
        }
        closeModal('service-modal');
        await loadAllData();
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });

    document.getElementById('services-list')?.addEventListener('click', async (e) => {
      const editId = e.target.dataset.editSrv;
      const delId = e.target.dataset.delSrv;
      const toggleId = e.target.dataset.toggleSrv;
      const moveId = e.target.dataset.moveSrv;

      try {
        if (editId) {
          const s = state.services.find((x) => x.id === Number(editId));
          if (!s) return;
          document.getElementById('service-modal-title').textContent = 'Edit Service';
          document.getElementById('srv-id').value = s.id;
          document.getElementById('srv-name').value = s.name;
          document.getElementById('srv-category').value = s.category;
          document.getElementById('srv-price').value = s.price;
          document.getElementById('srv-duration').value = s.duration || '';
          document.getElementById('srv-order').value = s.sort_order;
          document.getElementById('srv-published').value = s.is_published ? '1' : '0';
          document.getElementById('srv-desc').value = s.description;
          document.getElementById('srv-image').value = '';
          openModal('service-modal');
        } else if (toggleId) {
          await apiFetch(`/api/admin/services/${toggleId}/publish`, { method: 'PATCH' });
          await loadAllData();
        } else if (delId) {
          if (!confirm('Delete this service?')) return;
          await apiFetch(`/api/admin/services/${delId}`, { method: 'DELETE' });
          showAlert('Service deleted.');
          await loadAllData();
        } else if (moveId) {
          const dir = Number(e.target.dataset.dir);
          const idx = state.services.findIndex((x) => x.id === Number(moveId));
          const swapIdx = idx + dir;
          if (idx < 0 || swapIdx < 0 || swapIdx >= state.services.length) return;
          const reordered = [...state.services];
          [reordered[idx], reordered[swapIdx]] = [reordered[swapIdx], reordered[idx]];
          const items = reordered.map((item, i) => ({ id: item.id, sort_order: i + 1 }));
          await apiFetch('/api/admin/services/reorder', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items }),
          });
          await loadAllData();
        }
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });

    // Gallery Categories
    document.getElementById('add-category-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('new-category-name');
      try {
        await apiFetch('/api/admin/gallery/categories', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: input.value.trim() }),
        });
        input.value = '';
        showAlert('Category added.');
        await loadAllData();
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });

    document.getElementById('categories-list')?.addEventListener('click', async (e) => {
      const renameId = e.target.dataset.renameCat;
      const delId = e.target.dataset.delCat;
      try {
        if (renameId) {
          const nextName = prompt('Rename category:', e.target.dataset.catName || '');
          if (!nextName || !nextName.trim()) return;
          await apiFetch(`/api/admin/gallery/categories/${renameId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: nextName.trim() }),
          });
          showAlert('Category renamed.');
          await loadAllData();
        } else if (delId) {
          if (!confirm('Delete this category? Photographs will be reassigned.')) return;
          await apiFetch(`/api/admin/gallery/categories/${delId}`, { method: 'DELETE' });
          showAlert('Category deleted.');
          await loadAllData();
        }
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });

    // Gallery Multi-upload
    document.getElementById('upload-gallery-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await apiFetch('/api/admin/gallery', { method: 'POST', body: fd });
        e.target.reset();
        showAlert(`Uploaded ${res.images.length} photograph(s) to portfolio.`);
        await loadAllData();
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });

    document.getElementById('gallery-admin-grid')?.addEventListener('click', async (e) => {
      const editId = e.target.dataset.editGal;
      const delId = e.target.dataset.delGal;
      const moveId = e.target.dataset.moveGal;
      try {
        if (editId) {
          const img = state.gallery.find((x) => x.id === Number(editId));
          if (!img) return;
          document.getElementById('ge-id').value = img.id;
          document.getElementById('ge-title').value = img.title;
          document.getElementById('ge-category').value = img.category;
          document.getElementById('ge-published').value = img.is_published ? '1' : '0';
          document.getElementById('ge-desc').value = img.description || '';
          document.getElementById('ge-image').value = '';
          openModal('gallery-modal');
        } else if (delId) {
          if (!confirm('Delete this photograph?')) return;
          await apiFetch(`/api/admin/gallery/${delId}`, { method: 'DELETE' });
          showAlert('Photograph deleted.');
          await loadAllData();
        } else if (moveId) {
          const dir = Number(e.target.dataset.dir);
          const idx = state.gallery.findIndex((x) => x.id === Number(moveId));
          const swapIdx = idx + dir;
          if (idx < 0 || swapIdx < 0 || swapIdx >= state.gallery.length) return;
          const reordered = [...state.gallery];
          [reordered[idx], reordered[swapIdx]] = [reordered[swapIdx], reordered[idx]];
          const items = reordered.map((item, i) => ({ id: item.id, sort_order: i + 1 }));
          await apiFetch('/api/admin/gallery/reorder', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items }),
          });
          await loadAllData();
        }
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });

    document.getElementById('gallery-edit-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = document.getElementById('ge-id').value;
      const fd = new FormData(e.target);
      try {
        await apiFetch(`/api/admin/gallery/${id}`, { method: 'PUT', body: fd });
        closeModal('gallery-modal');
        showAlert('Photograph updated.');
        await loadAllData();
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });

    // Testimonials
    document.getElementById('add-testimonial-btn')?.addEventListener('click', () => {
      document.getElementById('testimonial-modal-title').textContent = 'Add Testimonial';
      document.getElementById('testimonial-form').reset();
      document.getElementById('tst-id').value = '';
      openModal('testimonial-modal');
    });

    document.getElementById('testimonial-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = document.getElementById('tst-id').value;
      const payload = {
        client_name: document.getElementById('tst-name').value.trim(),
        suburb: document.getElementById('tst-suburb').value.trim(),
        service_name: document.getElementById('tst-service').value.trim(),
        is_published: document.getElementById('tst-published').value === '1',
        quote: document.getElementById('tst-quote').value.trim(),
      };
      try {
        if (id) {
          await apiFetch(`/api/admin/testimonials/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          showAlert('Testimonial updated.');
        } else {
          await apiFetch('/api/admin/testimonials', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          showAlert('Testimonial added.');
        }
        closeModal('testimonial-modal');
        await loadAllData();
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });

    document.getElementById('testimonials-list')?.addEventListener('click', async (e) => {
      const editId = e.target.dataset.editTst;
      const delId = e.target.dataset.delTst;
      const toggleId = e.target.dataset.toggleTst;
      try {
        if (editId) {
          const t = state.testimonials.find((x) => x.id === Number(editId));
          if (!t) return;
          document.getElementById('testimonial-modal-title').textContent = 'Edit Testimonial';
          document.getElementById('tst-id').value = t.id;
          document.getElementById('tst-name').value = t.client_name;
          document.getElementById('tst-suburb').value = t.suburb || '';
          document.getElementById('tst-service').value = t.service_name || '';
          document.getElementById('tst-published').value = t.is_published ? '1' : '0';
          document.getElementById('tst-quote').value = t.quote;
          openModal('testimonial-modal');
        } else if (toggleId) {
          await apiFetch(`/api/admin/testimonials/${toggleId}/publish`, { method: 'PATCH' });
          await loadAllData();
        } else if (delId) {
          if (!confirm('Delete this testimonial?')) return;
          await apiFetch(`/api/admin/testimonials/${delId}`, { method: 'DELETE' });
          showAlert('Testimonial deleted.');
          await loadAllData();
        }
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });

    // Website Settings
    document.getElementById('settings-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const formData = new FormData(e.target);
      const settings = {};
      for (const [k, v] of formData.entries()) {
        settings[k] = v;
      }
      try {
        await apiFetch('/api/admin/settings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ settings }),
        });
        showAlert('Website settings saved and published.');
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });

    // Security / Password Change
    document.getElementById('security-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = {
        newUsername: document.getElementById('sec-username').value.trim(),
        currentPassword: document.getElementById('sec-current').value,
        newPassword: document.getElementById('sec-new').value,
      };
      try {
        const res = await apiFetch('/api/auth/change-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        document.getElementById('sec-current').value = '';
        document.getElementById('sec-new').value = '';
        document.getElementById('security-warning').style.display = 'none';
        document.getElementById('admin-greeting').textContent = `Signed in as ${res.admin.username}`;
        showAlert('Admin credentials updated securely.');
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });
  });
})();
