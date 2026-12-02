import { AttachmentPanel } from "../../components/attachment-panel";
import { Modal } from "../../components/confirm-dialog";
import { usePermissions } from "../../hooks/usePermissions";
import { Tabs } from "../../components/tabs";
import { EmptyState } from "../../components/empty-state";
import { TableScroll } from "../../components/table-scroll";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  RefreshCw,
  Search,
} from "lucide-react";
import { api, send } from "../../lib/api";
import type {
  Job,
  Material,
  PurchaseOrder,
  StockBalance,
  StockTransaction,
} from "../../lib/types";
import { date } from "../../lib/format";
import { PageHeader } from "../../components/page-header";
import { Button } from "../../components/ui/button";
import { WorkspaceSummary } from "../../components/workspace-summary";

type Tab = "overview" | "inward" | "outward" | "ledger" | "job";
const emptyIn = {
  material_id: "",
  purchase_order_id: "",
  job_id: "",
  txn_date: new Date().toISOString().slice(0, 10),
  received_qty: "",
  accepted_qty: "",
  rejected_qty: "0",
  rejection_reason: "",
  tc_available: false,
  expiry_date: "",
  incoming_inspection: "",
  grn_number: "",
};
const emptyOut = {
  material_id: "",
  job_id: "",
  txn_date: new Date().toISOString().slice(0, 10),
  issued_qty: "",
  received_by: "",
  issue_department: "production",
  balance_returned: false,
};

