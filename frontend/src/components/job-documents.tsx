import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { allRows } from "../lib/api";
import { usePermissions } from "../hooks/usePermissions";
import { Button } from "./ui/button";
import { AttachmentPanel } from "./attachment-panel";
type Context = {
  entity_type: string;
  entity_id: string;
  label: string;
  module: string;
};
export function JobDocuments({
  jobId,
  jobNumber,
}: {
  jobId: string;
  jobNumber: string;
}) {
  const { can } = usePermissions();
  const [chosen, setChosen] = useState("");
  const query = useQuery({
    queryKey: ["document-contexts", jobId],
    queryFn: () => allRows<Context>(`/attachments/contexts?job_id=${jobId}`),
    enabled: can("attachments") && can("jobs"),
  });
  if (!can("attachments"))
    return (
      <p className="muted">Document access is not assigned to your role.</p>
    );
  if (query.isPending) return <p role="status">Loading document records...</p>;
  if (query.error)
    return (
      <div role="alert">
        <p>{query.error.message}</p>
        <Button onClick={() => void query.refetch()}>
          Retry document records
        </Button>
      </div>
    );
  const contexts = query.data ?? [];
  const selected =
    contexts.find(
      (item) => `${item.entity_type}:${item.entity_id}` === chosen,
    ) ?? contexts[0];
  return (
    <>
      <label className="field">
        <span>Attach to record in {jobNumber}</span>
        <select
          value={
            selected ? `${selected.entity_type}:${selected.entity_id}` : ""
          }
          onChange={(event) => setChosen(event.target.value)}
        >
          {contexts.map((item) => (
            <option
              key={`${item.entity_type}:${item.entity_id}`}
              value={`${item.entity_type}:${item.entity_id}`}
            >
              {item.entity_type.replaceAll("_", " ")} / {item.label}
            </option>
          ))}
        </select>
      </label>
      {selected && (
        <AttachmentPanel
          key={`${selected.entity_type}:${selected.entity_id}`}
          entityType={selected.entity_type}
          entityId={selected.entity_id}
          jobId={jobId}
          recordLabel={`${jobNumber} / ${selected.label}`}
        />
      )}
    </>
  );
}
