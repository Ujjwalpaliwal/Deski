import { sendDocument } from "../client";
import {
  bold,
  code,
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
  noticeLine,
  parsePage,
  portalButton,
  renderScreen,
  sendReply,
  type Screen,
  type TelegramContext,
} from "../render";
import {
  clearRevisionPrompt,
  setRevisionPrompt,
} from "../services/conversations";
import {
  approveProposal,
  canReviseProposal,
  getProposalDetail,
  getProposalPdf,
  getRevisionBusyError,
  listPendingProposals,
  rejectProposal,
  type ProposalDetail,
} from "../services/proposals";
import type { InlineButton } from "../types";

function formatInr(value?: number): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "";
  return `₹${Math.round(value).toLocaleString("en-IN")}`;
}

function clientLine(detail: ProposalDetail): string {
  const parts = [detail.client.name, detail.client.company, detail.client.email]
    .map((value) => value?.trim())
    .filter(Boolean);
  return parts.length ? parts.join(" · ") : "Not provided";
}

export async function pendingListScreen(pageInput = 1): Promise<Screen> {
  const { rows, page, totalPages, total } = await listPendingProposals(pageInput);
  if (!rows.length) {
    return {
      text: `📋 ${bold("Pending approvals")}\n\nNo proposals are waiting for approval.`,
      keyboard: inlineKeyboard([
        [callbackButton("📥 Inquiries", "il:1"), callbackButton("🛠 Runs", "rl:1")],
        [callbackButton("📊 Dashboard", "m:dashboard"), callbackButton("⬅️ Menu", "m:home")],
      ]),
    };
  }

  const lines = [
    `📋 ${bold("Pending approvals")}`,
    italic(`Page ${page} of ${totalPages} · ${total} waiting`),
    "",
    "Tap a proposal to see details and actions.",
  ];

  const rowsOfButtons: InlineButton[][] = rows.map((row) => [
    callbackButton(
      `• ${truncate(row.title, 34)} · v${row.version}`,
      `pv:${row.id}:${page}`,
    ),
  ]);

  if (totalPages > 1) {
    const nav: InlineButton[] = [];
    if (page > 1) nav.push(callbackButton("◀️ Previous", `pl:${page - 1}`));
    if (page < totalPages) nav.push(callbackButton("Next ▶️", `pl:${page + 1}`));
    rowsOfButtons.push(nav);
  }
  rowsOfButtons.push([
    callbackButton("📥 Inquiries", "il:1"),
    callbackButton("🛠 Runs", "rl:1"),
  ]);
  rowsOfButtons.push([
    callbackButton("📊 Dashboard", "m:dashboard"),
    callbackButton("⬅️ Menu", "m:home"),
  ]);

  return {
    text: lines.join("\n"),
    keyboard: inlineKeyboard(rowsOfButtons),
  };
}

