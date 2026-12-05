import "./exports.css";
import { useState } from "react";
import {
  ArrowDownToLine,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  FileSpreadsheet,
  FileText,
  LoaderCircle,
  Package,
  ShieldCheck,
  SlidersHorizontal,
  Wallet,
} from "lucide-react";
import {
  StockFilterFields,
  emptyStockFilters,
  invalidStockDates,
} from "../stores/stock-filters";
import { PageHeader } from "../../components/page-header";
import { Button } from "../../components/ui/button";
import { EmptyState } from "../../components/empty-state";
import { usePermissions } from "../../hooks/usePermissions";
import {
  exportSources,
  type ExportFormat,
  type ExportSource,
} from "../../lib/export-access";
import { downloadExport } from "./download";

const reportDetails = {
  jobs: {
    icon: ClipboardList,
    category: "Order register",
    purpose:
      "Review customer orders, purchase order values and job-level financial records.",
  },
  invoices: {
    icon: FileText,
    category: "Billing records",
    purpose:
      "Download recorded invoices with their job, client, amount and notes.",
  },
  "stock-transactions": {
    icon: Package,
    category: "Inventory movements",
    purpose:
      "Trace material receipts, issues and adjustments with their quantities and units.",
  },
  accounts: {
    icon: Wallet,
    category: "Financial summary",
    purpose:
      "Review purchase order values, total invoiced amounts and remaining uninvoiced balances by job.",
  },
};

