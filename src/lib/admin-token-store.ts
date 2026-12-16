'use client';

const ADMIN_TOKEN_STORAGE_KEY = 'atl_admin_token';
const TOKEN_CHANGE_EVENT = 'atl-admin-token-change';

export function subscribeAdminToken(callback: () => void): () => void {
  const handleChange = () => callback();
  window.addEventListener('storage', handleChange);
  window.addEventListener(TOKEN_CHANGE_EVENT, handleChange);
  return () => {
    window.removeEventListener('storage', handleChange);
    window.removeEventListener(TOKEN_CHANGE_EVENT, handleChange);
  };
}

export function getAdminTokenSnapshot(): string {
  try {
    return window.sessionStorage.getItem(ADMIN_TOKEN_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function getAdminTokenServerSnapshot(): string {
  return '';
}

export function setStoredAdminToken(next: string): void {
  try {
    if (next) {
      window.sessionStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, next);
    } else {
      window.sessionStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
    }
    window.dispatchEvent(new Event(TOKEN_CHANGE_EVENT));
  } catch {
    // sessionStorage unavailable
  }
}
