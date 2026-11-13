import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Registra ouvinte precoce para não perder o evento beforeinstallprompt se disparado antes do Header montar
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    (window as unknown as { __cantaliceInstallPrompt?: Event }).__cantaliceInstallPrompt = e;
  });
}

// Registra o Service Worker para operação offline e PWA
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        console.log('[PWA] Service Worker registrado com sucesso:', registration.scope);
      })
      .catch((error) => {
        console.error('[PWA] Erro ao registrar Service Worker:', error);
      });
  });
}

