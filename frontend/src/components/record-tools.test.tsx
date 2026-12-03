import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { createColumnHelper } from '@tanstack/react-table';
import { DataTable, FilterBar } from './data-table';
afterEach(()=>{cleanup();vi.useRealTimers();});
test('search has contextual help, reports the server count and clears immediately',()=>{
 const onSearch=vi.fn();render(<FilterBar search="101/26-27" onSearch={onSearch} placeholder="Search Job Number or PO" total={123} recordLabel="jobs"/>);
 expect(screen.getByPlaceholderText('Search Job Number or PO')).toHaveValue('101/26-27');expect(screen.getByText('123 jobs')).toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Clear search records'}));expect(onSearch).toHaveBeenLastCalledWith('');expect(screen.getByLabelText('Search records')).toHaveValue('');expect(screen.getByLabelText('Search records')).toHaveFocus();
});
const helper=createColumnHelper<{name:string}>();const columns=[helper.accessor('name',{header:'Name'})];
const common={columns,loading:false,error:null,retry:vi.fn(),page:1,setPage:vi.fn(),sort:'name:asc',setSort:vi.fn()};
test('filtered empty results recover without suggesting another first record',()=>{
 const clear=vi.fn();render(<DataTable {...common} data={{items:[],total:0,page:1,page_size:20}} search="No match" onClearSearch={clear} emptyAction={<button>Create first record</button>}/>);
 expect(screen.getByRole('heading',{name:'No matching records'})).toBeInTheDocument();expect(screen.queryByText('Create first record')).toBeNull();fireEvent.click(screen.getByRole('button',{name:'Clear search'}));expect(clear).toHaveBeenCalledOnce();
});
test('table pagination exposes total pages, changes page size and blocks duplicate navigation while refreshing',()=>{
 const setPage=vi.fn(),setSize=vi.fn();const data={items:[{name:'Dolf'}],total:51,page:1,page_size:20};
 const view=render(<DataTable {...common} data={data} setPage={setPage} pageSize={20} setPageSize={setSize}/>);
 expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();fireEvent.change(screen.getByLabelText('Records per page'),{target:{value:'50'}});expect(setSize).toHaveBeenCalledWith(50);
 fireEvent.click(screen.getByRole('button',{name:'Next records page'}));expect(setPage).toHaveBeenCalledWith(2);
 view.rerender(<DataTable {...common} data={data} refreshing/>);expect(screen.getByRole('button',{name:'Next records page'})).toBeDisabled();expect(screen.getByRole('region',{name:'Record results'})).toHaveAttribute('aria-busy','true');
});

test('a parent rerender does not reapply an unchanged search and reset its selected page',()=>{
 vi.useFakeTimers();const first=vi.fn(),second=vi.fn();const view=render(<FilterBar search="pump" onSearch={first}/>);
 view.rerender(<FilterBar search="pump" onSearch={second}/>);act(()=>vi.advanceTimersByTime(400));expect(first).not.toHaveBeenCalled();expect(second).not.toHaveBeenCalled();
});
