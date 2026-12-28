# EduGlobal Ventures V21
Apply over V20. Replace worker/app.js, worker/style.css, worker/index.js, public/_worker.js, scripts/client-render-smoke.mjs and scripts/branding-flow-smoke.mjs. No database reset or migration. Preserve assets, credentials and bindings.

Home shortened; detailed platform content moved to About and How it works. About uses existing family image, responsive editorial layout and reduced-motion-aware scroll reveals. Account retains profile, delivery and security; old account history/order links redirect to dedicated pages. Existing accounts without consent still need one-time consent in a collapsed section. Registration, quiz and checkout consent requirements remain.

Google Sheets technical controls removed from participation report; direct report link remains if configured. Existing authenticated sync endpoint and workbook format retained. Automatic background sync runs after submission and on authenticated state reads (15-minute retry interval); existing external scheduled trigger should be retained for unattended retry when nobody visits. Requires existing Google Sheets credentials and template. No live external calls tested.

Verification: JS syntax checks, client render smoke, account security smoke, client functional smoke and branding flow smoke passed using local SQLite and mocked services. Actual visual desktop/mobile browser QA and live deployment not performed. Test these before handover.
