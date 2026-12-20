/**
 * EduClass — Google Apps Script Web App đồng bộ tự động 8 Sheet chuẩn đặc tả
 * Hướng dẫn:
 * 1. Mở file Google Sheets của bạn -> Extensions (Tiện ích mở rộng) -> Apps Script
 * 2. Dán toàn bộ mã này vào Code.gs -> Lưu lại
 * 3. Bấm Deploy (Triển khai) -> New deployment -> Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 4. Copy URL Web App để dùng khi muốn đồng bộ trực tiếp từ EduClass.
 */

const SHEET_NAMES = [
  'HOC_SINH',
  'LOP_HOC',
  'THANH_VIEN_LOP',
  'BANG_DIEM',
  'DIEM_DANH',
  'DIEM_CONG',
  'LICH_SU',
  'SYNC_LOGS'
];

function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents || '{}');
    const sheetsData = payload.sheets || {};
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let totalRecords = 0;

    SHEET_NAMES.forEach(function(name) {
      const rows = sheetsData[name];
      if (!Array.isArray(rows) || rows.length === 0) return;

      let sheet = ss.getSheetByName(name);
      if (!sheet) {
        sheet = ss.insertSheet(name);
      } else {
        sheet.clearContents();
      }

      const colCount = rows[0].length;
      sheet.getRange(1, 1, rows.length, colCount).setValues(rows);
      sheet.getRange(1, 1, 1, colCount).setFontWeight('bold').setBackground('#e7f1ff');
      totalRecords += Math.max(0, rows.length - 1);
    });

    return ContentService
      .createTextOutput(JSON.stringify({ ok: true, records: totalRecords, syncedAt: new Date().toISOString() }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function doGet() {
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, service: 'EduClass Google Sheets Sync Endpoint' }))
    .setMimeType(ContentService.MimeType.JSON);
}
