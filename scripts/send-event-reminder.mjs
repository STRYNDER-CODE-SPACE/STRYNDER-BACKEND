// Event-day reminder for "Turn Your Skills Into Income With AI".
//
//   npm run event:reminder -- --dry-run   count who would get it (no names or emails printed)
//   npm run event:reminder -- --send      actually send
//
// Safe to re-run: each recipient is stamped with reminder_sent_at, and stamped rows are skipped.
import "dotenv/config";
import { Resend } from "resend";
import { SKILLS_INTO_INCOME as EVENT, getEventEnd, getMeetUrl } from "../api/config/events.js";
import { getSupabaseAdmin } from "../api/lib/supabaseAdmin.js";
import { escapeHtml } from "../api/services/eventEmails.js";

const CHUNK = 100;
const PAGE = 1000;

const args = new Set(process.argv.slice(2));
const send = args.has("--send");
if (!send && !args.has("--dry-run")) {
  console.log("No mode given, doing a dry run. Pass --send to actually send.");
}

const fail = (msg) => {
  console.error(`❌ ${msg}`);
  process.exit(1);
};

const supabase = getSupabaseAdmin();
if (!supabase) fail("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.");
const meetUrl = getMeetUrl();
if (!meetUrl) fail("EVENT_MEET_URL is missing or not a Google Meet link. Not sending a reminder without it.");
if (send && !process.env.RESEND_API_KEY) fail("RESEND_API_KEY must be set.");
if (Date.now() > getEventEnd().getTime()) console.warn("⚠️  The event has already ended.");

const fetchPending = async () => {
  const all = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("event_registrations")
      .select("id, full_name, email")
      .eq("event_slug", EVENT.slug)
      .is("reminder_sent_at", null)
      .order("created_at", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) fail(`Could not load registrations (${error.code}).`);
    all.push(...data);
    if (data.length < PAGE) return all;
  }
};

const { count: total, error: countError } = await supabase
  .from("event_registrations")
  .select("id", { count: "exact", head: true })
  .eq("event_slug", EVENT.slug);
if (countError) fail(`Could not count registrations (${countError.code}).`);

const pending = await fetchPending();
const skipped = total - pending.length;

if (!send) {
  console.log(`Dry run: ${pending.length} would get the reminder, ${skipped} already reminded, ${total} registered in total.`);
  process.exit(0);
}

const FROM = process.env.EVENT_FROM_EMAIL || "Strynder Community <hello@mail.strynder.com>";
const REPLY_TO = process.env.EVENT_REPLY_TO || "hello@strynder.com";
const subject = `Starting soon: ${EVENT.title} (8:00 PM WAT)`;

const buildMessage = ({ full_name, email }) => {
  const firstName = String(full_name).trim().split(/\s+/)[0] || "there";
  return {
    from: FROM,
    to: [email],
    replyTo: REPLY_TO,
    subject,
    html: `<!doctype html><html><body style="margin:0;padding:24px 12px;background:#ffffff;">
<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;color:#0F0A1F;max-width:560px;margin:0 auto;">
<p>Hi ${escapeHtml(firstName)},</p>
<p><strong>${EVENT.title}</strong> with ${EVENT.speaker} starts in under an hour, at <strong>8:00 PM WAT</strong>.</p>
<p style="margin:24px 0;"><a href="${escapeHtml(meetUrl)}" style="display:inline-block;padding:12px 22px;border-radius:8px;font-weight:600;text-decoration:none;background:#7416F3;color:#ffffff;">Join on Google Meet</a></p>
<p>Join 5 minutes early so you don't miss the start.</p>
<p style="margin-top:28px;">— Strynder Community<br><a href="https://strynder.com" style="color:#7416F3;">strynder.com</a></p>
</div></body></html>`,
    text: `Hi ${firstName},

${EVENT.title} with ${EVENT.speaker} starts in under an hour, at 8:00 PM WAT.

Join on Google Meet: ${meetUrl}

Join 5 minutes early so you don't miss the start.

— Strynder Community
strynder.com`,
  };
};

const resend = new Resend(process.env.RESEND_API_KEY);
let sent = 0;
let failed = 0;

for (let i = 0; i < pending.length; i += CHUNK) {
  const chunk = pending.slice(i, i + CHUNK);
  const batchNo = i / CHUNK + 1;

  // Resend batches are all-or-nothing, so a chunk is either fully sent or fully retried on the next run.
  let error;
  try {
    ({ error } = await resend.batch.send(chunk.map(buildMessage)));
  } catch (err) {
    error = err;
  }
  if (error) {
    failed += chunk.length;
    console.error(`❌ Batch ${batchNo} (${chunk.length}) failed: ${error.name || "error"}`);
    continue;
  }

  sent += chunk.length;
  const { error: markError } = await supabase
    .from("event_registrations")
    .update({ reminder_sent_at: new Date().toISOString() })
    .in("id", chunk.map((r) => r.id));
  if (markError) {
    console.error(`⚠️  Batch ${batchNo} sent but not marked (${markError.code}). A re-run would send these again.`);
  } else {
    console.log(`✅ Batch ${batchNo}: ${chunk.length} sent`);
  }
}

console.log(`\nSummary: ${sent} sent, ${failed} failed, ${skipped} skipped (already reminded).`);
process.exit(failed ? 1 : 0);
