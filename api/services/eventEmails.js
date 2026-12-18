import { Resend } from "resend";
import { SKILLS_INTO_INCOME as EVENT, getDurationMinutes } from "../config/events.js";

let resendInstance = null;
const getResend = () => {
  if (!resendInstance) {
    resendInstance = new Resend(process.env.RESEND_API_KEY);
  }
  return resendInstance;
};

// Same verified sender domain the other Strynder emails already use.
const FROM = () => process.env.EVENT_FROM_EMAIL || "Strynder Community <hello@mail.strynder.com>";
const REPLY_TO = () => process.env.EVENT_REPLY_TO || "hello@strynder.com";

export const escapeHtml = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const firstNameOf = (fullName) => String(fullName).trim().split(/\s+/)[0] || "there";

// 2026-10-23T19:00:00.000Z -> 20261023T190000Z
const toCalendarStamp = (date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export const buildCalendarUrl = (meetUrl, durationMinutes = getDurationMinutes()) => {
  const startDate = new Date(EVENT.startUtc);
  const endDate = new Date(startDate.getTime() + durationMinutes * 60 * 1000);
  return (
    "https://calendar.google.com/calendar/render?action=TEMPLATE" +
    `&text=${encodeURIComponent(EVENT.title)}` +
    `&dates=${toCalendarStamp(startDate)}/${toCalendarStamp(endDate)}` +
    `&details=${encodeURIComponent(`Strynder Community webinar with ${EVENT.speaker}.\nJoin: ${meetUrl}`)}` +
    `&location=${encodeURIComponent(meetUrl)}` +
    `&ctz=${encodeURIComponent(EVENT.timeZone)}`
  );
};

const button = (href, label, primary) =>
  `<a href="${escapeHtml(href)}" style="display:inline-block;padding:12px 22px;border-radius:8px;font-weight:600;text-decoration:none;${
    primary ? "background:#7416F3;color:#ffffff;" : "background:#F4EEFF;color:#4A0DA0;"
  }">${label}</a>`;

const layout = (inner) => `<!doctype html>
<html><body style="margin:0;padding:24px 12px;background:#ffffff;">
<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;color:#0F0A1F;max-width:560px;margin:0 auto;">
${inner}
<p style="margin-top:28px;">— Strynder Community<br><a href="https://strynder.com" style="color:#7416F3;">strynder.com</a></p>
</div></body></html>`;

// Resend's SDK returns { data, error } rather than throwing; normalize to a boolean.
const send = async (message) => {
  try {
    const { error } = await getResend().emails.send(message);
    // Log the error type only: Resend messages can echo the recipient address.
    if (error) {
      console.error("❌ Event email failed:", error.name || "resend_error");
      return false;
    }
    return true;
  } catch (err) {
    console.error("❌ Event email failed:", err.name || "exception");
    return false;
  }
};

export const sendEventConfirmation = async ({ fullName, email }, meetUrl) => {
  const firstName = firstNameOf(fullName);
  const calendarUrl = buildCalendarUrl(meetUrl);

  const html = layout(`
<p>Hi ${escapeHtml(firstName)},</p>
<p>You're registered for <strong>${EVENT.title}</strong> with ${EVENT.speaker}.</p>
<p style="margin:20px 0;">📅 ${EVENT.displayDate}<br>🕗 ${EVENT.displayTime}<br>📍 Online via Google Meet</p>
<p style="margin:24px 0;">${button(meetUrl, "Join on Google Meet", true)}&nbsp; ${button(calendarUrl, "Add to Google Calendar", false)}</p>
<p>Tip: Join 5 minutes early. We'll also send you a reminder shortly before we start.</p>
<p>Questions? Just reply to this email.</p>`);

  const text = `Hi ${firstName},

You're registered for ${EVENT.title} with ${EVENT.speaker}.

Date: ${EVENT.displayDate}
Time: ${EVENT.displayTime}
Where: Online via Google Meet

Join on Google Meet: ${meetUrl}
Add to Google Calendar: ${calendarUrl}

Tip: Join 5 minutes early. We'll also send you a reminder shortly before we start.

Questions? Just reply to this email.

— Strynder Community
strynder.com`;

  return send({
    from: FROM(),
    to: [email],
    replyTo: REPLY_TO(),
    subject: `You're registered: ${EVENT.title}`,
    html,
    text,
  });
};
