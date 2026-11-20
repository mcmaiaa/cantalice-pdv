import type { StateStorage } from 'zustand/middleware';

let appStatePersistenceSuspended = false;
const lastAppStateByKey = new Map<string, string>();

export function suspendAppStatePersistence(): void {
  appStatePersistenceSuspended = true;
}

export function resumeAppStatePersistence(): void {
  appStatePersistenceSuspended = false;
}

export function resetPersistentStorageCache(): void {
  appStatePersistenceSuspended = false;
  lastAppStateByKey.clear();
}

export function isDesktopRuntime(): boolean {
  return typeof window !== 'undefined' && Boolean(window.cantaliceDesktop?.isDesktop);
}

export function getPersistentItem(key: string): string | null {
  if (typeof window !== 'undefined' && window.cantaliceDesktop?.isDesktop) {
    const fromDisk = window.cantaliceDesktop.storage.getItem(key);
    if (fromDisk !== null) {
      return fromDisk;
    }

    // Migração automática transparente caso existam dados legados no localStorage do Chromium
    try {
      const legacy = window.localStorage?.getItem(key) ?? null;
      if (legacy !== null) {
        window.cantaliceDesktop.storage.setItem(key, legacy);
        return legacy;
      }
    } catch {
      // Ignora erro caso localStorage esteja indisponível
    }
    return null;
  }

  if (typeof localStorage !== 'undefined') {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  return null;
}

export function setPersistentItem(key: string, value: string): boolean {
  if (typeof window !== 'undefined' && window.cantaliceDesktop?.isDesktop) {
    const saved = window.cantaliceDesktop.storage.setItem(key, value);
    if (!saved) {
      console.error(`[DesktopStorage] Falha ao gravar chave "${key}" em disco.`);
    }
    return saved;
  }

  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(key, value);
    return true;
  }

  return false;
}

export function removePersistentItem(key: string): void {
  if (typeof window !== 'undefined' && window.cantaliceDesktop?.isDesktop) {
    window.cantaliceDesktop.storage.removeItem(key);
    return;
  }

  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignora
    }
  }
}

export const appStateStorage: StateStorage = {
  getItem: (name: string) => {
    const val = getPersistentItem(name);
    if (val !== null) {
      lastAppStateByKey.set(name, val);
    }
    return val;
  },
  setItem: (name: string, value: string) => {
    if (appStatePersistenceSuspended) {
      return;
    }
    if (lastAppStateByKey.get(name) === value) {
      return;
    }
    const saved = setPersistentItem(name, value);
    if (saved) {
      lastAppStateByKey.set(name, value);
    }
  },
  removeItem: (name: string) => {
    if (appStatePersistenceSuspended) {
      return;
    }
    lastAppStateByKey.delete(name);
    removePersistentItem(name);
  }
};
