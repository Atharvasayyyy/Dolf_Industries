import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, test, vi } from "vitest";
import JobDetail from "./detail";

const mocks = vi.hoisted(() => ({ api: vi.fn(), send: vi.fn() }));
vi.mock("../../lib/api", () => mocks);
vi.mock("../../hooks/usePermissions", () => ({
  usePermissions: () => ({ can: (module: string) => module === "invoices" }),
}));
vi.mock("../../components/job-documents", () => ({ JobDocuments: () => null }));
afterEach(cleanup);

test("invoice failure preserves entries, blocks repeat clicks while pending, and allows retry", async () => {
  mocks.api.mockResolvedValue({
    id: "job-1",
    job_number: "JOB-1",
    customer_name: "Client",
    created_at: "2026-12-04T10:00:00Z",
    status: "active",
    po_value: "1000",
    delivery_date: null,
    dispatched_at: null,
    invoices: [],
    tags: [],
  });
  let reject!: (error: Error) => void;
  mocks.send.mockReset().mockImplementationOnce(
    () =>
      new Promise((_resolve, fail) => {
        reject = fail;
      }),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <MemoryRouter
      initialEntries={["/jobs/job-1"]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <QueryClientProvider client={client}>
        <Routes>
          <Route path="/jobs/:id" element={<JobDetail />} />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole("tab", { name: "Invoices" }));
  fireEvent.change(screen.getByLabelText("Invoice number *"), {
    target: { value: "INV-1" },
  });
  fireEvent.change(screen.getByLabelText("Amount *"), {
    target: { value: "300" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Add invoice" }));
  expect(
    screen.getByRole("button", { name: "Adding invoice..." }),
  ).toBeDisabled();
  reject(new Error("Invoice number already exists"));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Invoice number already exists",
  );
  expect(screen.getByLabelText("Invoice number *")).toHaveValue("INV-1");
  expect(screen.getByLabelText("Amount *")).toHaveValue(300);
  mocks.send.mockResolvedValueOnce({});
  fireEvent.change(screen.getByLabelText("Invoice number *"), {
    target: { value: "INV-2" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Add invoice" }));
  expect(await screen.findByRole("status")).toHaveTextContent(
    "Invoice added successfully",
  );
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Add invoice" })).toBeDisabled(),
  );
  expect(mocks.send).toHaveBeenCalledTimes(2);
  expect(screen.getByLabelText("Invoice number *")).toHaveValue("");
  client.clear();
});
