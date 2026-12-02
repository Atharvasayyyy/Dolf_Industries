import { usePermissions } from "../../hooks/usePermissions";
import { AttachmentPanel } from "../../components/attachment-panel";
import { Tabs } from "../../components/tabs";
import { EmptyState } from "../../components/empty-state";
import { TableScroll } from "../../components/table-scroll";
import { useMemo, useState } from "react";
import { z } from "zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Search, Pencil, Eye, Trash2 } from "lucide-react";
import { api, send } from "../../lib/api";
import type { Job, Material, PurchaseOrder, Supplier } from "../../lib/types";
import { money, date } from "../../lib/format";
import { PageHeader } from "../../components/page-header";
import { Button } from "../../components/ui/button";
import { WorkspaceSummary } from "../../components/workspace-summary";
import { Modal } from "../../components/confirm-dialog";
import { EntityForm, type Field } from "../../components/forms/entity-form";

type Tab = "overview" | "suppliers" | "materials" | "orders";
const supplierFields: Field[] = [
  { name: "name", label: "Supplier name", required: true },
  { name: "contact_person", label: "Contact person" },
  { name: "phone", label: "Phone" },
  { name: "email", label: "Email", type: "email" },
  { name: "address", label: "Address", type: "textarea" },
  {
    name: "is_active",
    label: "Active",
    type: "select",
    options: [
      { value: "true", label: "Active" },
      { value: "false", label: "Inactive" },
    ],
  },
];
const materialFields: Field[] = [
  { name: "name", label: "Material name", required: true },
  { name: "specification", label: "Specification", type: "textarea" },
  { name: "make", label: "Make" },
  { name: "unit_of_measure", label: "Unit of measure", required: true },
  {
    name: "default_rate",
    label: "Default rate",
    type: "number",
    min: 0,
    step: "0.01",
  },
];
const supplierSchema = z.object({
  name: z.string().min(1),
  contact_person: z.string(),
  phone: z.string(),
  email: z.string().email().or(z.literal("")),
  address: z.string(),
  is_active: z.string(),
});
const materialSchema = z.object({
  name: z.string().min(1),
  specification: z.string(),
  make: z.string(),
  unit_of_measure: z.string().min(1),
  default_rate: z.string(),
});

