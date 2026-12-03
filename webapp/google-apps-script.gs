/**
 * GeniusAI Infinity — optional consent-gated login sync to a Google Sheet.
 *
 * Setup:
 *  1. Create a Google Sheet. Extensions → Apps Script. Paste this file.
 *  2. Deploy → New deployment → Web app → Execute as "Me",
 *     Access "Anyone". Copy the /exec URL.
 *  3. In the app (Admin Studio) you can POST visitor rows to it from your own
 *     backend, OR call it directly only AFTER the user consents (DPDP Act).
 *
 * DPDP note: only send name/phone/address when the user ticked consent. Keep the
 * Sheet private (not shared publicly). This is data processing of personal data —
 * minimise fields and honour deletion requests.
 */
function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents || '{}');
    if (!data.consent) {
      return json_({ ok: false, error: 'consent required' });
    }
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Visitors')
      || SpreadsheetApp.getActiveSpreadsheet().insertSheet('Visitors');
    if (sh.getLastRow() === 0) sh.appendRow(['Timestamp', 'Name', 'Phone', 'Address', 'Lang']);
    sh.appendRow([new Date(), data.name || '', data.phone || '', data.address || '', data.lang || '']);
    return json_({ ok: true });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

function doGet() {
  return json_({ ok: true, service: 'GeniusAI Infinity sheet sync' });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
