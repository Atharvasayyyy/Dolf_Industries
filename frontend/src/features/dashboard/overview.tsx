import { PriorityJobs } from "./priority-jobs";
import { OrderValues } from "./order-values";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowUpRight,
  ClipboardList,
  IndianRupee,
  Factory,
  CheckCircle2,
  ChevronDown,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  AlertTriangle,
  CalendarDays,
} from "lucide-react";
import { Pie, PieChart, Cell, ResponsiveContainer, Tooltip } from "recharts";
import { api } from "../../lib/api";
import type {
  DashboardJob,
  ManagementDashboard,
  ManagementSection,
} from "../../lib/types";
import { date } from "../../lib/format";
import { financialMoney as money, pageOf } from "../accounts/finance";
import { usePermissions } from "../../hooks/usePermissions";
import { PageHeader } from "../../components/page-header";
import { Button } from "../../components/ui/button";
import { EmptyState } from "../../components/empty-state";
import { TableScroll } from "../../components/table-scroll";
import { Pagination } from "../../components/pagination";
import { StatusBadge } from "../../components/status-badge";
import { MonthlyDeliveries } from "./monthly-deliveries";

const statusColors: Record<string, string> = {
  active: "#bb2033",
  hold: "#a78442",
  completed: "#4c7666",
  cancelled: "#8793a0",
};
const labels: Record<string, string> = {
  all: "All matching jobs",
  recent: "Recently updated jobs",
  orders_on_hand: "Orders on hand",
  active: "Active jobs",
  hold: "Jobs on hold",
  completed: "Completed jobs",
  cancelled: "Cancelled jobs",
  due_this_month: "Due this month",
  due_next_month: "Due next month",
  due_after_next_month: "Due after next month",
  overdue: "Due before this month",
  delayed_jobs: "Past delivery date",
  unscheduled: "Delivery not scheduled",
  not_taken_up: "Not taken up for production",
  planned: "Planned in production",
  in_production: "Currently in production",
  production_finished: "Production finished, awaiting closure",
  completed_last_month_dispatched: "Completed and dispatched last month",
  completed_this_month: "Jobs completed this month",
};
const filterKeys = [
  "q",
  "customer_id",
  "status",
  "department",
  "date_from",
  "date_to",
] as const;
const tooltipStyle = {
  borderRadius: 6,
  border: "1px solid var(--line)",
  background: "var(--surface)",
  color: "var(--ink)",
};
function timestamp(value: string | null) {
  return value
    ? new Intl.DateTimeFormat("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Kolkata",
      }).format(new Date(value))
    : "Not recorded";
}

