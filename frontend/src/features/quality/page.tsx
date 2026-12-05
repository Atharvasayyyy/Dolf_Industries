import { StatusBadge } from '../../components/status-badge';
import { FilterBar } from '../../components/data-table';
import { Pagination } from '../../components/pagination';
import type { Page } from '../../lib/types';
import { usePermissions } from "../../hooks/usePermissions";
import { AttachmentPanel } from "../../components/attachment-panel";
import { EmptyState } from "../../components/empty-state";
import { TableScroll } from "../../components/table-scroll";
import { useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardCheck, Plus, RefreshCw, ShieldCheck } from "lucide-react";
import { api, send } from "../../lib/api";
import type {
  Clearance,
  Inspection,
  Job,
  Tag,
} from "../../lib/types";
import { date, businessDate } from "../../lib/format";
import { PageHeader } from "../../components/page-header";
import { Button } from "../../components/ui/button";
import { WorkspaceSummary } from "../../components/workspace-summary";

type QualityRow = {
  job: Pick<Job,"id"|"job_number"|"customer_name">;
  tag: Pick<Tag,"id"|"tag_number">;
  inspections: Inspection[];
  clearance: Clearance | null;
};
const blank = {
  inspection_type: "in_process",
  call_raised_date: businessDate(),
  call_done_date: "",
  result: "pending",
  remarks: "",
  inspected_by: "",
};

