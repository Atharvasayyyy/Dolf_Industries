export const exportSources = [
  {
    key: "jobs",
    label: "Jobs",
    module: "jobs",
    search: true,
    description: "Job and purchase order financial records.",
    hint: "Job number, client or PO number",
  },
  {
    key: "invoices",
    label: "Invoices",
    module: "invoices",
    search: true,
    description: "Existing invoice records, including notes.",
    hint: "Invoice number, job number or client",
  },
  {
    key: "stock-transactions",
    label: "Stock transactions",
    module: "stores",
    search: false,
    description: "The complete stores ledger, including adjustments and units.",
    hint: "",
  },
  {
    key:"accounts",
    label:"Accounts",
    module:"accounts",
    search:true,
    description:"Job-wise financial totals from the existing accounts ledger.",
    hint:"Job number, client or PO number",
  },
] as const;
export type ExportSource = (typeof exportSources)[number];
export type ExportFormat = "csv" | "xlsx";
export type PermissionCheck = (module: string, action?: string) => boolean;
export const canExportAny = (can: PermissionCheck) =>
  exportSources.some((source) => can(source.module, "export"));
export const canAccessNavigation = (
  item: { path: string; module: string },
  can: PermissionCheck,
) => (item.path === "/exports" ? canExportAny(can) : can(item.module));
