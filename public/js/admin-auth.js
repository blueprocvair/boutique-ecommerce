/**
 * Admin Authentication - Shared module for admin pages.
 * Handles login state, session cookie validation, and protected API calls.
 */

const ADMIN_API = '/api/admin';
const AUTH_API = '/api/auth';
const ADMIN_COOKIE = 'admin_session';

var AdminAuth = {
  currentAdmin: null,

  // Fetch CSRF token so the csrftoken cookie is set for state-changing requests
  fetchCsrfToken: async function () {
    try {
      await fetch('/api/csrf-token', {
        method: 'GET',
        credentials: 'include',
      });
    } catch (e) {
      // ignore - CSRF token is optional for GET requests
    }
  },

  // Check if user is logged in by validating session
  checkSession: async function () {
    try {
      var res = await fetch(AUTH_API + '/me', {
        method: 'GET',
        credentials: 'include',
      });
      if (res.ok) {
        var data = await res.json();
        this.currentAdmin = data.admin;
        await this.fetchCsrfToken();
        return true;
      }
      return false;
    } catch (err) {
      console.error('Session check failed:', err);
      return false;
    }
  },

  // Require admin auth - redirect to login if not authenticated
  requireAuth: async function () {
    var isLoggedIn = await this.checkSession();
    if (!isLoggedIn) {
      window.location.href = '/admin/index.html';
      return false;
    }
    return true;
  },

  // Make authenticated API requests
  apiFetch: async function (path, options) {
    options = options || {};
    var headers = {
      'Content-Type': 'application/json',
    };
    if (options.headers) {
      for (var k in options.headers) headers[k] = options.headers[k];
    }

    // Add CSRF token for state-changing requests
    if (options.method && ['POST', 'PUT', 'DELETE'].includes(String(options.method).toUpperCase())) {
      var token = this.getCookie('csrftoken');
      if (token) headers['X-CSRF-Token'] = token;
    }

    var res = await fetch(ADMIN_API + path, {
      method: options.method || 'GET',
      headers: headers,
      credentials: 'include',
      body: options.body ? JSON.stringify(options.body) : undefined,
    });

    if (res.status === 401) {
      window.location.href = '/admin/index.html';
      throw new Error('Authentication required');
    }

    if (!res.ok) {
      var message = 'Request failed (' + res.status + ')';
      try {
        var body = await res.json();
        message = body.error || message;
      } catch (e) {
        // ignore
      }
      throw new Error(message);
    }

    if (res.status === 204) return null;
    return await res.json();
  },

  // Helper: get cookie by name
  getCookie: function (name) {
    var value = '; ' + document.cookie;
    var parts = value.split('; ' + name + '=');
    if (parts.length === 2) return parts.pop().split(';').shift();
    return null;
  },

  // Logout
  logout: async function () {
    try {
      await fetch(AUTH_API + '/logout', {
        method: 'POST',
        credentials: 'include',
      });
    } catch (e) {
      // ignore
    }
    document.cookie = ADMIN_COOKIE + '=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    this.currentAdmin = null;
    window.location.href = '/admin/index.html';
  },
};
