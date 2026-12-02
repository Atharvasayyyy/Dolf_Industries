import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './ui/button';

export function Pagination({ total, page, size, onPage, onSize, label = 'Records' }: { total: number; page: number; size: number; onPage: (page: number) => void; onSize?: (size: number) => void; label?: string }) {
  const pages = Math.max(1, Math.ceil(total / size)); const current = Math.min(Math.max(page, 1), pages);
  return <nav className="table-footer" aria-label={`${label} pagination`}><span>{total === 0 ? '0' : `${(current - 1) * size + 1}-${Math.min(current * size, total)}`} of {total} {label.toLowerCase()}</span><div className="flex flex-wrap items-center gap-3">{onSize&&<label className="flex items-center gap-2 text-sm">Per page<select aria-label={`${label} per page`} value={size} onChange={event => onSize(Number(event.target.value))}>{[10,20,50].map(value => <option key={value} value={value}>{value}</option>)}</select></label>}<Button variant="outline" size="sm" aria-label={`Previous ${label.toLowerCase()} page`} disabled={current === 1} onClick={() => onPage(current - 1)}><ChevronLeft size={16}/></Button><span>Page {current} of {pages}</span><Button variant="outline" size="sm" aria-label={`Next ${label.toLowerCase()} page`} disabled={current >= pages} onClick={() => onPage(current + 1)}><ChevronRight size={16}/></Button></div></nav>;
}
