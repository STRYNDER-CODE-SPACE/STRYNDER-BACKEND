import { appendRows } from "../lib/googleSheetsClient.js";

const appendToSheet = async (data) => {
  try {
    await appendRows(process.env.SPREADSHEET_ID, "Sheet1!A:I", [data]);
    console.log("✅ Data added to Google Sheet");
  } catch (error) {
    console.error("❌ Google Sheets Error:", error.message);
    throw error;
  }
};

export default appendToSheet;