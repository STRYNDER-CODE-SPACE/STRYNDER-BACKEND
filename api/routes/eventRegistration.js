import express from "express";
import { ipKeyGenerator } from "express-rate-limit";
import { lazyRateLimit } from "../lib/lazyRateLimit.js";
import { SKILLS_INTO_INCOME as EVENT, getEventEnd, getMeetUrl } from "../config/events.js";
import { getSupabaseAdmin } from "../lib/supabaseAdmin.js";
import { sendEventConfirmation } from "../services/eventEmails.js";
import verifyTurnstile from "../../middleware/verifyTurnstile.js";
import { getClientIp } from "../lib/clientIp.js"

const router = express.Router();

const RESEND_WINDOW_MS = 10 * 60 * 1000;
// Form fields (~600 bytes max) plus a Turnstile token (up to 2048 chars).
const MAX_BODY_BYTES = 4096;
const ALLOWED_FIELDS = new Set(["fullName", "email", "phone", "organization", "website"]);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_CHARS_RE = /^\+?[\d\s-]+$/;

// Keyed on Vercel's client-IP header; the socket address is Vercel's proxy, which would lump everyone together.
// 10/min rather than 5 because many Nigerian mobile users share carrier IPs.
const registerLimiter = lazyRateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => ipKeyGenerator(getClientIp(req)),
  validate: { xForwardedForHeader: false },
  handler: (req, res) => res.status(429).json({ status: "rate_limited" }),
});

const validate = (body) => {
  const errors = {};

  const unknown = Object.keys(body).filter((k) => !ALLOWED_FIELDS.has(k));
  if (unknown.length) errors.form = "Unexpected fields in request";

  const str = (v) => (typeof v === "string" ? v.trim() : "");
  const fullName = str(body.fullName);
  const email = str(body.email).toLowerCase();
  const phone = str(body.phone);
  const organization = str(body.organization);

  for (const key of ["fullName", "email", "phone", "organization"]) {
    if (body[key] !== undefined && typeof body[key] !== "string") errors[key] = "Invalid value";
  }

  if (!errors.fullName) {
    if (fullName.length < 2) errors.fullName = "Enter your full name";
    else if (fullName.length > 120) errors.fullName = "Name must be 120 characters or fewer";
  }

  if (!errors.email) {
    if (!email) errors.email = "Enter your email address";
    else if (email.length > 254 || !EMAIL_RE.test(email)) errors.email = "Enter a valid email";
  }

  if (!errors.phone) {
    const digits = phone.replace(/\D/g, "").length;
    if (!phone) errors.phone = "Enter your phone number";
    else if (phone.length > 32 || !PHONE_CHARS_RE.test(phone) || digits < 7 || digits > 20) {
      errors.phone = "Enter a valid phone number";
    }
  }

  if (!errors.organization && organization.length > 160) {
    errors.organization = "Keep this under 160 characters";
  }

  return { errors, values: { fullName, email, phone, organization: organization || null } };
};

const markEmail = async (supabase, id, sent) => {
  const update = sent ? { email_status: "sent", email_sent_at: new Date().toISOString() } : { email_status: "failed" };
  const { error } = await supabase.from("event_registrations").update(update).eq("id", id);
  if (error) console.error("❌ Event registration status update failed:", id, error.code);
};

// Runs before the CAPTCHA check so oversized requests never cost a Turnstile call.
const limitBodySize = (req, res, next) => {
  if (Number(req.headers["content-length"] || 0) > MAX_BODY_BYTES) {
    return res.status(400).json({ status: "invalid", errors: { form: "Request too large" } });
  }
  next();
};

// verifyTurnstile strips the token from req.body, so ALLOWED_FIELDS doesn't need it.
router.post(`/api/events/${EVENT.slug}/register`, registerLimiter, limitBodySize, verifyTurnstile, async (req, res) => {
  try {
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ status: "invalid", errors: { form: "Invalid request" } });
    }

    // Honeypot: pretend it worked so bots don't learn to skip the field.
    if (typeof body.website === "string" && body.website.trim() !== "") {
      return res.status(201).json({ status: "registered", emailSent: true });
    }

    const { errors, values } = validate(body);
    if (Object.keys(errors).length) {
      return res.status(400).json({ status: "invalid", errors });
    }

    if (Date.now() > getEventEnd().getTime()) {
      return res.status(410).json({ status: "closed" });
    }

    const meetUrl = getMeetUrl();
    const supabase = getSupabaseAdmin();
    if (!meetUrl || !supabase || !process.env.RESEND_API_KEY) {
      console.error("❌ Event registration misconfigured:", {
        meetUrl: Boolean(meetUrl),
        supabase: Boolean(supabase),
        resend: Boolean(process.env.RESEND_API_KEY),
      });
      return res.status(500).json({ status: "error" });
    }

    const { data: inserted, error: insertError } = await supabase
      .from("event_registrations")
      .insert({
        event_slug: EVENT.slug,
        full_name: values.fullName,
        email: values.email,
        phone: values.phone,
        organization: values.organization,
      })
      .select("id")
      .single();

    if (!insertError) {
      const sent = await sendEventConfirmation(values, meetUrl);
      await markEmail(supabase, inserted.id, sent);
      console.log("✅ Event registration:", inserted.id, sent ? "email sent" : "email failed");
      return res.status(201).json({ status: "registered", emailSent: sent });
    }

    // 23505 = unique violation: this email is already registered for the event.
    if (insertError.code !== "23505") {
      console.error("❌ Event registration insert failed:", insertError.code);
      return res.status(500).json({ status: "error" });
    }

    // Atomically claim a resend only if the last email failed, is older than the window,
    // or a send never completed. Rapid repeat submissions get nothing, so the form can't be used to spam an inbox.
    const cutoff = new Date(Date.now() - RESEND_WINDOW_MS).toISOString();
    const { data: claimed, error: claimError } = await supabase
      .from("event_registrations")
      .update({ email_status: "pending", email_sent_at: new Date().toISOString() })
      .eq("event_slug", EVENT.slug)
      .eq("email_normalized", values.email)
      .or(`email_status.eq.failed,email_sent_at.lt.${cutoff},and(email_sent_at.is.null,created_at.lt.${cutoff})`)
      .select("id");

    if (claimError) {
      console.error("❌ Event registration resend claim failed:", claimError.code);
      return res.status(200).json({ status: "already_registered", emailSent: true });
    }

    if (!claimed?.length) {
      return res.status(200).json({ status: "already_registered", emailSent: true });
    }

    const id = claimed[0].id;
    const sent = await sendEventConfirmation(values, meetUrl);
    await markEmail(supabase, id, sent);
    console.log("✅ Event registration resend:", id, sent ? "email sent" : "email failed");
    return res.status(200).json({ status: "already_registered", emailSent: sent });
  } catch (err) {
    console.error("❌ Event registration error:", err.name);
    return res.status(500).json({ status: "error" });
  }
});

// Any other method on the register path.
router.all(`/api/events/${EVENT.slug}/register`, (req, res) => {
  res.set("Allow", "POST, OPTIONS").status(405).json({ status: "error" });
});

export default router;