export default function ProcurementPage() {
  const { can } = usePermissions();
  const [selectedTab, setTab] = useState<Tab>("overview"); const tab = selectedTab === "materials" && !can("stores") ? "overview" : selectedTab;
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState<"supplier" | "material" | "po" | null>(
    null,
  );
  const [editing, setEditing] = useState<Supplier | Material | null>(null);
  const [selected, setSelected] = useState<PurchaseOrder | null>(null);
  const qc = useQueryClient();
  const suppliers = useQuery({
    queryKey: ["procurement-suppliers"],
    queryFn: () => api<Supplier[]>("/suppliers"),
  });
  const materials = useQuery({
    queryKey: ["procurement-materials"],
    queryFn: () => api<Material[]>("/materials"), enabled: can("stores"),
  });
  const jobs = useQuery({
    queryKey: ["procurement-jobs"],
    queryFn: () => api<{ items: Job[] }>("/jobs?page_size=100"), enabled: can("jobs"),
  });
  const orders = useQuery({
    queryKey: ["procurement-orders"],
    queryFn: () => api<PurchaseOrder[]>("/purchase-orders"),
  });
  const filteredSuppliers = useMemo(
    () =>
      (suppliers.data ?? []).filter((x) =>
        `${x.name} ${x.email ?? ""} ${x.phone ?? ""}`
          .toLowerCase()
          .includes(search.toLowerCase()),
      ),
    [suppliers.data, search],
  );
  const filteredMaterials = useMemo(
    () =>
      (can("stores") ? materials.data ?? [] : []).filter((x) =>
        `${x.name} ${x.specification} ${x.make}`
          .toLowerCase()
          .includes(search.toLowerCase()),
      ),
    [materials.data, search, can],
  );
  const filteredOrders = useMemo(
    () =>
      (orders.data ?? []).filter((x) =>
        `${x.po_number} ${x.supplier_name ?? ""} ${x.job_number ?? ""}`
          .toLowerCase()
          .includes(search.toLowerCase()),
      ),
    [orders.data, search],
  );
  async function saveEntity(values: Record<string, string>) {
    const path =
      modal === "supplier"
        ? `/suppliers${editing ? `/${editing.id}` : ""}`
        : `/materials${editing ? `/${editing.id}` : ""}`;
    const body =
      modal === "supplier"
        ? { ...values, is_active: values.is_active !== "false" }
        : { ...values, default_rate: Number(values.default_rate || 0) };
    await send(path, editing ? "PUT" : "POST", body);
    setModal(null);
    setEditing(null);
    await qc.invalidateQueries({
      queryKey: [
        modal === "supplier"
          ? "procurement-suppliers"
          : "procurement-materials",
      ],
    });
  }
  const summary = {
    total: orders.data?.length ?? 0,
    open: (orders.data ?? []).filter((x) => x.status === "open").length,
    partial: (orders.data ?? []).filter(
      (x) => x.status === "partially_received",
    ).length,
    closed: (orders.data ?? []).filter((x) => x.status === "closed").length,
    pending: (orders.data ?? []).reduce(
      (n, x) => n + Number(x.pending_quantity || 0),
      0,
    ),
  };
  return (
    <>
      <PageHeader
        title="Procurement"
        subtitle="Suppliers, materials and purchase orders connected to every job"
      >
        <div className="flex gap-2">
          {can("procurement","create") && <Button
            variant="outline"
            onClick={() => {
              setEditing(null);
              setModal("supplier");
            }}
          >
            <Plus size={16} />
            Supplier
          </Button>}
          {can("stores","create") && <Button
            variant="outline"
            onClick={() => {
              setEditing(null);
              setModal("material");
            }}
          >
            <Plus size={16} />
            Material
          </Button>}
          {can("procurement","create") && <Button onClick={() => setModal("po")}>
            <Plus size={16} />
            Purchase order
          </Button>}
        </div>
      </PageHeader>
      <Tabs
        value={tab}
        onChange={value => setTab(value as Tab)}
        items={[
          { value: "overview", label: "Overview" },
          { value: "suppliers", label: "Suppliers" },
          { value: "materials", label: "Materials" },
          { value: "orders", label: "Purchase orders" },
        ].filter(item => item.value !== "materials" || can("stores"))}
        label="Procurement sections"
      />
      {tab !== "overview" && (
        <div className="mb-4 relative max-w-md">
          <Search size={16} className="absolute left-3 top-3 muted" />
          <input
            className="w-full pl-9"
            aria-label={`Search ${tab}`}
            placeholder={`Search ${tab}`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      )}
      {tab === "overview" && (
        <div className="space-y-5">
          <WorkspaceSummary
            label="Procurement summary"
            loading={orders.isPending}
            unavailable={!!orders.error}
            items={[
              {
                label: "Total purchase orders",
                value: summary.total,
                note: "Across procurement",
                featured: true,
              },
              { label: "Open", value: summary.open, note: "Awaiting receipt" },
              {
                label: "Partially received",
                value: summary.partial,
                note: "Deliveries in progress",
              },
              {
                label: "Pending value",
                value: money(summary.pending),
                note: "Value awaiting receipt",
              },
            ]}
          />
          <div className="panel section-card">
            <h2>Expected deliveries</h2>
            <div className="overflow-x-auto mt-4">
              <TableScroll
                loading={orders.isPending}
                error={orders.error}
                retry={() => void orders.refetch()}
                emptyMessage="No expected deliveries"
              >
                <table>
                  <thead>
                    <tr>
                      <th>PO</th>
                      <th>Supplier</th>
                      <th>Job</th>
                      <th>Delivery date</th>
                      <th>Status</th>
                      <th>Pending</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(orders.data ?? [])
                      .filter((x) => x.delivery_date)
                      .slice(0, 10)
                      .map((x) => (
                        <tr key={x.id}>
                          <td>
                            <button
                              className="text-link font-semibold"
                              onClick={() => setSelected(x)}
                            >
                              {x.po_number}
                            </button>
                          </td>
                          <td>{x.supplier_name ?? "—"}</td>
                          <td>{x.job_number ?? "General stock"}</td>
                          <td>{date(x.delivery_date)}</td>
                          <td>{x.status}</td>
                          <td>{money(x.pending_quantity)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </TableScroll>
            </div>
          </div>
        </div>
      )}
      {tab === "suppliers" && (
        <div className="panel section-card">
          <TableScroll
            label="Suppliers"
            loading={suppliers.isPending}
            error={suppliers.error}
            retry={() => void suppliers.refetch()}
          >
            <table>
              <thead>
                <tr>
                  <th>Supplier</th>
                  <th>Contact</th>
                  <th>Phone</th>
                  <th>Email</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filteredSuppliers.map((x) => (
                  <tr key={x.id}>
                    <td className="font-semibold">{x.name}</td>
                    <td>{x.contact_person || "—"}</td>
                    <td>{x.phone || "—"}</td>
                    <td>{x.email || "—"}</td>
                    <td>{x.is_active ? "Active" : "Inactive"}</td>
                    <td>
                      {can("procurement","edit") && <Button
                        variant="ghost"
                        aria-label="Edit supplier"
                        onClick={() => {
                          setEditing(x);
                          setModal("supplier");
                        }}
                      >
                        <Pencil size={15} />
                      </Button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
          {!suppliers.isPending &&
            !suppliers.error &&
            !filteredSuppliers.length && (
              <EmptyState
                title="No suppliers found."
                description="Adjust your selection or add a record to get started."
              />
            )}
        </div>
      )}
      {tab === "materials" && (
        <div className="panel section-card">
          <TableScroll
            label="Materials"
            loading={materials.isPending}
            error={materials.error}
            retry={() => void materials.refetch()}
          >
            <table>
              <thead>
                <tr>
                  <th>Material</th>
                  <th>Specification</th>
                  <th>Make</th>
                  <th>Unit</th>
                  <th>Default rate</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filteredMaterials.map((x) => (
                  <tr key={x.id}>
                    <td className="font-semibold">{x.name}</td>
                    <td>{x.specification || "—"}</td>
                    <td>{x.make || "—"}</td>
                    <td>{x.unit_of_measure}</td>
                    <td>{money(x.default_rate)}</td>
                    <td>
                      {can("stores","edit") && <Button
                        variant="ghost"
                        aria-label="Edit material"
                        onClick={() => {
                          setEditing(x);
                          setModal("material");
                        }}
                      >
                        <Pencil size={15} />
                      </Button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
          {!materials.isPending &&
            !materials.error &&
            !filteredMaterials.length && (
              <EmptyState
                title="No materials found."
                description="Adjust your selection or add a record to get started."
              />
            )}
        </div>
      )}
      {tab === "orders" && (
        <div className="panel section-card">
          <TableScroll
            label="Orders"
            loading={orders.isPending}
            error={orders.error}
            retry={() => void orders.refetch()}
          >
            <table>
              <thead>
                <tr>
                  <th>PO</th>
                  <th>Supplier</th>
                  <th>Job</th>
                  <th>Date</th>
                  <th>Delivery</th>
                  <th>Total</th>
                  <th>Pending</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filteredOrders.map((x) => (
                  <tr key={x.id}>
                    <td className="font-semibold">{x.po_number}</td>
                    <td>{x.supplier_name || "—"}</td>
                    <td>{x.job_number || "General stock"}</td>
                    <td>{date(x.po_date)}</td>
                    <td>{date(x.delivery_date)}</td>
                    <td>{money(x.total_amount)}</td>
                    <td>{money(x.pending_quantity)}</td>
                    <td>{x.status}</td>
                    <td>
                      <Button
                        variant="ghost"
                        aria-label="View purchase order"
                        onClick={() => setSelected(x)}
                      >
                        <Eye size={15} />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
          {!orders.isPending && !orders.error && !filteredOrders.length && (
            <EmptyState
              title="No purchase orders found."
              description="Adjust your selection or add a record to get started."
            />
          )}
        </div>
      )}
      {modal === "supplier" && can("procurement", editing ? "edit" : "create") && (
        <Modal
          title={editing ? "Edit supplier" : "Add supplier"}
          description="Supplier information used by purchase orders."
          open
          onClose={() => {
            setModal(null);
            setEditing(null);
          }}
        >
          <EntityForm
            fields={supplierFields}
            schema={supplierSchema}
            initial={
              editing
                ? {
                    name: (editing as Supplier).name,
                    contact_person: (editing as Supplier).contact_person ?? "",
                    phone: (editing as Supplier).phone ?? "",
                    email: (editing as Supplier).email ?? "",
                    address: (editing as Supplier).address ?? "",
                    is_active: (editing as Supplier).is_active
                      ? "true"
                      : "false",
                  }
                : { is_active: "true" }
            }
            onCancel={() => setModal(null)}
            onSubmit={saveEntity}
            submitLabel={editing ? "Save supplier" : "Add supplier"}
          />
        </Modal>
      )}
      {modal === "material" && can("stores", editing ? "edit" : "create") && (
        <Modal
          title={editing ? "Edit material" : "Add material"}
          description="Material master used by purchase orders and Stores."
          open
          onClose={() => {
            setModal(null);
            setEditing(null);
          }}
        >
          <EntityForm
            fields={materialFields}
            schema={materialSchema}
            initial={
              editing
                ? {
                    name: (editing as Material).name,
                    specification: (editing as Material).specification,
                    make: (editing as Material).make,
                    unit_of_measure: (editing as Material).unit_of_measure,
                    default_rate: String(
                      (editing as Material).default_rate ?? 0,
                    ),
                  }
                : { default_rate: "0" }
            }
            onCancel={() => setModal(null)}
            onSubmit={saveEntity}
            submitLabel={editing ? "Save material" : "Add material"}
          />
        </Modal>
      )}
      {modal === "po" && can("procurement","create") && (
        <PurchaseOrderModal
          suppliers={suppliers.data ?? []}
          materials={can("stores") ? materials.data ?? [] : []}
          jobs={can("jobs") ? jobs.data?.items ?? [] : []}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            void qc.invalidateQueries({ queryKey: ["procurement-orders"] });
          }}
        />
      )}
      {selected && (
        <PurchaseOrderDetail
          order={selected}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  );
}

function PurchaseOrderModal({
  suppliers,
  materials,
  jobs,
  onClose,
  onSaved,
}: {
  suppliers: Supplier[];
  materials: Material[];
  jobs: Job[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [v, setV] = useState({
    po_number: "",
    po_date: new Date().toISOString().slice(0, 10),
    supplier_id: "",
    job_id: "",
    delivery_date: "",
    delivery_terms: "",
    payment_terms: "",
    insurance_scope: "",
    test_certificate_required: false,
    notes: "",
  });
  const [items, setItems] = useState([
    { material_id: "", item_description: "", quantity: "1", item_rate: "0" },
  ]);
  const [error, setError] = useState("");
  async function save() {
    if (
      !v.po_number ||
      !v.supplier_id ||
      items.some((x) => !x.material_id || Number(x.quantity) <= 0)
    )
      return setError(
        "PO number, supplier and all item materials are required.",
      );
    try {
      await send("/purchase-orders", "POST", {
        ...v,
        job_id: v.job_id || null,
        delivery_date: v.delivery_date || null,
        items: items.map((x) => ({
          ...x,
          quantity: Number(x.quantity),
          item_rate: Number(x.item_rate),
        })),
      });
      onSaved();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Unable to save purchase order",
      );
    }
  }
  return (
    <Modal
      title="Create purchase order"
      description="Link supplier, job and ordered materials."
      open
      onClose={onClose}
    >
      <div className="form-grid">
        <label className="field">
          <span>PO number *</span>
          <input
            value={v.po_number}
            onChange={(e) => setV({ ...v, po_number: e.target.value })}
          />
        </label>
        <label className="field">
          <span>PO date *</span>
          <input
            type="date"
            value={v.po_date}
            onChange={(e) => setV({ ...v, po_date: e.target.value })}
          />
        </label>
        <label className="field">
          <span>Supplier *</span>
          <select
            value={v.supplier_id}
            onChange={(e) => setV({ ...v, supplier_id: e.target.value })}
          >
            <option value="">Select supplier</option>
            {suppliers.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Job</span>
          <select
            value={v.job_id}
            onChange={(e) => setV({ ...v, job_id: e.target.value })}
          >
            <option value="">General stock</option>
            {jobs.map((x) => (
              <option key={x.id} value={x.id}>
                {x.job_number} · {x.customer_name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Delivery date</span>
          <input
            type="date"
            value={v.delivery_date}
            onChange={(e) => setV({ ...v, delivery_date: e.target.value })}
          />
        </label>
        <label className="field">
          <span>Delivery terms</span>
          <input
            value={v.delivery_terms}
            onChange={(e) => setV({ ...v, delivery_terms: e.target.value })}
          />
        </label>
        <label className="field">
          <span>Payment terms</span>
          <input
            value={v.payment_terms}
            onChange={(e) => setV({ ...v, payment_terms: e.target.value })}
          />
        </label>
        <label className="field">
          <span>Insurance scope</span>
          <input
            value={v.insurance_scope}
            onChange={(e) => setV({ ...v, insurance_scope: e.target.value })}
          />
        </label>
      </div>
      <div className="mt-5">
        <div className="flex justify-between">
          <h3>Materials</h3>
          <Button
            variant="outline"
            onClick={() =>
              setItems([
                ...items,
                {
                  material_id: "",
                  item_description: "",
                  quantity: "1",
                  item_rate: "0",
                },
              ])
            }
          >
            <Plus size={15} />
            Add item
          </Button>
        </div>
        {items.map((x, i) => (
          <div className="form-grid mt-3" key={i}>
            <label className="field">
              <span>Material *</span>
              <select
                value={x.material_id}
                onChange={(e) =>
                  setItems(
                    items.map((z, j) =>
                      j === i ? { ...z, material_id: e.target.value } : z,
                    ),
                  )
                }
              >
                <option value="">Select material</option>
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} · {m.specification}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Description</span>
              <input
                value={x.item_description}
                onChange={(e) =>
                  setItems(
                    items.map((z, j) =>
                      j === i ? { ...z, item_description: e.target.value } : z,
                    ),
                  )
                }
              />
            </label>
            <label className="field">
              <span>Quantity</span>
              <input
                type="number"
                min="0.001"
                step="0.001"
                value={x.quantity}
                onChange={(e) =>
                  setItems(
                    items.map((z, j) =>
                      j === i ? { ...z, quantity: e.target.value } : z,
                    ),
                  )
                }
              />
            </label>
            <label className="field">
              <span>Rate</span>
              <div className="flex gap-2">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={x.item_rate}
                  onChange={(e) =>
                    setItems(
                      items.map((z, j) =>
                        j === i ? { ...z, item_rate: e.target.value } : z,
                      ),
                    )
                  }
                />
                {items.length > 1 && (
                  <Button
                    variant="ghost"
                    onClick={() => setItems(items.filter((_, j) => j !== i))}
                  >
                    <Trash2 size={15} />
                  </Button>
                )}
              </div>
              <small className="muted">
                Total:{" "}
                {money(Number(x.quantity || 0) * Number(x.item_rate || 0))}
              </small>
            </label>
          </div>
        ))}
      </div>
      {error && (
        <p role="alert" className="field-error mt-4">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2 mt-5">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={() => void save()}>Create purchase order</Button>
      </div>
    </Modal>
  );
}

function PurchaseOrderDetail({
  order,
  onClose,
}: {
  order: PurchaseOrder;
  onClose: () => void;
}) {
  return (
    <Modal
      title={`Purchase order ${order.po_number}`}
      description={`${order.supplier_name ?? "Supplier"} · ${order.job_number ?? "General stock"}`}
      open
      onClose={onClose}
    >
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div>
          <span className="muted text-xs">Total</span>
          <strong className="block">{money(order.total_amount)}</strong>
        </div>
        <div>
          <span className="muted text-xs">Received</span>
          <strong className="block">{money(order.received_quantity)}</strong>
        </div>
        <div>
          <span className="muted text-xs">Pending</span>
          <strong className="block">{money(order.pending_quantity)}</strong>
        </div>
      </div>
      <TableScroll>
        <table>
          <thead>
            <tr>
              <th>Item</th>
              <th>Ordered</th>
              <th>Received</th>
              <th>Pending</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {order.items.map((x) => (
              <tr key={x.id}>
                <td>{x.item_description || x.material_id}</td>
                <td>{x.quantity}</td>
                <td>{x.received_qty}</td>
                <td>{x.pending_qty}</td>
                <td>{money(x.total_amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>
      <AttachmentPanel
        entityType="purchase_orders"
        entityId={order.id}
        jobId={order.job_id}
        recordLabel={`PO ${order.po_number} / ${order.job_number ?? "General stock"}`}
      />
    </Modal>
  );
}
