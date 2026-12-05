import { StatusBadge } from '../../components/status-badge';
import { FilterBar } from '../../components/data-table';
import { Pagination } from '../../components/pagination';
import { usePermissions } from "../../hooks/usePermissions";
import { AttachmentPanel } from "../../components/attachment-panel";
import { EmptyState } from "../../components/empty-state";
import { TableScroll } from "../../components/table-scroll";
import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Factory, RefreshCw, Save, Send } from "lucide-react";
import { api, allRows, send } from "../../lib/api";
import type {
  Inspection,
  ProductionPlan,
  ProductionRollup,
  ProductionStage,
  ProductionUpdate,
  Page,
  StageTemplate,
  StockTransaction,
  Tag,
} from "../../lib/types";
import { date, businessDate, quantity } from "../../lib/format";
import { PageHeader } from "../../components/page-header";
import { Button } from "../../components/ui/button";
import { WorkspaceSummary } from "../../components/workspace-summary";

type Board = "all" | "not_taken_up" | "planned" | "in_production" | "completed";
type ProductionTag=Pick<Tag,'id'|'tag_number'|'item_description'|'quantity'>;
const blankPlan = {
  drawing_available: false,
  drawing_received_date: "",
  all_materials_available: false,
  material_remarks: "",
  planned_start_date: "",
  actual_start_date: "",
  manufacturing_days: "",
  planned_completion_date: "",
  expected_completion_date: "",
  status: "not_taken_up",
};

