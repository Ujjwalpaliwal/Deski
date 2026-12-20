import { AuditEvent, Execution, Inquiry, Proposal } from "@/lib/models";
import {
  bold,
  code,
  escapeHtml,
  formatDate,
  italic,
  truncate,
} from "../formatting";
import {
  adminUserIds,
  listTelegramAdmins,
  revokeTelegramAdmin,
} from "../admin";
import { callbackButton, inlineKeyboard } from "../keyboards";
import {
  answerCallback,
  backToMenuRow,
  portalButton,
  renderScreen,
  sendReply,
  type Screen,
  type TelegramContext,
} from "../render";
import { pendingListScreen } from "./proposals";

export function menuScreen(authorized: boolean): Screen {
  const text = [
    `👋 ${bold("deski")}`,
    "",
    authorized
      ? "You are authorized as an admin. Use the buttons below to review proposals, inquiries, and runs."
      : "Send the email you used with your brief (or /track &lt;email&gt;) to check your proposal tracking status.\n\nThis bot only shows tracking status publicly. Full proposals stay behind your private web link. Admin commands require /auth &lt;code&gt; from Admin → Settings.",
  ].join("\n");

  const rows = authorized
    ? [
        [
          callbackButton("📋 Pending approvals", "pl:1"),
          callbackButton("📊 Dashboard", "m:dashboard"),
        ],
        [
          callbackButton("📥 Inquiries", "il:1"),
          callbackButton("🛠 Runs", "rl:1"),
        ],
        [
          callbackButton("👥 Admins", "m:admins"),
          callbackButton("📝 How to send a brief", "m:demo"),
        ],
        [callbackButton("❓ Help", "m:help")],
      ]
    : [
        [callbackButton("🔎 Track by email", "m:track")],
        [callbackButton("❓ Help", "m:help")],
      ];

  const portal = portalButton("🌐 Open in Admin Portal", "/admin/dashboard");
  if (authorized && portal) rows.push([portal]);

  return { text, keyboard: inlineKeyboard(rows) };
}

export function welcomeScreen(userId: string): Screen {
  const base = menuScreen(true);
  return {
    text: [
      `✅ ${bold("Authorized")}`,
      "",
      `Your Telegram user id is ${code(userId)}. You can now review proposals, inquiries, and runs from the menu below.`,
      "",
      base.text,
    ].join("\n"),
    keyboard: base.keyboard,
  };
}

export function demoHelpScreen(authorized: boolean): Screen {
  const rows = [
    [callbackButton("⬅️ Back", "m:home")],
  ];
  if (!authorized) rows[0].unshift(callbackButton("❓ Help", "m:help"));
  return {
    text: [
      `📝 ${bold("Send a project brief")}`,
      "",
      "Send a message that starts with /demo followed by your requirements.",
      "",
      "Example:",
      code("/demo We need a customer portal with login, ticket list, and an admin reply page."),
      "",
      "I will create an inquiry, generate a proposal, and send the tracking link. Briefs must be at least 20 characters.",
    ].join("\n"),
    keyboard: inlineKeyboard(rows),
  };
}

export async function dashboardScreen(): Promise<Screen> {
  const [inquiries, executions, succeeded, failed, proposals, published, pending] = await Promise.all([
    Inquiry.countDocuments({}),
    Execution.countDocuments({}),
    Execution.countDocuments({ executionStatus: "succeeded" }),
    Execution.countDocuments({ executionStatus: "failed" }),
    Proposal.countDocuments({}),
    Proposal.countDocuments({ publicationStatus: "published" }),
    Proposal.countDocuments({ publicationStatus: "pending_review" }),
  ]);
  const text = [
    `📊 ${bold("Deski dashboard")}`,
    "",
    `${bold("Inquiries:")} ${inquiries}`,
    `${bold("Proposals:")} ${proposals}`,
    `${bold("Pending review:")} ${pending}`,
    `${bold("Published:")} ${published}`,
    `${bold("Executions:")} ${executions} (${succeeded} succeeded · ${failed} failed)`,
  ].join("\n");
  const rows = [
    [
      callbackButton("📋 Pending approvals", "pl:1"),
      callbackButton("📥 Inquiries", "il:1"),
    ],
    [callbackButton("🛠 Runs", "rl:1"), callbackButton("⬅️ Menu", "m:home")],
  ];
  const portal = portalButton("🌐 Open in Admin Portal", "/admin/dashboard");
  if (portal) rows.push([portal]);
  return { text, keyboard: inlineKeyboard(rows) };
}

