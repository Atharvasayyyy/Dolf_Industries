import { FilterBar } from '../../components/data-table';
import { AsyncSearchSelect } from '../../components/async-search-select';
import { Pagination } from '../../components/pagination';
import { usePermissions } from "../../hooks/usePermissions";
import { AttachmentPanel } from "../../components/attachment-panel";
import { Tabs } from "../../components/tabs";
import { EmptyState } from "../../components/empty-state";
import { TableScroll } from "../../components/table-scroll";
import { useMemo, useState } from "react";
import { z } from "zod";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Pencil, Eye, Trash2 } from "lucide-react";
import { api, send } from "../../lib/api";
import type { Job, Material, PurchaseOrder, Supplier, Page } from "../../lib/types";
import { money, date, businessDate, quantity } from "../../lib/format";
import { PageHeader } from "../../components/page-header";
import { Button } from "../../components/ui/button";
import { WorkspaceSummary } from "../../components/workspace-summary";
import { Modal } from "../../components/confirm-dialog";
import { EntityForm, type Field } from "../../components/forms/entity-form";

function orderQuantity(order: PurchaseOrder, field: 'pending_qty' | 'received_qty') {
  const units = new Map<string, number>();
  for (const item of order.items) {
    const unit = item.unit_of_measure || 'unit unspecified';
    units.set(unit, (units.get(unit) || 0) + Number(item[field] || 0));
  }
  return [...units].map(([unit, value]) => quantity(value, unit)).join(' / ') || quantity(0);
}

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
  const [page,setPage]=useState(1);
  const [size,setSize]=useState(20);
  const qc = useQueryClient();
  const suppliersPage = useQuery({placeholderData:keepPreviousData,
    queryKey: ["procurement-suppliers",page,size,search],
    queryFn: () => api<Page<Supplier>>(`/suppliers?page=${page}&page_size=${size}&q=${encodeURIComponent(search)}`),
  });
  const materialsPage = useQuery({placeholderData:keepPreviousData,
    queryKey: ["procurement-materials",page,size,search],
    queryFn: () => api<Page<Material>>(`/materials?page=${page}&page_size=${size}&q=${encodeURIComponent(search)}`), enabled: can("stores"),
  });
  const ordersPage = useQuery({placeholderData:keepPreviousData,
    queryKey: ["procurement-orders",page,size,search,tab],
    queryFn: () => api<Page<PurchaseOrder>>(`/purchase-orders?page=${page}&page_size=${size}&q=${encodeURIComponent(search)}${tab === "overview" ? "&expected_only=true" : ""}`),
  });
  const suppliers={...suppliersPage,data:suppliersPage.data?.items};
  const materials={...materialsPage,data:materialsPage.data?.items};
  const orders={...ordersPage,data:ordersPage.data?.items};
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
  const summary={total:ordersPage.data?.total ?? 0,open:Number(ordersPage.data?.summary?.open ?? 0),partial:Number(ordersPage.data?.summary?.partially_received ?? 0),closed:Number(ordersPage.data?.summary?.closed ?? 0),pending:Number(ordersPage.data?.summary?.pending_quantity ?? 0)};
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
        onChange={value => {setTab(value as Tab);setSearch("");setPage(1);}}
        items={[
          { value: "overview", label: "Overview" },
          { value: "suppliers", label: "Suppliers" },
          { value: "materials", label: "Materials" },
          { value: "orders", label: "Purchase orders" },
        ].filter(item => item.value !== "materials" || can("stores"))}
        label="Procurement sections"
      />
      {tab !== "overview" && (
        <FilterBar search={search} onSearch={value=>{setSearch(value);setPage(1);}} searchLabel={`Search ${tab}`} placeholder={tab === "orders" ? "Search PO, supplier or Job Number" : tab === "suppliers" ? "Search supplier name, phone or email" : "Search material, specification or make"}/>

      )}
      {tab === "overview" && (
        <div className="space-y-5">
          <WorkspaceSummary
            label="Procurement summary"
            loading={orders.isPending}
            unavailable={!!orders.error}
            items={[
              {
                label: "Expected purchase orders",
                value: summary.total,
                note: "Open orders with delivery dates",
                featured: true,
              },
              { label: "Open", value: summary.open, note: "Awaiting receipt" },
              {
                label: "Partially received",
                value: summary.partial,
                note: "Deliveries in progress",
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
                      <th>Pending quantity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(orders.data ?? [])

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
                          <td>{orderQuantity(x, "pending_qty")}</td>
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
                  <th>Pending quantity</th>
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
                    <td>{orderQuantity(x, "pending_qty")}</td>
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
      <Pagination total={(tab==='suppliers'?suppliersPage:tab==='materials'?materialsPage:ordersPage).data?.total ?? 0} page={page} size={size} onPage={setPage} onSize={value=>{setSize(value);setPage(1);}} label="Procurement records"/>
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
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => void;
}) {
  const [v, setV] = useState({
    po_number: "",
    po_date: businessDate(),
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
          <AsyncSearchSelect<Supplier> path="/suppliers" label="Supplier" value={v.supplier_id} onChange={value=>setV({...v,supplier_id:value})} optionLabel={row=>row.name} required/>
        </label>
        <label className="field">
          <span>Job</span>
          <AsyncSearchSelect<Job> path="/jobs" label="Job" value={v.job_id} onChange={value=>setV({...v,job_id:value})} optionLabel={row=>`${row.job_number} · ${row.customer_name}`}/>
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
              <AsyncSearchSelect<Material> path="/materials" label="Material" value={x.material_id} onChange={value=>setItems(items.map((item,index)=>index===i?{...item,material_id:value}:item))} optionLabel={row=>`${row.name} · ${row.specification}`} required/>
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
          <strong className="block">{orderQuantity(order, "received_qty")}</strong>
        </div>
        <div>
          <span className="muted text-xs">Pending</span>
          <strong className="block">{orderQuantity(order, "pending_qty")}</strong>
        </div>
      </div>
      <TableScroll>
        <table>
          <thead>
            <tr>
              <th>Item</th>
              <th>Ordered</th>
              <th>Received</th>
              <th>Pending quantity</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {order.items.map((x) => (
              <tr key={x.id}>
                <td>{x.item_description || x.material_name || "Unspecified material"}</td>
                <td>{quantity(x.quantity, x.unit_of_measure)}</td>
                <td>{quantity(x.received_qty, x.unit_of_measure)}</td>
                <td>{quantity(x.pending_qty, x.unit_of_measure)}</td>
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
