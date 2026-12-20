"use client";

import { use, useEffect, useState } from "react";
import { PageHeader, StatusPill } from "@/components/ui";

type Stage = {
  name?: string;
  status?: string;
  durationMs?: number;
  error?: string;
  input?: unknown;
  output?: unknown;
  tokenUsage?: { total?: number };
};

type Execution = {
  executionStatus?: string;
  modelName?: string;
  promptVersion?: string;
  retryCount?: number;
  errorMessages?: string[];
  stages?: Stage[];
  events?: { at: string; type: string; message: string }[];
  decision?: unknown;
};

export default function ExecutionDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [execution, setExecution] = useState<Execution | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(`/api/admin/executions/${id}`).then((r) => r.json()).then((d) => setExecution(d.execution)).catch(() => undefined);
  }, [id]);

  async function retry() {
    setBusy(true);
    await fetch(`/api/admin/executions/${id}/retry`, { method: "POST" });
    setBusy(false);
  }

  if (!execution) return <div className="card">Loading execution…</div>;

  return (
    <div>
      <PageHeader
        eyebrow="Execution detail"
        title={id.slice(-10)}
        description="Stage-by-stage record of the agent run, including model output and decisions."
        actions={
          <>
            <StatusPill value={execution.executionStatus} />
            {execution.executionStatus === "failed" && (
              <button className="button" disabled={busy} onClick={() => void retry()}>
                {busy ? "Retrying…" : "Retry execution ↻"}
              </button>
            )}
          </>
        }
      />

      <section className="card">
        <dl className="kv">
          <dt>Status</dt><dd>{execution.executionStatus || "—"}</dd>
          <dt>Model</dt><dd>{execution.modelName || "No model recorded"}</dd>
          <dt>Prompt</dt><dd>{execution.promptVersion || "—"}</dd>
          <dt>Retries</dt><dd>{execution.retryCount ?? 0}</dd>
        </dl>
        {execution.errorMessages?.length ? <p className="error mt-4">{execution.errorMessages.join(" · ")}</p> : null}
      </section>

      {(execution.stages || []).map((stage) => (
        <section key={stage.name} className="card">
          <div className="page-head" style={{ marginBottom: 12 }}>
            <div>
              <p className="eyebrow">{stage.name || "Stage"}</p>
              <p className="small muted mt-1">
                {stage.status || "—"}
                {stage.durationMs ? ` · ${stage.durationMs}ms` : ""}
                {stage.tokenUsage?.total ? ` · ${stage.tokenUsage.total} tokens` : ""}
              </p>
            </div>
            <StatusPill value={stage.status} />
          </div>
          {stage.error && <p className="error mb-3">{stage.error}</p>}
          <pre className="json">{JSON.stringify({ input: stage.input, output: stage.output }, null, 2)}</pre>
        </section>
      ))}

      <section className="card">
        <p className="eyebrow">Execution events</p>
        {(execution.events || []).length ? (
          <ol className="list-clean">
            {execution.events?.map((event, index) => (
              <li key={`${event.at}-${index}`} className="timeline-event">
                <strong>{event.message}</strong>
                <span>{event.type} · {new Date(event.at).toLocaleString("en-IN")}</span>
              </li>
            ))}
          </ol>
        ) : <p className="mt-3 small muted">No events recorded yet.</p>}
      </section>

      <section className="card">
        <p className="eyebrow">Decision</p>
        <pre className="json mt-3">{JSON.stringify(execution.decision, null, 2)}</pre>
      </section>
    </div>
  );
}
