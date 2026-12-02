import type { CSSProperties, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export interface SummaryItem {
  label: string;
  value: ReactNode;
  note?: string;
  icon?: LucideIcon;
  featured?: boolean;
  selected?: boolean;
  onSelect?: () => void;
}

export function WorkspaceSummary({
  items,
  label,
  loading = false,
  unavailable = false,
}: {
  items: SummaryItem[];
  label: string;
  loading?: boolean;
  unavailable?: boolean;
}) {
  return (
    <section
      className="workspace-summary"
      aria-label={label}
      aria-busy={loading}
      style={{ "--summary-columns": items.length } as CSSProperties}
    >
      {items.map(
        ({
          label: title,
          value,
          note,
          icon: Icon,
          featured,
          selected,
          onSelect,
        }) => {
          const content = (
            <>
              <span className="summary-label">
                {title}
                {Icon && (
                  <span className="summary-icon">
                    <Icon size={18} aria-hidden="true" />
                  </span>
                )}
              </span>
              <strong>{loading || unavailable ? "—" : value}</strong>
              {note && <span className="summary-note">{note}</span>}
            </>
          );
          const className = `summary-card ${featured || selected ? "summary-featured" : ""}`;
          return onSelect ? (
            <button
              className={className}
              type="button"
              key={title}
              aria-pressed={selected}
              disabled={loading || unavailable}
              onClick={onSelect}
            >
              {content}
            </button>
          ) : (
            <div className={className} key={title}>
              {content}
            </div>
          );
        },
      )}
    </section>
  );
}
