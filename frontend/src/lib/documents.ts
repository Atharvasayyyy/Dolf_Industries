import { publicSupabaseUrl } from './service-urls';
import { supabase } from "./supabase";
import { parseError } from "./api";
export const MAX_DOCUMENT_SIZE = 20 * 1024 * 1024;
export const documentTypes: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};
export function documentContentType(file: File) {
  const expected =
    documentTypes[file.name.split(".").pop()?.toLowerCase() ?? ""];
  if (
    !expected ||
    (file.type &&
      file.type !== "application/octet-stream" &&
      file.type !== expected)
  )
    throw new Error(
      "Choose a PDF, PNG, JPEG, WebP, Word or Excel file with a matching extension.",
    );
  if (file.size === 0 || file.size > MAX_DOCUMENT_SIZE)
    throw new Error("Choose a non-empty document of 20 MB or smaller.");
  return expected;
}
export const previewable = (type: string) =>
  ["application/pdf", "image/png", "image/jpeg", "image/webp"].includes(type);
export function uploadDocument(
  path: string,
  file: File,
  contentType: string,
  onProgress: (value: number) => void,
  signal: AbortSignal,
): Promise<void> {
  if (!/^\/attachments\/[0-9a-f-]+\/content$/.test(path))
    return Promise.reject(new Error("Invalid upload destination."));
  async function attempt(retry: boolean): Promise<void> {
    const session = await supabase?.auth.getSession();
    if (signal.aborted) throw new Error("Upload cancelled.");
    try {
      await new Promise<void>((resolve, reject) => {
        const request = new XMLHttpRequest();
        const abort = () => request.abort();
        const finish = (error?: Error) => {
          signal.removeEventListener("abort", abort);
          if (error) reject(error);
          else resolve();
        };
        request.open(
          "PUT",
          `${import.meta.env.VITE_API_URL || "/api/v1"}${path}`,
        );
        request.setRequestHeader("Content-Type", contentType);
        if (session?.data.session)
          request.setRequestHeader(
            "Authorization",
            `Bearer ${session.data.session.access_token}`,
          );
        request.upload.onprogress = (event) => {
          if (event.lengthComputable)
            onProgress(
              Math.min(100, Math.round((event.loaded * 100) / event.total)),
            );
        };
        request.onload = () => {
          if (request.status >= 200 && request.status < 300) return finish();
          let body: unknown;
          try {
            body = JSON.parse(request.responseText);
          } catch {
            body = null;
          }
          finish(parseError(request.status, body));
        };
        request.onerror = () =>
          finish(
            new Error("Upload connection failed. You can retry this file."),
          );
        request.onabort = () => finish(new Error("Upload cancelled."));
        request.ontimeout = () =>
          finish(new Error("Upload timed out. You can retry this file."));
        request.timeout = 180000;
        signal.addEventListener("abort", abort, { once: true });
        request.send(file);
      });
    } catch (error) {
      if (
        retry &&
        error instanceof Error &&
        "status" in error &&
        error.status === 401 &&
        supabase &&
        !signal.aborted
      ) {
        const refreshed = await supabase.auth.refreshSession();
        if (!refreshed.error) return attempt(false);
      }
      throw error;
    }
  }
  return attempt(true);
}
export async function saveDocument(url: string, filename: string) {
  const response = await fetch(publicSupabaseUrl(url), {
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!response.ok)
    throw new Error(
      "The document link expired or could not be downloaded. Please try again.",
    );
  const blob = await response.blob();
  const local = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = local;
  anchor.download = filename;
  try {
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(local), 1000);
  }
}