export default function Dashboard() {
  const { can } = usePermissions();
  const [params, setParams] = useSearchParams();
  const applied = Object.fromEntries(
    filterKeys.map((key) => [key, params.get(key) ?? ""]),
  );
  const filterString = new URLSearchParams(
    Object.entries(applied).filter(([, value]) => value),
  ).toString();
  const [draft, setDraft] = useState(applied);
  const [filtersOpen, setFiltersOpen] = useState(Boolean(filterString));
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const heading = useRef<HTMLHeadingElement>(null);
  const view =
    params.get("view") && labels[params.get("view")!]
      ? params.get("view")!
      : "recent";
  const query = useQuery({
    queryKey: ["management-dashboard", filterString],
    queryFn: () =>
      api<ManagementDashboard>(
        `/dashboards/management${filterString ? "?" + filterString : ""}`,
      ),
    staleTime: 30000,
  });
  const d = query.data;
  useEffect(() => {
    setDraft(
      Object.fromEntries(
        filterKeys.map((key) => [
          key,
          new URLSearchParams(filterString).get(key) ?? "",
        ]),
      ),
    );
    setPage(1);
  }, [filterString]);
  useEffect(() => {
    setPage(1);
    if (params.get("view"))
      heading.current?.scrollIntoView?.({ block: "start" });
  }, [view, params]);
  const href = (selection: string) => {
    const next = new URLSearchParams(filterString);
    next.set("view", selection);
    return `/?${next}#dashboard-records`;
  };
  const jobLink = (job: DashboardJob) =>
    can("jobs") ? (
      <Link className="text-link font-semibold" to={`/jobs/${job.id}`}>
        {job.job_number}
      </Link>
    ) : (
      <strong>{job.job_number}</strong>
    );
  function metric(
    label: string,
    value: string | number,
    selection: string,
    note?: string,
  ) {
    const Icon =
      selection === "delayed_jobs"
        ? AlertTriangle
        : selection === "due_this_month"
          ? CalendarDays
          : selection === "orders_on_hand"
        ? ClipboardList
        : selection === "active"
          ? Factory
          : selection === "completed"
            ? CheckCircle2
            : IndianRupee;
    return (
      <Link
        to={href(selection)}
        className={`kpi-card dashboard-metric ${selection === "orders_on_hand" ? "dashboard-metric-featured" : ""}`}
        aria-label={`${label}: ${value}`}
      >
        <span className="dashboard-metric-label">
          {label}
          <span className="dashboard-metric-icon" aria-hidden="true">
            <Icon size={18} />
          </span>
        </span>
        <strong>{value}</strong>
        <span className="dashboard-metric-note">
          {note ||
            (selection === "all"
              ? "Across matching orders"
              : "View matching jobs")}
        </span>
      </Link>
    );
  }
  function sectionLink(key: string, section: ManagementSection) {
    return (
      <Link
        key={key}
        to={href(key)}
        className="kpi-card dashboard-section-metric"
      >
        <span className="muted">{labels[key]}</span>
        <strong>
          {section.count}
          <small className="text-sm font-normal"> jobs</small>
        </strong>
        <span>{money(section.value)}</span>
      </Link>
    );
  }
  let rows: DashboardJob[] = [];
  if (d) {
    if (view === "all") rows = d.all_jobs;
    else if (view === "recent") rows = d.recent_jobs;
    else if (["active", "hold", "completed", "cancelled"].includes(view))
      rows = d.all_jobs.filter((job) => job.status === view);
    else
      rows =
        (d[view as keyof ManagementDashboard] as ManagementSection)?.jobs ?? [];
  }
  const paged = pageOf(rows, page, size);
  const invalidRange = Boolean(
    draft.date_from && draft.date_to && draft.date_from > draft.date_to,
  );
  const productionColumns =
    can("production") &&
    [
      "in_production",
      "planned",
      "not_taken_up",
      "production_finished",
    ].includes(view);
  const performanceColumns = [
    "completed_last_month_dispatched",
    "completed_this_month",
    "completed",
  ].includes(view);
  return (
    <div className="management-dashboard">
      <PageHeader
        title="Management overview"
        subtitle="Order book, delivery priorities and production performance."
      >
        <Button
          variant="outline"
          aria-expanded={filtersOpen}
          aria-controls="dashboard-filters"
          onClick={() => setFiltersOpen((open) => !open)}
        >
          <SlidersHorizontal size={16} />
          Filters
          {filterString && (
            <span className="dashboard-filter-count">
              {Object.values(applied).filter(Boolean).length}
            </span>
          )}
          <ChevronDown size={14} />
        </Button>
        {can("jobs", "create") && (
          <Button asChild>
            <Link to="/jobs/new">
              <Plus size={16} />
              New job
            </Link>
          </Button>
        )}
        <Button
          variant="outline"
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
        >
          <RefreshCw size={16} />
          {query.isFetching ? "Refreshing..." : "Refresh dashboard"}
        </Button>
      </PageHeader>
      <form
        className="panel section-card dashboard-filter-panel mb-5"
        id="dashboard-filters"
        hidden={!filtersOpen}
        aria-label="Dashboard filters"
        onSubmit={(event) => {
          event.preventDefault();
          if (invalidRange) return;
          const next = new URLSearchParams(
            Object.entries(draft).filter(([, value]) => value.trim()),
          );
          if (params.get("view")) next.set("view", view);
          setParams(next);
          setPage(1);
        }}
      >
        <div className="card-title-row mb-4">
          <h2>Filter dashboard</h2>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setParams({});
              setDraft(Object.fromEntries(filterKeys.map((key) => [key, ""])));
              setPage(1);
            }}
          >
            Clear filters
          </Button>
        </div>
        <p className="muted text-sm mb-4">
          Date filters apply to job delivery dates across every dashboard
          figure.
        </p>
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          <label className="field">
            <span>Job number</span>
            <input
              type="search"
              maxLength={200}
              placeholder="Search job number"
              value={draft.q}
              onChange={(e) => setDraft({ ...draft, q: e.target.value })}
            />
          </label>
          <label className="field">
            <span>Client</span>
            <select
              value={draft.customer_id}
              onChange={(e) =>
                setDraft({ ...draft, customer_id: e.target.value })
              }
            >
              <option value="">All clients</option>
              {d?.clients.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Job status</span>
            <select
              value={draft.status}
              onChange={(e) => setDraft({ ...draft, status: e.target.value })}
            >
              <option value="">All statuses</option>
              {["active", "hold", "completed", "cancelled"].map((status) => (
                <option key={status} value={status}>
                  {status === "hold"
                    ? "On hold"
                    : status[0].toUpperCase() + status.slice(1)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Department</span>
            <select
              value={draft.department}
              onChange={(e) =>
                setDraft({ ...draft, department: e.target.value })
              }
            >
              <option value="">All departments</option>
              {["production", "por", "site"].map((department) => (
                <option key={department} value={department}>
                  {department === "por"
                    ? "POR"
                    : department[0].toUpperCase() + department.slice(1)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Delivery from</span>
            <input
              type="date"
              value={draft.date_from}
              max={draft.date_to || undefined}
              onChange={(e) =>
                setDraft({ ...draft, date_from: e.target.value })
              }
            />
          </label>
          <label className="field">
            <span>Delivery to</span>
            <input
              type="date"
              value={draft.date_to}
              min={draft.date_from || undefined}
              onChange={(e) => setDraft({ ...draft, date_to: e.target.value })}
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 mt-4">
          <p className="muted text-sm">
            Date range filters delivery dates across all figures. Department
            matches stores issues; consumption shows that department's issues.
          </p>
          <Button type="submit" disabled={invalidRange}>
            Apply filters
          </Button>
        </div>
        {invalidRange && (
          <p role="alert" className="text-destructive mt-3">
            Delivery from must be on or before delivery to.
          </p>
        )}
      </form>
      {query.error ? (
        <div className="empty-state" role="alert">
          <h2>Unable to load dashboard</h2>
          <p>{query.error.message}</p>
          <Button onClick={() => void query.refetch()}>Retry dashboard</Button>
        </div>
      ) : query.isPending || !d ? (
        <div role="status" aria-label="Loading management dashboard">
          <div className="skeleton h-24 rounded-xl mb-5" />
          <div className="skeleton h-64 rounded-xl" />
        </div>
      ) : (
        <div className="dashboard-content">
          <div className="dashboard-report-bar">
            <p className="dashboard-snapshot" role="status">
              <span className="dashboard-live-dot" aria-hidden="true" />
              Last refreshed {timestamp(d.generated_at)} IST
            </p>
            <div className="dashboard-report-facts">
              <Link
                to={href("all")}
                aria-label={`Total orders: ${d.total_orders}`}
              >
                <strong>{d.total_orders}</strong> total orders
              </Link>
              <Link to={href("hold")} aria-label={`Jobs on hold: ${d.hold}`}>
                <strong>{d.hold}</strong> on hold
              </Link>
              <Link
                to={href("all")}
                aria-label={`Total PO value: ${money(d.total_po_value)}`}
              >
                <strong>{money(d.total_po_value)}</strong> total PO value
              </Link>
              <Link
                to={href("completed")}
                aria-label={`Completed jobs: ${d.completed}`}
              >
                <strong>{d.completed}</strong> completed
              </Link>
              {can("jobs") && (
                <Link to="/jobs">
                  View jobs <ArrowUpRight size={13} />
                </Link>
              )}
            </div>
          </div>

          <section className="dashboard-order-book" aria-label="Order summary">
            <div className="dashboard-kpi-grid">
              {metric(
                "Orders on hand",
                money(d.orders_on_hand.value),
                "orders_on_hand",
                `${d.orders_on_hand.count} pending orders`,
              )}
              {metric(
                "Past delivery date",
                d.delayed,
                "delayed_jobs",
                "Pending orders due before today",
              )}
              {metric("Active jobs", d.active, "active")}
              {metric(
                "Due this month",
                d.due_this_month.count,
                "due_this_month",
                `${money(d.due_this_month.value)} pending`,
              )}
            </div>
            <p className="dashboard-footnote">
              Orders on hand exclude completed, cancelled and dispatched jobs.
            </p>
          </section>
          <div
            className="dashboard-attention"
            aria-label="Operational exceptions"
          >
            <strong>
              {d.delayed || d.hold || d.unscheduled.count
                ? "Needs attention"
                : "Operations checks"}
            </strong>
            <Link
              to={href("delayed_jobs")}
              className={
                d.delayed
                  ? "attention-item attention-overdue"
                  : "attention-item"
              }
            >
              <strong>{d.delayed}</strong> past delivery date{" "}
              <ArrowUpRight size={13} />
            </Link>
            <Link className="attention-item" to={href("hold")}>
              <strong>{d.hold}</strong> jobs on hold <ArrowUpRight size={13} />
            </Link>
            <Link className="attention-item" to={href("unscheduled")}>
              <strong>{d.unscheduled.count}</strong> without delivery dates{" "}
              <ArrowUpRight size={13} />
            </Link>
          </div>
          <PriorityJobs
            data={d}
            canOpenJobs={can("jobs")}
            canViewProduction={can("production")}
            href={href}
          />
          <div className="dashboard-insights-grid">
            <OrderValues
              jobs={d.all_jobs}
              canOpenJobs={can("jobs")}
              listHref={href("all")}
            />
            <div className="dashboard-planning-column">
              <MonthlyDeliveries
                months={d.due_by_month}
                summary={
                  <>
                    <div className="dashboard-delivery-summary">
                      {sectionLink("due_this_month", d.due_this_month)}
                      {sectionLink("due_next_month", d.due_next_month)}
                      {sectionLink(
                        "due_after_next_month",
                        d.due_after_next_month,
                      )}
                    </div>
                    <div className="dashboard-delivery-notes">
                      <Link className="text-link" to={href("overdue")}>
                        {d.overdue.count} due before this month /{" "}
                        {money(d.overdue.value)}
                      </Link>
                      <Link className="text-link" to={href("unscheduled")}>
                        {d.unscheduled.count} unscheduled /{" "}
                        {money(d.unscheduled.value)}
                      </Link>
                    </div>
                  </>
                }
              />
              <section className="chart-card min-w-0">
                <div className="card-title-row mb-4">
                  <h2>Job status distribution</h2>
                  <span className="muted text-sm">{d.total_orders} jobs</span>
                </div>
                {d.total_orders ? (
                  <div className="dashboard-status-mix">
                    <div className="dashboard-status-donut">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={d.status_distribution}
                            dataKey="count"
                            nameKey="status"
                            innerRadius="63%"
                            outerRadius="92%"
                            stroke="var(--surface)"
                            strokeWidth={3}
                            isAnimationActive={false}
                          >
                            {d.status_distribution.map((item) => (
                              <Cell
                                key={item.status}
                                fill={statusColors[item.status] ?? "#8793a0"}
                              />
                            ))}
                          </Pie>
                          <Tooltip contentStyle={tooltipStyle} />
                        </PieChart>
                      </ResponsiveContainer>
                      <div className="dashboard-donut-total" aria-hidden="true">
                        <strong>{d.total_orders}</strong>
                        <span>Jobs</span>
                      </div>
                    </div>
                    <div className="dashboard-status-legend">
                      {d.status_distribution.map((item) => (
                        <Link
                          key={item.status}
                          to={href(item.status)}
                          className="status-legend-row"
                        >
                          <span className="status-legend-name">
                            <i
                              style={{
                                background:
                                  statusColors[item.status] ?? "#8793a0",
                              }}
                            />
                            {item.status.replaceAll("_", " ")}
                          </span>
                          <strong>{item.count}</strong>
                        </Link>
                      ))}
                    </div>
                  </div>
                ) : (
                  <EmptyState
                    title="No matching jobs"
                    description="Adjust the filters or add jobs to see their status distribution."
                  />
                )}
              </section>
            </div>
          </div>
          {can("production") && (
            <section
              className="dashboard-production"
              aria-label="Production overview"
            >
              <div className="card-title-row mb-4">
                <h2>Production overview</h2>
                <span className="muted text-sm">
                  {can("production") && (
                    <Link className="text-link" to="/production">
                      Open production board <ArrowUpRight size={13} />
                    </Link>
                  )}
                </span>
              </div>
              <div className="grid lg:grid-cols-3 gap-5">
                {(["not_taken_up", "planned", "in_production"] as const).map(
                  (key) => (
                    <section
                      key={key}
                      className={`panel section-card dashboard-production-card production-${key}`}
                    >
                      <div className="card-title-row">
                        <h3>{labels[key]}</h3>
                        <Link
                          className="text-link"
                          to={href(key)}
                          aria-label={`View ${labels[key]}`}
                        >
                          {d[key].count} jobs
                        </Link>
                      </div>
                      <p className="font-semibold mt-3 mb-4">
                        {money(d[key].value)}
                      </p>
                      {d[key].jobs.length ? (
                        <ul className="space-y-3">
                          {d[key].jobs.slice(0, 5).map((job) => (
                            <li
                              key={job.id}
                              className="flex flex-wrap justify-between gap-2 text-sm"
                            >
                              {jobLink(job)}
                              <span className="muted break-words">
                                {job.customer_name}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="muted text-sm">
                          No matching jobs in this production state.
                        </p>
                      )}
                      {d[key].count > 5 && (
                        <Link
                          className="text-link inline-block mt-4"
                          to={href(key)}
                        >
                          View all {d[key].count} jobs
                        </Link>
                      )}
                    </section>
                  ),
                )}
              </div>
              {d.production_finished.count > 0 && (
                <p className="muted text-sm mt-3">
                  <Link className="text-link" to={href("production_finished")}>
                    {d.production_finished.count} jobs /{" "}
                    {money(d.production_finished.value)} have finished
                    production and await job closure.
                  </Link>
                </p>
              )}
            </section>
          )}
          {can("production") && (
            <section
              className="dashboard-performance"
              aria-label="Production performance"
            >
              <h2 className="mb-4">Production performance</h2>
              <div className="grid md:grid-cols-3 gap-4">
                {sectionLink(
                  "completed_last_month_dispatched",
                  d.completed_last_month_dispatched,
                )}
                {sectionLink("completed_this_month", d.completed_this_month)}
                {sectionLink("in_production", d.in_production)}
              </div>
              <p className="muted text-sm mt-3">
                Monthly figures use recorded completion dates. Last month's
                output includes jobs completed and dispatched in that month.{" "}
                {d.completion_date_unknown > 0
                  ? `${d.completion_date_unknown} completed jobs have no recorded completion date and are excluded from monthly performance.`
                  : ""}
              </p>
            </section>
          )}
          <div className="dashboard-bottom-grid">
            <section
              className="panel section-card dashboard-records"
              aria-label="Dashboard job records"
              id="dashboard-records"
            >
              <div className="card-title-row mb-4">
                <div>
                  <h2 ref={heading} className="scroll-mt-24">
                    {labels[view]}
                  </h2>
                  <p className="muted text-sm">
                    {view === "recent"
                      ? "10 most recently updated matching jobs"
                      : "Matching records behind the selected dashboard figure"}
                  </p>
                </div>
                <label className="field">
                  <span className="sr-only">Dashboard list</span>
                  <select
                    aria-label="Dashboard list"
                    value={view}
                    onChange={(e) => {
                      const next = new URLSearchParams(filterString);
                      next.set("view", e.target.value);
                      setParams(next);
                    }}
                  >
                    {Object.entries(labels).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <TableScroll label="Dashboard jobs">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Job number</th>
                      <th scope="col">Client</th>
                      <th scope="col">PO value</th>
                      <th scope="col">Delivery date</th>
                      <th scope="col">Job status</th>
                      {productionColumns && (
                        <>
                          <th scope="col">Current stages</th>
                          <th scope="col">Production progress</th>
                          {can("stores") && (
                            <th scope="col">Material issued</th>
                          )}
                          <th scope="col">Days since start</th>
                        </>
                      )}
                      {performanceColumns && (
                        <>
                          <th scope="col">Completed at (IST)</th>
                          <th scope="col">Dispatched at (IST)</th>
                        </>
                      )}
                      {view === "recent" && (
                        <th scope="col">Updated at (IST)</th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {paged.rows.map((job) => (
                      <tr key={job.id}>
                        <td>{jobLink(job)}</td>
                        <td>{job.customer_name}</td>
                        <td>{money(job.po_value)}</td>
                        <td>{date(job.delivery_date)}</td>
                        <td>
                          <StatusBadge status={job.status} />
                        </td>
                        {productionColumns && (
                          <>
                            <td>
                              {job.current_stages.join(", ") ||
                                "No stage in progress"}
                            </td>
                            <td>
                              {job.stages_total ? (
                                <>
                                  <progress
                                    aria-label={`${job.job_number} production progress`}
                                    value={job.progress_percent}
                                    max={100}
                                    className="w-28 accent-red-600"
                                  />
                                  <span className="block text-sm">
                                    {job.stages_done}/{job.stages_total} stages
                                    / {job.progress_percent}%
                                  </span>
                                </>
                              ) : (
                                "No stages recorded"
                              )}
                            </td>
                            {can("stores") && (
                              <td>
                                {job.material_consumption.length
                                  ? job.material_consumption.map((item) => (
                                      <span className="block" key={item.unit}>
                                        {item.quantity} {item.unit}
                                      </span>
                                    ))
                                  : "No issues recorded"}
                              </td>
                            )}
                            <td>{job.days_since_started ?? "Not started"}</td>
                          </>
                        )}
                        {performanceColumns && (
                          <>
                            <td>{timestamp(job.completed_at)}</td>
                            <td>{timestamp(job.dispatched_at)}</td>
                          </>
                        )}
                        {view === "recent" && (
                          <td>{timestamp(job.updated_at)}</td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
              {!rows.length && (
                <EmptyState
                  title="No matching jobs in this list"
                  description="Choose another dashboard list or adjust the filters."
                />
              )}
              <Pagination
                label="Dashboard jobs"
                total={rows.length}
                page={page}
                size={size}
                onPage={setPage}
                onSize={(value) => {
                  setSize(value);
                  setPage(1);
                }}
              />
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