export default function Exports() {
  const { can } = usePermissions();
  const [selected, setSelected] = useState<string>("jobs");
  const [search, setSearch] = useState<Record<string, string>>({});
  const [stockFilters, setStockFilters] = useState(emptyStockFilters);
  const [format, setFormat] = useState<ExportFormat>("csv");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const sources = exportSources.filter((source) =>
    can(source.module, "export"),
  );
  // Fall back immediately when a live role change removes the selected report.
  const source = sources.find((item) => item.key === selected) ?? sources[0];
  const details = source && reportDetails[source.key];
  const hasFilters =
    source?.key === "stock-transactions"
      ? Object.values(stockFilters).some(Boolean)
      : Boolean(source && search[source.key]?.trim());
  const invalidDates =
    source?.key === "stock-transactions" && invalidStockDates(stockFilters);

  function clearFeedback() {
    setError("");
    setSuccess("");
  }
  function chooseReport(key: string) {
    setSelected(key);
    clearFeedback();
  }
  function clearFilters() {
    if (!source) return;
    if (source.key === "stock-transactions") setStockFilters(emptyStockFilters);
    else setSearch((old) => ({ ...old, [source.key]: "" }));
    clearFeedback();
  }
  async function run(report: ExportSource) {
    if (
      busy ||
      !can(report.module, "export") ||
      (report.key === "stock-transactions" && invalidStockDates(stockFilters))
    )
      return;
    setBusy(report.key);
    clearFeedback();
    try {
      const filename =
        report.key === "stock-transactions"
          ? await downloadExport(report, format, search[report.key] ?? "", {
              ...stockFilters,
            })
          : await downloadExport(report, format, search[report.key] ?? "");
      setSuccess(filename + " download started. Check your browser downloads.");
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "The export could not be downloaded. Please try again.",
      );
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="exports-workspace">
      <PageHeader
        title="Export centre"
        subtitle="Prepare and download your operational reports."
      />
      {!source || !details ? (
        <EmptyState
          title="Export access is not assigned"
          description="Ask your administrator to assign Jobs, Invoices, Stores or Accounts export permission."
        />
      ) : (
        <div
          className={
            "export-workbench" +
            (sources.length === 1 ? " export-workbench-single" : "")
          }
        >
          {sources.length > 1 && (
            <aside className="export-sidebar">
              <div className="export-sidebar-heading">
                <h2>Reports</h2>
                <span>{sources.length} available</span>
              </div>
              <nav aria-label="Export reports" className="export-report-list">
                {sources.map((report) => {
                  const Icon = reportDetails[report.key].icon;
                  const active = report.key === source.key;
                  return (
                    <button
                      type="button"
                      key={report.key}
                      className={
                        "export-report-choice" + (active ? " is-selected" : "")
                      }
                      aria-label={
                        "Select " + report.label.toLowerCase() + " report"
                      }
                      aria-pressed={active}
                      disabled={!!busy}
                      onClick={() => chooseReport(report.key)}
                    >
                      <span className="export-report-icon">
                        <Icon size={19} aria-hidden="true" />
                      </span>
                      <span className="export-report-label">
                        <strong>{report.label}</strong>
                        <small>{reportDetails[report.key].category}</small>
                      </span>
                      {active ? (
                        <Check size={16} aria-hidden="true" />
                      ) : (
                        <ChevronRight size={16} aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </nav>
              <p className="export-access-note">
                <ShieldCheck size={17} aria-hidden="true" />
                <span>
                  Available reports follow your role's export permissions.
                </span>
              </p>
            </aside>
          )}

          <section
            className="panel export-report-panel"
            aria-label={source.label + " export"}
            aria-busy={!!busy}
          >
            <header className="export-report-header">
              <span className="export-heading-icon">
                <details.icon size={25} aria-hidden="true" />
              </span>
              <div>
                <p className="eyebrow">{details.category}</p>
                <h2>{source.label} report</h2>
                <p className="muted">{details.purpose}</p>
              </div>
            </header>
            {(busy || error || success) && (
              <div
                className={
                  "export-feedback" +
                  (error ? " is-error" : success ? " is-success" : "")
                }
                role={error ? "alert" : "status"}
              >
                {busy ? (
                  <LoaderCircle
                    size={18}
                    className="export-loading-icon"
                    aria-hidden="true"
                  />
                ) : success ? (
                  <CheckCircle2 size={18} aria-hidden="true" />
                ) : (
                  <FileSpreadsheet size={18} aria-hidden="true" />
                )}
                <div>
                  {busy ? (
                    <>
                      <strong>Preparing your export</strong>
                      <p>
                        Please keep this page open while your file is generated.
                      </p>
                    </>
                  ) : error ? (
                    <>
                      <strong>Download failed</strong>
                      <p>{error}</p>
                      <p>Use the download button to retry.</p>
                    </>
                  ) : (
                    <p>{success}</p>
                  )}
                </div>
              </div>
            )}
            <div className="export-filter-section">
              <div className="export-section-heading">
                <div>
                  <SlidersHorizontal size={17} aria-hidden="true" />
                  <h3>Filter records</h3>
                  <span className="export-optional">Optional</span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={!!busy || !hasFilters}
                  onClick={clearFilters}
                >
                  Clear filters
                </Button>
              </div>
              <p className="export-section-description">
                Leave filters empty to include all records available to you.
              </p>
              <fieldset
                disabled={!!busy}
                className="export-fields"
                aria-label={source.label + " filters"}
              >
                {source.search ? (
                  <label className="field">
                    <span>{source.label} search</span>
                    <input
                      type="search"
                      aria-label={source.label + " search"}
                      aria-describedby={"export-" + source.key + "-hint"}
                      maxLength={200}
                      value={search[source.key] ?? ""}
                      disabled={!!busy}
                      onChange={(event) => {
                        setSearch((old) => ({
                          ...old,
                          [source.key]: event.target.value,
                        }));
                        clearFeedback();
                      }}
                      placeholder={source.hint}
                    />
                    <small
                      className="muted"
                      id={"export-" + source.key + "-hint"}
                    >
                      Search by {source.hint.toLowerCase()}.
                    </small>
                  </label>
                ) : (
                  <StockFilterFields
                    label="Export"
                    value={stockFilters}
                    onChange={(key, value) => {
                      setStockFilters((old) => ({ ...old, [key]: value }));
                      clearFeedback();
                    }}
                  />
                )}
              </fieldset>
            </div>
            <div
              className="export-file-section"
              role="region"
              aria-label="Export settings"
            >
              <div className="export-file-options">
                <label className="field">
                  <span>File format</span>
                  <select
                    aria-label="File format"
                    value={format}
                    disabled={!!busy}
                    onChange={(event) => {
                      setFormat(event.target.value as ExportFormat);
                      clearFeedback();
                    }}
                  >
                    <option value="csv">CSV (.csv)</option>
                    <option value="xlsx">Excel (.xlsx)</option>
                  </select>
                </label>
                <p className="muted">
                  {format === "csv"
                    ? "A lightweight file for spreadsheets and data imports."
                    : "An Excel workbook for reviewing and working with your records."}
                </p>
              </div>
              <div className="export-download-row">
                <div>
                  <span className="export-file-symbol">
                    <FileSpreadsheet size={20} aria-hidden="true" />
                  </span>
                  <div>
                    <strong>
                      {source.key}.{format}
                    </strong>
                    <small>
                      {hasFilters
                        ? "Your selected filters will be applied"
                        : "All permitted records"}{" "}
                      &middot; All matching pages
                    </small>
                  </div>
                </div>
                <Button
                  disabled={!!busy || invalidDates}
                  onClick={() => void run(source)}
                  aria-label={
                    "Download " +
                    source.label.toLowerCase() +
                    " " +
                    format.toUpperCase()
                  }
                >
                  {busy ? (
                    <LoaderCircle
                      size={17}
                      className="export-loading-icon"
                      aria-hidden="true"
                    />
                  ) : (
                    <ArrowDownToLine size={17} aria-hidden="true" />
                  )}
                  {busy
                    ? "Preparing file..."
                    : "Download " + (format === "csv" ? "CSV" : "Excel")}
                </Button>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
