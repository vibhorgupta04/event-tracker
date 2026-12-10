/**
 * useRequest(path):
 *
 *   Loads `GET path` and reloads every time the screen comes back into focus,
 *   so a list is fresh after you add or edit something on another screen.
 *
 *   -> { data, error, loading, refreshing, refresh, setData }
 *
 *   `loading` is only true for the very first load (show a spinner);
 *   later reloads are silent unless started by pull-to-refresh (`refreshing`).
 *   Pass null as the path to skip loading.
 */
import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { api } from '@/lib/api';

export function useRequest(path) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const latest = useRef(0);

  /** Fetch now; ignores answers that arrive after a newer request. */
  const load = useCallback(
    async (manual = false) => {
      if (!path) return;
      const id = ++latest.current;
      if (manual) setRefreshing(true);
      try {
        const result = await api.get(path);
        if (id === latest.current) {
          setData(result);
          setError(null);
        }
      } catch (err) {
        if (id === latest.current) setError(err);
      } finally {
        if (id === latest.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [path]
  );

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const refresh = useCallback(() => load(true), [load]);
  return { data, error, loading, refreshing, refresh, setData };
}
