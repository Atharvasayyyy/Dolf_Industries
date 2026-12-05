import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type {
  DashboardJob,
  ManagementDashboard,
  ManagementSection,
} from "../../lib/types";
import Dashboard from "./overview";

const mocks = vi.hoisted(() => ({ api: vi.fn(), can: vi.fn() }));
vi.mock("../../lib/api", () => ({ api: mocks.api }));
vi.mock("../../hooks/usePermissions", () => ({
  usePermissions: () => ({ can: mocks.can }),
}));
vi.mock("recharts", async (original) => ({
  ...(await original<typeof import("recharts")>()),
  ResponsiveContainer: () => <div aria-label="Dashboard chart" />,
}));
const jobs: DashboardJob[] = Array.from({ length: 25 }, (_, index) => ({
  id: `job-${index}`,
  job_number: `JOB-${index + 1}`,
  customer_id: "client-1",
  customer_name: "Client A",
  po_number: "PO-1",
  po_value: "1000.10",
  payment_terms: null,
  invoiced_total: "0.00",
  invoice_count: 0,
  balance_not_invoiced: "1000.10",
  status: index === 0 ? "completed" : "active",
  delivery_date: "2027-01-02",
  updated_at: "2026-12-02T10:00:00Z",
  dispatched_at: null,
  completed_at: index === 0 ? "2026-12-01T10:00:00Z" : null,
  production_state: "in_production",
  current_stages: ["Welding"],
  material_consumption: [
    { unit: "kg", quantity: "2.000" },
    { unit: "nos", quantity: "3.000" },
  ],
  days_since_started: 7,
  stages_done: 1,
  stages_total: 4,
  progress_percent: 25,
}));
const section = (
  rows: DashboardJob[],
  value = "1000.10",
): ManagementSection => ({ jobs: rows, count: rows.length, value });
function snapshot(): ManagementDashboard {
  return {
    // Deliberately different from row counts: the UI must use authoritative server totals.
    total_orders: 999,
    total_po_value: "123456.78",
    active: 888,
    hold: 7,
    completed: 1,
    cancelled: 0,
    delayed: 0,
    orders_on_hand: section(jobs.slice(1)),
    due_this_month: section([], "0"),
    due_next_month: section(jobs.slice(1)),
    due_after_next_month: section([], "0"),
    overdue: section([], "0"),
    unscheduled: section([], "0"),
    not_taken_up: section([], "0"),
    planned: section([], "0"),
    in_production: section(jobs.slice(1)),
    production_finished: section([], "0"),
    completed_last_month_dispatched: section([], "0"),
    completed_this_month: section([jobs[0]]),
    completion_date_unknown: 1,
    all_jobs: jobs,
    recent_jobs: jobs.slice(0, 10),
    status_distribution: [
      { status: "active", count: 888, value: "120000.00" },
      { status: "completed", count: 1, value: "3456.78" },
    ],
    due_by_month: [{ month: "2027-01", count: 24, value: "24002.40" }],
    production_status: [],
    order_value_by_due_month: [],
    clients: [{ id: "client-1", name: "Client A" }],
    departments: ["production", "por", "site"],
    as_of: "2026-12-02",
    generated_at: "2026-12-02T10:00:00Z",
  };
}
const clients: QueryClient[] = [];
function Location() {
  return <output aria-label="Current location">{useLocation().search}</output>;
}
function renderPage(path = "/") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  clients.push(client);
  return render(
    <MemoryRouter
      initialEntries={[path]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <QueryClientProvider client={client}>
        <Dashboard />
        <Location />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}
beforeEach(() => {
  mocks.api.mockReset().mockResolvedValue(snapshot());
  mocks.can
    .mockReset()
    .mockImplementation(
      (module: string, action = "view") =>
        ["jobs", "production", "stores"].includes(module) && action === "view",
    );
});
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((client) => client.clear());
});

test("uses backend totals and one aggregate API, and each KPI opens the corresponding list", async () => {
  renderPage();
  await screen.findByRole("region", { name: "Order summary" });
  expect(
    screen.getByRole("link", { name: "Total orders: 999" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "Total PO value: ₹1,23,456.78" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "Active jobs: 888" }),
  ).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "New job" })).toBeNull();
  expect(
    screen.getByText(/1 completed jobs have no recorded completion date/),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole("link", { name: "Total orders: 999" }));
  expect(screen.getByRole("combobox", { name: "Dashboard list" })).toHaveValue(
    "all",
  );
  expect(
    within(screen.getByRole("region", { name: "Dashboard jobs" })).getAllByRole(
      "row",
    ),
  ).toHaveLength(21);
  fireEvent.click(
    screen.getByRole("button", { name: "Next dashboard jobs page" }),
  );
  expect(
    within(screen.getByRole("region", { name: "Dashboard jobs" })).getAllByRole(
      "row",
    ),
  ).toHaveLength(6);
  fireEvent.click(screen.getByRole("link", { name: "Active jobs: 888" }));
  expect(screen.getByRole("combobox", { name: "Dashboard list" })).toHaveValue(
    "active",
  );
  expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
  expect(mocks.api).toHaveBeenCalledTimes(1);
  expect(mocks.api).toHaveBeenCalledWith("/dashboards/management");
});

