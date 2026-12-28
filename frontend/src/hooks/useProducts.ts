// src/hooks/useProducts.ts
import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../services/api';
import { PaginatedProducts, Product } from '../types';
import { getErrorMessage } from '../utils/errors';

import type { ProductStatusFilter } from '../services/products';

type UseProductsOptions = {
  search?: string;
  scope?: 'branch' | 'all';
  refreshIntervalMs?: number;
  refetchOnWindowFocus?: boolean;
};

export const useProducts = (status: ProductStatusFilter = 'active', options: UseProductsOptions = {}) => {
  const search = options.search?.trim();
  const browse = search === '';
  const pages = useRef(1);
  const [hasMore, setHasMore] = useState(false);
  const current = useRef<AbortController | null>(null);
  const scope = options.scope ?? 'branch';
  const refreshIntervalMs = options.refreshIntervalMs ?? 0;
  const refetchOnWindowFocus = options.refetchOnWindowFocus ?? true;
  const [data, setData] = useState<Product[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async (refetchOptions?: { silent?: boolean; append?: boolean }) => {
    if (refetchOptions?.silent && current.current) return;
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    const { signal } = controller;
    if (!refetchOptions?.silent) setLoading(true);
    setError(null);
    try {
      const append = browse && refetchOptions?.append;
      const firstPage = append ? pages.current + 1 : 1;
      const pageSize = browse ? 50 : 500;
      const params = { limit: pageSize, search: search || undefined, status, scope: scope === 'all' ? 'all' : undefined };
      const firstResponse = await api.get<{ success: boolean; data: PaginatedProducts }>('/products', {
        signal, params: { ...params, page: firstPage },
      });
      if (!firstResponse.data.success) throw new Error('Error al cargar productos');

      const totalPages = firstResponse.data.data.totalPages || 1;
      const lastPage = browse ? Math.min(append ? firstPage : pages.current, totalPages) : totalPages;
      const items = [...firstResponse.data.data.items];
      for (let page = firstPage + 1; page <= lastPage; page++) {
        const response = await api.get<{ success: boolean; data: PaginatedProducts }>('/products', {
          signal, params: { ...params, page },
        });
        if (!response.data.success) throw new Error('Error al cargar productos');
        items.push(...response.data.data.items);
      }
      if (signal.aborted) return;
      setHasMore(lastPage < totalPages);
      pages.current = lastPage;
      setData(previous => append ? [...previous, ...items] : items);
    } catch (e: unknown) {
      if (!signal.aborted) setError(getErrorMessage(e));
    } finally {
      if (current.current === controller) {
        current.current = null;
        setLoading(false);
      }
    }
  }, [scope, status, search, browse]);

  useEffect(() => {
    pages.current = 1;
    const timer = window.setTimeout(() => {
      void refetch();
    }, search ? 250 : 0);

    const interval = refreshIntervalMs > 0
      ? window.setInterval(() => {
          void refetch({ silent: true });
        }, refreshIntervalMs)
      : null;

    const handleFocus = () => {
      void refetch({ silent: true });
    };
    if (refetchOnWindowFocus) {
      window.addEventListener('focus', handleFocus);
    }

    return () => {
      current.current?.abort();
      window.clearTimeout(timer);
      if (interval) window.clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
  }, [refetch, refetchOnWindowFocus, refreshIntervalMs, search]);

  return { data, loading, error, refetch, hasMore: browse && hasMore,
    loadMore: () => refetch({ append: true }) };
};
