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
import { getInquiryDetail, listInquiries } from "../services/inquiries";
import type { InlineButton } from "../types";

export async function inquiryListScreen(pageInput = 1): Promise<Screen> {
  const { rows, page, totalPages, total } = await listInquiries(pageInput);
  if (!rows.length) {
    return {
      text: `📥 ${bold("Inquiries")}\n\nNo inquiries yet. Send /demo <brief> to create one.`,
      keyboard: inlineKeyboard([backToMenuRow()]),
    };
  }

  const lines = [
    `📥 ${bold("Inquiries")}`,
    italic(`Page ${page} of ${totalPages} · ${total} total`),
    "",
    "Tap an inquiry to see client details, proposals, and tracking.",
  ];

  const rowsOfButtons: InlineButton[][] = rows.map((row) => {
    const label = row.clientName || row.companyName || truncate(row.description, 30) || "Inquiry";
    return [
      callbackButton(
        `• ${truncate(label, 26)} · ${statusLabel(row.status)}`,
        `iv:${row.id}:${page}`,
      ),
    ];
  });

  if (totalPages > 1) {
    const nav: InlineButton[] = [];
    if (page > 1) nav.push(callbackButton("◀️ Previous", `il:${page - 1}`));
    if (page < totalPages) nav.push(callbackButton("Next ▶️", `il:${page + 1}`));
    rowsOfButtons.push(nav);
  }
  rowsOfButtons.push([
    callbackButton("📋 Pending approvals", "pl:1"),
    callbackButton("🛠 Runs", "rl:1"),
  ]);
  rowsOfButtons.push(backToMenuRow());

  return {
    text: lines.join("\n"),
    keyboard: inlineKeyboard(rowsOfButtons),
  };
}

export async function inquiryDetailScreen(
  inquiryId: string,
  pageInput = 1,
  notice?: string | null,
): Promise<Screen | null> {
  const detail = await getInquiryDetail(inquiryId);
  if (!detail) return null;
  const page = parsePage(String(pageInput));

  const client = [detail.clientName, detail.companyName].filter(Boolean).join(" · ") || "Not provided";
  const lines = [
    `📥 ${bold("Inquiry details")}`,
    "",
    `${bold("Client:")} ${escapeHtml(client)}`,
  ];
  if (detail.clientEmail) lines.push(`${bold("Email:")} ${escapeHtml(detail.clientEmail)}`);
  lines.push(`${bold("Status:")} ${escapeHtml(statusLabel(detail.status))}`);
  if (detail.projectCategory) {
    lines.push(`${bold("Category:")} ${escapeHtml(statusLabel(detail.projectCategory))}`);
  }
  if (detail.budget) lines.push(`${bold("Budget:")} ${escapeHtml(detail.budget)}`);
  if (detail.expectedDeadline) lines.push(`${bold("Deadline:")} ${escapeHtml(detail.expectedDeadline)}`);
  if (detail.preferredTechnology) {
    lines.push(`${bold("Technology:")} ${escapeHtml(truncate(detail.preferredTechnology, 160))}`);
  }
  lines.push(`${bold("Created:")} ${escapeHtml(formatDate(detail.createdAt))}`);
  lines.push(`${bold("Updated:")} ${escapeHtml(formatDate(detail.updatedAt))}`);
  lines.push("", `${bold("Project brief")}`, escapeHtml(truncate(detail.projectDescription, 600)));
  if (notice) lines.push("", escapeHtml(notice));

  const rows: InlineButton[][] = [];
  if (detail.proposals.length) {
    lines.push("", `${bold("Proposals")}`);
    for (const proposal of detail.proposals.slice(0, 4)) {
      lines.push(
        `• ${escapeHtml(truncate(proposal.title, 46))} · v${proposal.version} · ${escapeHtml(statusLabel(proposal.status))}`,
      );
      rows.push([
        callbackButton(
          `📄 ${truncate(proposal.title, 24)} · v${proposal.version} · ${statusLabel(proposal.status)}`,
          `pv:${proposal.id}:0`,
        ),
      ]);
    }
  } else {
    lines.push("", italic("No proposal has been generated for this inquiry yet."));
  }

  const portal = portalButton("🌐 Open inquiry in Admin Portal", `/admin/inquiries/${detail.id}`);
  if (portal) rows.push([portal]);
  const tracking = detail.trackingPath
    ? portalButton("🔗 Open tracking page", detail.trackingPath)
    : null;
  if (tracking) rows.push([tracking]);

  rows.push([callbackButton("⬅️ Back to inquiries", `il:${page}`)]);
  rows.push(backToMenuRow());

  return { text: lines.join("\n"), keyboard: inlineKeyboard(rows) };
}

export async function sendInquiryList(ctx: TelegramContext, page = 1) {
  await renderScreen(ctx, await inquiryListScreen(page), "send");
}

export async function handleInquiryCallback(
  ctx: TelegramContext,
  data: string,
): Promise<boolean> {
  const [action, id, extra] = data.split(":");
  if (action === "il") {
    const screen = await inquiryListScreen(parsePage(id));
    await answerCallback(ctx);
    await renderScreen(ctx, screen);
    return true;
  }
  if (action === "iv") {
    if (!id) return false;
    const page = parsePage(extra);
    const screen = await inquiryDetailScreen(id, page);
    await answerCallback(ctx);
    if (!screen) {
      await sendReply(ctx, "Inquiry not found.");
      await renderScreen(ctx, await inquiryListScreen(1));
      return true;
    }
    await renderScreen(ctx, screen);
    return true;
  }
  return false;
}
