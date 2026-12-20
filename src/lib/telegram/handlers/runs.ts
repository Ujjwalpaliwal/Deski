import {
  bold,
  escapeHtml,
  formatDate,
  italic,
  statusLabel,
  truncate,
} from "../formatting";
import { callbackButton, inlineKeyboard } from "../keyboards";
import {
  answerCallback,
  backToMenuRow,
  parsePage,
  portalButton,
  renderScreen,
  sendReply,
  type Screen,
  type TelegramContext,
} from "../render";
import { scheduleExecution } from "../schedule";
import { getRunDetail, listRuns, retryRun } from "../services/runs";
import type { InlineButton } from "../types";

function formatDuration(durationMs?: number | null): string {
  if (typeof durationMs !== "number" || !Number.isFinite(durationMs) || durationMs < 0) {
    return "Not recorded";
  }
  if (durationMs < 1000) return `${Math.round(durationMs)} ms`;
  const seconds = durationMs / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  return `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`;
}

export async function runListScreen(pageInput = 1): Promise<Screen> {
  const { rows, page, totalPages, total } = await listRuns(pageInput);
  if (!rows.length) {
    return {
      text: `🛠 ${bold("Runs")}\n\nNo agent runs recorded yet.`,
      keyboard: inlineKeyboard([backToMenuRow()]),
    };
  }

  const lines = [
    `🛠 ${bold("Runs")}`,
    italic(`Page ${page} of ${totalPages} · ${total} total`),
    "",
    "Tap a run to see timestamps, errors, and retry options.",
  ];

  const rowsOfButtons: InlineButton[][] = rows.map((row) => {
    const kind = row.type === "revision" ? "Revision" : "Inquiry";
    const retry = row.status === "failed" ? " · ♻️ retry" : "";
    return [
      callbackButton(
        `• ${kind} · ${statusLabel(row.status)}${retry}`,
        `rv:${row.id}:${page}`,
      ),
    ];
  });

  if (totalPages > 1) {
    const nav: InlineButton[] = [];
    if (page > 1) nav.push(callbackButton("◀️ Previous", `rl:${page - 1}`));
    if (page < totalPages) nav.push(callbackButton("Next ▶️", `rl:${page + 1}`));
    rowsOfButtons.push(nav);
  }
  rowsOfButtons.push([
    callbackButton("📋 Pending approvals", "pl:1"),
    callbackButton("📥 Inquiries", "il:1"),
  ]);
  rowsOfButtons.push(backToMenuRow());

  return {
    text: lines.join("\n"),
    keyboard: inlineKeyboard(rowsOfButtons),
  };
}

export async function runDetailScreen(
  runId: string,
  pageInput = 1,
  notice?: string | null,
): Promise<Screen | null> {
  const detail = await getRunDetail(runId);
  if (!detail) return null;
  const page = parsePage(String(pageInput));

  const kind = detail.type === "revision" ? "Revision" : "Inquiry";
  const lines = [
    `🛠 ${bold(`${kind} run`)}`,
    italic(statusLabel(detail.status)),
    "",
    `${bold("Status:")} ${escapeHtml(statusLabel(detail.status))}`,
    `${bold("Retries:")} ${detail.retryCount}`,
    `${bold("Created:")} ${escapeHtml(formatDate(detail.createdAt))}`,
    `${bold("Started:")} ${escapeHtml(formatDate(detail.startedAt))}`,
    `${bold("Completed:")} ${escapeHtml(formatDate(detail.completedAt))}`,
    `${bold("Duration:")} ${escapeHtml(formatDuration(detail.durationMs))}`,
  ];
  if (detail.inquiryStatus) {
    lines.push(`${bold("Inquiry status:")} ${escapeHtml(statusLabel(detail.inquiryStatus))}`);
  }
  if (detail.revisionInstructions) {
    lines.push("", `${bold("Revision instructions")}`, escapeHtml(truncate(detail.revisionInstructions, 500)));
  }
  if (detail.errorMessages.length) {
    lines.push("", `${bold("Errors")}`);
    for (const message of detail.errorMessages.slice(-3)) {
      lines.push(`• ${escapeHtml(truncate(message, 300))}`);
    }
  }
  if (notice) lines.push("", escapeHtml(notice));
  lines.push("", italic("Reference: ") + `<code>${escapeHtml(detail.id.slice(-6))}</code>`);

  const rows: InlineButton[][] = [];
  if (detail.status === "failed") {
    rows.push([callbackButton("♻️ Retry failed run", `rr:${detail.id}:${page}`)]);
  }
  if (detail.finalProposalId) {
    rows.push([callbackButton("📄 Open resulting proposal", `pv:${detail.finalProposalId}:0`)]);
  } else if (detail.baseProposalId) {
    rows.push([callbackButton("📄 Open base proposal", `pv:${detail.baseProposalId}:0`)]);
  }
  const portal = portalButton("🌐 Open run in Admin Portal", `/admin/executions/${detail.id}`);
  if (portal) rows.push([portal]);
  if (detail.inquiryId) {
    const inquiryPortal = portalButton("📥 Open inquiry in Admin Portal", `/admin/inquiries/${detail.inquiryId}`);
    if (inquiryPortal) rows.push([inquiryPortal]);
  }
  rows.push([callbackButton("⬅️ Back to runs", `rl:${page}`)]);
  rows.push(backToMenuRow());

  return { text: lines.join("\n"), keyboard: inlineKeyboard(rows) };
}

export async function sendRunList(ctx: TelegramContext, page = 1) {
  await renderScreen(ctx, await runListScreen(page), "send");
}

export async function handleRunCallback(
  ctx: TelegramContext,
  data: string,
): Promise<boolean> {
  const [action, id, extra] = data.split(":");
  if (action === "rl") {
    const screen = await runListScreen(parsePage(id));
    await answerCallback(ctx);
    await renderScreen(ctx, screen);
    return true;
  }
  if (action === "rv") {
    if (!id) return false;
    const page = parsePage(extra);
    const screen = await runDetailScreen(id, page);
    await answerCallback(ctx);
    if (!screen) {
      await sendReply(ctx, "Run not found.");
      await renderScreen(ctx, await runListScreen(1));
      return true;
    }
    await renderScreen(ctx, screen);
    return true;
  }
  if (action === "rr") {
    if (!id) return false;
    const page = parsePage(extra);
    const result = await retryRun({ runId: id, actor: `telegram:${ctx.userId}` });
    if (result.outcome === "requeued") scheduleExecution(id);
    await answerCallback(ctx, result.reason);
    if (result.outcome === "not_found") {
      await renderScreen(ctx, await runListScreen(page));
      return true;
    }
    const screen = await runDetailScreen(id, page, result.ok ? "Retry queued." : result.reason);
    await renderScreen(ctx, screen ?? (await runListScreen(page)));
    return true;
  }
  return false;
}
