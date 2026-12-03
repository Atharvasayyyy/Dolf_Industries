import { AsyncSearchSelect } from '../../components/async-search-select';
import { usePermissions } from '../../hooks/usePermissions';
import type { Job, Material } from '../../lib/types';

export interface StockFilterValues {txn_type:string;job_id:string;material_id:string;date_from:string;date_to:string}
export const emptyStockFilters:StockFilterValues={txn_type:'',job_id:'',material_id:'',date_from:'',date_to:''};
export function stockFilterParams(filters:StockFilterValues) {return new URLSearchParams(Object.entries(filters).filter(([,value])=>Boolean(value)));}
export function invalidStockDates(filters:StockFilterValues) {return !!(filters.date_from&&filters.date_to&&filters.date_from>filters.date_to);}
export function StockFilterFields({value,onChange,label='Filter'}:{value:StockFilterValues;onChange:(key:keyof StockFilterValues,value:string)=>void;label?:string}) {
  const {can}=usePermissions();
  return <div className="form-grid my-4">
    <label className="field"><span>Transaction type</span><select aria-label={`${label} transaction type`} value={value.txn_type} onChange={event=>onChange('txn_type',event.target.value)}><option value="">All types</option><option value="inward">Inward</option><option value="outward">Outward</option><option value="adjustment">Adjustment</option></select></label>
    <label className="field"><span>Material</span><AsyncSearchSelect<Material> path="/materials" value={value.material_id} label={`${label} material`} onChange={id=>onChange('material_id',id)} optionLabel={row=>row.name} disabled={!can('stores')}/></label>
    <label className="field"><span>Job</span><AsyncSearchSelect<Job> path="/jobs" value={value.job_id} label={`${label} job`} onChange={id=>onChange('job_id',id)} optionLabel={row=>row.job_number} disabled={!can('jobs')}/></label>
    <label className="field"><span>From date</span><input type="date" aria-label={`${label} from date`} value={value.date_from} onChange={event=>onChange('date_from',event.target.value)}/></label>
    <label className="field"><span>To date</span><input type="date" aria-label={`${label} to date`} value={value.date_to} onChange={event=>onChange('date_to',event.target.value)}/></label>
    {invalidStockDates(value)&&<p role="alert" className="field-error">From date must be on or before to date.</p>}
  </div>;
}
