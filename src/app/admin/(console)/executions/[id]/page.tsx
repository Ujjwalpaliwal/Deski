"use client";

import { use, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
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
  const router = useRouter();
  const [execution, setExecution] = useState<Execution | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function deleteRun() {
    if (!window.confirm("Delete this execution record permanently?")) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/executions/${id}`, { method: "DELETE" });
      if (!response.ok) {
        const d = await response.json().catch(() => ({}));
        setError(d.error || "Unable to delete execution.");
        return;
      }
      router.push("/admin/executions");
      router.refresh();
    } catch {
      setError("Network error while deleting execution.");
    } finally {
      setBusy(false);
    }
  }

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/admin/executions/${id}`, { cache: "no-store" });
      const d = await response.json();
      if (!response.ok) setError(d.error || "Execution not found.");
      else setExecution(d.execution);
    } catch {
      setError("Unable to load execution.");
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function retry() {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch(`/api/admin/executions/${id}/retry`, { method: "POST" });
      const d = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(d.error || "Unable to retry execution.");
        return;
      }
      setMessage("Retry queued. Refreshing status…");
      await load();
      setTimeout(() => void load(), 2500);
    } catch {
      setError("Network error while queuing retry.");
    } finally {
      setBusy(false);
    }
  }

  if (error && !execution) {
    return (
      <div className="card">
        <p className="form-error">{error}</p>
        <Link className="button ghost" href="/admin/executions">← Back to executions</Link>
      </div>
    );
  }
  if (!execution) {
    return (
      <div className="card">
        <span className="skeleton" style={{ width: 200, height: 20, marginBottom: 12 }} />
        <br />
        <span className="skeleton" style={{ width: "100%", height: 90 }} />
      </div>
    );
  }

  return (
    <div className="fade-up">
      <PageHeader
        eyebrow="Execution detail"
        title={`#${id.slice(-6).toUpperCase()}`}
        description="Stage-by-stage record of the agent run, including model output and decisions."
        actions={
          <>
            <Link className="button ghost" href="/admin/executions">← All runs</Link>
            <StatusPill value={execution.executionStatus} />
            <button className="button ghost" onClick={() => void load()}>Refresh ↻</button>
            {execution.executionStatus === "failed" && (
              <button className="button" disabled={busy} onClick={() => void retry()}>
                {busy ? "Retrying…" : "Retry execution ↻"}
              </button>
            )}
            <button className="button danger ghost" disabled={busy} onClick={() => void deleteRun()}>
              Delete run
            </button>
          </>
        }
      />

      {message && <p className="notice mb-4">{message}</p>}
      {error && <p className="form-error mb-4">{error}</p>}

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
