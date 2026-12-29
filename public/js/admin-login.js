/**
 * Admin Login Page - Handles administrator login form.
 */

const loginForm = document.getElementById('admin-login-form');
const loginBtn = document.getElementById('admin-login-btn');
const loginMessage = document.getElementById('login-message');

function showMessage(text, type) {
  loginMessage.textContent = text;
  loginMessage.className = type;
  loginMessage.style.display = 'block';
}

function hideMessage() {
  loginMessage.style.display = 'none';
}

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideMessage();

  const username = document.getElementById('admin-username').value.trim();
  const password = document.getElementById('admin-password').value;

  if (!username || !password) {
    showMessage('Please enter both username and password.', 'error');
    return;
  }

  loginBtn.disabled = true;
  loginBtn.textContent = 'Signing In...';

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
      credentials: 'include',
    });

    if (res.ok) {
      const data = await res.json();
      if (data.success) {
        window.location.href = '/admin/dashboard.html';
      } else {
        showMessage(data.error || 'Login failed.', 'error');
        loginBtn.disabled = false;
        loginBtn.textContent = 'Sign In';
      }
    } else if (res.status === 401) {
      showMessage('Invalid username or password.', 'error');
      loginBtn.disabled = false;
      loginBtn.textContent = 'Sign In';
    } else {
      showMessage('Login failed. Please try again.', 'error');
      loginBtn.disabled = false;
      loginBtn.textContent = 'Sign In';
    }
  } catch (err) {
    console.error(err);
    showMessage('Login failed. Please try again.', 'error');
    loginBtn.disabled = false;
    loginBtn.textContent = 'Sign In';
  }
});
