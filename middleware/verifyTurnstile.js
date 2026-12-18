import { getClientIp } from "../api/lib/clientIp.js"
// Cloudflare Turnstile verification for public form endpoints.
// The frontend sends the widget token in the JSON body as `turnstileToken`
// (or `cf-turnstile-response`, the widget's default form field name).
//
// TURNSTILE_ENFORCE=false lets requests without a token through (invalid tokens are still rejected),
// so the backend can ship before the frontend starts sending tokens. Remove it once the frontend is live.

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TOKEN_FIELDS = ["turnstileToken", "cf-turnstile-response"];
const MAX_TOKEN_LENGTH = 2048;
const VERIFY_TIMEOUT_MS = 5000;

// Shape works for both response styles in this API: { success, message } and { status }.
const fail = (res, httpStatus, message) =>
  res.status(httpStatus).json({ success: false, status: "captcha_failed", message });

export default async function verifyTurnstile(req, res, next) {
  const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};

  let token;
  for (const field of TOKEN_FIELDS) {
    if (token === undefined && typeof body[field] === "string") token = body[field];
    // Strip token fields so route validation never sees them.
    delete body[field];
  }

  const enforce = process.env.TURNSTILE_ENFORCE !== "false";

  if (!token) {
    if (!enforce) {
      console.warn("⚠️ Turnstile token missing (not enforced):", req.path);
      return next();
    }
    return fail(res, 400, "Please complete the security check and try again.");
  }

  if (token.length > MAX_TOKEN_LENGTH) {
    return fail(res, 400, "Security check failed. Please try again.");
  }

  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    console.error("❌ TURNSTILE_SECRET_KEY is not configured");
    return fail(res, 500, "We couldn't verify the security check. Please try again later.");
  }

  try {
    const response = await fetch(SITEVERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secret,
        response: token,
        // Vercel's real client IP; req.ip is the proxy.
        remoteip: getClientIp(req),
      }),
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
    });

    const data = await response.json();

    if (!data.success) {
      const codes = data["error-codes"] || [];
      console.warn("⚠️ Turnstile rejected:", req.path, codes.join(","));
      if (codes.includes("timeout-or-duplicate")) {
        return fail(res, 403, "The security check expired. Please try again.");
      }
      return fail(res, 403, "Security check failed. Please refresh the page and try again.");
    }

    return next();
  } catch (err) {
    console.error("❌ Turnstile verification error:", err.name, err.message);
    return fail(res, 502, "We couldn't verify the security check. Please try again.");
  }
}
