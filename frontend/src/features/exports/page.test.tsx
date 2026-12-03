import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
﻿import {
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
const clients:QueryClient[]=[];
function render(node:ReactNode){const client=new QueryClient({defaultOptions:{queries:{retry:false}}});clients.push(client);return renderView(<QueryClientProvider client={client}>{node}</QueryClientProvider>);}
afterEach(()=>{cleanup();clients.splice(0).forEach(client=>client.clear());});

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
  expect(screen.getAllByRole("searchbox")).toHaveLength(3);
  expect(screen.getByLabelText('Accounts search')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Jobs search"), {
    target: { value: "JOB-1" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Download stock transactions CSV" }),
  );
  expect(screen.getByRole("status")).toHaveTextContent("Preparing your export");
  expect(
    screen.getByRole("button", { name: "Download invoices CSV" }),
  ).toBeDisabled();
  expect(screen.getByLabelText("File format")).toBeDisabled();
  expect(mocks.download).toHaveBeenCalledWith(exportSources[2], "csv", "", {txn_type:'',material_id:'',job_id:'',date_from:'',date_to:''});
  finish("stock-transactions.csv");
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Download invoices CSV" }),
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
