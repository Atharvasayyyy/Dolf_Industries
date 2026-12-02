import { apiResponse } from "../../lib/api";
import type { ExportFormat, ExportSource } from "../../lib/export-access";

export async function downloadExport(
  source: ExportSource,
  format: ExportFormat,
  search = "",
) {
  const params = new URLSearchParams({ fmt: format });
  if (source.search && search.trim()) params.set("q", search.trim());
  const response = await apiResponse(`/exports/${source.key}?${params}`);
  const contentType = response.headers
    .get("Content-Type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();
  const expected =
    format === "csv"
      ? "text/csv"
      : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  if (contentType !== expected)
    throw new Error(
      "The server did not return the requested export file. Please try again.",
    );
  const blob = await response.blob();
  if (!blob.size)
    throw new Error("The server returned an empty download. Please try again.");
  const fallback = `${source.key}.${format}`;
  const suggested = response.headers
    .get("Content-Disposition")
    ?.match(/filename="?([^";]+)"?/i)?.[1];
  // Current endpoints provide fixed filenames. Never accept paths from a response header.
  const filename =
    suggested &&
    /^[a-zA-Z0-9_.-]+$/.test(suggested) &&
    suggested.endsWith(`.${format}`)
      ? suggested
      : fallback;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  try {
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return filename;
}
