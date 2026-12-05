import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import {
  cleanup,
  fireEvent,
  render as renderView,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { exportSources } from "../../lib/export-access";
import Exports from "./page";
const mocks = vi.hoisted(() => ({ download: vi.fn(), can: vi.fn() }));
vi.mock("./download", () => ({ downloadExport: mocks.download }));
vi.mock("../../hooks/usePermissions", () => ({
  usePermissions: () => ({ can: mocks.can }),
}));
beforeEach(() => {
  mocks.download.mockReset().mockResolvedValue("invoices.csv");
  mocks.can
    .mockReset()
    .mockImplementation(
      (module: string, action: string) =>
        module === "invoices" && action === "export",
    );
});
const clients: QueryClient[] = [];
function render(node: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  clients.push(client);
  return renderView(
    <QueryClientProvider client={client}>{node}</QueryClientProvider>,
  );
}
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((client) => client.clear());
});

test("export-only user sees their permitted export and submits the corresponding filters and format", async () => {
  render(<Exports />);
  expect(
    screen.getByRole("region", { name: "Invoices export" }),
  ).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Jobs export" })).toBeNull();
  expect(
    screen.queryByRole("region", { name: "Stock transactions export" }),
  ).toBeNull();
  fireEvent.change(screen.getByLabelText("Invoices search"), {
    target: { value: "INV-21" },
  });
  fireEvent.change(screen.getByLabelText("File format"), {
    target: { value: "xlsx" },
  });
  mocks.download.mockResolvedValue("invoices.xlsx");
  fireEvent.click(
    screen.getByRole("button", { name: "Download invoices XLSX" }),
  );
  expect(
    await screen.findByText(/invoices[.]xlsx download started/),
  ).toBeInTheDocument();
  expect(mocks.download).toHaveBeenCalledWith(
    exportSources[1],
    "xlsx",
    "INV-21",
  );
});

test("view permissions do not grant export controls or trigger downloads", () => {
  mocks.can.mockImplementation(
    (_module: string, action = "view") => action === "view",
  );
  render(<Exports />);
  expect(screen.getByText("Export access is not assigned")).toBeInTheDocument();
  expect(screen.queryByRole("button")).toBeNull();
  expect(mocks.download).not.toHaveBeenCalled();
});

test("stock export sends supported filters and concurrent download buttons are disabled", async () => {
  mocks.can.mockReturnValue(true);
  let finish!: (value: string) => void;
  mocks.download.mockImplementation(
    () =>
      new Promise<string>((resolve) => {
        finish = resolve;
      }),
  );
  render(<Exports />);
  expect(screen.getAllByRole("searchbox")).toHaveLength(1);
  expect(
    screen.getByRole("button", { name: "Select accounts report" }),
  ).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Jobs search"), {
    target: { value: "JOB-1" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Select stock transactions report" }),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Download stock transactions CSV" }),
  );
  expect(screen.getByRole("status")).toHaveTextContent("Preparing your export");
  expect(
    screen.getByRole("button", { name: "Select invoices report" }),
  ).toBeDisabled();
  expect(screen.getByLabelText("File format")).toBeDisabled();
  expect(mocks.download).toHaveBeenCalledWith(exportSources[2], "csv", "", {
    txn_type: "",
    material_id: "",
    job_id: "",
    date_from: "",
    date_to: "",
  });
  finish("stock-transactions.csv");
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Select invoices report" }),
    ).not.toBeDisabled(),
  );
});

test("failed download reports the API error and can be retried", async () => {
  mocks.download.mockRejectedValue(
    new Error("Permission required: invoices.export"),
  );
  render(<Exports />);
  fireEvent.click(
    screen.getByRole("button", { name: "Download invoices CSV" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Permission required: invoices.export",
  );
  expect(screen.queryByRole("status")).toBeNull();
  mocks.download.mockResolvedValue("invoices.csv");
  fireEvent.click(
    screen.getByRole("button", { name: "Download invoices CSV" }),
  );
  expect(
    await screen.findByText(/invoices[.]csv download started/),
  ).toBeInTheDocument();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("switching reports preserves independent filters and clearing only resets the current report", async () => {
  mocks.can.mockReturnValue(true);
  render(<Exports />);
  fireEvent.change(screen.getByLabelText("Jobs search"), {
    target: { value: "JOB-42" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Select invoices report" }),
  );
  fireEvent.change(screen.getByLabelText("Invoices search"), {
    target: { value: "INV-21" },
  });
  expect(screen.queryByLabelText("Jobs search")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Select jobs report" }));
  expect(screen.getByLabelText("Jobs search")).toHaveValue("JOB-42");
  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(screen.getByLabelText("Jobs search")).toHaveValue("");
  fireEvent.click(
    screen.getByRole("button", { name: "Select invoices report" }),
  );
  expect(screen.getByLabelText("Invoices search")).toHaveValue("INV-21");
  fireEvent.click(
    screen.getByRole("button", { name: "Download invoices CSV" }),
  );
  await screen.findByText(/invoices[.]csv download started/);
  expect(mocks.download).toHaveBeenCalledWith(
    exportSources[1],
    "csv",
    "INV-21",
  );
});

test("stock date validation blocks downloads until corrected and submits the chosen filters", async () => {
  mocks.can.mockReturnValue(true);
  render(<Exports />);
  fireEvent.click(
    screen.getByRole("button", { name: "Select stock transactions report" }),
  );
  fireEvent.change(screen.getByLabelText("Export transaction type"), {
    target: { value: "outward" },
  });
  fireEvent.change(screen.getByLabelText("Export from date"), {
    target: { value: "2026-12-04" },
  });
  fireEvent.change(screen.getByLabelText("Export to date"), {
    target: { value: "2026-12-01" },
  });
  expect(screen.getByRole("alert")).toHaveTextContent(
    "From date must be on or before to date",
  );
  expect(
    screen.getByRole("button", { name: "Download stock transactions CSV" }),
  ).toBeDisabled();
  expect(mocks.download).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Export to date"), {
    target: { value: "2026-12-05" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Download stock transactions CSV" }),
  );
  await screen.findByText(/invoices[.]csv download started/);
  expect(mocks.download).toHaveBeenCalledWith(exportSources[2], "csv", "", {
    txn_type: "outward",
    material_id: "",
    job_id: "",
    date_from: "2026-12-04",
    date_to: "2026-12-05",
  });
});
