import { Capacitor } from '@capacitor/core';
import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (Capacitor.isNativePlatform()) {
  const apiOrigin = 'https://chatter-133o.onrender.com';
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const requestUrl = typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
    if (requestUrl.startsWith('/api/')) {
      return originalFetch(`${apiOrigin}${requestUrl}`, {
        ...init,
        credentials: 'include',
      });
    }
    return originalFetch(input, init);
  };
}

if ('serviceWorker' in navigator) {
  registerSW({immediate: true});
}

createRoot(document.getElementById('root')!).render(<App />);
