/**
 * accountStorage.js
 * The saved-accounts list behind the navbar profile menu's "switch account".
 *
 * Firebase Auth holds exactly one session at a time, so this is a convenience
 * list (remember who has signed in on this browser, pre-fill their email on the
 * login form) — never a pool of live sessions. Extracted out of
 * AccountSwitcher.jsx so AuthContext can record an account without importing a
 * React component, and so ProfileMenu and AccountSwitcher can't drift on the
 * storage key or entry shape.
 */

export const STORAGE_KEY = 'mindgigs_saved_accounts';

/** Max entries kept — oldest fall off the end. */
const MAX_ACCOUNTS = 10;

export function readAccounts() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

export function saveAccountToStorage(uid, name, email, role) {
  if (!uid || !role) return;
  try {
    const stored = readAccounts();
    const exists = stored.findIndex(a => a.uid === uid);
    const entry = { uid, name: name || email || 'User', email: email || '', role, savedAt: Date.now() };
    if (exists >= 0) stored[exists] = entry; // refresh
    else stored.unshift(entry);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stored.slice(0, MAX_ACCOUNTS)));
  } catch (_) {}
}

export function removeAccountFromStorage(uid) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(readAccounts().filter(a => a.uid !== uid)));
  } catch (_) {}
}

export function getInitials(name) {
  if (!name) return '?';
  const parts = name.trim().split(' ').filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