export default function ProductionPage() {
  const { can } = usePermissions();
  const [board, setBoard] = useState<Board>("all");
  const [selectedJob, setSelectedJob] = useState<string | null>(null);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [plan, setPlan] = useState(blankPlan);
  const [update, setUpdate] = useState({
    update_date: businessDate(),
    stage_template_id: "",
    manufacturing_team: "",
    current_status: "in_production",
    progress_note: "",
    delay_reason: "",
    inspection_call_date: "",
    inspection_status: "",
  });
  const [message, setMessage] = useState("");
  const [savingPlan, setSavingPlan] = useState(false);
  const [savingUpdate, setSavingUpdate] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);
  const [page,setPage]=useState(1);
  const [size,setSize]=useState(20);
  const [search,setSearch]=useState('');
  const qc = useQueryClient();
  const rollupsPage = useQuery({placeholderData:keepPreviousData,
    queryKey: ["production-rollups",page,size,search,board],
    queryFn: () => api<Page<ProductionRollup>>(`/production/jobs?page=${page}&page_size=${size}&q=${encodeURIComponent(search)}&board=${board}`),
  });
  const rollups={...rollupsPage,data:rollupsPage.data?.items};
  const templates = useQuery({
    queryKey: ["production-templates"],
    queryFn: () => allRows<StageTemplate>("/production/stages"),
  });
  const [tagPage,setTagPage]=useState(1);
  const detail = useQuery({
    queryKey: ["production-job", selectedJob,tagPage],
    queryFn: () => api<Page<ProductionTag>>(`/production/jobs/${selectedJob}/tags?page=${tagPage}`),
    enabled: !!selectedJob,
  });
  const selected = detail.data?.items.find((x) => x.id === selectedTag);
  const planQ = useQuery({
    queryKey: ["production-plan", selectedTag],
    refetchOnWindowFocus: false,
    queryFn: () =>
      api<ProductionPlan | null>(`/production/tags/${selectedTag}/plan`),
    enabled: !!selectedTag,
  });
  const stagesQ = useQuery({
    queryKey: ["production-stages", selectedTag],
    queryFn: () =>
      allRows<ProductionStage>(`/production/tags/${selectedTag}/stages`),
    enabled: !!selectedTag,
  });
  const updatesQ = useQuery({
    queryKey: ["production-updates", selectedTag, historyPage],
    queryFn: () =>
      api<Page<ProductionUpdate>>(`/production/tags/${selectedTag}/updates?page=${historyPage}&page_size=10`),
    enabled: !!selectedTag,
  });
  const inspectionsQ = useQuery({
    queryKey: ["production-inspections", selectedTag, can("quality")],
    queryFn: () =>
      allRows<Inspection>(`/quality/tags/${selectedTag}/inspections`),
    enabled: !!selectedTag && can("quality"),
  });
  const materialsQ = useQuery({
    queryKey: ["production-materials", selectedJob],
    queryFn: () => allRows<StockTransaction>(`/jobs/${selectedJob}/materials`),
    enabled: !!selectedJob && can("stores"),
  });
  const jobMap = useMemo(() => new Map((rollups.data ?? []).map(row=>[row.job_id,{job_number:row.job_number,customer_name:row.customer_name}])),[rollups.data]);
  const rows = (rollups.data ?? []).filter(
    (x) => board === "all" || x.status === board,
  );
  useEffect(() => {
    const data=planQ.data;
    if (data)
      setPlan({
        drawing_available:data.drawing_available,
        drawing_received_date:data.drawing_received_date ?? '',
        all_materials_available:data.all_materials_available,
        material_remarks:data.material_remarks ?? '',
        planned_start_date:data.planned_start_date ?? '',
        actual_start_date:data.actual_start_date ?? '',
        manufacturing_days:data.manufacturing_days==null?'':String(data.manufacturing_days),
        planned_completion_date:data.planned_completion_date ?? '',
        expected_completion_date:data.expected_completion_date ?? '',
        status:data.status,
      });
  }, [planQ.data]);
  function selectTag(tag: ProductionTag) {
    setHistoryPage(1);
    setSelectedTag(tag.id);
    setPlan(blankPlan);
  }
  async function savePlan() {
    if (!selectedTag || savingPlan) return;
    setSavingPlan(true);
    setMessage("");
    try {
      const days = Number(plan.manufacturing_days || 0);
      const completion =
        plan.planned_start_date && days
          ? new Date(
              new Date(plan.planned_start_date).getTime() + days * 86400000,
            )
              .toISOString()
              .slice(0, 10)
          : null;
      await send(`/production/tags/${selectedTag}/plan`, "PUT", {
        drawing_available: plan.drawing_available,
        all_materials_available: plan.all_materials_available,
        material_remarks: plan.material_remarks,
        status: plan.status,
        planned_start_date: plan.planned_start_date || null,
        actual_start_date: plan.actual_start_date || null,
        drawing_received_date: plan.drawing_received_date || null,
        planned_completion_date: plan.planned_completion_date || completion,
        expected_completion_date: plan.expected_completion_date || completion,
        manufacturing_days: plan.manufacturing_days !== "" && plan.manufacturing_days != null ? days : null,
      });
      setMessage("Production plan saved.");
      await qc.invalidateQueries({
        queryKey: ["production-plan", selectedTag],
      });
      await qc.invalidateQueries({ queryKey: ["production-stages", selectedTag] });
      await qc.invalidateQueries({ queryKey: ["management-dashboard"] });
      await qc.invalidateQueries({ queryKey: ["production-rollups"] });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Unable to save plan");
    } finally { setSavingPlan(false); }
  }
  async function submitUpdate() {
    if (!selectedTag || savingUpdate) return;
    setSavingUpdate(true);
    setMessage("");
    try {
      await send(`/production/tags/${selectedTag}/updates`, "POST", {
        ...update,
        stage_template_id: update.stage_template_id || null,
        inspection_call_date: update.inspection_call_date || null,
        delay_reason: update.delay_reason || null,
      });
      setMessage("Daily update saved.");
      setUpdate({ ...update, progress_note: "", delay_reason: "" });
      await qc.invalidateQueries({ queryKey: ["production-rollups"] });
      await qc.invalidateQueries({
        queryKey: ["production-updates", selectedTag],
      });
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : "Unable to save daily update",
      );
    } finally { setSavingUpdate(false); }
  }
  async function updateStage(stage: ProductionStage, status: string) {
    try {
      await send(
        `/production/tags/${stage.job_tag_id}/stages/${stage.stage_template_id}`,
        "PUT",
        { status, planned_days: Number(stage.planned_days) },
      );
      await qc.invalidateQueries({
        queryKey: ["production-stages", selectedTag],
      });
      await qc.invalidateQueries({ queryKey: ["production-rollups"] });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Unable to update stage");
    }
  }
  return (
    <>
      <PageHeader
        title="Production"
        subtitle="Plan and track manufacturing at Job Tag level"
      >
        <Button
          variant="outline"
          disabled={rollups.isFetching}
          onClick={() =>
            void qc.invalidateQueries({ queryKey: ["production-rollups"] })
          }
        >
          <RefreshCw size={15} />
          Refresh
        </Button>
      </PageHeader>
      <WorkspaceSummary
        label="Production summary"
        loading={rollups.isPending}
        unavailable={!!rollups.error}
        items={(
          ["not_taken_up", "planned", "in_production", "completed"] as Board[]
        ).map((status) => ({
          label:
            status === "not_taken_up"
              ? "Not taken up"
              : status === "in_production"
                ? "In production"
                : status === "planned"
                  ? "Planned"
                  : "Completed",
          value: Number(rollupsPage.data?.summary?.[status] ?? 0),
          note: "View matching production jobs",
          featured: board === "all" && status === "not_taken_up",
          selected: board === status,
          onSelect: () => {setBoard(status);setPage(1);},
        }))}
      />
      {message && <p role="alert" className="workflow-feedback">{message}</p>}
      <div className="module-split operational-workspace">
        <div className="panel section-card">
          <div className="card-title-row"><h2>Planning board</h2><span className="muted text-sm">{rollupsPage.isPending ? "Loading jobs..." : `${rollupsPage.data?.total ?? 0} jobs`}</span></div>
          <FilterBar search={search} onSearch={value=>{setSearch(value);setPage(1);}} searchLabel="Search production jobs" placeholder="Search Job Number or client">
            <select
              aria-label="Production board status"
              value={board}
              onChange={(e) => {setBoard(e.target.value as Board);setPage(1);}}
            >
              <option value="all">All jobs</option>
              <option value="not_taken_up">Not taken up</option>
              <option value="planned">Planned</option>
              <option value="in_production">In production</option>
              <option value="completed">Completed</option>
            </select>
          </FilterBar>
          <div className="space-y-3 mt-4">
            {rollups.isPending && (
              <div
                role="status"
                aria-label="Loading production records"
                className="space-y-3"
              >
                <div className="skeleton h-20 rounded-xl" />
                <div className="skeleton h-20 rounded-xl" />
              </div>
            )}
            {rollups.error && (
              <div className="empty-state" role="alert">
                <h3>Unable to load production records</h3>
                <p>{rollups.error.message}</p>
                <Button
                  variant="outline"
                  onClick={() => void rollups.refetch()}
                >
                  Retry production records
                </Button>
              </div>
            )}
            {rows.map((r) => (
              <button
                type="button"
                aria-pressed={selectedJob === r.job_id}
                key={r.job_id}
                className={`w-full text-left p-4 rounded-lg border ${selectedJob === r.job_id ? "border-[var(--accent)] bg-[var(--accent-soft)]" : "border-[var(--line)]"}`}
                onClick={() => {
                  setSelectedJob(r.job_id);setTagPage(1);
                  setSelectedTag(null);
                }}
              >
                <div className="flex justify-between">
                  <strong>
                    {r.job_number ?? jobMap.get(r.job_id)?.job_number ?? r.job_id.slice(0, 8)}
                  </strong>
                  <StatusBadge status={r.status}/>
                </div>
                <p className="muted text-sm mt-1">
                  {r.customer_name ?? jobMap.get(r.job_id)?.customer_name ?? "Unknown client"} ·{" "}
                  {r.current_stage ?? "No stage assigned"}
                </p>
                <p className="muted text-xs mt-2">
                  {can("stores") && <>Material issued: {r.material_consumption?.length ? r.material_consumption.map(item => quantity(item.quantity, item.unit)).join(" / ") : "No issues recorded"} &middot; </>}Days since start:{" "}
                  {r.days_since_started ?? "—"}
                </p>
              </button>
            ))}
            {!rollups.isPending && !rollups.error && !rows.length && (
              <EmptyState
                title="No production jobs in this category."
                description="Choose another production status or plan equipment tags from a job."
              />
            )}
          </div>
          <Pagination total={rollupsPage.data?.total ?? 0} page={page} size={size} busy={rollupsPage.isFetching} onPage={setPage} onSize={value=>{setSize(value);setPage(1);}} label="Production jobs"/>
        </div>
        <div className="panel section-card">
          {!selectedJob && (
            <div className="empty-state">
              <Factory size={28} />
              <h2>Select a job</h2>
              <p>
                Choose a job to plan tags, update stages and record daily
                progress.
              </p>
            </div>
          )}
          {selectedJob && (
            <>
              <h2>
                {jobMap.get(selectedJob)?.job_number ?? "Job"} production
                details
              </h2>
              {detail.isPending && (
                <div
                  role="status"
                  aria-label="Loading job tags"
                  className="skeleton h-24 rounded-xl mt-4"
                />
              )}
              {detail.error && (
                <div role="alert" className="empty-state mt-4">
                  <h3>Unable to load job tags</h3>
                  <p>{detail.error.message}</p>
                  <Button
                    variant="outline"
                    onClick={() => void detail.refetch()}
                  >
                    Retry job tags
                  </Button>
                </div>
              )}
              {!detail.isPending &&
                !detail.error &&
                !detail.data?.items.length && (
                  <EmptyState
                    title="No equipment tags"
                    description="Add equipment tags to this job in the order workspace to begin production planning."
                  />
                )}
              <div className="flex gap-2 overflow-x-auto mt-4">
                {(detail.data?.items ?? []).map((tag) => (
                  <button
                    className={`px-3 py-2 rounded border ${selectedTag === tag.id ? "border-[var(--accent)] bg-[var(--accent-soft)]" : ""}`}
                    key={tag.id}
                    onClick={() => selectTag(tag)}
                  >
                    Tag {tag.tag_number}
                  </button>
                ))}
              </div>
              {selectedJob&&<Pagination total={detail.data?.total ?? 0} page={tagPage} size={20} onPage={setTagPage} label="Job tags"/>}
              {!selectedTag && !!detail.data?.items.length && (
                <div className="empty-state mt-4">
                  <Factory size={28} />
                  <h3>Choose an equipment tag</h3>
                  <p>
                    Select a tag above to view its plan, stages and daily
                    updates.
                  </p>
                </div>
              )}
              {selected && (
                <TagWorkspace
                  tag={selected}
                  plan={plan}
                  setPlan={setPlan}
                  planQ={planQ}
                  stages={stagesQ.data ?? []}
                  templates={templates.data ?? []}
                  update={update}
                  setUpdate={setUpdate}
                  updatesQ={{...updatesQ, data: updatesQ.data?.items}}
                  historyControls={<div className="flex items-center justify-between gap-3 mt-3">
                    <Button variant="outline" disabled={historyPage === 1 || updatesQ.isFetching} onClick={() => setHistoryPage(p => p-1)}>Previous</Button>
                    <span className="text-sm">Page {historyPage} · {updatesQ.data?.total ?? 0} updates</span>
                    <Button variant="outline" disabled={!updatesQ.data || historyPage*10 >= updatesQ.data.total || updatesQ.isFetching} onClick={() => setHistoryPage(p => p+1)}>Next</Button>
                  </div>}
                  inspections={inspectionsQ.data ?? []}
                  materials={materialsQ.data ?? []}
                  savingPlan={savingPlan}
                  savingUpdate={savingUpdate}
                  onSavePlan={() => void savePlan()}
                  onUpdate={() => void submitUpdate()}
                  onStage={updateStage}
                />
              )}
              {selected && (
                <AttachmentPanel
                  key={selected.id}
                  entityType="job_tags"
                  entityId={selected.id}
                  jobId={selectedJob}
                  recordLabel={`${jobMap.get(selectedJob)?.job_number ?? "Job"} / Tag ${selected.tag_number} drawings`}
                />
              )}
            </>
          )}
        </div>
      </div>


    </>
  );
}