test("filters are submitted to the server together and persist when selecting a KPI", async () => {
  renderPage();
  await screen.findByRole("region", { name: "Order summary" });
  expect(screen.getByRole("button", { name: "Filters" })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  fireEvent.click(screen.getByRole("button", { name: "Filters" }));
  expect(screen.getByRole("form", { name: "Dashboard filters" })).toBeVisible();
  fireEvent.change(screen.getByLabelText("Job number"), {
    target: { value: "JOB-2" },
  });
  fireEvent.change(screen.getByLabelText("Client"), {
    target: { value: "client-1" },
  });
  fireEvent.change(screen.getByLabelText("Job status"), {
    target: { value: "active" },
  });
  fireEvent.change(screen.getByLabelText("Department"), {
    target: { value: "production" },
  });
  fireEvent.change(screen.getByLabelText("Delivery from"), {
    target: { value: "2027-01-01" },
  });
  fireEvent.change(screen.getByLabelText("Delivery to"), {
    target: { value: "2027-01-31" },
  });
  expect(mocks.api).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
  await waitFor(() => expect(mocks.api).toHaveBeenCalledTimes(2));
  const path = mocks.api.mock.calls[1][0] as string;
  const params = new URLSearchParams(path.split("?")[1]);
  expect(Object.fromEntries(params)).toEqual({
    q: "JOB-2",
    customer_id: "client-1",
    status: "active",
    department: "production",
    date_from: "2027-01-01",
    date_to: "2027-01-31",
  });
  await screen.findByRole("region", { name: "Order summary" });
  fireEvent.click(screen.getByRole("link", { name: "Active jobs: 888" }));
  expect(screen.getByLabelText("Current location").textContent).toContain(
    "department=production",
  );
  expect(screen.getByLabelText("Current location").textContent).toContain(
    "view=active",
  );
  expect(mocks.api).toHaveBeenCalledTimes(2);
  fireEvent.change(screen.getByLabelText("Delivery from"), {
    target: { value: "2027-02-01" },
  });
  expect(screen.getByRole("button", { name: "Apply filters" })).toBeDisabled();
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Delivery from must be on or before delivery to",
  );
  fireEvent.click(screen.getByRole("button", { name: /Filters/ }));
  expect(screen.queryByRole("form", { name: "Dashboard filters" })).toBeNull();
  expect(
    screen.getByRole("link", { name: "Active jobs: 888" }),
  ).toBeInTheDocument();
});

test("overdue drill-down uses the server's daily overdue section and priorities deduplicate jobs", async () => {
  const data = snapshot();
  const late = {
    ...jobs[1],
    delivery_date: "2026-12-01",
    production_blockers: ["Materials pending"],
  };
  data.delayed = 1;
  data.delayed_jobs = section([late]);
  data.orders_on_hand = section([late]);
  data.unscheduled = section([late]);
  mocks.api.mockResolvedValue(data);
  renderPage("/?customer_id=client-1");
  const priorities = await screen.findByRole("region", {
    name: "Action required",
  });
  expect(within(priorities).getAllByRole("listitem")).toHaveLength(1);
  expect(within(priorities).getByText("1 days overdue")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("link", { name: "Past delivery date: 1" }));
  expect(screen.getByLabelText("Dashboard list")).toHaveValue("delayed_jobs");
  expect(screen.getByLabelText("Current location")).toHaveTextContent(
    "customer_id=client-1",
  );
  const table = screen.getByRole("region", { name: "Dashboard jobs" });
  expect(within(table).getAllByRole("row")).toHaveLength(2);
  expect(within(table).getByText(late.job_number)).toBeInTheDocument();
});

test("production list shows real stage progress, separate material units and no unauthorized job links", async () => {
  mocks.can.mockImplementation((module: string) =>
    ["production", "stores"].includes(module),
  );
  renderPage("/?view=in_production");
  const table = await screen.findByRole("region", { name: "Dashboard jobs" });
  expect(within(table).getAllByRole("progressbar")[0]).toHaveAttribute(
    "value",
    "25",
  );
  expect(within(table).getAllByText("Welding")).toHaveLength(20);
  expect(within(table).getAllByText("2.000 kg")).toHaveLength(20);
  expect(within(table).getAllByText("3.000 nos")).toHaveLength(20);
  expect(within(table).getAllByText("7")).toHaveLength(20);
  expect(within(table).queryByRole("link")).toBeNull();
});

test("loading and error states do not show fabricated zero metrics; retry and refresh work", async () => {
  mocks.api.mockImplementation(() => new Promise(() => {}));
  const view = renderPage();
  expect(
    screen.getByRole("status", { name: "Loading management dashboard" }),
  ).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Order summary" })).toBeNull();
  view.unmount();
  mocks.api.mockRejectedValue(new Error("Dashboard database unavailable"));
  renderPage();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Dashboard database unavailable",
  );
  expect(screen.queryByRole("region", { name: "Order summary" })).toBeNull();
  mocks.api.mockResolvedValue(snapshot());
  fireEvent.click(screen.getByRole("button", { name: "Retry dashboard" }));
  await screen.findByRole("region", { name: "Order summary" });
  const before = mocks.api.mock.calls.length;
  fireEvent.click(screen.getByRole("button", { name: "Refresh dashboard" }));
  await waitFor(() => expect(mocks.api).toHaveBeenCalledTimes(before + 1));
});
