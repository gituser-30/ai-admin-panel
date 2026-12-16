
## Content and publishing
- Pages, Lists, Programs, Forms: screens still use old native controls and brand-* styling; move to shadcn Card/Badge/Dialog and replace the hand-made modals (new form, place on page, add/edit program).
- Forms: no field editor yet (server accepts `fields` on PATCH /forms/:id); labels missing on some inputs; keyboard use and 390 px layout not reviewed on Forms, Collections, Programs.
- Collections and Programs: item/program lists load all rows at once (no search paging); file inputs are still hidden `display:none` (not keyboard reachable).
- Pages: new-page form is not a Dialog; no department chooser for superadmins; "Copy existing page" list is a long native select.
- Media: thumbnails use the original file (server could return a small `thumbUrl`); server returns all pictures, paging is client-side ("Show more"); no alt-text editing.
- Server/WP0 needs: let `/approvals` show for roles with `pages:submit_review` (labelled "My submissions"; the screen already handles it); `GET /sites/:id/pages`, `/media`, `/submissions` have no server paging.

## Settings and people
- SERVER (needed for Settings to work): `sitesController.updateSite` ALLOWED_SETTINGS_KEYS must add `gtmId`, `googleSiteVerification`, `organization` (validate gtmId with the model regex, sameAs as https URLs). Until then those fields are silently dropped on save (checked by reloading).
- SERVER: `dashboard-stats` should return `unreadMessages`; Dashboard uses it when present, else the site list value (can be stale).
- SERVER: `requireRole('superadmin')` on audit routes vs `audit:read` given to principal (A4) not resolved; Activity Log stays superadmin only.
- Server does not enforce `mustChangePassword`; the UI only shows a banner and a "Change my password" link on Home.
- Unsaved-change warnings use `beforeunload` only (BrowserRouter cannot block in-app links; needs a data router in App.jsx).
- Not restyled: Dashboard (gradient cards, fixed wave background), Theme, Audit log banner, Menus tree (still native/slate styles; only bugs fixed: confirm dialogs, load/save errors, viewer cannot edit, sub-menu expand, missing target fallback).
- Menus: several add-form fields still lack label links; Theme swatch buttons lack `aria-pressed`.
- Audit log: action codes (`page.update`) not translated to plain words; no paging beyond "View more" of 150.
- Users: no department management screen, no per-user site assignment, `admin` can still create `admin` (A8).
- Seo: redirect list has no search/paging (34 today); Google preview is approximate (60/155 letter cut-offs).
- Logo in Settings is a typed address, no picture picker.

## Page editor
- Inspector (`ElementInspector.jsx`) and `FieldRenderer.jsx` are not split or restyled: still native controls, `window.confirm` for deleting items/rows/slides/fields, hand-made media picker modal, hidden file inputs (no keyboard upload), labels without `htmlFor`.
- AI "Improve" buttons are not hidden for roles without `ai:use` (P5).
- Inspector colour pickers (text/background) still fire one save per change tick; only the section background uses the debounced `DebouncedColorInput`.
- No tablet layout (side panels become sheets) and no phone fallback screen; the editor is a fixed 3-pane layout.
- `CloneWizard.jsx` untouched (B18: double completion, poll keeps running). It is hidden when cloning is off.
- Server: `PATCH /blocks/:id` has no version check, so a real 409 conflict is never returned (the editor already shows a clear message if it is). Add an `expectedVersion` check.
- Server: a visual edit (`dom-action`) rebuilds a section's content from its template, so earlier field edits saved in that same section can be overwritten. Shared blocks (Top Navigation) are copied to every page.
- The preview script posts `AICMS_INLINE_TEXT`; the editor now accepts it and the old `_SAVE` name (inline text save never worked before).
- Browser Back guard adds one extra history entry while edits are unsaved.