export async function adminListScreen(notice?: string | null): Promise<Screen> {
  const admins = await listTelegramAdmins();
  const active = admins.filter((admin) => admin.status === "active");
  const lines = [
    `👥 ${bold("Telegram admins")}`,
    "",
  ];
  if (!active.length) {
    lines.push("No active Telegram admins.");
  } else {
    for (const admin of active) {
      const name = admin.displayName ? `@${admin.displayName}` : "Telegram user";
      const source = admin.source === "env" ? "environment" : "authorized via code";
      lines.push(
        `• ${escapeHtml(name)} · ${code(admin.telegramUserId)} · ${escapeHtml(source)}` +
          (admin.lastSeenAt ? ` · seen ${escapeHtml(formatDate(admin.lastSeenAt))}` : ""),
      );
    }
  }
  lines.push("", italic("Admins from TELEGRAM_ADMIN_USER_IDS must be removed from the environment."));
  if (notice) lines.push("", escapeHtml(notice));

  const rows = active
    .filter((admin) => admin.source === "auth_code")
    .map((admin) => [
      callbackButton(
        `Revoke ${truncate(admin.displayName ? `@${admin.displayName}` : admin.telegramUserId, 24)}`,
        `arv:${admin.telegramUserId}`,
      ),
    ]);
  rows.push(backToMenuRow());
  return { text: lines.join("\n"), keyboard: inlineKeyboard(rows) };
}

export async function revokeAdminRecord(
  telegramUserId: string,
  actor: string,
): Promise<{ ok: boolean; reason: string }> {
  const id = telegramUserId.trim();
  if (!id) return { ok: false, reason: "Provide a Telegram user id." };
  if (adminUserIds().includes(id)) {
    return {
      ok: false,
      reason: "This admin is configured in TELEGRAM_ADMIN_USER_IDS and must be removed from the environment.",
    };
  }
  const revoked = await revokeTelegramAdmin(id);
  if (!revoked) {
    return { ok: false, reason: "No active stored admin was found for that id." };
  }
  await AuditEvent.create({
    actor,
    action: "revoke_telegram_admin",
    target: id,
    data: { channel: "telegram" },
  });
  return { ok: true, reason: `Revoked Telegram admin access for ${id}.` };
}

export async function handleMenuCallback(
  ctx: TelegramContext,
  data: string,
): Promise<boolean> {
  if (data === "m:home" || data === "m:help") {
    await answerCallback(ctx);
    await renderScreen(ctx, menuScreen(ctx.authorized));
    return true;
  }
  if (data === "m:demo") {
    if (!ctx.authorized) {
      await answerCallback(ctx, "Admins only. Use /auth <code> first.");
      await sendReply(
        ctx,
        "Creating proposals via Telegram is restricted to admins. Send your email (or /track &lt;email&gt;) to check proposal tracking status.",
      );
      return true;
    }
    await answerCallback(ctx);
    await renderScreen(ctx, demoHelpScreen(ctx.authorized));
    return true;
  }
  if (data === "m:dashboard") {
    if (!ctx.authorized) return false;
    const screen = await dashboardScreen();
    await answerCallback(ctx);
    await renderScreen(ctx, screen);
    return true;
  }
  if (data === "m:pending") {
    if (!ctx.authorized) return false;
    const screen = await pendingListScreen(1);
    await answerCallback(ctx);
    await renderScreen(ctx, screen);
    return true;
  }
  if (data === "m:admins") {
    if (!ctx.authorized) return false;
    const screen = await adminListScreen();
    await answerCallback(ctx);
    await renderScreen(ctx, screen);
    return true;
  }
  if (data.startsWith("arv:")) {
    if (!ctx.authorized) return false;
    const id = data.slice(4).trim();
    const result = await revokeAdminRecord(id, `telegram:${ctx.userId}`);
    await answerCallback(ctx, result.reason);
    await renderScreen(ctx, await adminListScreen(result.ok ? null : result.reason));
    return true;
  }
  return false;
}

export async function sendMenu(ctx: TelegramContext) {
  await sendReply(ctx, menuScreen(ctx.authorized).text, menuScreen(ctx.authorized).keyboard);
}