export async function proposalDetailScreen(
  proposalId: string,
  pageInput = 1,
  notice?: string | null,
): Promise<Screen | null> {
  const detail = await getProposalDetail(proposalId);
  if (!detail) return null;
  const page = parsePage(String(pageInput));

  const lines: string[] = [
    `📄 ${bold(detail.title)}`,
    italic(`Version ${detail.version} · ${statusLabel(detail.status)}`),
    "",
    `${bold("Status:")} ${escapeHtml(statusLabel(detail.status))}`,
  ];
  if (detail.inquiryStatus) {
    lines.push(`${bold("Inquiry status:")} ${escapeHtml(statusLabel(detail.inquiryStatus))}`);
  }
  lines.push(`${bold("Client:")} ${escapeHtml(clientLine(detail))}`);
  lines.push(`${bold("Created:")} ${escapeHtml(formatDate(detail.createdAt))}`);
  lines.push(`${bold("Last updated:")} ${escapeHtml(formatDate(detail.updatedAt))}`);
  if (detail.publishedAt) {
    lines.push(`${bold("Published:")} ${escapeHtml(formatDate(detail.publishedAt))}`);
  }
  if (detail.riskLevel) {
    lines.push(`${bold("Risk:")} ${escapeHtml(statusLabel(detail.riskLevel))}`);
  }
  if (detail.budget && (detail.budget.rangeMin || detail.budget.rangeMax)) {
    const min = formatInr(detail.budget.rangeMin);
    const max = formatInr(detail.budget.rangeMax);
    lines.push(`${bold("Indicative range:")} ${escapeHtml(min)} – ${escapeHtml(max)}`);
  }
  if (typeof detail.durationDays === "number") {
    lines.push(`${bold("Estimated timeline:")} ${detail.durationDays} days`);
  }
  if (detail.adminReason) {
    lines.push(`${bold("Rejection note:")} ${escapeHtml(truncate(detail.adminReason, 300))}`);
  }
  if (detail.overview) {
    lines.push("", `${bold("Summary")}`, escapeHtml(truncate(detail.overview, 600)));
  }
  lines.push(noticeLine(notice));
  lines.push("", italic("Reference: ") + code(detail.id.slice(-6)));

  const rows: InlineButton[][] = [];
  if (detail.status === "pending_review") {
    rows.push([
      callbackButton("✅ Approve", `pa:${detail.id}:${detail.version}`),
      callbackButton("❌ Reject", `pr:${detail.id}:${detail.version}`),
    ]);
  }
  if (canReviseProposal(detail.status)) {
    rows.push([callbackButton("✏️ Ask AI to revise", `prv:${detail.id}:${detail.version}`)]);

    const portal = portalButton("🌐 Open in Admin Portal", `/admin/proposals?focus=${detail.id}`);
    rows.push(portal ? [callbackButton("📄 View PDF", `ppdf:${detail.id}`), portal] : [callbackButton("📄 View PDF", `ppdf:${detail.id}`)]);
  } else {
    const portal = portalButton("🌐 Open in Admin Portal", `/admin/proposals?focus=${detail.id}`);
    rows.push(portal ? [callbackButton("📄 View PDF", `ppdf:${detail.id}`), portal] : [callbackButton("📄 View PDF", `ppdf:${detail.id}`)]);
  }

  if (detail.latest && detail.latest.id !== detail.id) {
    rows.push([
      callbackButton(
        `🆕 Latest version (v${detail.latest.version})`,
        `pv:${detail.latest.id}:${page}`,
      ),
    ]);
  }
  rows.push([callbackButton("⬅️ Back to pending", `pl:${page}`)]);
  rows.push(backToMenuRow());

  return { text: lines.join("\n"), keyboard: inlineKeyboard(rows) };
}

export async function sendProposalDetail(
  ctx: TelegramContext,
  proposalId: string,
  page = 1,
) {
  const screen = await proposalDetailScreen(proposalId, page);
  if (!screen) {
    await sendReply(ctx, `Proposal not found. Use /pending to browse proposals.`);
    return;
  }
  await renderScreen(ctx, screen, "send");
}

