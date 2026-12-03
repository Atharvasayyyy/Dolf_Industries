import { Blob as NodeBlob } from "node:buffer";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { apiResponse } from "../../lib/api";
import { exportSources } from "../../lib/export-access";
import { downloadExport } from "./download";
vi.mock("../../lib/api", () => ({ apiResponse: vi.fn() }));
let clicked: { download: string; href: string }[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  clicked = [];
  vi.stubGlobal("Blob", NodeBlob);
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = vi.fn(() => "blob:test-file");
      static revokeObjectURL = vi.fn();
    },
  );
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
    function (this: HTMLAnchorElement) {
      clicked.push({ download: this.download, href: this.href });
    },
  );
  vi.mocked(apiResponse).mockReset();
});
afterEach(() => {
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("downloads the actual API response bytes, server filename and only supported search", async () => {
  const text = 'invoice_number,notes\r\nINV-1,"café, stage one"\r\n';
  vi.mocked(apiResponse).mockResolvedValue(
    new Response(text, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="invoices.csv"',
      },
    }),
  );
  expect(await downloadExport(exportSources[1], "csv", " INV & 1 ")).toBe(
    "invoices.csv",
  );
  expect(apiResponse).toHaveBeenCalledWith(
    "/exports/invoices?fmt=csv&q=INV+%26+1",
  );
  const blob = vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob;
  expect(await blob.text()).toBe(text);
  expect(clicked).toEqual([
    { download: "invoices.csv", href: "blob:test-file" },
  ]);
  expect(document.querySelector("a")).toBeNull();
  vi.advanceTimersByTime(1000);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test-file");
});

test("preserves Excel bytes and does not send jobs or invoice filters to stock exports", async () => {
  const bytes = new Uint8Array([80, 75, 3, 4, 0, 255]);
  vi.mocked(apiResponse).mockResolvedValue(
    new Response(bytes, {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="../../outside.xlsx"',
      },
    }),
  );
  expect(await downloadExport(exportSources[2], "xlsx", "not-supported")).toBe(
    "stock-transactions.xlsx",
  );
  expect(apiResponse).toHaveBeenCalledWith(
    "/exports/stock-transactions?fmt=xlsx",
  );
  const blob = vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob;
  expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes);
  expect(clicked[0].download).toBe("stock-transactions.xlsx");
});

test('stock exports forward only supported ledger filters',async()=>{
  vi.mocked(apiResponse).mockResolvedValue(new Response('grn_number\r\nGRN-1',{headers:{'Content-Type':'text/csv'}}));
  await downloadExport(exportSources[2],'csv','',{txn_type:'inward',material_id:'material-id',date_from:'2026-12-01',date_to:'2026-12-03',unrelated:'never'});
  expect(apiResponse).toHaveBeenCalledWith('/exports/stock-transactions?fmt=csv&txn_type=inward&material_id=material-id&date_from=2026-12-01&date_to=2026-12-03');
});

test("never downloads error responses, HTML, or empty files", async () => {
  vi.mocked(apiResponse).mockRejectedValueOnce(new Error("Forbidden"));
  await expect(downloadExport(exportSources[0], "csv")).rejects.toThrow(
    "Forbidden",
  );
  vi.mocked(apiResponse).mockResolvedValueOnce(
    new Response("<html>Error</html>", {
      headers: { "Content-Type": "text/html" },
    }),
  );
  await expect(downloadExport(exportSources[0], "csv")).rejects.toThrow(
    "requested export file",
  );
  vi.mocked(apiResponse).mockResolvedValueOnce(
    new Response("", { headers: { "Content-Type": "text/csv" } }),
  );
  await expect(downloadExport(exportSources[0], "csv")).rejects.toThrow(
    "empty download",
  );
  expect(clicked).toHaveLength(0);
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});
