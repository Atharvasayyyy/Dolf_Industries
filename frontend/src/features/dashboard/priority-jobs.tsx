import "./priority-jobs.css";
import { Link } from "react-router-dom";
import { ArrowUpRight, CheckCircle2 } from "lucide-react";
import type { DashboardJob, ManagementDashboard } from "../../lib/types";
import { date } from "../../lib/format";

export function PriorityJobs({
  data,
  canOpenJobs,
  canViewProduction,
  href,
}: {
  data: ManagementDashboard;
  canOpenJobs: boolean;
  canViewProduction: boolean;
  href: (view: string) => string;
}) {
  const candidates: { job: DashboardJob; reason: string; urgent?: boolean }[] =
    [
      ...(data.delayed_jobs?.jobs ?? []).map((job) => ({
        job,
        reason: "Past delivery date",
        urgent: true,
      })),
      ...data.orders_on_hand.jobs
        .filter((job) => job.status === "hold")
        .map((job) => ({ job, reason: "On hold" })),
      ...(canViewProduction
        ? data.orders_on_hand.jobs
            .filter((job) => job.production_blockers?.length)
            .map((job) => ({
              job,
              reason: job.production_blockers!.join(" · "),
            }))
        : []),
      ...data.unscheduled.jobs.map((job) => ({
        job,
        reason: "Delivery date missing",
      })),
      ...(canViewProduction
        ? data.production_finished.jobs.map((job) => ({
            job,
            reason: "Production finished · awaiting closure",
          }))
        : []),
    ];
  const seen = new Set<string>();
  const rows = candidates
    .filter(({ job }) => {
      if (seen.has(job.id)) return false;
      seen.add(job.id);
      return true;
    })
    .slice(0, 5);
  return (
    <section
      className="panel dashboard-priorities"
      aria-label="Action required"
    >
      <div className="card-title-row">
        <div>
          <h2>Action required</h2>
          <p className="muted text-sm">
            Priority jobs from your current filters · each job appears once
          </p>
        </div>
        <Link className="text-link" to={href("orders_on_hand")}>
          All pending jobs <ArrowUpRight size={14} />
        </Link>
      </div>
      {rows.length ? (
        <ul className="dashboard-priority-list">
          {rows.map(({ job, reason, urgent }) => {
            const days = job.delivery_date
              ? Math.round(
                  (Date.parse(job.delivery_date) - Date.parse(data.as_of)) /
                    86400000,
                )
              : null;
            return (
              <li key={job.id}>
                <div className="dashboard-priority-job">
                  {canOpenJobs ? (
                    <Link
                      className="text-link font-semibold"
                      to={`/jobs/${job.id}`}
                    >
                      {job.job_number}
                    </Link>
                  ) : (
                    <strong>{job.job_number}</strong>
                  )}
                  <span className="muted">{job.customer_name}</span>
                </div>
                <span
                  className={
                    urgent
                      ? "dashboard-priority-reason is-urgent"
                      : "dashboard-priority-reason"
                  }
                >
                  {reason}
                </span>
                <div className="dashboard-priority-date">
                  <span>
                    {job.delivery_date
                      ? date(job.delivery_date)
                      : "Not scheduled"}
                  </span>
                  <small className="muted">
                    {days === null
                      ? "Set a delivery date"
                      : days < 0
                        ? `${Math.abs(days)} days overdue`
                        : days === 0
                          ? "Due today"
                          : `Due in ${days} days`}
                  </small>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="dashboard-priorities-clear">
          <CheckCircle2 size={20} />
          <div>
            <strong>No priority exceptions</strong>
            <p className="muted">
              No overdue, held or unscheduled jobs, recorded production
              blockers, or jobs awaiting closure match these filters.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
