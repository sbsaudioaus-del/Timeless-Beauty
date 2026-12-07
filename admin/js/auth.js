'use strict';

(function () {
  async function checkExistingSession() {
    try {
      const res = await fetch('/api/auth/session', { cache: 'no-store' });
      if (res.ok) {
        window.location.replace('/admin/dashboard.html');
      }
    } catch {
      // Ignore network errors on initial check
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    checkExistingSession();

    const form = document.getElementById('login-form');
    const errorBox = document.getElementById('login-error');
    const submitBtn = document.getElementById('login-submit');

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      errorBox.style.display = 'none';
      errorBox.textContent = '';

      const username = document.getElementById('username').value.trim();
      const password = document.getElementById('password').value;

      if (!username || !password) {
        errorBox.textContent = 'Please enter both username and password.';
        errorBox.style.display = 'block';
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Signing in...';

      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password }),
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          errorBox.textContent = data.error || 'Invalid credentials.';
          errorBox.style.display = 'block';
          return;
        }

        window.location.replace('/admin/dashboard.html');
      } catch {
        errorBox.textContent = 'Unable to reach server. Please try again.';
        errorBox.style.display = 'block';
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Sign In';
      }
    });
  });
})();