function TagWorkspace({
  tag,
  plan,
  setPlan,
  planQ,
  stages,
  templates,
  update,
  setUpdate,
  updatesQ,
  historyControls,
  inspections,
  materials,
  onSavePlan,
  savingPlan,
  savingUpdate,
  onUpdate,
  onStage,
}: {
  tag: ProductionTag;
  plan: typeof blankPlan;
  setPlan: (x: typeof blankPlan) => void;
  planQ: { isPending: boolean };
  stages: ProductionStage[];
  templates: StageTemplate[];
  update: {
    update_date: string;
    stage_template_id: string;
    manufacturing_team: string;
    current_status: string;
    progress_note: string;
    delay_reason: string;
    inspection_call_date: string;
    inspection_status: string;
  };
  setUpdate: (x: typeof update) => void;
  updatesQ: { data?: ProductionUpdate[]; isLoading?: boolean; isError?: boolean };
  historyControls: React.ReactNode;
  inspections: Inspection[];
  materials: StockTransaction[];
  savingPlan: boolean;
  savingUpdate: boolean;
  onSavePlan: () => void;
  onUpdate: () => void;
  onStage: (stage: ProductionStage, status: string) => void;
}) {
  const { can } = usePermissions();
  return (
    <div className="mt-5 space-y-6">
      <fieldset disabled={!can("production","edit") || savingPlan}>
        <h3>Planning · Tag {tag.tag_number}</h3>
        <div className="form-grid mt-3">
          <label className="flex gap-2 items-center">
            <input
              type="checkbox"
              checked={plan.drawing_available}
              onChange={(e) =>
                setPlan({ ...plan, drawing_available: e.target.checked })
              }
            />
            Drawing received
          </label>
          <label className="field">
            <span>Drawing received date</span>
            <input
              type="date"
              value={plan.drawing_received_date}
              onChange={(e) =>
                setPlan({ ...plan, drawing_received_date: e.target.value })
              }
            />
          </label>
          <label className="flex gap-2 items-center">
            <input
              type="checkbox"
              checked={plan.all_materials_available}
              onChange={(e) =>
                setPlan({ ...plan, all_materials_available: e.target.checked })
              }
            />
            All raw materials available
          </label>
          <label className="field">
            <span>Planned start</span>
            <input
              type="date"
              value={plan.planned_start_date}
              onChange={(e) =>
                setPlan({ ...plan, planned_start_date: e.target.value })
              }
            />
          </label>
          <label className="field">
            <span>Manufacturing days</span>
            <input
              type="number"
              min="0"
              step="1"
              value={plan.manufacturing_days}
              onChange={(e) =>
                setPlan({ ...plan, manufacturing_days: e.target.value })
              }
            />
          </label>
          <label className="field">
            <span>Planned completion</span>
            <input
              type="date"
              value={plan.planned_completion_date}
              onChange={(e) =>
                setPlan({ ...plan, planned_completion_date: e.target.value })
              }
            />
          </label>
          <label className="field col-span-full">
            <span>Material remarks</span>
            <textarea
              rows={2}
              value={plan.material_remarks}
              onChange={(e) =>
                setPlan({ ...plan, material_remarks: e.target.value })
              }
            />
          </label>
        </div>
        <Button
          className="mt-3"
          onClick={onSavePlan}
          disabled={planQ.isPending || savingPlan}
        >
          <Save size={15} />
          {savingPlan ? "Saving plan..." : "Save plan"}
        </Button>
      </fieldset>
      <section>
        <h3>Stages</h3>
        <p className="muted text-sm mt-2">Stage progress is tracked separately from the production plan and commercial job status.</p>
        <div className="space-y-2 mt-3">
          {stages.map((stage) => (
            <div
              className="flex items-center justify-between border rounded p-3"
              key={stage.id}
            >
              <div>
                <strong>
                  {stage.name ??
                    templates.find((t) => t.id === stage.stage_template_id)
                      ?.name ??
                    "Stage"}
                </strong>
                <p className="muted text-xs">
                  {stage.status} · {stage.planned_days} days{" "}
                  {stage.completed_at
                    ? `· completed ${date(stage.completed_at, true)}`
                    : ""}
                </p>
              </div>
              <select
                disabled={!can("production","edit")}
                value={stage.status}
                onChange={(e) => onStage(stage, e.target.value)}
              >
                <option value="pending">Pending</option>
                <option value="in_progress">In progress</option>
                <option value="done">Done</option>
              </select>
            </div>
          ))}
        </div>
      </section>
      {can("production","create") && <section>
        <h3>Daily production update</h3>
        <p className="muted text-sm mt-2">Daily updates record shop-floor activity. Update the plan status separately when work moves to its next phase.</p>
        <div className="form-grid mt-3">
          <label className="field">
            <span>Update date</span>
            <input
              type="date"
              value={update.update_date}
              onChange={(e) =>
                setUpdate({ ...update, update_date: e.target.value })
              }
            />
          </label>
          <label className="field">
            <span>Manufacturing team</span>
            <input
              value={update.manufacturing_team}
              onChange={(e) =>
                setUpdate({ ...update, manufacturing_team: e.target.value })
              }
            />
          </label>
          <label className="field">
            <span>Current stage</span>
            <select
              value={update.stage_template_id}
              onChange={(e) =>
                setUpdate({ ...update, stage_template_id: e.target.value })
              }
            >
              <option value="">Select stage</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Status</span>
            <select
              value={update.current_status}
              onChange={(e) =>
                setUpdate({ ...update, current_status: e.target.value })
              }
            >
              <option value="started">Started</option>
              <option value="in_production">In production</option>
              <option value="delayed">Delayed</option>
              <option value="completed">Completed</option>
            </select>
          </label>
          <label className="field col-span-full">
            <span>Progress note</span>
            <textarea
              rows={2}
              value={update.progress_note}
              onChange={(e) =>
                setUpdate({ ...update, progress_note: e.target.value })
              }
            />
          </label>
          {update.current_status === "delayed" && (
            <label className="field col-span-full">
              <span>Delay reason *</span>
              <textarea
                rows={2}
                value={update.delay_reason}
                onChange={(e) =>
                  setUpdate({ ...update, delay_reason: e.target.value })
                }
              />
            </label>
          )}
        </div>
        <Button className="mt-3" disabled={savingUpdate} onClick={onUpdate}>
          <Send size={15} />
          {savingUpdate ? "Saving update..." : "Save daily update"}
        </Button>
      </section>}
      {can("stores") && <section>
        <h3>Material issued from stores</h3>
        <TableScroll>
          <table className="mt-3">
            <thead>
              <tr>
                <th>Date</th>
                <th>Material</th>
                <th>Issued</th>
              </tr>
            </thead>
            <tbody>
              {materials.map((x) => (
                <tr key={x.id}>
                  <td>{date(x.txn_date)}</td>
                  <td>{x.material_name || "Material name unavailable"}</td>
                  <td>{quantity(x.issued_qty || 0, x.unit_of_measure)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
        {!materials.length && (
          <p className="muted text-sm mt-2">
            No Stores issues recorded for this job.
          </p>
        )}
      </section>}
      {can("quality") && <section>
        <h3>Quality / inspection</h3>
        <TableScroll>
          <table className="mt-3">
            <thead>
              <tr>
                <th>Type</th>
                <th>Raised</th>
                <th>Result</th>
                <th>Remarks</th>
              </tr>
            </thead>
            <tbody>
              {inspections.map((x) => (
                <tr key={x.id}>
                  <td>{x.inspection_type}</td>
                  <td>{date(x.call_raised_date)}</td>
                  <td>{x.result}</td>
                  <td>{x.remarks || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
        {!inspections.length && (
          <p className="muted text-sm mt-2">No inspections recorded yet.</p>
        )}
      </section>}
      <section>
        <h3>Update history</h3>
        {updatesQ.isLoading && <p role="status">Loading update history…</p>}
        {updatesQ.isError && <p role="alert">Unable to load update history. Refresh to try again.</p>}
        {updatesQ.data?.map((x) => (
          <div className="border-l-2 border-red-500 pl-3 mt-3" key={x.id}>
            <strong>{x.current_status}</strong>
            <span className="muted text-xs ml-2">{date(x.update_date)}</span>
            <p className="text-sm">{x.progress_note || "No note"}</p>
          </div>
        ))}
        {!updatesQ.isLoading && !updatesQ.isError && !updatesQ.data?.length && <p className="muted text-sm">No updates recorded yet.</p>}
        {historyControls}
      </section>
    </div>
  );
}