export default function QualityPage() {
  const { can } = usePermissions();
  const [selectedRecord, setSelected] = useState<QualityRow | null>(null);
  const [documentInspection, setDocumentInspection] = useState("");
  const [form, setForm] = useState(() => ({ ...blank, call_raised_date: businessDate() }));
  const [message, setMessage] = useState("");
  const [page,setPage]=useState(1);
  const [size,setSize]=useState(20);
  const [search,setSearch]=useState('');
  const qc = useQueryClient();
  const rowsPage = useQuery({placeholderData:keepPreviousData,
    queryKey: ["quality-dashboard",page,size,search],
    queryFn: () => api<Page<QualityRow>>(`/quality/jobs?page=${page}&page_size=${size}&q=${encodeURIComponent(search)}`),
  });
  const rows={...rowsPage,data:rowsPage.data?.items};
  const data = rows.data ?? [];
  const selected = data.find(row => row.tag.id === selectedRecord?.tag.id) ?? selectedRecord;
  const [busy, setBusy] = useState<"inspection" | "clearance" | null>(null);
  const pending=Number(rowsPage.data?.summary?.pending ?? 0);
  const raised=Number(rowsPage.data?.summary?.raised ?? 0);
  const completed=Number(rowsPage.data?.summary?.completed ?? 0);
  const awaiting=Number(rowsPage.data?.summary?.awaiting ?? 0);
  const cleared=Number(rowsPage.data?.summary?.cleared ?? 0);
  async function saveInspection() {
    if (!selected || busy) return;
    setMessage("");
    if (!form.call_raised_date || !form.inspection_type)
      return setMessage("Inspection type and call-raised date are required.");
    if (form.result === "passed" && !form.call_done_date)
      return setMessage(
        "Call-completed date is required for a completed result.",
      );
    setBusy("inspection");
    try {
      const created = await send<Inspection>(`/quality/tags/${selected.tag.id}/inspections`, "POST", {
        ...form,
        call_done_date: form.call_done_date || null,
      });
      setSelected(current => current?.tag.id === selected.tag.id ? {...current, inspections:[...current.inspections, created]} : current);
      setMessage("Inspection saved.");
      setForm({ ...blank, call_raised_date: businessDate() });
      await qc.invalidateQueries({ queryKey: ["quality-dashboard"] });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Unable to save inspection");
    } finally { setBusy(null); }
  }
  async function approve() {
    if (!selected || busy) return;
    setMessage("");
    setBusy("clearance");
    try {
      const clearance = await send<Clearance>(`/quality/tags/${selected.tag.id}/clearance`, "POST");
      setSelected(current => current?.tag.id === selected.tag.id ? {...current, clearance} : current);
      setMessage("Final clearance approved.");
      await qc.invalidateQueries({ queryKey: ["quality-dashboard"] });
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : "Unable to approve clearance",
      );
    } finally { setBusy(null); }
  }
  const inspections = selected?.inspections ?? [];
  const finalPassed = inspections.some(
    (x) => x.inspection_type === "final" && x.result === "passed",
  );
  return (
    <>
      <PageHeader
        title="Quality"
        subtitle="Inspection calls, results and final clearance linked to Job Tags"
      >
        <Button
          variant="outline"
          disabled={rows.isFetching}
          onClick={() =>
            void qc.invalidateQueries({ queryKey: ["quality-dashboard"] })
          }
        >
          <RefreshCw size={15} />
          Refresh
        </Button>
      </PageHeader>
      <WorkspaceSummary
        label="Quality summary"
        loading={rows.isPending}
        unavailable={!!rows.error}
        items={[
          {
            label: "Pending inspections",
            value: pending,
            note: "Waiting for inspection",
            featured: true,
          },
          {
            label: "Calls raised",
            value: raised,
            note: "Tags with inspection records",
          },
          {
            label: "Completed",
            value: completed,
            note: "All recorded results complete",
          },
          {
            label: "Awaiting clearance",
            value: awaiting,
            note: "Final inspection passed",
          },
          {
            label: "Cleared tags",
            value: cleared,
            note: "Approved for release",
            icon: ShieldCheck,
          },
        ]}
      />
      {message && (
        <p role="alert" className="workflow-feedback">
          {message}
        </p>
      )}
      <div className="module-split operational-workspace">
        <div className="panel section-card">
          <div className="flex justify-between">
            <h2>Job-wise quality status</h2>
            <span className="muted text-sm">
              {rows.isPending ? "Loading…" : `${rowsPage.data?.total ?? 0} tags`}
            </span>
          </div>
          <FilterBar search={search} onSearch={value=>{setSearch(value);setPage(1);}} searchLabel="Search quality jobs" placeholder="Search Job Number, tag or client"/>
          <div className="space-y-2 mt-4">
            {rows.isPending && (
              <div
                role="status"
                aria-label="Loading quality records"
                className="space-y-3"
              >
                <div className="skeleton h-20 rounded-xl" />
                <div className="skeleton h-20 rounded-xl" />
              </div>
            )}
            {rows.error && (
              <div className="empty-state" role="alert">
                <h3>Unable to load quality records</h3>
                <p>{rows.error.message}</p>
                <Button variant="outline" onClick={() => void rows.refetch()}>
                  Retry quality records
                </Button>
              </div>
            )}
            {data.map((x) => (
              <button
                type="button"
                aria-pressed={selected?.tag.id === x.tag.id}
                key={x.tag.id}
                className={`w-full text-left p-4 rounded border ${selected?.tag.id === x.tag.id ? "border-[var(--accent)] bg-[var(--accent-soft)]" : "border-[var(--line)]"}`}
                onClick={() => {
                  setSelected(x);
                  setForm({ ...blank, call_raised_date: businessDate() });
                  setDocumentInspection("");
                }}
              >
                <div className="flex justify-between">
                  <strong>
                    {x.job.job_number} · Tag {x.tag.tag_number}
                  </strong>
                  <StatusBadge status={x.clearance?.cleared ? "cleared" : x.inspections.some(inspection => inspection.result === "pending") ? "pending" : x.inspections.length ? "completed" : "not_called"}/>

                </div>
                <p className="muted text-sm mt-1">
                  {x.job.customer_name} · {x.inspections.length} inspection
                  record(s)
                </p>
              </button>
            ))}
            {!rows.isPending && !rows.error && !data.length && (
              <EmptyState
                title="No job tags available for inspection."
                description="Equipment tags from customer jobs appear here for inspection."
              />
            )}
          </div>
          <Pagination total={rowsPage.data?.total ?? 0} page={page} size={size} busy={rowsPage.isFetching} onPage={setPage} onSize={value=>{setSize(value);setPage(1);}} label="Quality records"/>
        </div>
        <div className="panel section-card">
          {!selected ? (
            <div className="empty-state">
              <ClipboardCheck size={28} />
              <h2>Select a Job Tag</h2>
              <p>
                Choose a tag to record inspection calls and final clearance.
              </p>
            </div>
          ) : (
            <>
              <h2>
                {selected.job.job_number} · Tag {selected.tag.tag_number}
              </h2>
              <p className="muted text-sm mt-1">{selected.job.customer_name}</p>
              <section className="mt-5">
                <h3>Inspection records</h3>
                <TableScroll
                  label="Inspection records"
                  emptyMessage="No inspections recorded yet"
                >
                  <table className="mt-3">
                    <thead>
                      <tr>
                        <th>Type</th>
                        <th>Raised</th>
                        <th>Completed</th>
                        <th>Result</th>
                        <th>Inspector</th>
                      </tr>
                    </thead>
                    <tbody>
                      {inspections.map((i) => (
                        <tr key={i.id}>
                          <td>{i.inspection_type.replaceAll("_", " ")}</td>
                          <td>{date(i.call_raised_date)}</td>
                          <td>{date(i.call_done_date)}</td>
                          <td>{i.result}</td>
                          <td>{i.inspected_by || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableScroll>
                {can("attachments") && inspections.length > 0 && (
                  <>
                    <label className="field mt-4">
                      <span>Inspection document record</span>
                      <select
                        value={documentInspection}
                        onChange={(event) =>
                          setDocumentInspection(event.target.value)
                        }
                      >
                        <option value="">Select an inspection</option>
                        {inspections.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.inspection_type} / {item.call_raised_date}
                          </option>
                        ))}
                      </select>
                    </label>
                    {documentInspection && (
                      <AttachmentPanel
                        key={documentInspection}
                        entityType="quality_inspections"
                        entityId={documentInspection}
                        jobId={selected.job.id}
                        recordLabel={`${selected.job.job_number} / inspection ${inspections.find((item) => item.id === documentInspection)?.inspection_type}`}
                      />
                    )}
                  </>
                )}
              </section>
              {can("quality","create") && <section className="panel section-card mt-5">
                <h3 className="flex items-center gap-2">
                  <Plus size={16} />
                  Add inspection
                </h3>
                <div className="form-grid mt-3">
                  <label className="field">
                    <span>Inspection type *</span>
                    <select
                      value={form.inspection_type}
                      onChange={(e) =>
                        setForm({ ...form, inspection_type: e.target.value })
                      }
                    >
                      <option value="nozzle_orientation">
                        Nozzle orientation
                      </option>
                      <option value="in_process">In-process test</option>
                      <option value="final">Final inspection</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Call raised date *</span>
                    <input
                      type="date"
                      value={form.call_raised_date}
                      onChange={(e) =>
                        setForm({ ...form, call_raised_date: e.target.value })
                      }
                    />
                  </label>
                  <label className="field">
                    <span>Call completed date</span>
                    <input
                      type="date"
                      value={form.call_done_date}
                      onChange={(e) =>
                        setForm({ ...form, call_done_date: e.target.value })
                      }
                    />
                  </label>
                  <label className="field">
                    <span>Result</span>
                    <select
                      value={form.result}
                      onChange={(e) =>
                        setForm({ ...form, result: e.target.value })
                      }
                    >
                      <option value="pending">Pending</option>
                      <option value="passed">Passed</option>
                      <option value="failed">Failed</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Inspector</span>
                    <input
                      value={form.inspected_by}
                      onChange={(e) =>
                        setForm({ ...form, inspected_by: e.target.value })
                      }
                    />
                  </label>
                  <label className="field col-span-full">
                    <span>Remarks</span>
                    <textarea
                      rows={2}
                      value={form.remarks}
                      onChange={(e) =>
                        setForm({ ...form, remarks: e.target.value })
                      }
                    />
                  </label>
                </div>
                <Button className="mt-3" disabled={!!busy} onClick={() => void saveInspection()}>
                  {busy === "inspection" ? "Saving..." : "Save inspection"}
                </Button>
              </section>}
              <section className="panel section-card mt-5">
                <h3 className="flex items-center gap-2">
                  <ShieldCheck size={16} />
                  Final clearance
                </h3>
                <p className="muted text-sm mt-1">
                  Only users with quality approval permission can complete this
                  action.
                </p>
                {selected.clearance?.cleared ? (
                  <p className="text-[var(--success)] mt-3">
                    Cleared on {date(selected.clearance.cleared_at, true)}
                  </p>
                ) : (
                  <Button
                    className="mt-3"
                    disabled={!!busy || !finalPassed || !can("quality","approve")} title={!can("quality","approve") ? "Quality approval permission required" : undefined}
                    onClick={() => void approve()}
                  >
                    {busy === "clearance" ? "Approving..." : "Approve final clearance"}
                  </Button>
                )}
              </section>
            </>
          )}
        </div>
      </div>

    </>
  );
}
