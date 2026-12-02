import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, test, vi } from "vitest";
import Quality from "./features/quality/page";
import Production from "./features/production/page";
import { WorkspaceSummary } from "./components/workspace-summary";

const mocks = vi.hoisted(() => ({ api: vi.fn(), send: vi.fn() }));
vi.mock("./lib/api", () => ({ api: mocks.api, send: mocks.send }));
vi.mock("./hooks/usePermissions", () => ({usePermissions:()=>({can:()=>true})}));
const clients: QueryClient[] = [];
function open(page: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  clients.push(client);
  return render(
    <MemoryRouter
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <QueryClientProvider client={client}>{page}</QueryClientProvider>
    </MemoryRouter>,
  );
}
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((client) => client.clear());
  vi.resetAllMocks();
});

test("shared summaries retain filtering and expose selection without fabricated loading values", () => {
  const select = vi.fn();
  const items = [
    {
      label: "Planned",
      value: 4,
      selected: true,
      onSelect: select,
      note: "View production jobs",
    },
  ];
  const view = render(
    <WorkspaceSummary label="Production summary" items={items} loading />,
  );
  const button = screen.getByRole("button");
  expect(button).toBeDisabled();
  expect(button).toHaveTextContent("—");
  expect(button).not.toHaveTextContent("4");
  view.rerender(<WorkspaceSummary label="Production summary" items={items} />);
  expect(button).toHaveAttribute("aria-pressed", "true");
  expect(button).toHaveTextContent("4");
  fireEvent.click(button);
  expect(select).toHaveBeenCalledOnce();
});

test("Quality distinguishes pending data, connection failure, retry and a real empty result", async () => {
  mocks.api.mockImplementation(() => new Promise(() => {}));
  const view = open(<Quality />);
  expect(
    screen.getByRole("status", { name: "Loading quality records" }),
  ).toBeInTheDocument();
  expect(
    within(screen.getByRole("region", { name: "Quality summary" })).queryByText(
      "0",
    ),
  ).toBeNull();
  view.unmount();
  mocks.api.mockRejectedValue(new Error("Quality connection unavailable"));
  open(<Quality />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Quality connection unavailable",
  );
  expect(
    screen.queryByText("No job tags available for inspection."),
  ).toBeNull();
  mocks.api.mockResolvedValue([]);
  fireEvent.click(
    screen.getByRole("button", { name: "Retry quality records" }),
  );
  expect(
    await screen.findByText("No job tags available for inspection."),
  ).toBeInTheDocument();
  expect(
    within(
      screen.getByRole("region", { name: "Quality summary" }),
    ).getAllByText("0"),
  ).toHaveLength(5);
  expect(mocks.send).not.toHaveBeenCalled();
});

test("production cards filter the existing planning board and job selection preserves the read workflow", async () => {
  mocks.api.mockImplementation(async (path: string) => {
    if (path === "/production/jobs")
      return [
        {
          job_id: "job-1",
          status: "in_production",
          current_stage: "Welding",
          material_consumed: "4 kg",
          days_since_started: 2,
        },
      ];
    if (path === "/jobs?page_size=100")
      return {
        items: [
          { id: "job-1", job_number: "DOLF-001", customer_name: "Client A" },
        ],
      };
    if (path === "/production/jobs/job-1/tags") return { tags: [] };
    return [];
  });
  open(<Production />);
  await screen.findByRole("button", { name: /DOLF-001/ });
  const summary = screen.getByRole("region", { name: "Production summary" });
  fireEvent.click(within(summary).getByRole("button", { name: /Planned/ }));
  expect(
    screen.getByRole("combobox", { name: "Production board status" }),
  ).toHaveValue("planned");
  expect(screen.queryByRole("button", { name: /DOLF-001/ })).toBeNull();
  fireEvent.click(
    within(summary).getByRole("button", { name: /In production/ }),
  );
  expect(
    screen.getByRole("combobox", { name: "Production board status" }),
  ).toHaveValue("in_production");
  fireEvent.click(screen.getByRole("button", { name: /DOLF-001/ }));
  await waitFor(() => expect(mocks.api).toHaveBeenCalledWith("/production/jobs/job-1/tags"));
  expect(await screen.findByText("No equipment tags")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /DOLF-001/ })).toHaveAttribute("aria-pressed", "true");
  expect(mocks.send).not.toHaveBeenCalled();
});
