// Cloudflare sets cf-connecting-ip itself, so clients can't spoof it.
export const getClientIp = (req) => req.headers["cf-connecting-ip"] || req.ip || "unknown";