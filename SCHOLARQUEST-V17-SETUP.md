# ScholarQuest V17 — Client requirements update

## 1. Update the existing website (do not reset the database)

This is a **changed-files update for V16**, not a new site. Back up the existing GitHub repository and D1 database before replacing files. Upload the ZIP contents into the existing repository root, retaining the folder paths. The existing build command and Cloudflare Pages output directory `public` stay unchanged. The compiled `public/_worker.js` is included in addition to the source.

Do not replace your existing environment secrets, delete the existing D1 binding or clear the database. The V15 data migration (internal schema version) runs automatically on first access. The existing admin access/password and login sessions are unchanged. New quizzes default to the RM30 package. Existing unpaid or paid order amounts are not rewritten. Old attempts without an existing order use the current quiz package; historic results remain available. Existing student accounts lacking the client-required fields are prompted to complete My Account, including registration terms.

This update targets the current Cloudflare Pages staging site. Hostinger migration is separate and should occur only after the client approves the hosting/deposit and production plan. The original D1 JSON state architecture is retained for compatibility; verify concurrent quiz capacity and production data protection before accepting real student records.

### Smoke-test commands
From the repository root:
```sh
npm run build
npm run validate
node scripts/client-smoke.mjs
node scripts/client-sheets-smoke.mjs
node scripts/client-render-smoke.mjs
```
Tests use a fresh, disposable SQLite in-memory database and fictitious records. Google API is mocked. The existing older smoke suites predating the expanded profile and consent contract require updated test inputs before rerunning.

## 2. Quiz settings

Go to Admin > Quizzes > edit the quiz. Set **Competition level / Peringkat** to the actual programme level given by the client (e.g. Negeri Selangor where applicable); it is independent of Primary / Secondary school category. An actual programme level is required for reports containing participants. The new quiz builder requires it before publishing. Set start/end dates and duration, upload official documents and questions using the existing Word import. Keep Marks only enabled if the client does not want individual correct answers displayed. Downloaded official slips always use the client summary layout.

New package: RM30 (hardcopy certificate + medal + delivery); price can be changed per quiz. No separate shipping or certificate add-on for new packages. Purchase is optional. Existing order totals remain unchanged. Achievement bands use the unrounded percentage: Gold >=85%, Silver >=70%, Bronze >=55%, Steady Star >=40%; below 40% is displayed as Not classified pending final client confirmation. All completed students can order by default; confirm any award qualification or region exclusions with the client.

## 3. Ministry report (Laporan Penyertaan)

Admin > Reports & Results > Laporan Penyertaan. Choose the exact quiz/category, Completed (default) or Started, optional MYT dates; Preview report, then Download Excel.

The first worksheet keeps the supplied name, 12 columns, two-row header, merged cells, styles, school-level grouping, gender and race counts, Murid formula and JUMLAH totals. Sample student/school data from the supplied workbook was removed. Only actual quiz participants are counted; unique student per quiz. Teachers are zero because this site registers school pupils, not teachers. Codes use manual student entry, normalized to uppercase; a format check of three letters plus four digits flags unverified/nonconforming codes, rather than claiming official validation. A Semak Kod Sekolah worksheet lists school-code problems and conflicting names when needed. Participants with missing race or gender are flagged and make export/sync fail instead of silently creating an incorrect ministry total. Older records can be completed through the student's account. Confirm unusual codes with the client/school.

## 4. Google Sheets automatic sync

Set up in the **client's own Google account**, not the developer's account. The site stays the source of truth. Sync is one-way; do not edit generated report tabs or import sensitive identification or courier data into Google Sheets. The report spreadsheet should be private and shared only with authorized staff. The generated tabs are refreshed in place every sync; old values in those tabs are removed to prevent stale counts. The first sheet is a blank template; separate tabs represent individual quiz/category. The report is completed participants all-time, independent of temporary admin date filters. Download Excel for custom date filters.

1. In Admin > Reports & Results click Blank template (or use the clean `public/assets/Laporan-Penyertaan-Template.xlsx` included). Upload it to the client Google Drive and open/convert to **Google Sheets** (not XLSX editing mode). Retain the template tab's exact name: `Laporan Penyertaan_ No4`. Do not put data in the template tab.
2. In the client's Google Cloud project enable Google Sheets API. Create a dedicated service account and a JSON key, or use a client-authorized Google Cloud setup. Share only this spreadsheet with the service account email as Editor. Follow the client's security policy for service account keys. Do not commit the downloaded key into GitHub.
3. In Cloudflare Pages > scholarquest > Settings > Variables and Secrets, configure these production variables/secrets and redeploy:
   - `GOOGLE_SHEETS_ID` – spreadsheet ID from /spreadsheets/d/ID/edit.
   - `GOOGLE_SHEETS_SERVICE_ACCOUNT` – service account email (JSON client_email).
   - `GOOGLE_SHEETS_PRIVATE_KEY` – private_key from JSON; store as a **secret**. Use the complete PEM including BEGIN/END PRIVATE KEY. Do not paste the full service-account JSON.
   - `GOOGLE_SHEETS_SYNC_TOKEN` – a newly generated, unpredictable, at least 32-character secret used only for the scheduled sync endpoint. Store as secret. Do not reuse your owner code or payment token.
