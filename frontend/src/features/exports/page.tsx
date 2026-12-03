import { StockFilterFields, emptyStockFilters, invalidStockDates } from '../stores/stock-filters';
import { useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { PageHeader } from "../../components/page-header";
import { Button } from "../../components/ui/button";
import { EmptyState } from "../../components/empty-state";
import { usePermissions } from "../../hooks/usePermissions";
import { exportSources, type ExportFormat } from "../../lib/export-access";
import { downloadExport } from "./download";

export default function Exports() {
  const { can } = usePermissions();
  const [search, setSearch] = useState<Record<string, string>>({
    jobs: "",
    invoices: "",
  });
  const [stockFilters,setStockFilters]=useState(emptyStockFilters);
  const [format, setFormat] = useState<ExportFormat>("csv");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const sources = exportSources.filter((source) =>
    can(source.module, "export"),
  );
  async function run(source: (typeof exportSources)[number]) {
    if (busy || !can(source.module, "export") || source.key==='stock-transactions'&&invalidStockDates(stockFilters)) return;
    setBusy(source.key);
    setError("");
    setSuccess("");
    try {
      const filename = source.key==='stock-transactions'
        ? await downloadExport(source,format,search[source.key] ?? '',{...stockFilters})
        : await downloadExport(source,format,search[source.key] ?? '');
      setSuccess(`${filename} download started. Check your browser downloads.`);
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
    <>
      <PageHeader
        title="Export centre"
        subtitle="Download operational records using your assigned export permissions"
      />
      {!sources.length ? (
        <EmptyState
          title="Export access is not assigned"
          description="Ask your administrator to assign Jobs, Invoices or Stores export permission."
        />
      ) : (
        <>
          <section
            className="panel section-card mb-5"
            aria-label="Export settings"
          >
            <div className="card-title-row">
              <div>
                <h2>Choose your file format</h2>
                <p className="muted">
                  Select a format, then filter and download the report you need.
                </p>
              </div>
              <label className="field">
                <span>File format</span>
                <select
                  value={format}
                  disabled={!!busy}
                  onChange={(e) => {
                    setFormat(e.target.value as ExportFormat);
                    setSuccess("");
                  }}
                >
                  <option value="csv">CSV</option>
                  <option value="xlsx">Excel (.xlsx)</option>
                </select>
              </label>
            </div>
          </section>
          <div className={`grid gap-5 ${sources.length>1?'sm:grid-cols-2':''} ${sources.length===3?'xl:grid-cols-3':sources.length===4?'2xl:grid-cols-4':''}`} aria-busy={!!busy}>
            {sources.map((source) => (
              <section
                className="panel section-card action-card min-w-0"
                key={source.key}
                aria-label={`${source.label} export`}
              >
                <FileSpreadsheet size={24} className="text-[var(--accent)]" />
                <h2>{source.label}</h2>
                <p className="muted text-sm">{source.description}</p>
                {source.search ? (
                  <label className="field w-full mb-4">
                    <span>{source.label} search</span>
                    <input
                      type="search"
                      aria-label={`${source.label} search`}
                      aria-describedby={`export-${source.key}-hint`}
                      maxLength={200}
                      value={search[source.key] ?? ""}
                      disabled={!!busy}
                      onChange={(e) => {
                        setSearch({ ...search, [source.key]: e.target.value });
                        setSuccess("");
                      }}
                      placeholder={source.hint}
                    />
                    <small className="muted" id={`export-${source.key}-hint`}>
                      Leave blank to export all permitted records.
                    </small>
                  </label>
                ) : (
                  <StockFilterFields label="Export" value={stockFilters} onChange={(key,value)=>{setStockFilters(old=>({...old,[key]:value}));setSuccess('');}}/>
                )}
                <Button
                  disabled={!!busy || source.key==='stock-transactions'&&invalidStockDates(stockFilters)}
                  onClick={() => void run(source)}
                  aria-label={`Download ${source.label.toLowerCase()} ${format.toUpperCase()}`}
                >
                  <Download size={16} />
                  {busy === source.key
                    ? "Preparing file..."
                    : `Download ${format.toUpperCase()}`}
                </Button>
              </section>
            ))}
          </div>
          {busy && (
            <p className="muted text-sm mt-5" role="status">
              Preparing your export. Please keep this page open.
            </p>
          )}
          {error && (
            <div className="panel section-card mt-5" role="alert">
              <h2>Download failed</h2>
              <p className="field-error mt-2">{error}</p>
              <p className="muted text-sm mt-2">
                Use the download button to retry.
              </p>
            </div>
          )}
          {success && (
            <p className="panel section-card mt-5" role="status">
              {success}
            </p>
          )}
        </>
      )}
    </>
  );
}
