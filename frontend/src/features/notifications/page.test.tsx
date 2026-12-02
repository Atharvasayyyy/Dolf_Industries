import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Notification } from "../../lib/types";
import Notifications from "./page";
const mocks = vi.hoisted(() => ({ api: vi.fn(), can: vi.fn() }));
vi.mock("../../lib/api", () => ({ api: mocks.api }));
vi.mock("../../hooks/usePermissions", () => ({
  usePermissions: () => ({ can: mocks.can }),
}));
const alert: Notification = {
  id: "job-1-delay",
  kind: "delayed",
  title: "Delayed job",
  message: "JOB-1 is delayed",
  href: "/jobs/job-1",
  created_at: "2026-12-01T10:00:00Z",
  job_number: "JOB-1",
  customer_name: "Client A",
  delivery_date: "2026-12-01",
  read: false,
};
function respond(rows:Notification[]) {
  mocks.api.mockImplementation(async(path:string)=>{
    const params=new URL(path,'http://local.test').searchParams;
    const visible=rows.filter(row=>row.kind!=='stock');
    const selected=visible.filter(row=>(!params.get('kind')||row.kind===params.get('kind'))&&`${row.job_number} ${row.customer_name} ${row.title} ${row.message}`.toLowerCase().includes((params.get('q')||'').toLowerCase()));
    const page=Number(params.get('page')||1),size=Number(params.get('page_size')||20);
    return {items:selected.slice((page-1)*size,page*size),total:selected.length,page,page_size:size,summary:{all:visible.length,delayed:visible.filter(row=>row.kind==='delayed').length,due:visible.filter(row=>row.kind==='due').length}};
  });
}
const clients: QueryClient[] = [];
function open() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  clients.push(client);
  return render(
    <MemoryRouter
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <QueryClientProvider client={client}>
        <Notifications />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}
beforeEach(() => {
  mocks.api.mockReset();respond([alert]);
  mocks.can
    .mockReset()
    .mockImplementation(
      (module: string) => module === "dashboard" || module === "jobs",
    );
});
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((client) => client.clear());
});

test("job alerts show all backend fields and stable refresh replaces duplicate records", async () => {
  respond([alert, { ...alert }]);
  open();
  await screen.findByRole("region", { name: "Notification list" });
  expect(screen.getAllByRole("article")).toHaveLength(1);
  expect(screen.getByText("JOB-1 is delayed")).toBeInTheDocument();
  expect(screen.getByText("Client A")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "View job JOB-1" })).toHaveAttribute(
    "href",
    "/jobs/job-1",
  );
  expect(document.querySelector("time")).toHaveAttribute(
    "datetime",
    alert.created_at,
  );
  expect(
    screen.getByText(/Read\/unread tracking is not supported/),
  ).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /mark.*read/i })).toBeNull();
  fireEvent.click(
    screen.getByRole("button", { name: "Refresh notifications" }),
  );
  expect(
    await screen.findByText("Notifications refreshed."),
  ).toBeInTheDocument();
  expect(screen.getAllByRole("article")).toHaveLength(1);
  expect(mocks.api).toHaveBeenCalledTimes(2);
});

test("supports filters and pagination, and only links to permitted modules", async () => {
  mocks.can.mockImplementation((module: string) => module === "dashboard");
  respond(
    Array.from({ length: 25 }, (_, index): Notification => ({
      ...alert,
      id: `id-${index}`,
      kind: index % 2 ? "due" : "delayed",
      job_number: `JOB-${index}`,
      customer_name: index % 2 ? "Client B" : "Client A",
    })).concat([{ ...alert, id: "stock", kind: "stock", href: "/stores" }]),
  );
  open();
  await screen.findByRole("region", { name: "Notification list" });
  await waitFor(()=>expect(screen.getAllByRole("article")).toHaveLength(20));
  expect(screen.queryByRole("link")).toBeNull();
  fireEvent.click(
    screen.getByRole("button", { name: "Next notifications page" }),
  );
  await waitFor(()=>expect(screen.getAllByRole("article")).toHaveLength(5));
  fireEvent.change(screen.getByLabelText("Notification type"), {
    target: { value: "due" },
  });
  await waitFor(()=>expect(screen.getAllByRole("article")).toHaveLength(12));
  expect(screen.getByText("Page 1 of 1")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Search notifications"), {
    target: { value: "unmatched" },
  });
  expect(await screen.findByText("No matching notifications")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  await waitFor(()=>expect(screen.getAllByRole("article")).toHaveLength(20));
  expect(
    within(screen.getByLabelText("Notification type")).queryByRole("option", {
      name: "Existing stock alerts",
    }),
  ).toBeNull();
});

test("shows loading, empty, error and retry states without fabricating alerts", async () => {
  mocks.api.mockImplementation(() => new Promise(() => {}));
  const view = open();
  expect(
    screen.getByRole("status", { name: "Loading notifications" }),
  ).toBeInTheDocument();
  expect(screen.queryByText("No active notifications")).toBeNull();
  view.unmount();
  mocks.api.mockRejectedValue(new Error("Notifications unavailable"));
  open();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Notifications unavailable",
  );
  respond([]);
  fireEvent.click(screen.getByRole("button", { name: "Retry notifications" }));
  expect(
    await screen.findByText("No active notifications"),
  ).toBeInTheDocument();
});

test("does not fetch notifications without dashboard permission", () => {
  mocks.can.mockReturnValue(false);
  open();
  expect(
    screen.getByText("Notification access is not assigned"),
  ).toBeInTheDocument();
  expect(mocks.api).not.toHaveBeenCalled();
});