4. Select Admin > Reports & Results > Sync now. Confirm there is a successful timestamp and the dedicated quiz/category reports appear in the private Google Sheet. They retain the imported template's header, merges and widths. Check the result with the supplied client template.
5. In that Google Sheet open Extensions > Apps Script. Paste `integrations/ScholarQuestSync.gs` into the editor. In Project settings > Script Properties add:
   - `SCHOLARQUEST_SYNC_URL` = `https://scholarquest.pages.dev/api/report-sync` (use the actual deployed domain if different).
   - `SCHOLARQUEST_SYNC_TOKEN` = the same secret from step 3.
   Run `syncScholarQuest` once and authorize under the client's Google account. Then run `installScholarQuestSync` once. The trigger requests a sync approximately every 5 minutes (subject to Google timing, quota and service availability). On the client's spreadsheet the ScholarQuest > Sync now custom menu is also available after reopening.
6. Verify manual and scheduled success. Keep the Google Cloud service account and spreadsheet owned by the client. Revoke/rotate credentials if they are exposed. If Google Sheets fails or is disconnected, the website still uses D1 and the Excel export remains available.

Official references:
- https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/batchUpdate
- https://developers.google.com/apps-script/guides/triggers/installable

## 5. GDEX Prime shipment operation (weekly)

Admin > Shipping batches > GDEX sender & parcel settings. Fill actual sender name/contact/email/address, the shipment type/dangerous goods values accepted by the client's GDEX Prime account, actual packed weight, optional dimensions, optional declared shipment value and enhanced liability if required. The supplied workbook has blank values for these operational fields and does not specify the accepted lookup values; obtain the exact values in the client's GDEX portal before live fulfilment. Receiver company, second/third address lines and alternate mobile are optional. The mandatory receiver name, mobile, first address line and postcode are populated from checkout. The export keeps leading zeros in phone and postcode.

Every week:
1. Select up to 100 paid, unshipped orders. Fix an incomplete Malaysian delivery address via the order's Delivery corrections before creating the batch.
2. Create batch (the server reserves order IDs against duplicate export; no shipping status changes yet).
3. Download GDEX Excel from the shipment history. The workbook is `Sheet1` with the original 26 column header names, exact order, styles and proper text/numeric values. No status/debug columns are appended.
4. Sign in to the client's GDEX Prime portal, use its bulk upload/import function and upload this XLSX. Verify the upload and pricing there. Generate/print the official GDEX labels/stickers from the courier portal, not a homemade label.
5. If the upload fails, correct settings/records, release the batch if not dispatched and recreate. Never upload the same batch twice unless the courier confirms the first attempt was rejected. Downloading an existing batch does not create or ship another order.
6. Once actually handed to GDEX, use Confirm shipped. Individual orders can also be updated with the GDEX tracking number and HTTPS tracking link. The student sees shipping status and receives a notification through the existing email integration.

The client-provided columns include no tracking-number column, so tracking is not automatically returned from the upload. Direct GDEX booking, API integration and courier-generated label printing are not part of this XLSX export. Verify a real GDEX upload with the client's account and parcel parameters before dispatching real orders.

## 6. Result slips, receipts and client content

The new public Home, About and How it works use the supplied Malay material; the current English navigation is retained. All three consent sections use the client's supplied terms and are recorded server-side with a version/timestamp before registration, starting a new quiz, and ordering.

Slip Keputusan and Resit Pembayaran use the current quiz title, student name, identification, school, code, percentage/achievement or actual payment and receipt number. The PAWS stamp was only specified as a placeholder; the official stamp/logo artwork must be supplied before final production document approval. The underlying PDF renderer retains the previous Latin/WinAnsi typeface and may not correctly render Chinese or other non-Latin participant names. Verify multilingual PDF names and add an embedded Unicode font before production. Receipts are emailed through the existing Resend configuration; sandbox payment records still identify that no real money was collected.

## 7. Remaining live checks

- Complete the client-owned Google Sheets setup and verify the 5-minute trigger.
- Verify the GDEX Prime import and sample printed sticker with the client's real account.
- Confirm PAWS stamp artwork, exact programme level for each quiz and the final below-40/Steady Star policy; confirm RM30 delivery coverage (West/East Malaysia). The current checkout is Malaysian addresses only and uses the same package fee without a regional surcharge.
- Test real Billplz sandbox redirect + callback and Resend emails on the deployed site; local tests verify payment simulation, not the live external gateway. Use fictional information only on staging.
- Test desktop/mobile in the deployed browser. Local JS render and backend tests passed; installed Chromium executable was unavailable here, so pixel-level browser verification was not completed.
- Before accepting real students, complete production database/load testing, data access controls, backups, privacy/consent review, and production payment and hosting setup. No Hostinger subscription or migration was performed.