export default function StoresPage() {
  const { can } = usePermissions();
  const [documentTx, setDocumentTx] = useState<StockTransaction | null>(null);
  const [selectedTab, setTab] = useState<Tab>("overview");
  const tab = ["inward","outward"].includes(selectedTab) && !can("stores","create") ? "overview" : selectedTab;
  const [search, setSearch] = useState("");
  const [inward, setInward] = useState(emptyIn);
  const [outward, setOutward] = useState(emptyOut);
  const [adjustment, setAdjustment] = useState({
    material_id: "",
    txn_date: new Date().toISOString().slice(0, 10),
    adjustment_qty: "",
    reason: "",
  });
  const [jobId, setJobId] = useState("");
  const [message, setMessage] = useState("");
  const qc = useQueryClient();
  const materials = useQuery({
    queryKey: ["stores-materials"],
    queryFn: () => api<Material[]>("/materials"),
  });
  const jobs = useQuery({
    queryKey: ["stores-jobs"],
    queryFn: () => api<{ items: Job[] }>("/jobs?page_size=100"), enabled: can("jobs"),
  });
  const pos = useQuery({
    queryKey: ["stores-pos"],
    queryFn: () => api<PurchaseOrder[]>("/purchase-orders"), enabled: can("procurement"),
  });
  const stock = useQuery({
    queryKey: ["stores-stock"],
    queryFn: () => api<StockBalance[]>("/stores/stock"),
  });
  const tx = useQuery({
    queryKey: ["stores-transactions"],
    queryFn: () =>
      api<StockTransaction[]>("/stores/transactions?page_size=100"),
  });
  const materialMap = useMemo(
    () => new Map((materials.data ?? []).map((x) => [x.id, x])),
    [materials.data],
  );
  const jobMap = useMemo(
    () => new Map((can("jobs") ? jobs.data?.items ?? [] : []).map((x) => [x.id, x])),
    [jobs.data, can],
  );
  const filteredTx = useMemo(
    () =>
      (tx.data ?? []).filter(
        (x) =>
          !search ||
          `${materialMap.get(x.material_id)?.name ?? ""} ${jobMap.get(x.job_id ?? "")?.job_number ?? ""} ${x.grn_number ?? ""}`
            .toLowerCase()
            .includes(search.toLowerCase()),
      ),
    [tx.data, search, materialMap, jobMap],
  );
  const totalStock = (stock.data ?? []).reduce(
    (n, x) => n + Number(x.balance),
    0,
  );
  const lowStock = (stock.data ?? []).filter(
    (x) => Number(x.balance) <= 0,
  ).length;
  const inwardCount = (tx.data ?? []).filter(
    (x) => x.txn_type === "inward",
  ).length;
  const outwardCount = (tx.data ?? []).filter(
    (x) => x.txn_type === "outward",
  ).length;
  async function refresh() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["stores-stock"] }),
      qc.invalidateQueries({ queryKey: ["stores-transactions"] }),
      qc.invalidateQueries({ queryKey: ["stores-pos"] }),
    ]);
  }
  async function submitInward() {
    setMessage("");
    const received = Number(inward.received_qty),
      accepted = Number(inward.accepted_qty),
      rejected = Number(inward.rejected_qty);
    if (
      !inward.material_id ||
      !inward.grn_number ||
      received <= 0 ||
      accepted < 0 ||
      rejected < 0 ||
      accepted + rejected !== received
    )
      return setMessage(
        "Received quantity must equal accepted plus rejected, and material/GRN are required.",
      );
    try {
      await send("/stores/inward", "POST", {
        ...inward,
        purchase_order_id: inward.purchase_order_id || null,
        job_id: inward.job_id || null,
        expiry_date: inward.expiry_date || null,
        received_qty: received,
        accepted_qty: accepted,
        rejected_qty: rejected,
      });
      setInward(emptyIn);
      setMessage("Material inward recorded.");
      await refresh();
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : "Unable to record inward transaction",
      );
    }
  }
  async function submitOutward() {
    setMessage("");
    if (
      !outward.material_id ||
      !outward.job_id ||
      !outward.received_by ||
      Number(outward.issued_qty) <= 0
    )
      return setMessage("Job, material, quantity and receiver are required.");
    try {
      await send("/stores/outward", "POST", {
        ...outward,
        issued_qty: Number(outward.issued_qty),
      });
      setOutward(emptyOut);
      setMessage("Material issue recorded.");
      await refresh();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Unable to issue material");
    }
  }
  async function submitAdjustment() {
    setMessage("");
    if (
      !adjustment.material_id ||
      !adjustment.reason ||
      !Number(adjustment.adjustment_qty)
    )
      return setMessage("Material, non-zero quantity and reason are required.");
    try {
      await send("/stores/adjustments", "POST", {
        ...adjustment,
        adjustment_qty: Number(adjustment.adjustment_qty),
      });
      setAdjustment({
        material_id: "",
        txn_date: new Date().toISOString().slice(0, 10),
        adjustment_qty: "",
        reason: "",
      });
      setMessage("Adjustment/return recorded as an immutable transaction.");
      await refresh();
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : "Unable to record adjustment",
      );
    }
  }
  return (
    <>
      <PageHeader
        title="Stores"
        subtitle="Transaction-based inventory with job-level traceability"
      >
        {can("stores","create") && <div className="flex gap-2">
          <Button variant="outline" onClick={() => setTab("inward")}>
            <ArrowDownToLine size={16} />
            Material inward
          </Button>
          <Button onClick={() => setTab("outward")}>
            <ArrowUpFromLine size={16} />
            Material issue
          </Button>
        </div>}
      </PageHeader>
      <Tabs
        value={tab}
        onChange={value => setTab(value as Tab)}
        items={[
          { value: "overview", label: "Overview" },
          { value: "inward", label: "Inward" },
          { value: "outward", label: "Outward" },
          { value: "ledger", label: "Ledger" },
          { value: "job", label: "Job tracking" },
        ].filter(item => !["inward","outward"].includes(item.value) || can("stores","create"))}
        label="Stores sections"
      />
      {message && (
        <p role="alert" className="notice mb-4">
          {message}
        </p>
      )}
      {tab === "overview" && (
        <div className="space-y-5">
          <WorkspaceSummary
            label="Stores summary"
            loading={materials.isPending || stock.isPending || tx.isPending}
            unavailable={!!(materials.error || stock.error || tx.error)}
            items={[
              {
                label: "Materials",
                value: materials.data?.length ?? 0,
                note: "Materials in your catalogue",
                featured: true,
              },
              {
                label: "Available quantity",
                value: totalStock.toLocaleString(),
                note: "Across recorded stock balances",
              },
              {
                label: "Zero/low stock",
                value: lowStock,
                note: "Materials requiring attention",
              },
              {
                label: "Inward / outward",
                value: `${inwardCount} / ${outwardCount}`,
                note: "Recorded stock transactions",
              },
            ]}
          />
          <div className="panel section-card">
            <div className="flex justify-between">
              <h2>Material-wise stock</h2>
              <Button variant="ghost" onClick={() => void refresh()}>
                <RefreshCw size={15} />
                Refresh
              </Button>
            </div>
            <TableScroll
              loading={stock.isPending}
              error={stock.error}
              retry={() => void stock.refetch()}
              emptyMessage="No stock records"
            >
              <table className="mt-4">
                <thead>
                  <tr>
                    <th>Material</th>
                    <th>Job</th>
                    <th>Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {(stock.data ?? []).map((x) => (
                    <tr key={`${x.material_id}-${x.job_id}`}>
                      <td>
                        {materialMap.get(x.material_id)?.name ?? x.material_id}
                      </td>
                      <td>
                        {x.job_id
                          ? jobMap.get(x.job_id)?.job_number
                          : "General stock"}
                      </td>
                      <td>{x.balance}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
          </div>
        </div>
      )}
      {tab === "inward" && (
        <div className="panel section-card">
          <h2>Goods receipt / material inward</h2>
          <div className="form-grid mt-5">
            <label className="field">
              <span>Material *</span>
              <select
                aria-label="Material *"
                value={inward.material_id}
                onChange={(e) =>
                  setInward({ ...inward, material_id: e.target.value })
                }
              >
                <option value="">Select material</option>
                {(materials.data ?? []).map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} · {x.specification}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Purchase order</span>
              <select
                value={inward.purchase_order_id}
                onChange={(e) =>
                  setInward({ ...inward, purchase_order_id: e.target.value })
                }
              >
                <option value="">No PO / general stock</option>
                {(can("procurement") ? pos.data ?? [] : []).map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.po_number} · {x.supplier_name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Job</span>
              <select
                value={inward.job_id}
                onChange={(e) =>
                  setInward({ ...inward, job_id: e.target.value })
                }
              >
                <option value="">General stock</option>
                {(can("jobs") ? jobs.data?.items ?? [] : []).map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.job_number} · {x.customer_name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>GRN number *</span>
              <input
                value={inward.grn_number}
                onChange={(e) =>
                  setInward({ ...inward, grn_number: e.target.value })
                }
              />
            </label>
            <label className="field">
              <span>Inward date *</span>
              <input
                type="date"
                value={inward.txn_date}
                onChange={(e) =>
                  setInward({ ...inward, txn_date: e.target.value })
                }
              />
            </label>
            <label className="field">
              <span>Received quantity *</span>
              <input
                type="number"
                min="0.001"
                step="0.001"
                value={inward.received_qty}
                onChange={(e) =>
                  setInward({ ...inward, received_qty: e.target.value })
                }
              />
            </label>
            <label className="field">
              <span>Accepted quantity *</span>
              <input
                type="number"
                min="0"
                step="0.001"
                value={inward.accepted_qty}
                onChange={(e) =>
                  setInward({ ...inward, accepted_qty: e.target.value })
                }
              />
            </label>
            <label className="field">
              <span>Rejected quantity</span>
              <input
                type="number"
                min="0"
                step="0.001"
                value={inward.rejected_qty}
                onChange={(e) =>
                  setInward({ ...inward, rejected_qty: e.target.value })
                }
              />
            </label>
            <label className="field">
              <span>Rejection reason</span>
              <input
                value={inward.rejection_reason}
                onChange={(e) =>
                  setInward({ ...inward, rejection_reason: e.target.value })
                }
              />
            </label>
            <label className="field">
              <span>Expiry date</span>
              <input
                type="date"
                value={inward.expiry_date}
                onChange={(e) =>
                  setInward({ ...inward, expiry_date: e.target.value })
                }
              />
            </label>
            <label className="field col-span-full">
              <span>Incoming inspection</span>
              <textarea
                rows={2}
                value={inward.incoming_inspection}
                onChange={(e) =>
                  setInward({ ...inward, incoming_inspection: e.target.value })
                }
              />
            </label>
          </div>
          <label className="flex gap-2 items-center mt-4">
            <input
              type="checkbox"
              checked={inward.tc_available}
              onChange={(e) =>
                setInward({ ...inward, tc_available: e.target.checked })
              }
            />
            Test certificate available
          </label>
          <Button className="mt-5" onClick={() => void submitInward()}>
            Record inward
          </Button>
        </div>
      )}
      {tab === "outward" && (
        <div className="panel section-card">
          <h2>Material issue / outward</h2>
          <div className="form-grid mt-5">
            <label className="field">
              <span>Job *</span>
              <select
                aria-label="Job *"
                value={outward.job_id}
                onChange={(e) =>
                  setOutward({ ...outward, job_id: e.target.value })
                }
              >
                <option value="">Select job</option>
                {(can("jobs") ? jobs.data?.items ?? [] : []).map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.job_number} · {x.customer_name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Material *</span>
              <select
                aria-label="Material *"
                value={outward.material_id}
                onChange={(e) =>
                  setOutward({ ...outward, material_id: e.target.value })
                }
              >
                <option value="">Select material</option>
                {(materials.data ?? []).map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} · {x.specification}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Issue date *</span>
              <input
                type="date"
                value={outward.txn_date}
                onChange={(e) =>
                  setOutward({ ...outward, txn_date: e.target.value })
                }
              />
            </label>
            <label className="field">
              <span>Quantity *</span>
              <input
                type="number"
                min="0.001"
                step="0.001"
                value={outward.issued_qty}
                onChange={(e) =>
                  setOutward({ ...outward, issued_qty: e.target.value })
                }
              />
            </label>
            <label className="field">
              <span>Received by *</span>
              <input
                value={outward.received_by}
                onChange={(e) =>
                  setOutward({ ...outward, received_by: e.target.value })
                }
              />
            </label>
            <label className="field">
              <span>Department *</span>
              <select
                value={outward.issue_department}
                onChange={(e) =>
                  setOutward({ ...outward, issue_department: e.target.value })
                }
              >
                <option value="production">Production</option>
                <option value="por">POR</option>
                <option value="site">Site</option>
              </select>
            </label>
          </div>
          <Button className="mt-5" onClick={() => void submitOutward()}>
            Issue material
          </Button>
          <div className="panel section-card mt-6">
            <h3>Material return / adjustment</h3>
            <p className="muted text-sm">
              Record returned material as a positive adjustment with an explicit
              reason; the transaction is never overwritten.
            </p>
            <div className="form-grid mt-3">
              <label className="field">
                <span>Material</span>
                <select
                  value={adjustment.material_id}
                  onChange={(e) =>
                    setAdjustment({
                      ...adjustment,
                      material_id: e.target.value,
                    })
                  }
                >
                  <option value="">Select material</option>
                  {(materials.data ?? []).map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Return quantity</span>
                <input
                  type="number"
                  min="0.001"
                  step="0.001"
                  value={adjustment.adjustment_qty}
                  onChange={(e) =>
                    setAdjustment({
                      ...adjustment,
                      adjustment_qty: e.target.value,
                    })
                  }
                />
              </label>
              <label className="field">
                <span>Date</span>
                <input
                  type="date"
                  value={adjustment.txn_date}
                  onChange={(e) =>
                    setAdjustment({ ...adjustment, txn_date: e.target.value })
                  }
                />
              </label>
              <label className="field">
                <span>Reason</span>
                <input
                  value={adjustment.reason}
                  onChange={(e) =>
                    setAdjustment({ ...adjustment, reason: e.target.value })
                  }
                />
              </label>
            </div>
            <Button
              variant="outline"
              className="mt-4"
              onClick={() => void submitAdjustment()}
            >
              Record return
            </Button>
          </div>
        </div>
      )}
      {tab === "ledger" && (
        <div className="panel section-card">
          <div className="relative max-w-md mb-4">
            <Search size={16} className="absolute left-3 top-3 muted" />
            <input
              className="w-full pl-9"
              aria-label="Search material, job or GRN"
              placeholder="Search material, job or GRN"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <TableScroll
            label="Stock ledger"
            loading={tx.isPending}
            error={tx.error}
            retry={() => void tx.refetch()}
          >
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Material</th>
                  <th>Job</th>
                  <th>Accepted</th>
                  <th>Issued</th>
                  <th>Adjustment</th>
                  <th>GRN</th>
                  <th>Documents</th>
                </tr>
              </thead>
              <tbody>
                {filteredTx.map((x) => (
                  <tr key={x.id}>
                    <td>{date(x.txn_date)}</td>
                    <td>{x.txn_type}</td>
                    <td>
                      {materialMap.get(x.material_id)?.name ?? x.material_id}
                    </td>
                    <td>
                      {x.job_id
                        ? jobMap.get(x.job_id)?.job_number
                        : "General stock"}
                    </td>
                    <td>{x.accepted_qty ?? "—"}</td>
                    <td>{x.issued_qty ?? "—"}</td>
                    <td>{x.adjustment_qty ?? "—"}</td>
                    <td>{x.grn_number ?? "—"}</td>
                    <td>
                      {can("attachments") && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDocumentTx(x)}
                        >
                          Documents
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
          {!tx.isPending && !tx.error && !filteredTx.length && (
            <EmptyState
              title="No transactions found."
              description="Adjust your selection or add a record to get started."
            />
          )}
        </div>
      )}
      {tab === "job" && (
        <div className="panel section-card">
          <label className="field max-w-md">
            <span>Job</span>
            <select value={jobId} onChange={(e) => setJobId(e.target.value)}>
              <option value="">Select job</option>
              {(can("jobs") ? jobs.data?.items ?? [] : []).map((x) => (
                <option key={x.id} value={x.id}>
                  {x.job_number} · {x.customer_name}
                </option>
              ))}
            </select>
          </label>
          {jobId && (
            <TableScroll
              label="Job stock transactions"
              loading={tx.isPending}
              error={tx.error}
              retry={() => void tx.refetch()}
              emptyMessage="No stock transactions for this job"
            >
              <table className="mt-5">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Type</th>
                    <th>Material</th>
                    <th>Accepted</th>
                    <th>Issued</th>
                    <th>Adjustment/return</th>
                  </tr>
                </thead>
                <tbody>
                  {(tx.data ?? [])
                    .filter((x) => x.job_id === jobId)
                    .map((x) => (
                      <tr key={x.id}>
                        <td>{date(x.txn_date)}</td>
                        <td>{x.txn_type}</td>
                        <td>
                          {materialMap.get(x.material_id)?.name ??
                            x.material_id}
                        </td>
                        <td>{x.accepted_qty ?? "—"}</td>
                        <td>{x.issued_qty ?? "—"}</td>
                        <td>{x.adjustment_qty ?? "—"}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </TableScroll>
          )}
        </div>
      )}
      {documentTx && (
        <Modal
          title="Stores documents"
          description="Attach certificates and documents to this ledger record."
          open
          onClose={() => setDocumentTx(null)}
        >
          <AttachmentPanel
            key={documentTx.id}
            entityType="stock_transactions"
            entityId={documentTx.id}
            jobId={documentTx.job_id}
            recordLabel={`${documentTx.grn_number ?? documentTx.txn_type} / ${documentTx.job_id ? (jobMap.get(documentTx.job_id)?.job_number ?? "Job") : "General stock"}`}
          />
        </Modal>
      )}
    </>
  );
}
