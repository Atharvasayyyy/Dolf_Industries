import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Attachment } from "../lib/types";
import { AttachmentPanel } from "./attachment-panel";
const mocks = vi.hoisted(() => ({
  api: vi.fn(),
  send: vi.fn(),
  upload: vi.fn(),
  save: vi.fn(),
  can: vi.fn(),
}));
vi.mock("../lib/api", () => ({ api: mocks.api, send: mocks.send }));
vi.mock("../hooks/usePermissions", () => ({
  usePermissions: () => ({ can: mocks.can }),
}));
vi.mock("../lib/documents", async (original) => ({
  ...(await original<typeof import("../lib/documents")>()),
  uploadDocument: mocks.upload,
  saveDocument: mocks.save,
}));
const document: Attachment = {
  id: "file-1",
  entity_type: "jobs",
  entity_id: "job-1",
  job_id: "job-1",
  file_name: "order.pdf",
  content_type: "application/pdf",
  size_bytes: 12,
  uploaded_by: "profile-1",
  uploaded_by_name: "Document Operator",
  created_at: "2026-12-02T10:00:00Z",
  updated_at: "2026-12-02T10:00:00Z",
  uploaded_at: "2026-12-02T10:00:00Z",
  upload_status: "ready",
  archived_at: null,
  archive_reason: null,
};
let rows: Attachment[] = [];
const clients: QueryClient[] = [];
function open() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  clients.push(client);
  return render(
    <QueryClientProvider client={client}>
      <AttachmentPanel
        entityType="jobs"
        entityId="job-1"
        jobId="job-1"
        recordLabel="JOB-1 / customer PO"
      />
    </QueryClientProvider>,
  );
}
function pick() {
  fireEvent.change(screen.getByLabelText("Select document"), {
    target: {
      files: [
        new File(["%PDF-content"], "order.pdf", { type: "application/pdf" }),
      ],
    },
  });
}
beforeEach(() => {
  rows = [];
  mocks.can.mockReset().mockReturnValue(true);
  mocks.api
    .mockReset()
    .mockImplementation((path: string) =>
      Promise.resolve(
        path.includes("/download")
          ? { signed_url: "https://storage.example/signed", expires_in: 120 }
          : {items:rows.filter(
              (item) =>
                !item.archived_at || path.includes("include_archived=true"),
            ),total:rows.length,page:1,page_size:20},
      ),
    );
  mocks.send
    .mockReset()
    .mockImplementation((path: string, method: string, body: unknown) => {
      if (path === "/attachments/request")
        return Promise.resolve({
          attachment: { ...document, upload_status: "pending" },
          upload_url: "/attachments/file-1/content",
          expires_in: 1800,
        });
      if (method === "DELETE")
        rows = [
          {
            ...document,
            archived_at: "2026-12-02T11:00:00Z",
            archive_reason: (body as { reason: string }).reason,
          },
        ];
      else if (path.endsWith("/restore")) rows = [document];
      return Promise.resolve(rows[0]);
    });
  mocks.upload.mockReset().mockImplementation(async () => {
    rows = [document];
  });
  mocks.save.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((client) => client.clear());
});

test("validates selection, uploads to the chosen record with progress, and displays verified metadata", async () => {
  let finish!: () => void;
  mocks.upload.mockImplementation(
    (
      _path: string,
      _file: File,
      _type: string,
      progress: (number: number) => void,
    ) =>
      new Promise<void>((resolve) => {
        progress(55);
        finish = () => {
          rows = [document];
          resolve();
        };
      }),
  );
  open();
  await screen.findByText("No documents attached");
  pick();
  fireEvent.click(screen.getByRole("button", { name: "Upload document" }));
  await waitFor(() =>
    expect(
      screen.getByRole("progressbar", { name: "Document upload progress" }),
    ).toHaveAttribute("value", "55"),
  );
  expect(screen.getByLabelText("Select document")).toBeDisabled();
  expect(mocks.send).toHaveBeenCalledWith(
    "/attachments/request",
    "POST",
    expect.objectContaining({
      entity_type: "jobs",
      entity_id: "job-1",
      job_id: "job-1",
      file_name: "order.pdf",
      content_type: "application/pdf",
    }),
  );
  await act(async () => finish());
  expect(
    await screen.findByText("Document uploaded and saved."),
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "order.pdf" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "order.pdf" }));
  const details = screen.getByRole("dialog", { name: "Document details" });
  expect(within(details).getByText("Document Operator")).toBeInTheDocument();
  expect(within(details).getByText("JOB-1 / customer PO")).toBeInTheDocument();
});

