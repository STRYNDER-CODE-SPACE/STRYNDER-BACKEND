import { appendRows } from "../lib/googleSheetsClient.js";

const appendPopupLead = async (data) => {
  try {
    await appendRows(process.env.POPUP_SPREADSHEET_ID, "Sheet1!A:E", [
      [
        data.fullName,
        data.email,
        data.businessStage,
        data.biggestChallenge || "Not provided",
        new Date().toLocaleString(),
      ],
    ]);
    console.log("✅ Popup lead added to Google Sheet");
  } catch (error) {
    console.error("❌ Popup Google Sheets Error:", error.message);
    throw new Error("Failed to save popup lead to spreadsheet", { cause: error });
  }
};

export default appendPopupLead;