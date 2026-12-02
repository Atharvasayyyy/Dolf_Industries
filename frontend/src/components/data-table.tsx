import { flexRender, getCoreRowModel, useReactTable, type ColumnDef, type SortingState } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ChevronsUpDown, Search, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Button } from './ui/button';
import { EmptyState } from './empty-state';
import type { Page } from '../lib/types';
export function FilterBar({ search, onSearch, children }: { search: string; onSearch: (value: string) => void; children?: ReactNode }) {
  const [value, setValue] = useState(search);
  useEffect(() => { setValue(search); }, [search]);
  useEffect(() => { const timer = setTimeout(() => onSearch(value), 300); return () => clearTimeout(timer); }, [value, onSearch]);
  return <div className="filter-bar"><label className="search-field"><Search size={17}/><input aria-label="Search records" placeholder="Search records…" value={value} onChange={(e) => setValue(e.target.value)}/></label>{children}</div>;
}
export function DataTable<T>({ columns, data, loading, error, retry, page, setPage, sort, setSort, emptyAction }: { columns: ColumnDef<T, never>[]; data?: Page<T>; loading: boolean; error: Error | null; retry: () => void; page: number; setPage: (page: number) => void; sort: string; setSort: (sort: string) => void; emptyAction?: ReactNode }) {
  const [id, direction] = sort.split(':');
  const sorting: SortingState = [{ id, desc: direction === 'desc' }];
  const table = useReactTable<T>({ data: data?.items ?? [], columns: columns as ColumnDef<T, unknown>[], getCoreRowModel: getCoreRowModel(), manualSorting: true, state: { sorting }, onSortingChange: (updater) => { const value = typeof updater === 'function' ? updater(sorting) : updater; if (value[0]) setSort(`${value[0].id}:${value[0].desc ? 'desc' : 'asc'}`); } });
  if (loading) return <div className="p-6 space-y-4" role="status" aria-label="Loading records">{[1,2,3,4,5].map((n) => <div key={n} className="skeleton h-12 rounded-lg"/>)}</div>;
  if (error) return <div className="empty-state" role="alert"><h3>Unable to load records</h3><p>{error.message}</p><Button onClick={retry}>Try again</Button></div>;
  if (!data?.items.length) return <EmptyState>{emptyAction}</EmptyState>;
  return <><div className="desktop-table table-scroll" role="region" aria-label="Records table" tabIndex={0}><table><thead>{table.getHeaderGroups().map((g) => <tr key={g.id}>{g.headers.map((h) => <th key={h.id} scope="col" aria-sort={h.column.getIsSorted() === 'asc' ? 'ascending' : h.column.getIsSorted() === 'desc' ? 'descending' : undefined}>{h.column.getCanSort() ? <button className="sort-button" onClick={h.column.getToggleSortingHandler()}>{flexRender(h.column.columnDef.header, h.getContext())}{h.column.getIsSorted() === 'asc' ? <ArrowUp size={13}/> : h.column.getIsSorted() === 'desc' ? <ArrowDown size={13}/> : <ChevronsUpDown size={13}/>}</button> : flexRender(h.column.columnDef.header, h.getContext())}</th>)}</tr>)}</thead><tbody>{table.getRowModel().rows.map((r) => <tr key={r.id}>{r.getVisibleCells().map((c) => <td key={c.id}>{flexRender(c.column.columnDef.cell, c.getContext())}</td>)}</tr>)}</tbody></table></div><div className="mobile-cards">{table.getRowModel().rows.map((r) => <article className="record-card" key={r.id}>{r.getVisibleCells().map((c) => <div key={c.id}><span className="muted text-xs">{typeof c.column.columnDef.header === 'string' ? c.column.columnDef.header : ''}</span><div>{flexRender(c.column.columnDef.cell, c.getContext())}</div></div>)}</article>)}</div><footer className="table-footer"><span>{(page - 1) * data.page_size + 1}–{Math.min(page * data.page_size, data.total)} of {data.total} records</span><div className="flex items-center gap-3"><Button variant="outline" aria-label="Previous page" disabled={page === 1} onClick={() => setPage(page - 1)}><ChevronLeft size={15}/></Button><span>Page {page}</span><Button variant="outline" aria-label="Next page" disabled={page * data.page_size >= data.total} onClick={() => setPage(page + 1)}><ChevronRight size={15}/></Button></div></footer></>;
}
