import {requestAppReload} from './callActivity';
import { IPhoneUpdateGate } from './IPhoneUpdateGate';
import { AndroidUpdateGate } from './AndroidUpdateGate';
import { Capacitor } from '@capacitor/core';
import { StatusBar } from '@capacitor/status-bar';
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
  registerSW({immediate:true,onNeedReload:requestAppReload});
}

// Keep Android's system status bar outside the WebView content area.
// This prevents the app header and profile avatar from drawing under the clock.
if (Capacitor.getPlatform() === 'android') {
  void StatusBar.setOverlaysWebView({ overlay: false }).catch((error) => {
    console.warn('Could not configure Android status bar:', error);
  });
}

createRoot(document.getElementById('root')!).render(<IPhoneUpdateGate><AndroidUpdateGate><App /></AndroidUpdateGate></IPhoneUpdateGate>);
