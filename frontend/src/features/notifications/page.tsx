import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AlertTriangle, CalendarClock, Package, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../../lib/api";
import type { Notification, Page } from "../../lib/types";
import { date } from "../../lib/format";
import { WorkspaceSummary } from "../../components/workspace-summary";
import { PageHeader } from "../../components/page-header";
import { Button } from "../../components/ui/button";
import { EmptyState } from "../../components/empty-state";
import { Pagination } from "../../components/pagination";
import { usePermissions } from "../../hooks/usePermissions";

export default function Notifications() {
  const { can } = usePermissions();
  const allowed = can("dashboard");
  const storesAllowed = can("stores");
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [notice, setNotice] = useState("");
  const query = useQuery({placeholderData:keepPreviousData,
    queryKey: ["notifications",page,size,search,kind],
    queryFn: () => api<Page<Notification>>(`/notifications?page=${page}&page_size=${size}&q=${encodeURIComponent(search)}&kind=${kind}`),
    enabled: allowed,
    staleTime: 30000,
  });
  // Refresh replaces this snapshot; stable IDs also protect the list from repeated rows.
  const alerts = useMemo(
    () =>
      [
        ...new Map((query.data?.items ?? []).map((item) => [item.id, item])).values(),
      ].filter(
        (item) =>
          item.kind === "delayed" ||
          item.kind === "due" ||
          (item.kind === "stock" && storesAllowed),
      ),
    [query.data, storesAllowed],
  );
  const rows = alerts.filter(
    (item) =>
      (!kind || item.kind === kind) &&
      `${item.job_number ?? ""} ${item.customer_name ?? ""} ${item.title} ${item.message}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const paged = {rows};
  async function refresh() {
    setNotice("");
    const result = await query.refetch();
    if (!result.error) setNotice("Notifications refreshed.");
  }
  return (
    <>
      <PageHeader
        title="Notification centre"
        subtitle="Current delivery alerts from your existing jobs"
      >
        {allowed && (
          <Button
            variant="outline"
            disabled={query.isFetching}
            onClick={() => void refresh()}
          >
            <RefreshCw size={16} />
            {query.isFetching ? "Refreshing..." : "Refresh notifications"}
          </Button>
        )}
      </PageHeader>
      {!allowed ? (
        <EmptyState
          title="Notification access is not assigned"
          description="Ask your administrator for Dashboard view permission."
        />
      ) : query.error ? (
        <div className="empty-state" role="alert">
          <h2>Unable to load notifications</h2>
          <p>{query.error.message}</p>
          <Button onClick={() => void refresh()}>Retry notifications</Button>
        </div>
      ) : query.isPending ? (
        <div
          className="space-y-4"
          role="status"
          aria-label="Loading notifications"
        >
          <div className="skeleton h-24 rounded-xl" />
          <div className="skeleton h-24 rounded-xl" />
        </div>
      ) : (
        <>
          <WorkspaceSummary
            label="Notification totals"
            items={[
              {
                label: "All alerts",
                value: Number(query.data?.summary?.all ?? 0),
                icon: Package,
                selected: kind === "",
                onSelect: () => {
                  setKind("");
                  setPage(1);
                },
                note: "Current workspace alerts",
              },
              {
                label: "Delayed jobs",
                value: Number(query.data?.summary?.delayed ?? 0),
                icon: AlertTriangle,
                selected: kind === "delayed",
                onSelect: () => {
                  setKind("delayed");
                  setPage(1);
                },
                note: "Past their delivery date",
              },
              {
                label: "Jobs due soon",
                value: Number(query.data?.summary?.due ?? 0),
                icon: CalendarClock,
                selected: kind === "due",
                onSelect: () => {
                  setKind("due");
                  setPage(1);
                },
                note: "Upcoming delivery commitments",
              },
            ]}
          />
          <section
            className="panel section-card"
            aria-label="Notification list"
          >
            <div className="card-title-row mb-4">
              <div>
                <h2>Delivery notifications</h2>
                <p className="muted text-sm">{query.data?.total ?? 0} matching alerts</p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                disabled={!search && !kind}
                onClick={() => {
                  setSearch("");
                  setKind("");
                  setPage(1);
                }}
              >
                Clear filters
              </Button>
            </div>
            <div className="grid sm:grid-cols-2 gap-4 mb-5">
              <label className="field">
                <span>Search notifications</span>
                <input
                  type="search"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Job number, client or description"
                />
              </label>
              <label className="field">
                <span>Notification type</span>
                <select
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All types</option>
                  <option value="delayed">Delayed jobs</option>
                  <option value="due">Jobs due soon</option>
                  {storesAllowed &&
                    alerts.some((item) => item.kind === "stock") && (
                      <option value="stock">Existing stock alerts</option>
                    )}
                </select>
              </label>
            </div>
            <p className="muted text-sm mb-5">
              Job alerts use the existing overdue and next-seven-day rules.
              Read/unread tracking is not supported by the current API. For job
              alerts, the created date reflects the source job's last update.
            </p>
            <div className="space-y-4">
              {paged.rows.map((item) => {
                const jobAlert = item.kind !== "stock";
                const canOpen = jobAlert ? can("jobs") : storesAllowed;
                const Icon =
                  item.kind === "delayed"
                    ? AlertTriangle
                    : item.kind === "due"
                      ? CalendarClock
                      : Package;
                return (
                  <article
                    key={item.id}
                    className="panel section-card"
                    aria-label={`${item.title} ${item.job_number ?? ""}`.trim()}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={`p-2 rounded-lg shrink-0 ${item.kind === "delayed" ? "bg-[var(--danger-soft)] text-[var(--danger)]" : "bg-[var(--warning-soft)] text-[var(--warning)]"}`}
                      >
                        <Icon size={20} aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="card-title-row">
                          <div>
                            <span className="soft-label">
                              {item.kind === "delayed"
                                ? "Delayed job"
                                : item.kind === "due"
                                  ? "Job due soon"
                                  : "Existing stock alert"}
                            </span>
                            <h3 className="mt-2">{item.title}</h3>
                          </div>
                          <time
                            className="muted text-xs"
                            dateTime={item.created_at}
                          >
                            Created {date(item.created_at, true)} IST
                          </time>
                        </div>
                        <p className="mt-3 break-words">{item.message}</p>
                        {jobAlert && (
                          <dl className="grid sm:grid-cols-3 gap-4 mt-4">
                            <div>
                              <dt className="muted text-xs">Job number</dt>
                              <dd className="font-semibold break-words mt-1">
                                {item.job_number ?? "Not provided"}
                              </dd>
                            </div>
                            <div>
                              <dt className="muted text-xs">Client</dt>
                              <dd className="break-words mt-1">
                                {item.customer_name ?? "Not provided"}
                              </dd>
                            </div>
                            <div>
                              <dt className="muted text-xs">Delivery date</dt>
                              <dd className="mt-1">
                                {item.delivery_date
                                  ? date(item.delivery_date)
                                  : "Not scheduled"}
                              </dd>
                            </div>
                          </dl>
                        )}
                        {canOpen && (
                          <Link className="text-link mt-4" to={item.href}>
                            {jobAlert
                              ? `View job ${item.job_number ?? ""}`
                              : "View stores"}
                          </Link>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
            {!rows.length && (
              <EmptyState
                title={
                  search || kind
                    ? "No matching notifications"
                    : "No active notifications"
                }
                description={
                  search || kind
                    ? "Try clearing the search or notification type filter."
                    : "Alerts will appear when existing backend rules identify delayed or upcoming jobs."
                }
              />
            )}
            <Pagination
              total={query.data?.total ?? 0}
              page={page}
              size={size}
              onPage={setPage}
              onSize={(value) => {
                setSize(value);
                setPage(1);
              }}
              label="Notifications"
            />
          </section>
          {notice && (
            <p role="status" className="muted text-sm mt-4">
              {notice}
            </p>
          )}
        </>
      )}
    </>
  );
}
