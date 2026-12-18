// Sanity check for the event's Google Calendar link: node scripts/check-calendar-url.mjs
import assert from "node:assert/strict";
import { buildCalendarUrl } from "../api/services/eventEmails.js";

const url = buildCalendarUrl("https://meet.google.com/xxx-xxxx-xxx", 60);
assert.match(url, /dates=20261023T190000Z\/20261023T200000Z/, "60 minutes should end at 20:00 UTC");
assert.match(buildCalendarUrl("https://meet.google.com/xxx-xxxx-xxx", 90), /\/20261023T203000Z/);
console.log("✅ Calendar link OK (8:00 PM WAT start, duration applied)");
