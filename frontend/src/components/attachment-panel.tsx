import { publicSupabaseUrl } from '../lib/service-urls';
import { Pagination } from './pagination';
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  Download,
  Eye,
  FileText,
  RefreshCw,
  Upload,
} from "lucide-react";
import { api, send } from "../lib/api";
import type { Attachment, Page } from "../lib/types";
import {
  documentContentType,
  previewable,
  saveDocument,
  uploadDocument,
} from "../lib/documents";
import { date } from "../lib/format";
import { Button } from "./ui/button";
import { Modal } from "./confirm-dialog";
import { EmptyState } from "./empty-state";
import { usePermissions } from "../hooks/usePermissions";

type Ticket = {
  attachment: Attachment;
  upload_url: string;
  expires_in: number;
};
const modules: Record<string, string> = {
  jobs: "jobs",
  job_tags: "jobs",
  invoices: "invoices",
  purchase_orders: "procurement",
  stock_transactions: "stores",
  quality_inspections: "quality",
};
export function AttachmentPanel({
  entityType,
  entityId,
  jobId,
  recordLabel = "Selected record",
}: {
  entityType: string;
  entityId: string;
  jobId?: string | null;
  recordLabel?: string;
}) {
  const { can } = usePermissions();
  const client = useQueryClient();
  const allowed =
    can("attachments") &&
    can(modules[entityType] ?? "jobs") &&
    (!jobId || can("jobs"));
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState("");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [archived, setArchived] = useState(false);
  const [page,setPage]=useState(1);
  const [selected, setSelected] = useState<Attachment | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Attachment | null>(null);
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<{
    file: Attachment;
    url: string;
  } | null>(null);
  const ticket = useRef<Ticket | null>(null);
  const abort = useRef<AbortController | null>(null);
  const canArchive =
    can("attachments", "delete") && can(modules[entityType] ?? "jobs", "edit");
  const key = ["attachments", entityType, entityId, archived,page];
  const pageQuery = useQuery({
    queryKey: key,
    queryFn: () =>
      api<Page<Attachment>>(
        `/attachments?entity_type=${encodeURIComponent(entityType)}&entity_id=${entityId}&include_archived=${archived}&page=${page}`,
      ),
    enabled: allowed,
  });
  const query={...pageQuery,data:pageQuery.data?.items};
  useEffect(() => () => abort.current?.abort(), []);
  async function refresh() {
    await client.invalidateQueries({
      queryKey: ["attachments", entityType, entityId],
    });
    await client.invalidateQueries({ queryKey: ["history", jobId] });
  }
  async function upload() {
    if (!file || busy) return;
    setError("");
    setNotice("");
    setProgress(0);
    setBusy("upload");
    abort.current = new AbortController();
    try {
      const type = documentContentType(file);
      if (!ticket.current)
        ticket.current = await send<Ticket>("/attachments/request", "POST", {
          entity_type: entityType,
          entity_id: entityId,
          job_id: jobId ?? null,
          file_name: file.name,
          content_type: type,
          size_bytes: file.size,
        });
      await uploadDocument(
        ticket.current.upload_url,
        file,
        type,
        setProgress,
        abort.current.signal,
      );
      ticket.current = null;
      setFile(null);
      setNotice("Document uploaded and saved.");
      await refresh();
    } catch (problem) {
      if (
        problem instanceof Error &&
        "status" in problem &&
        problem.status === 410
      )
        ticket.current = null;
      setError(
        problem instanceof Error
          ? problem.message
          : "Upload failed. Please retry.",
      );
    } finally {
      setBusy("");
      abort.current = null;
    }
  }
  async function openDocument(item: Attachment, asPreview = false) {
    setBusy(item.id);
    setError("");
    setNotice("");
    try {
      const result = await api<{ signed_url: string; expires_in: number }>(
        `/attachments/${item.id}/download${asPreview ? "?preview=true" : ""}`,
      );
      if (asPreview) setPreview({ file: item, url: publicSupabaseUrl(result.signed_url) });
      else {
        await saveDocument(result.signed_url, item.file_name);
        setNotice(`${item.file_name} download started.`);
      }
    } catch (problem) {
      setError(
        problem instanceof Error ? problem.message : "Unable to open document.",
      );
    } finally {
      setBusy("");
    }
  }
  async function archiveFile() {
    if (!archiveTarget || reason.trim().length < 3) return;
    setBusy("archive");
    setError("");
    setNotice("");
    try {
      const restoring = !!archiveTarget.archived_at;
      await send(
        `/attachments/${archiveTarget.id}${restoring ? "/restore" : ""}`,
        restoring ? "POST" : "DELETE",
        { reason: reason.trim() },
      );
      setArchiveTarget(null);
      setReason("");
      setNotice(
        restoring
          ? "Document restored."
          : "Document archived. The stored file is retained.",
      );
      await refresh();
    } catch (problem) {
      setError(
        problem instanceof Error
          ? problem.message
          : "Unable to update document.",
      );
    } finally {
      setBusy("");
    }
  }
  if (!allowed) return null;
  return (
    <section className="panel section-card mt-5" aria-label="Record documents">
      <div className="card-title-row mb-4">
        <div>
          <h3>Documents</h3>
          <p className="muted text-sm">{recordLabel}</p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          disabled={!!busy}
          onClick={() => void query.refetch()}
        >
          <RefreshCw size={15} />
          Refresh files
        </Button>
      </div>
      <p className="muted text-sm mb-4">
        Private documents / 20 MB maximum / PDF, images, Word and Excel.
        Archives retain the original file.
      </p>
      {can("attachments", "create") && (
        <div className="panel section-card mb-5">
          <label className="field">
            <span>Select document</span>
            <input
              aria-label="Select document"
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx"
              disabled={!!busy}
              onChange={(event) => {
                const next = event.target.files?.[0];
                setError("");
                setNotice("");
                ticket.current = null;
                if (!next) return setFile(null);
                try {
                  documentContentType(next);
                  setFile(next);
                } catch (problem) {
                  setFile(null);
                  setError(
                    problem instanceof Error
                      ? problem.message
                      : "Invalid file.",
                  );
                }
                event.target.value = "";
              }}
            />
          </label>
          {file && (
            <p className="muted text-sm mt-3">
              {file.name} / {(file.size / 1024).toFixed(1)} KB
            </p>
          )}
          <div className="flex flex-wrap gap-3 mt-4">
            <Button disabled={!file || !!busy} onClick={() => void upload()}>
              <Upload size={16} />
              {busy === "upload" ? "Uploading..." : "Upload document"}
            </Button>
            {busy === "upload" && (
              <Button variant="outline" onClick={() => abort.current?.abort()}>
                Cancel upload
              </Button>
            )}
          </div>
          {busy === "upload" && (
            <div className="mt-3" role="status">
              <progress
                aria-label="Document upload progress"
                value={progress}
                max={100}
                className="w-full accent-red-600"
              />
              <p className="muted text-sm">
                {progress < 100
                  ? `${progress}% uploaded`
                  : "Validating and saving the document..."}
              </p>
            </div>
          )}
        </div>
      )}
      {can("attachments", "delete") && (
        <label className="flex items-center gap-2 mb-4 text-sm">
          <input
            type="checkbox"
            checked={archived}
            disabled={!!busy}
            onChange={(event) => setArchived(event.target.checked)}
          />
          Include archived documents
        </label>
      )}
      {error && (
        <p role="alert" className="field-error mb-4">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="notice mb-4">
          {notice}
        </p>
      )}
      {query.error ? (
        <div role="alert">
          <p>{query.error.message}</p>
          <Button variant="outline" onClick={() => void query.refetch()}>
            Retry files
          </Button>
        </div>
      ) : query.isPending ? (
        <div
          role="status"
          aria-label="Loading documents"
          className="skeleton h-24 rounded-xl"
        />
      ) : !query.data?.length ? (
        <EmptyState
          title="No documents attached"
          description="Upload a document to associate it with this record."
        />
      ) : (
        <ul className="space-y-3">
          {query.data.map((item) => (
            <li className="panel section-card" key={item.id}>
              <div className="card-title-row">
                <div className="min-w-0">
                  <button
                    className="text-link break-all"
                    onClick={() => setSelected(item)}
                  >
                    <FileText size={16} />
                    {item.file_name}
                  </button>
                  <p className="muted text-xs mt-2">
                    {(item.size_bytes / 1024).toFixed(1)} KB / Uploaded{" "}
                    {date(item.uploaded_at ?? item.created_at, true)} /{" "}
                    {item.uploaded_by_name ?? "Unknown uploader"}
                  </p>
                  {item.archived_at && (
                    <p className="muted text-sm mt-2">
                      Archived: {item.archive_reason}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {!item.archived_at && (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!!busy}
                        onClick={() => void openDocument(item)}
                        aria-label={`Download ${item.file_name}`}
                      >
                        <Download size={15} />
                        Download
                      </Button>
                      {previewable(item.content_type) && (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={!!busy}
                          onClick={() => void openDocument(item, true)}
                          aria-label={`Preview ${item.file_name}`}
                        >
                          <Eye size={15} />
                          Preview
                        </Button>
                      )}
                    </>
                  )}
                  {canArchive && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={!!busy}
                      onClick={() => {
                        setArchiveTarget(item);
                        setReason("");
                      }}
                      aria-label={`${item.archived_at ? "Restore" : "Archive"} ${item.file_name}`}
                    >
                      <Archive size={15} />
                      {item.archived_at ? "Restore" : "Archive"}
                    </Button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {selected && (
        <Modal
          title="Document details"
          description={selected.file_name}
          open
          onClose={() => setSelected(null)}
        >
          <dl className="form-grid mt-5">
            {[
              ["Record", recordLabel],
              ["File type", selected.content_type],
              ["Size", `${selected.size_bytes.toLocaleString()} bytes`],
              ["Uploaded by", selected.uploaded_by_name ?? "Unknown uploader"],
              [
                "Upload date",
                date(selected.uploaded_at ?? selected.created_at, true),
              ],
              ["Status", selected.archived_at ? "Archived" : "Available"],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="muted text-sm">{label}</dt>
                <dd className="mt-1 break-words">{value}</dd>
              </div>
            ))}
          </dl>
        </Modal>
      )}
      {archiveTarget && (
        <Modal
          title={
            archiveTarget.archived_at ? "Restore document" : "Archive document"
          }
          description="Archiving hides the document and retains its file and audit history. No permanent deletion is performed."
          open
          onClose={() => {
            if (!busy) setArchiveTarget(null);
          }}
        >
          <label className="field mt-5">
            <span>Reason</span>
            <textarea
              maxLength={1000}
              minLength={3}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <Button
            className="mt-4"
            disabled={!!busy || reason.trim().length < 3}
            onClick={() => void archiveFile()}
          >
            {archiveTarget.archived_at
              ? "Restore document"
              : "Archive document"}
          </Button>
        </Modal>
      )}
      {preview && (
        <Modal
          title={`Preview ${preview.file.file_name}`}
          description="Private preview link expires after two minutes. Close and reopen to obtain a new link."
          open
          onClose={() => setPreview(null)}
        >
          {preview.file.content_type.startsWith("image/") ? (
            <img
              className="max-w-full max-h-[60vh] object-contain mx-auto mt-5"
              src={preview.url}
              alt={preview.file.file_name}
              referrerPolicy="no-referrer"
              onError={() => {
                setPreview(null);
                setError("Preview unavailable or expired. Please try again.");
              }}
            />
          ) : (
            <div className="mt-5">
              <p className="muted mb-4">Open the PDF in a new tab. If the link expires, close and reopen this preview.</p>
              <Button asChild><a href={preview.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Open PDF preview</a></Button>
            </div>
          )}
        </Modal>
      )}
      <Pagination total={pageQuery.data?.total ?? 0} page={page} size={20} onPage={setPage} label="Documents"/>
    </section>
  );
}
