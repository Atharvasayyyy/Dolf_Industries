import {cleanup,render,screen,within} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {afterEach,expect,test} from 'vitest';
import {OrderValues} from './order-values';
afterEach(cleanup);
const job=(id:string,value:string)=>({id,job_number:`101/26-27-${id}`,customer_name:'Dolf customer',po_value:value});
test('shows full job references and exact rupee values, sorted by PO value without changing source records',()=>{
 const jobs=[job('small','100.01'),job('large','123456.78')];
 render(<MemoryRouter><OrderValues jobs={jobs} canOpenJobs listHref="/?view=all"/></MemoryRouter>);
 const rows=within(screen.getByRole('list',{name:'Orders ranked by PO value'})).getAllByRole('listitem');
 expect(rows[0]).toHaveTextContent('101/26-27-large');expect(rows[0]).toHaveTextContent('\u20b91,23,456.78');expect(rows[1]).toHaveTextContent('\u20b9100.01');
 expect(screen.getByRole('link',{name:'101/26-27-large'})).toHaveAttribute('href','/jobs/large');expect(jobs[0].id).toBe('small');
});
test('limits comparison to ten orders and hides job navigation without permission',()=>{
 render(<MemoryRouter><OrderValues jobs={Array.from({length:12},(_,i)=>job(String(i),String(i)))} canOpenJobs={false} listHref="/?view=all"/></MemoryRouter>);
 expect(screen.getAllByRole('listitem')).toHaveLength(10);expect(screen.getAllByRole('link')).toHaveLength(1);expect(screen.getByRole('link',{name:'View all jobs'})).toHaveAttribute('href','/?view=all');
});
test('keeps genuine zero values at zero and provides an honest empty state',()=>{
 const view=render(<MemoryRouter><OrderValues jobs={[job('zero','0.00')]} canOpenJobs={false} listHref="/"/></MemoryRouter>);
 expect(screen.getByText('\u20b90.00')).toBeInTheDocument();expect(document.querySelector('.order-value-fill')).toHaveStyle({width:'0%'});
 view.rerender(<MemoryRouter><OrderValues jobs={[]} canOpenJobs={false} listHref="/"/></MemoryRouter>);expect(screen.getByRole('heading',{name:'No order values to display'})).toBeInTheDocument();
});
