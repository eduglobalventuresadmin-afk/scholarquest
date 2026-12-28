// Paste into Apps Script in the CLIENT-OWNED Google spreadsheet.
// Configure SCHOLARQUEST_SYNC_URL and SCHOLARQUEST_SYNC_TOKEN under Script Properties.
// The script does not copy participant-level information; it invokes the authenticated
// server-side Google Sheets update using the service account.
function syncScholarQuest() {
  const props = PropertiesService.getScriptProperties();
  const url = props.getProperty('SCHOLARQUEST_SYNC_URL');
  const token = props.getProperty('SCHOLARQUEST_SYNC_TOKEN');
  if (!url || !/^https:\/\//.test(url) || !url.endsWith('/api/report-sync') || !token || token.length < 32) {
    throw new Error('Set SCHOLARQUEST_SYNC_URL and SCHOLARQUEST_SYNC_TOKEN in Script Properties.');
  }
  const res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: '{}',
    headers: {Authorization: 'Bearer ' + token},
    followRedirects: false,
    muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) {
    throw new Error('EduGlobal Ventures sync failed (HTTP ' + res.getResponseCode() + '). Check admin Reports.');
  }
  console.log('EduGlobal Ventures reports updated.');
}
function installScholarQuestSync() {
  // Run once after successful manual sync. Prevent duplicate time triggers.
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'syncScholarQuest').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('syncScholarQuest').timeBased().everyMinutes(5).create();
}
function onOpen() {
  SpreadsheetApp.getUi().createMenu('EduGlobal Ventures').addItem('Sync now', 'syncScholarQuest').addToUi();
}