export async function handleProposalCallback(
  ctx: TelegramContext,
  data: string,
): Promise<boolean> {
  const [action, id, extra] = data.split(":");

  if (action === "pl") {
    const screen = await pendingListScreen(parsePage(id));
    await answerCallback(ctx);
    await renderScreen(ctx, screen);
    return true;
  }

  if (action === "pv") {
    if (!id) return false;
    const page = parsePage(extra);
    const screen = await proposalDetailScreen(id, page);
    await answerCallback(ctx);
    if (!screen) {
      await renderScreen(ctx, await pendingListScreen(1));
      return true;
    }
    await renderScreen(ctx, screen);
    return true;
  }

  if (action === "pc") {
    await clearRevisionPrompt(ctx.userId);
    await answerCallback(ctx, "Cancelled.");
    const screen = await proposalDetailScreen(id, parsePage(extra));
    if (screen) await renderScreen(ctx, screen);
    else await renderScreen(ctx, await pendingListScreen(1));
    return true;
  }

  const expectedVersion = extra && /^\d+$/.test(extra) ? Number(extra) : undefined;
  const page = 1;
  const actor = `telegram:${ctx.userId}`;

  if (action === "pa") {
    const result = await approveProposal({ proposalId: id, expectedVersion, actor });
    await answerCallback(ctx, result.reason);
    if (result.outcome === "not_found") {
      await renderScreen(ctx, await pendingListScreen(1));
      return true;
    }
    const screen = await proposalDetailScreen(id, page, result.ok ? null : result.reason);
    if (screen) await renderScreen(ctx, screen);
    else await renderScreen(ctx, await pendingListScreen(1));
    return true;
  }

  if (action === "pr") {
    const result = await rejectProposal({
      proposalId: id,
      expectedVersion,
      actor,
      reason: "Rejected from Telegram",
    });
    await answerCallback(ctx, result.reason);
    if (result.outcome === "not_found") {
      await renderScreen(ctx, await pendingListScreen(1));
      return true;
    }
    const screen = await proposalDetailScreen(id, page, result.ok ? null : result.reason);
    if (screen) await renderScreen(ctx, screen);
    else await renderScreen(ctx, await pendingListScreen(1));
    return true;
  }

  if (action === "prv") {
    const detail = await getProposalDetail(id);
    if (!detail) {
      await answerCallback(ctx, "Proposal not found.");
      await renderScreen(ctx, await pendingListScreen(1));
      return true;
    }
    if (expectedVersion !== undefined && expectedVersion !== detail.version) {
      const reason = "This proposal has a newer version. Open the latest version instead.";
      await answerCallback(ctx, reason);
      const fresh = await proposalDetailScreen(
        detail.latest?.id ?? id,
        page,
        reason,
      );
      await renderScreen(ctx, fresh ?? (await pendingListScreen(1)));
      return true;
    }
    if (!canReviseProposal(detail.status)) {
      const reason = `This proposal is ${statusLabel(detail.status)} and is not eligible for revision.`;
      await answerCallback(ctx, reason);
      const fresh = await proposalDetailScreen(id, page, reason);
      await renderScreen(ctx, fresh ?? (await pendingListScreen(1)));
      return true;
    }
    const busy = await getRevisionBusyError(detail.inquiryId);
    if (busy) {
      await answerCallback(ctx, busy);
      const fresh = await proposalDetailScreen(id, page, busy);
      await renderScreen(ctx, fresh ?? (await pendingListScreen(1)));
      return true;
    }

    await setRevisionPrompt({
      telegramUserId: ctx.userId,
      chatId: String(ctx.chatId),
      proposalId: detail.id,
      proposalVersion: detail.version,
    });
    await answerCallback(ctx, "Send the changes as your next message.");
    const promptScreen: Screen = {
      text: [
        `✏️ ${bold("Ask AI to revise")}`,
        "",
        `${bold("Proposal:")} ${escapeHtml(detail.title)}`,
        italic(`Version ${detail.version}`),
        "",
        "Send the changes you want as your next message. I will start the revision and notify you when the new version is ready.",
        "",
        italic("Example: Add a payment page and keep the same timeline."),
        "",
        italic("This prompt expires in 30 minutes. Send /pending to cancel."),
      ].join("\n"),
      keyboard: inlineKeyboard([
        [callbackButton("❌ Cancel", `pc:${detail.id}:${page}`)],
      ]),
    };
    await renderScreen(ctx, promptScreen);
    return true;
  }

  if (action === "ppdf") {
    if (!id) return false;
    let pdf: Awaited<ReturnType<typeof getProposalPdf>>;
    try {
      pdf = await getProposalPdf(id);
    } catch (error) {
      const message = error instanceof Error ? error.message : "PDF is not available.";
      await answerCallback(ctx, "PDF is not available.");
      await sendReply(ctx, `📄 ${bold("PDF not available")}\n\n${escapeHtml(message)}`);
      return true;
    }
    const caption = `📄 ${bold(pdf.title)} · v${pdf.version}`;
    const result = await sendDocument(ctx.token, {
      chatId: ctx.chatId,
      filename: `deski-proposal-${pdf.version}.pdf`,
      bytes: pdf.bytes,
      caption,
    });
    await answerCallback(
      ctx,
      result.ok ? "PDF sent." : "Telegram could not deliver the PDF right now. Try again.",
    );
    if (!result.ok) {
      console.error("Telegram sendDocument failed:", result.description || "unknown error");
    }
    return true;
  }

  return false;
}
