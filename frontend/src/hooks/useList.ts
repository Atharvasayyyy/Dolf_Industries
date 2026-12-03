import { useCallback, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { Page } from '../lib/types';
export function useList<T>(path: string, filters: Record<string, string> = {}, options: {enabled?:boolean} = {}) {
  const [page, setPage] = useState(1);
  const [pageSize, updatePageSize] = useState(20);
  const setPageSize = (size: number) => { updatePageSize(size); setPage(1); };
  const [sort, updateSort] = useState('created_at:desc');
  const [search, updateSearch] = useState('');
  const setSearch = useCallback((value: string) => { updateSearch(value); setPage(1); }, []);
  const setSort = (value: string) => { updateSort(value); setPage(1); };
  const params = new URLSearchParams({ page: String(page), page_size: String(pageSize), sort, q: search, ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== '')) });
  const query = useQuery({ queryKey: ['list', path, params.toString()], queryFn: () => api<Page<T>>(`${path}?${params}`), placeholderData: keepPreviousData, enabled:options.enabled??true });
  return { ...query, page, setPage, pageSize, setPageSize, sort, setSort, search, setSearch, retry: () => void query.refetch(), loading: query.isPending };
}
