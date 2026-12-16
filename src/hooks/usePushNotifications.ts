import { useCallback, useEffect, useState } from 'react';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function usePushNotifications(authToken: string | null) {
  const [isSupported, setIsSupported] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('unsupported');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supported =
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window;
    setIsSupported(supported);
    if (!supported) {
      setPermission('unsupported');
      return;
    }
    setPermission(Notification.permission);

    let active = true;
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        if (active) setIsSubscribed(Boolean(sub));
      })
      .catch(() => {
        // Ignore if service worker is not ready yet
      });
    return () => {
      active = false;
    };
  }, []);

  const togglePush = useCallback(async () => {
    if (!isSupported || !authToken || isBusy) return;
    setError(null);
    setIsBusy(true);

    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();

      if (existing) {
        await fetch('/api/push/subscribe', {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ endpoint: existing.endpoint }),
        });
        await existing.unsubscribe();
        setIsSubscribed(false);
        return;
      }

      const perm =
        Notification.permission === 'granted'
          ? 'granted'
          : await Notification.requestPermission();
      setPermission(perm);
      if (perm !== 'granted') {
        setError('Notification permission was not granted.');
        return;
      }

      const keyRes = await fetch('/api/push/vapid-public-key');
      if (!keyRes.ok) {
        throw new Error('Could not fetch push public key.');
      }
      const { publicKey } = (await keyRes.json()) as { publicKey: string };
      const subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });

      const subRes = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(subscription.toJSON()),
      });
      if (!subRes.ok) {
        const body = (await subRes.json()) as { error?: string };
        throw new Error(body.error ?? 'Could not save push subscription.');
      }

      setIsSubscribed(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to update background push alerts.'
      );
    } finally {
      setIsBusy(false);
    }
  }, [authToken, isBusy, isSupported]);

  return {
    isSupported,
    isSubscribed,
    isBusy,
    permission,
    error,
    togglePush,
  };
}
