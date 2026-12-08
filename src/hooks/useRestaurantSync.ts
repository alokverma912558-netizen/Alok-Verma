import { useCallback, useEffect, useRef, useState } from 'react';
import { createInitialSeedState } from '../data/seedData';
import type { RestaurantState } from '../types';

const OFFLINE_CACHE_KEY = 'spicy_bite_offline_menu_snapshot_v2';

/**
 * Strips any operational or guest PII before storing an offline menu snapshot
 * in browser localStorage.
 */
function buildSafeOfflineSnapshot(next: RestaurantState): RestaurantState {
  return {
    activeBranchId: next.activeBranchId,
    branches: next.branches,
    menuItems: next.menuItems.map(({ recipe: _recipe, ...pub }) => pub),
    tables: next.tables.map(({ reservedBy: _rb, reservedPhone: _rp, reservedTime: _rt, currentWaiter: _cw, ...pub }) => pub),
    kots: [],
    alerts: [],
    inventory: [],
    games: {},
    nextKotSeq: 0,
  };
}

export function useRestaurantSync(authToken?: string, tableNumber?: string | null) {
  const [state, setState] = useState<RestaurantState>(() => {
    try {
      // Clear legacy v1 key that may have cached wider state
      localStorage.removeItem('spicy_bite_offline_menu_snapshot_v1');
      const cached = localStorage.getItem(OFFLINE_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as RestaurantState;
        if (parsed?.branches?.length) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return buildSafeOfflineSnapshot(createInitialSeedState());
  });

  const [wsConnected, setWsConnected] = useState(false);
  const [lastDismissedKot, setLastDismissedKot] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const retryCountRef = useRef(0);
  const authTokenRef = useRef(authToken);
  const tableNumberRef = useRef(tableNumber);

  authTokenRef.current = authToken;
  tableNumberRef.current = tableNumber;

  const persistOfflineSnapshot = useCallback((next: RestaurantState) => {
    try {
      localStorage.setItem(OFFLINE_CACHE_KEY, JSON.stringify(buildSafeOfflineSnapshot(next)));
    } catch {
      // ignore quota errors
    }
  }, []);

  const refreshState = useCallback(async () => {
    try {
      const token = authTokenRef.current;
      const tbl = tableNumberRef.current;
      let res: Response;
      if (token) {
        res = await fetch('/api/staff/state', {
          headers: { Authorization: `Bearer ${token}` },
        });
      } else {
        const qs = tbl ? `?table=${encodeURIComponent(tbl)}` : '';
        res = await fetch(`/api/public/state${qs}`);
      }
      if (res.ok) {
        const data = (await res.json()) as RestaurantState;
        setState(data);
        persistOfflineSnapshot(data);
      }
    } catch {
      // Offline fallback remains active
    } finally {
      setLoading(false);
    }
  }, [persistOfflineSnapshot]);

  // Synchronize auth token / table subscription changes immediately on active WS + HTTP
  useEffect(() => {
    refreshState();
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      if (authToken) {
        ws.send(JSON.stringify({ type: 'auth', token: authToken }));
      } else {
        ws.send(JSON.stringify({ type: 'logout', tableNumber: tableNumber || undefined }));
      }
    }
  }, [authToken, tableNumber, refreshState]);

  useEffect(() => {
    let unmounted = false;
    const connect = () => {
      if (unmounted) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws`;
      try {
        const ws = new WebSocket(url);
        wsRef.current = ws;

        ws.onopen = () => {
          retryCountRef.current = 0;
          setWsConnected(true);
          setLoading(false);
          if (authTokenRef.current) {
            ws.send(JSON.stringify({ type: 'auth', token: authTokenRef.current }));
          } else if (tableNumberRef.current) {
            ws.send(JSON.stringify({ type: 'subscribe_table', tableNumber: tableNumberRef.current }));
          }
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (msg.type === 'state:sync' && msg.payload) {
              setState(msg.payload as RestaurantState);
              persistOfflineSnapshot(msg.payload as RestaurantState);
            } else if (msg.type === 'kot:dismissed' && msg.payload?.kotNumber) {
              setLastDismissedKot(String(msg.payload.kotNumber));
              window.setTimeout(() => setLastDismissedKot(null), 4000);
            }
          } catch {
            // ignore bad frames
          }
        };

        ws.onclose = () => {
          setWsConnected(false);
          if (unmounted) return;
          const delay = Math.min(10000, 1000 * Math.pow(1.6, retryCountRef.current++));
          reconnectTimerRef.current = window.setTimeout(connect, delay);
        };

        ws.onerror = () => {
          ws.close();
        };
      } catch {
        setWsConnected(false);
      }
    };

    connect();
    return () => {
      unmounted = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
    };
  }, [persistOfflineSnapshot]);

  const apiCall = useCallback(
    async <T = unknown>(
      path: string,
      options: { method?: string; body?: unknown; token?: string } = {}
    ): Promise<T> => {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (options.token) {
        headers.Authorization = `Bearer ${options.token}`;
      }
      const res = await fetch(path, {
        method: options.method || 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error((json as { error?: string }).error || `Request failed (${res.status})`);
      }
      return json as T;
    },
    []
  );

  return {
    state,
    wsConnected,
    loading,
    lastDismissedKot,
    refreshState,
    apiCall,
  };
}
