export interface RecordRow { id: string; created_at: string; updated_at: string }
export interface Permission extends RecordRow { module: string; action: string }
export interface Role extends RecordRow { name: string; description: string | null; is_system: boolean; permission_ids: string[]; assigned_user_count?:number }
export interface User extends RecordRow { name: string; email: string; role_id: string; is_active: boolean; role_name?:string|null; is_super_admin?:boolean; is_last_active_super_admin?:boolean }
export interface Me extends User { role: Role; permissions: string[] }
export interface Customer extends RecordRow { name: string; address: string | null; contact_person: string | null; phone: string | null; email: string | null }
export type JobStatus = 'active' | 'hold' | 'completed' | 'cancelled';
export interface JobInput { job_number: string; customer_id: string; po_number: string | null; po_date: string | null; po_value: string; delivery_date: string | null; delivery_terms: string | null; payment_terms: string | null; insurance_scope: string | null; penalty_clause: string | null; ld: string | null; ld_terms: string | null; notes: string | null }
export interface Job extends RecordRow, JobInput { status: JobStatus; dispatched_at: string | null; delayed: boolean; customer_name: string }
export interface Tag extends RecordRow { job_id: string; tag_number: string; item_description: string | null; quantity: string; item_rate: string }
export interface Invoice extends RecordRow { job_id: string; invoice_number: string; invoice_date: string; amount: string; notes: string | null }
export interface JobDetail extends Job { tags: Tag[]; invoices: Invoice[] }
export interface Audit extends RecordRow { table_name: string; record_id: string; job_id: string | null; actor_id: string | null; action: string; before_data: Record<string, unknown> | null; after_data: Record<string, unknown> | null }
export interface Page<T> { summary?:Record<string,number|string>|null; items: T[]; total: number; page: number; page_size: number }
export interface Overview { total: number; active: number; hold: number; delayed: number; completed: number; active_order_value: string; due_this_month: number; due_next_month: number; due_after_next_month: number; not_taken_up: number; planned: number; in_production: number; recent_jobs: Job[] }
export interface Attachment extends RecordRow { entity_type:string;entity_id:string;job_id:string|null;file_name:string;content_type:string;size_bytes:number;uploaded_by:string|null;uploaded_by_name:string|null;upload_status:string;uploaded_at:string|null;archived_at:string|null;archive_reason:string|null }
export interface AccountJob { id:string; job_number:string; customer_name:string; po_number:string|null; po_value:string; payment_terms:string|null; invoiced_total:string; invoice_count:number; balance_not_invoiced:string; status:JobStatus; delivery_date:string|null }
export interface AccountInvoice { status?:string; delivery_date?:string|null; id:string; invoice_number:string; invoice_date:string; amount:string; job_number:string; customer_name:string; job_id:string; notes:string|null }
export interface AccountsSummary { total_jobs:number; invoice_count:number; active_jobs:number; completed_jobs:number; next_delivery:string|null; matching_invoice_count:number; matching_invoice_value:string; total_po_value:string; total_invoiced:string; total_not_invoiced:string }
export interface DashboardJob extends AccountJob { customer_id:string; updated_at:string; dispatched_at:string|null; completed_at:string|null; production_state:string; current_stages:string[]; material_consumption:{unit:string;quantity:string}[]; days_since_started:number|null; stages_done:number; stages_total:number; progress_percent:number; production_blockers?:string[] }
export interface ManagementSection { count:number; value:string; jobs:DashboardJob[] }
export interface ManagementDashboard {
  total_orders:number; total_po_value:string; completed:number; cancelled:number; active:number; hold:number; delayed:number;
  delayed_jobs?:ManagementSection; orders_on_hand:ManagementSection; due_this_month:ManagementSection; due_next_month:ManagementSection; due_after_next_month:ManagementSection;
  overdue:ManagementSection; unscheduled:ManagementSection; not_taken_up:ManagementSection; planned:ManagementSection; in_production:ManagementSection; production_finished:ManagementSection;
  completed_last_month_dispatched:ManagementSection; completed_this_month:ManagementSection; completion_date_unknown:number;
  all_jobs:DashboardJob[]; recent_jobs:DashboardJob[]; status_distribution:{status:string;count:number;value:string}[];
  due_by_month:{month:string;count:number;value:string}[]; production_status:{status:string;count:number;value:string}[]; order_value_by_due_month:{month:string;count:number;value:string}[];
  clients:{id:string;name:string}[]; departments:string[]; as_of:string; generated_at:string;
}
export interface ProductionDashboard { not_taken_up:AccountJob[]; in_progress:{job_id:string;job_number:string;current_stage:string|null;material_consumed:string|null;material_consumption:{unit:string;quantity:string}[];days_since_started:number|null}[]; completed:AccountJob[]; last_month_completed_dispatched:AccountJob[]; this_month_completed:AccountJob[]; stage_distribution:{stage:string;count:number}[] }
export interface Notification { id:string; kind:string; title:string; message:string; href:string; created_at:string; job_number:string|null; customer_name:string|null; delivery_date:string|null; read:boolean }
export interface Supplier extends RecordRow { name:string; contact_person:string|null; phone:string|null; email:string|null; address:string|null; is_active:boolean }
export interface Material extends RecordRow { name:string; specification:string; make:string; unit_of_measure:string; default_rate:string }
export interface PurchaseOrderItem extends RecordRow { material_name?:string|null; unit_of_measure?:string|null; purchase_order_id:string; material_id:string|null; item_description:string|null; quantity:string; item_rate:string; received_qty:string; pending_qty:string; total_amount:string }
export interface PurchaseOrder extends RecordRow { po_number:string; po_date:string; supplier_id:string; supplier_name:string|null; job_id:string|null; job_number:string|null; delivery_date:string|null; delivery_terms:string|null; payment_terms:string|null; insurance_scope:string|null; test_certificate_required:boolean; status:string; notes:string|null; total_amount:string; received_quantity:string; pending_quantity:string; items:PurchaseOrderItem[] }
export interface StockTransaction extends RecordRow { material_name?:string; job_number?:string; unit_of_measure?:string; txn_type:string; material_id:string; job_id:string|null; txn_date:string; accepted_qty:string|null; issued_qty:string|null; adjustment_qty:string|null; grn_number:string|null }
export interface StockBalance { material_name?:string; unit_of_measure?:string; material_id:string; job_id:string|null; balance:string }
export interface ProductionRollup { job_number?:string; customer_name?:string; job_id:string; status:string; current_stage:string|null; material_consumed:string|null; material_consumption?:{unit:string;quantity:string}[]; days_since_started:number|null }
export interface ProductionPlan { id:string; job_tag_id:string; drawing_available:boolean; drawing_received_date:string|null; all_materials_available:boolean; material_remarks:string|null; planned_start_date:string|null; actual_start_date:string|null; manufacturing_days:number|null; planned_completion_date:string|null; expected_completion_date:string|null; status:string }
export interface ProductionStage { id:string; job_tag_id:string; stage_template_id:string; planned_days:string; status:string; completed_at:string|null; name:string|null; sequence:number|null }
export interface StageTemplate extends RecordRow { name:string; sequence:number; is_active:boolean }
export interface ProductionUpdate extends RecordRow { job_tag_id:string; update_date:string; stage_template_id:string|null; manufacturing_team:string|null; current_status:string; progress_note:string|null; delay_reason:string|null; inspection_call_date:string|null; inspection_status:string|null }
export interface Inspection extends RecordRow { job_tag_id:string; inspection_type:string; call_raised_date:string; call_done_date:string|null; result:string; remarks:string|null; inspected_by:string|null }
export interface Clearance extends RecordRow { job_tag_id:string; cleared:boolean; cleared_by:string|null; cleared_at:string|null }
