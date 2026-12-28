# EduGlobal Ventures V20 — Account, Security & Owner Workspace update

Apply this patch over the latest V19 repository. Extract and replace the files at their existing paths, commit and push to GitHub, then wait for Cloudflare Pages to deploy. The archive includes the rebuilt public/_worker.js so the deployed artifact is updated even if your deployment does not rebuild from source.

## Deployment
- Preserve the existing D1 binding, data, assets, environment variables, Billplz sandbox collection and Google Sheets credentials.
- No manual database reset or SQL migration is required. The password reset request rate-limit table is created automatically on first recovery request.
- Password recovery reuses the existing RESEND_API_KEY and EMAIL_FROM (a verified sender/domain). Owner/store notifications continue to use OWNER_EMAIL. Do not put any keys in GitHub.
- Admin contact values can now be updated under Settings, and appear publicly in the footer and contact page. Leave optional fields blank until client-provided values are confirmed.
- Existing student accounts and passwords remain valid. Changing or resetting a password invalidates that student's older sessions.
- Google-only students use Google Sign-In; their Google password is not managed here.
- Required participant fields and all three original consent texts remain unchanged. Incomplete older profiles can browse the student portal while new quiz registration and purchase require complete details.

## Quick acceptance test after deployment
1. Open the public website in an incognito browser. Review footer, terms and registration using fictional data. Verify mismatched passwords are rejected.
2. Register, visit all student routes, and use My Account to edit profile and delivery separately. Verify history and orders are accessible.
3. Log out. Request a password reset and open the real Resend email. Confirm the link works once and expires in 30 minutes. Sign in with the new password.
4. In /admin, view a student profile, quiz history and medal orders. Save support information in Settings and check the public contact page.
5. Create a quiz, submit as a student, download result, test Billplz sandbox checkout and receipt, update shipping, and confirm GDEX/participation exports. Test on a phone and desktop.

## Verification performed
- Build and deployment artifact validation; automated server and frontend JavaScript render checks.
- Password confirmation, token digest storage, expiry, one-use, cooldown, session invalidation, change-password, admin-only settings, independent delivery save, incomplete-profile navigation and account tabs.
- Existing mock Google OAuth, quiz rules, payment callbacks, receipts, messaging, order status, GDEX batch export, and ministry report/Google Sheets sync regression tests.
- No genuine external payment, Google login, Resend message or live Google Sheets write was performed. Local Chromium executable was unavailable (missing underlying browser binary), so responsive CSS and render structure were checked but actual visual browser QA remains pending. Live deployment and client-service credentials have not been modified.
