import { useCallback, useEffect, useRef, useState } from 'react';
import type { WsClientEvent, WsServerEvent } from '../shared/types';

interface UseMessengerSocketOptions {
  authToken: string | null;
  onServerEvent: (event: WsServerEvent) => void;
  onReconnectSync: () => void;
}

export function useMessengerSocket({
  authToken,
  onServerEvent,
  onReconnectSync,
}: UseMessengerSocketOptions) {
  const [connectionState, setConnectionState] = useState<
    'connecting' | 'connected' | 'reconnecting'
  >('connecting');
  const wsRef = useRef<WebSocket | null>(null);
  const authTokenRef = useRef(authToken);
  const onServerEventRef = useRef(onServerEvent);
  const onReconnectSyncRef = useRef(onReconnectSync);
  const hasConnectedOnceRef = useRef(false);

  authTokenRef.current = authToken;
  onServerEventRef.current = onServerEvent;
  onReconnectSyncRef.current = onReconnectSync;

  useEffect(() => {
    let cancelled = false;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (cancelled) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;
      const socket = new WebSocket(url);
      wsRef.current = socket;

      socket.onopen = () => {
        if (cancelled) {
          socket.close();
          return;
        }
        attempt = 0;
        setConnectionState('connected');
        if (authTokenRef.current) {
          socket.send(
            JSON.stringify({
              type: 'auth:identify',
              token: authTokenRef.current,
            } satisfies WsClientEvent)
          );
        }
        if (hasConnectedOnceRef.current) {
          onReconnectSyncRef.current();
        }
        hasConnectedOnceRef.current = true;
      };

      socket.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(String(evt.data)) as WsServerEvent;
          onServerEventRef.current(parsed);
        } catch {
          // Ignore malformed frame
        }
      };

      socket.onclose = () => {
        if (cancelled) return;
        wsRef.current = null;
        setConnectionState('reconnecting');
        const delay = Math.min(8000, 600 * Math.pow(1.6, attempt));
        attempt += 1;
        reconnectTimer = window.setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, []);

  // Re-identify whenever auth token changes
  useEffect(() => {
    const socket = wsRef.current;
    if (socket && socket.readyState === WebSocket.OPEN && authToken) {
      socket.send(
        JSON.stringify({
          type: 'auth:identify',
          token: authToken,
        } satisfies WsClientEvent)
      );
    }
  }, [authToken]);

  const sendEvent = useCallback((event: WsClientEvent): boolean => {
    const socket = wsRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return false;
    }
    socket.send(JSON.stringify(event));
    return true;
  }, []);

  return { connectionState, sendEvent };
}
