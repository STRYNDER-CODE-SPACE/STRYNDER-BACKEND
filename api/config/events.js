// Server-side source of truth for the "Turn Your Skills Into Income With AI" event.
// Mirrors src/config/events/skillsIntoIncome.js in the frontend; the Meet link only ever comes from env here.

export const SKILLS_INTO_INCOME = {
  slug: "skills-into-income",
  title: "Turn Your Skills Into Income With AI",
  speaker: "Ayodeji Fakolade",
  startUtc: "2026-10-23T19:00:00Z", // 8:00 PM WAT
  displayDate: "Friday, 23 October 2026",
  displayTime: "8:00 PM WAT (West Africa Time)",
  timeZone: "Africa/Lagos",
};

export const getDurationMinutes = () => {
  const n = Number.parseInt(process.env.EVENT_DURATION_MINUTES, 10);
  return Number.isFinite(n) && n > 0 ? n : 60;
};

export const getEventEnd = () =>
  new Date(Date.parse(SKILLS_INTO_INCOME.startUtc) + getDurationMinutes() * 60 * 1000);

// Returns the Meet URL only if it looks like a real link, so we never email a blank or broken one.
export const getMeetUrl = () => {
  const url = (process.env.EVENT_MEET_URL || "").trim();
  return /^https:\/\/meet\.google\.com\/\S+$/.test(url) ? url : null;
};