test("reuses the reservation after network failure and does not report success before storage completes", async () => {
  mocks.upload
    .mockRejectedValueOnce(new Error("Storage unavailable"))
    .mockImplementationOnce(async () => {
      rows = [document];
    });
  open();
  await screen.findByText("No documents attached");
  pick();
  fireEvent.click(screen.getByRole("button", { name: "Upload document" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Storage unavailable",
  );
  expect(screen.queryByText("Document uploaded and saved.")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Upload document" }));
  await screen.findByText("Document uploaded and saved.");
  expect(mocks.upload).toHaveBeenCalledTimes(2);
  expect(
    mocks.send.mock.calls.filter(([path]) => path === "/attachments/request"),
  ).toHaveLength(1);
});

test("downloads and previews only after requesting a fresh authorized signed URL", async () => {
  rows = [document];
  open();
  await screen.findByRole("button", { name: "Download order.pdf" });
  fireEvent.click(screen.getByRole("button", { name: "Download order.pdf" }));
  await screen.findByText("order.pdf download started.");
  expect(mocks.api).toHaveBeenCalledWith("/attachments/file-1/download");
  expect(mocks.save).toHaveBeenCalledWith(
    "https://storage.example/signed",
    "order.pdf",
  );
  fireEvent.click(screen.getByRole("button", { name: "Preview order.pdf" }));
  await screen.findByRole("dialog", { name: "Preview order.pdf" });
  expect(mocks.api).toHaveBeenCalledWith(
    "/attachments/file-1/download?preview=true",
  );
  expect(screen.getByRole('link', {name:'Open PDF preview'})).toHaveAttribute('href','https://storage.example/signed');
  expect(screen.getByRole('link', {name:'Open PDF preview'})).toHaveAttribute('rel','noopener noreferrer');
});

test("requires a reason to archive and exposes reversible restore without a purge control", async () => {
  rows = [document];
  open();
  await screen.findByRole("button", { name: "Archive order.pdf" });
  fireEvent.click(screen.getByRole("button", { name: "Archive order.pdf" }));
  const dialog = screen.getByRole("dialog", { name: "Archive document" });
  const confirm = within(dialog).getByRole("button", {
    name: "Archive document",
  });
  expect(confirm).toBeDisabled();
  fireEvent.change(within(dialog).getByLabelText("Reason"), {
    target: { value: "Superseded PO" },
  });
  fireEvent.click(confirm);
  await screen.findByText("Document archived. The stored file is retained.");
  expect(mocks.send).toHaveBeenCalledWith("/attachments/file-1", "DELETE", {
    reason: "Superseded PO",
  });
  fireEvent.click(screen.getByLabelText("Include archived documents"));
  await screen.findByRole("button", { name: "Restore order.pdf" });
  expect(
    screen.queryByRole("button", { name: "Download order.pdf" }),
  ).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Restore order.pdf" }));
  const restore = screen.getByRole("dialog", { name: "Restore document" });
  fireEvent.change(within(restore).getByLabelText("Reason"), {
    target: { value: "Restore original" },
  });
  fireEvent.click(
    within(restore).getByRole("button", { name: "Restore document" }),
  );
  await screen.findByText("Document restored.");
  expect(mocks.send).toHaveBeenCalledWith(
    "/attachments/file-1/restore",
    "POST",
    { reason: "Restore original" },
  );
  expect(screen.queryByRole("button", { name: /permanent|purge/i })).toBeNull();
});

test("rejects unsupported files and respects view-only and missing parent permissions", async () => {
  const first = open();
  await screen.findByText("No documents attached");
  fireEvent.change(screen.getByLabelText("Select document"), {
    target: {
      files: [new File(["<script/>"], "malware.html", { type: "text/html" })],
    },
  });
  expect(screen.getByRole("alert")).toHaveTextContent("Choose a PDF");
  expect(mocks.send).not.toHaveBeenCalled();
  first.unmount();
  mocks.can.mockImplementation(
    (_module: string, action = "view") => action === "view",
  );
  rows = [document];
  const second = open();
  await screen.findByRole("button", { name: "Download order.pdf" });
  expect(screen.queryByRole("button", { name: "Upload document" })).toBeNull();
  expect(
    screen.queryByRole("button", { name: "Archive order.pdf" }),
  ).toBeNull();
  second.unmount();
  mocks.api.mockClear();
  mocks.can.mockImplementation((module: string) => module === "attachments");
  open();
  expect(screen.queryByRole("region", { name: "Record documents" })).toBeNull();
  expect(mocks.api).not.toHaveBeenCalled();
});

test("distinguishes loading from errors and retries listing failures", async () => {
  mocks.api.mockImplementation(() => new Promise(() => {}));
  const view = open();
  expect(
    screen.getByRole("status", { name: "Loading documents" }),
  ).toBeInTheDocument();
  expect(screen.queryByText("No documents attached")).toBeNull();
  view.unmount();
  mocks.api.mockRejectedValue(new Error("Document service unavailable"));
  open();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Document service unavailable",
  );
  mocks.api.mockResolvedValue([]);
  fireEvent.click(screen.getByRole("button", { name: "Retry files" }));
  await screen.findByText("No documents attached");
});
