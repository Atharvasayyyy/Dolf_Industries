import type { ReactNode } from "react";
import { CalendarDays } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ManagementDashboard } from "../../lib/types";

type DeliveryMonth = ManagementDashboard["due_by_month"][number];
const monthDate = (month: string) => new Date(`${month}-01T00:00:00Z`);
const monthLabel = (month: string, full = false) =>
  new Intl.DateTimeFormat("en-IN", {
    month: full ? "long" : "short",
    ...(full ? { year: "numeric" as const } : {}),
    timeZone: "UTC",
  }).format(monthDate(month));
const periodLabel = (month: string) =>
  new Intl.DateTimeFormat("en-IN", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(monthDate(month));

function DeliveryTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: { payload?: DeliveryMonth }[];
}) {
  const month = payload?.[0]?.payload;
  if (!active || !month) return null;
  return (
    <div className="chart-tooltip">
      <p className="chart-tooltip-title">{monthLabel(month.month, true)}</p>
      <div className="chart-tooltip-row">
        <span>Pending jobs</span>
        <strong>{month.count.toLocaleString("en-IN")}</strong>
      </div>
      {month.count === 0 && (
        <p className="chart-tooltip-empty">No deliveries scheduled</p>
      )}
    </div>
  );
}

export function MonthlyDeliveries({
  months,
  summary,
}: {
  months: DeliveryMonth[];
  summary?: ReactNode;
}) {
  const hasDeliveries = months.some((month) => month.count > 0);
  const period = months.length
    ? `${periodLabel(months[0].month)} – ${periodLabel(months[months.length - 1].month)}`
    : "Next 12 months";
  return (
    <section
      className="chart-card dashboard-monthly"
      aria-label="Monthly delivery overview"
    >
      <div className="monthly-delivery-heading">
        <div>
          <h2>Monthly delivery overview</h2>
          <p className="muted text-sm">Pending jobs by delivery month</p>
        </div>
        <span className="delivery-chart-period">
          <CalendarDays size={14} aria-hidden="true" />
          {period}
        </span>
      </div>
      {hasDeliveries ? (
        <>
          <div className="dashboard-delivery-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={months}
                margin={{ top: 12, right: 8, left: 0, bottom: 0 }}
                barCategoryGap="20%"
                accessibilityLayer
              >
                <CartesianGrid
                  vertical={false}
                  stroke="var(--line)"
                  strokeDasharray="3 6"
                  strokeOpacity={0.75}
                />
                <XAxis
                  dataKey="month"
                  tickFormatter={(month) => monthLabel(String(month))}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={14}
                  interval="preserveStartEnd"
                  tickMargin={12}
                  height={34}
                  tick={{ fontSize: 11, fill: "var(--muted)" }}
                />
                <YAxis
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  width={28}
                  tickMargin={8}
                  tickCount={5}
                  domain={[
                    0,
                    (maximum: number) => Math.max(4, Math.ceil(maximum * 1.2)),
                  ]}
                  tick={{ fontSize: 11, fill: "var(--muted)" }}
                />
                <Tooltip
                  content={<DeliveryTooltip />}
                  cursor={false}
                  offset={12}
                  wrapperStyle={{ outline: "none" }}
                />
                <Bar
                  dataKey="count"
                  name="Pending jobs"
                  fill="var(--accent)"
                  radius={[2, 2, 0, 0]}
                  maxBarSize={30}
                  activeBar={{ fill: "var(--accent-strong)" }}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <ul className="sr-only" aria-label="Monthly delivery counts">
            {months.map((month) => (
              <li key={month.month}>
                {monthLabel(month.month, true)}: {month.count} pending{" "}
                {month.count === 1 ? "job" : "jobs"}
              </li>
            ))}
          </ul>
          <div className="delivery-chart-footer">
            <span className="delivery-chart-key">
              <span className="legend-dot" aria-hidden="true" />
              Pending jobs
            </span>
            <span>Scheduled delivery dates only</span>
          </div>
        </>
      ) : (
        <div className="delivery-empty">
          <CalendarDays size={22} aria-hidden="true" />
          <div>
            <h3>No upcoming deliveries</h3>
            <p>Jobs appear here once their delivery dates are scheduled.</p>
          </div>
        </div>
      )}
      {summary && <div className="delivery-summary-content">{summary}</div>}
    </section>
  );
}
