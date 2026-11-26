# LEAF STAR — Handoff for a new chat (read this first)

Written 8 Nov 2026 and updated 26 Nov 2026 so any conversation has the current state of the repository without old chat history. Read this file, then `AGENTS.md` (rules), `DESIGN.md` (look), `BUILD_PLAN.md` (steps), `MANUAL_SETUP.md` (owner tasks), `SECURITY_AUDIT.md`, `DEPLOY.md`. Those files are the source of truth; this file explains the history, the current state and the open problems.

---

## 1. The project in one paragraph
Leaf Star is the owner's clothing **manufacturer** (shirts and pants, sold **wholesale in lots of 50/100**, own factory, hidden-label brands, buyers on credit, GST registered). The app is one system for the whole business: a **public website** for buyers (catalogue, enquiry list, Request Price, call sheet, chatbot) and a private **owner admin** (inventory, add stock, bill scanning, inbox, CRM + buyer intelligence, dashboard, chats, settings). It is a real business tool, built to final quality, step by step. The owner is not a developer: explain simply, keep instructions complete and in order.

- Repo: `https://github.com/techie-29/Leafstar` (public, so **no secret or `.env*` is ever committed**). Active branch: `main`. Latest commit: `46539ca`, plus uncommitted working-tree changes for article/colour videos (`017_article_videos.sql`) and UI/media polish.
- Owner machine: Windows, VS Code, workspace `Leafstar`, runs `npm run dev`. Time zone India (IST). Owner uses a real Supabase project (EU/Mumbai) and a separate `leafstar-test` project.
- Hosting is **not live yet**. Vercel is only set up at Step 13.

## 2. Stack (fixed)
Next.js **16.4** (App Router, Turbopack, **Cache Components enabled**) · TypeScript strict · Tailwind v4 · Supabase (Postgres, Auth, Storage, Realtime, RLS) · Gemini via `@google/genai` (server only) · zod · lucide-react · sharp · heic-convert · web-push · mammoth (.docx) · exceljs (.xlsx/.csv) · vitest · Playwright · GitHub Actions. Two themes: **Navy & Cream** (light) and **Black & Gold** (dark). Fonts Playfair Display + Manrope. Indian number format and ₹.

**Next 16 warning (in AGENTS.md):** this is not the Next.js from older training data; read `node_modules/next/dist/docs/` before writing Next code.

## 3. How the owner wants the work done (standing instructions)
1. Build everything **autonomously, step by step**, in the order of `BUILD_PLAN.md`; commit and push each step.
2. Keep everything only the owner can do in `MANUAL_SETUP.md`.
3. Use **dummy/placeholder photos and details** where real ones are missing (labelled "Photo to be added"); **never invent** claims, numbers, certificates or photos.
4. Choose sensible defaults instead of asking, unless the answer changes what is built.
5. At the end give **one clear list** of everything the owner must do or connect.
6. Never ask the owner to paste keys into chat. Keys live only in `.env.local` (and Vercel later).
7. Be honest about what could not be tested (real Gemini, Storage, Resend, phone push cannot be tested in Claude's sandbox).
8. Commit messages end with: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` and `Claude-Session: <session url>`.

## 4. Hard rules (summary; full text in AGENTS.md)
- **Stock is a ledger**: never `update variants set stock`; insert into `stock_movements` (trigger maintains `variants.stock`). Undo is enforced by the database (`undo_bill`, `undo_movement`).
- Multi-write operations are **one database function call** (security definer, checks `is_admin()`). Optimistic concurrency with `updated_at`.
- **Never edit an applied migration.** Add a new numbered file. **Every new table gets RLS and is closed to anon.** Supabase grants ALL on new public objects to anon/authenticated by default, so new objects need explicit revokes (see `011_security.sql`).
- **Prices and exact stock are never public.** Public pages read only the `public_catalog` / `public_settings` views. The chatbot never states prices, hidden brands or exact stock.
- All admin pages and actions call `requireStaff()` (`src/modules/auth/session.ts`) next to their data. Public writes go through server routes: zod, DB rate limit (fails closed), origin check (`isSameOrigin`).
- Design is enforced: `node scripts/check-design.mjs` (no raw hex, only md/lg/xl breakpoints, spacing scale, `type-*` text utilities, inline styles need a comment line above). Components use semantic tokens only.
- SKU: article `LS-<SH|PN>-<4 digits>`; variant `<article>-<3-letter colour>-<size>` e.g. `LS-SH-0101-NVY-M`. Sizes S, M, L, XL, XXL.
- A step is "done" only when lint, type-check, tests and build pass and changed pages were checked at 375/768/1024/1440 in both themes.

## 5. Architecture
```
src/app/(site)/            public pages: / , /about, /catalog, /catalog/[code], /enquiry, /contact, /privacy
src/app/admin/(auth)/      /admin/login, /admin/login/verify (TOTP), /admin/forgot-password, /admin/update-password, /admin/no-access
src/app/admin/(app)/       dashboard, inbox, inventory (+ [code]), stock/add, bills (+ scan, review/[id]), crm (+ [id], buyers, buyers/[id]), chats, search, settings
src/app/auth/              confirm, signout (POST global sign-out + cookie/storage purge)
src/app/api/               chat, visitor, leads, contact, enquiry, call-tap, uploads/sign, images/process, bills/sign, bills/process, push/subscribe, cron/maintenance, stock/template
src/app/dev/               /dev/styleguide, /dev/image-lab (closed in production unless ALLOW_DEV_PAGES=1)
src/modules/               admin-shell, ai (gemini wrapper), assistant, auth, bills, chat, crm, dashboard, images, inbox, inventory, maintenance, notify, search, settings, site, stock
src/components/            shared UI (ui/* incl. ColorPickerField, brand, charts)
src/lib/                   supabase clients (browser, server, admin), env, formats
src/proxy.ts               auth proxy, strict no-store headers on /admin, /dev gate
supabase/                  schema.sql, 003..017 migrations, tests
tests/unit, tests/db, tests/e2e   vitest, Postgres DB tests, Playwright
scripts/                   e2e.mjs, local-supabase.mjs, build-preview.mjs, check-design.mjs, ai-check.mjs, test-notify.mjs, prepare-site-photos.mjs
```
Key mechanisms:
- **Supabase clients**: `supabaseServer()` (visitor/owner session, RLS applies; awaits `connection()` then `cookies()`), `supabaseAdmin()` (service role, server only), browser client.
- **Auth hardening (`dcc8b20`)**: `POST /auth/signout` performs global Supabase sign-out, clears auth cookies, and sends `Clear-Site-Data`; `/admin/*` responses carry `Cache-Control: no-store` in both `proxy.ts` and `next.config.ts`; `/admin/login/verify` handles second-step TOTP (`aal2`), and `/admin/no-access` handles inactive/non-staff accounts.
- **Gemini wrapper** `src/modules/ai/gemini.ts` `generate()`: checks `ai_allowed()` (pause + daily token budget), 55 s timeout (AbortController), retries 429/503/500 with backoff (4 tries), logs every call in `ai_usage` (ok/error text). Injectable `GeminiTransport` for tests. Throws `AiUnavailableError`; callers show a friendly fallback.
- **Bills**: upload → `bill_scan_jobs` → `/api/bills/process` claims jobs (`claim_scan_job`) → extraction (Gemini JSON schema; Word/Excel text extracted first) → DB `match_bill_line()` → review screen (with "Split this line" helper for assorted lines + summary) → `apply_bill` (15 s Undo) / `undo_bill`. Matching order: exact variant SKU (1.00) → article code + size/colour (0.98) → learned alias in `item_aliases` (0.95) → fuzzy name (pg_trgm, ≤0.90, needs ≥0.45 and a size). "Confident" = ≥0.85.
- **Chatbot**: `/api/chat` → `chatTurn()` in `src/modules/chat/engine.ts`: guard (`guardReply` removes prices/hidden brands), prompt built from public catalogue + FAQ + visitor memory (only with consent), phone number typed → lead via `create_lead` + owner alert. Photo input (Step 14): `prepareChatImage` (≤5 MB, jpeg/png/webp, sharp re-encode, EXIF stripped), stored in private bucket `chat-images`, 30-day purge in maintenance, suggestions filtered to real catalogue codes (max 3), photo requests rate-limited (6 per 10 min per IP).
- **Owner assistant** (`src/modules/assistant`): separate read-only drawer with a SQL-counted "Since last visit" briefing (`briefing_counts` in `015`) and an "Ask" tab backed by `guide.ts` + live snapshot (`context.ts`).
- **CRM Intelligence & Buyer Dossier (`016`)**: `/admin/crm/buyers/[id]` (`BuyerDossierView`) shows full buyer purchase history, timeline, wholesale tiering (`vip_wholesaler`, `active_retailer`, `sample_buyer`, `at_risk`, `payment_risk`, `new_prospect`), tags, and Gemini-powered `evaluateCustomerAi` ("Buying DNA", recommended action, risk assessment, saved via `save_customer_ai_profile`). `BuyerImportModal` (`importer.ts` + `bulk_upsert_buyers`) imports buyers from `.xlsx`/`.csv`/`.tsv` (samples in `public/sample-buyers.*`).
- **Product 360 & Global Search**: `loadProduct360` (`src/modules/inventory/product360.ts`) computes produced/sold/returned/stock totals, 60-day dead-stock warnings, and itemized buyer purchase history on both `ArticleDetail` and `/admin/search` (which also searches variants, buyers, leads, and bills).
- **Notifications**: `notifyOwner()` (Resend email + web push via VAPID), fired with `after()`. Inbox is live via Realtime. PWA manifest + `public/sw.js`. Diagnostic CLI: `scripts/test-notify.mjs`.
- **Images & Article Videos (`017`, working tree)**: signed direct upload → server processing (thumb/medium/large WebP, blur placeholder, EXIF stripped, HEIC converted) → shared `ImageViewer` (`yet-another-react-lightbox` with Zoom, Fullscreen, Thumbnails, Counter, and Video plugins). Working-tree migration `017_article_videos.sql` adds optional `video_url` (MP4/WebM/MOV up to 100 MB, client-extracted poster frame, direct upload to `article-images`, exposed on `public_catalog` and playable in `ArticleView` / `ImageViewer`). Also adds `ColorPickerField` for selecting custom shade hex values.
- **Preview**: `npm run build:preview` makes a static export for GitHub Pages (public routes + `/dev` pages listed in `preview.routes.json`; admin is not in the preview; `cacheComponents` is off there).

## 6. Build history (through `46539ca` + working tree)
| Step / Change | What | Commit |
|---|---|---|
| 1 | Foundation, design system, tests, preview build | `113d6cb` |
| 2 | Owner login, admin shell, Settings | `dcf55de` |
| 3 | Image system, shared viewer, image lab | `0cf5258` |
| 4 | Add Stock (new article, add to existing, Excel import) | `5e40046` |
| 5 | Inventory list + article detail | `a5c79db` |
| 6 | Public website, lead function (migration `008`) | `cf43026` |
| 7 | Bulk bill scanning (migration `009`) | `cda4809` |
| 8 | Chatbot, admin Chats | `fe75f46` |
| 9 | Inbox, alerts (email+push), PWA | `4761a48` |
| 10 | CRM (migration `010`) | `d544bac` |
| 11 | Dashboard + global search | `8b64a06` |
| 12 + 14 | Security pass (migration `011`), error pages, deploy docs, chat photo search (migration `012`) | `2bb8b2d` |
| Post-14 fixes | `Date.now()` prerender fixes, `ai:check`, `013_delete_article`, `014_footer_details`, bill-line split helper | `658694f` .. `7ad4e0b` |
| Home/About & AI UX | Home/About redesign with owner photos, structured chatbot replies + product cards, Mumbai Vercel region, bill split suggestions, `015_owner_assistant`, setup docs | `e7e6d69` .. `e8e1d15`, `fee6a26` |
| CRM 360 & Auth Hardening | `/auth/signout`, strict `no-store` headers, `scripts/test-notify.mjs`, `016_customer_intelligence` (buyer tiers, AI evaluation, bulk buyer import), Product 360, global search upgrades | `dcc8b20` |
| Security log fix | Redacted clear-text log output in `scripts/local-supabase.mjs` | `46539ca` |
| Media & Videos *(uncommitted)* | `017_article_videos.sql` (article/colour videos MP4/WebM/MOV + poster frame + `ImageViewer` Video plugin + `videos.test.ts`), `ColorPickerField`, `ProductCard` quick-view & link polish, `next.config.ts` dev tunnel origins | working tree |

**Step 13 (real hosting on Vercel) has not been done.** Migrations required in order: `schema.sql`, `003`, `004`, `005`, `006`, `007`, `008`, `009`, `010`, `011` (closes a real hole, do not skip), `012`, `013` (delete article), `014` (footer details), `015` (owner assistant), `016` (customer intelligence), `017` (article videos, currently in working tree).

## 7. Testing
- Unit/DB: `tests/unit/` has 15 test suites (including `videos.test.ts`; `chat-eval.test.ts` is skipped unless `RUN_CHAT_EVAL=1` and a real Gemini key is provided). DB tests (`tests/db/`) run against a local Postgres.
- E2E: `scripts/e2e.mjs` starts a local stand-in (real Supabase Auth "GoTrue" + PostgREST) on a fresh DB, builds, starts `next start`, runs Playwright. Needs `DATABASE_URL` and `PW_CHROMIUM_PATH`. Use `--workers=1`. Projects: chromium, phone, admin-flows, admin-stock, admin-visual.
- **Last full browser run (before the later post-14 commits) had 4 failures** that looked like timeouts caused by a rebuild clashing with the test server: visual `privacy · dark · 1024px`, the theme-toggle test, the phone image-lab swipe test, and the admin-flows "signed-out visitor sent to login and back" test. **These four remain unconfirmed; rerun E2E against a clean DB/build.**
- Always run `npm run verify` (`lint`, `typecheck`, `check:design`, `test`, `build`) and `npm run build:preview` before pushing.
- Gotcha: never run `npm run build` while the e2e server is running (they clobber `.next`).

## 8. Open problems and current state (resume here)
1. **Uncommitted working-tree changes (`017_article_videos.sql` + UI polish).** Video upload/playback, `ColorPickerField`, `ProductCard` quick-view, and `next.config.ts` tunnel origin updates are in the working tree. They need `npm run verify` + `npm run build:preview` + migration `017` run in Supabase, then committing and pushing.
2. **Gemini model on the owner's key.** Free-tier access has been intermittent (`ai_usage` showed `gemini-3.8-flash` timeouts/aborts; `npm run ai:check` tests available Flash models; `gem.mjs` also exists as a quick single-model check). Ensure a reliable working `GEMINI_MODEL` is set in `.env.local` (and Vercel at Step 13), or add multi-model fallback if still flaky.
3. **Dev-mode `Date.now()` prerender fixes (`b068263`).** `supabaseServer()` awaits `connection()` before `cookies()`; confirm no red prerender errors remain in local `npm run dev` across admin routes.
4. **Bill review: "Not matched" for assorted lines.** `BillReview.tsx` + `assorted.ts` provide a "Split this line" helper and summary when a line names an article without a single colour/size. Still open with the owner: whether manual splitting per colour/size covers real invoices or if a secondary workflow is wanted.
5. **Not yet built:** visitor page-view tracking (`visitor_events` table exists; client tracking not wired) and "welcome back", Inbox `Anonymous` tab and bulk bar, Sentry-style alerting (only structured logs), stricter CSP with nonces, and **Step 13 (Vercel deployment)**.

## 9. Owner to-do list (also in `MANUAL_SETUP.md`)
Run migrations `004`–`017` in both Supabase projects · fill `.env.local` (Supabase URL/anon/service keys, `GEMINI_API_KEY`, `GEMINI_MODEL`, `NEXT_PUBLIC_SITE_URL`, `CRON_SECRET`, VAPID public/private/subject, `RESEND_API_KEY`, `RESEND_FROM`) · Supabase: sign-ups OFF, min password 12, reset-password email link, owner user + two-step login · accounts: Resend (verify domain), Vercel, domain · Admin → Settings: business details, alert email, brands, FAQ answers (chatbot answers only from these) · real content in `src/modules/site/content.ts` and real photos/videos (everything is placeholder now) · bigger square logo for PWA icons · test on a phone: push (`node --env-file=.env.local scripts/test-notify.mjs`), email, chat, photo search, video playback, bill upload · privacy page legal review (add the 30-day chat-photo sentence) · run `RUN_CHAT_EVAL=1 … npx vitest run tests/unit/chat-eval.test.ts` with the real key · follow `DEPLOY.md` at go-live.

## 10. Decisions already taken (change only if the owner asks)
Lots: each article has a minimum order (default 50); a fixed lot size is optional (empty = any quantity ≥ MOQ) — the owner has not yet confirmed fixed packs vs any quantity. Types Shirt/Pant; 16 common colours one tap in Add Stock + `ColorPickerField` for custom hex shades. Excel stock import columns: Article code, Article name, Type, Brand, Fabric, Pattern, Colour, Colour code, Colour hex, Size, Pieces. Buyer import supports `.xlsx`/`.csv`/`.tsv` via `BuyerImportModal` (`public/sample-buyers.csv`/`.xlsx`). Stage names in CRM: New, Contacted, Quoted, Negotiation, Won, Lost; buyer intelligence tiers: VIP Wholesaler, Active Retailer, Sample / Trial, At-Risk / Inactive, Payment Risk, New Prospect. Old `.doc`/`.xls` files are refused with a "re-save as .docx/.xlsx" message. Inbox items go red after 24 h.

## 11. Roadmap beyond this phase (design so it plugs in; do not build yet)
Manufacturing (batches, stages, wastage), expenses and costing (fills admin-only `wholesale_price`), employees and roles, sales depth (quotations, orders, GST invoices, credit, dispatch), an intelligence layer over permission-checked read-only views, extras (QR labels, WhatsApp automation, offline catalogue). Never hard-wire "owner = any logged-in user"; keep the ledger, `contacts`, `batches`, `locations`, `audit_log` as the backbone.

## 12. Suggested first message in a new chat
> Read `HANDOFF.md`, `AGENTS.md`, `DESIGN.md`, `BUILD_PLAN.md` and `MANUAL_SETUP.md` in `techie-29/Leafstar`, then continue from section 8 of `HANDOFF.md`. Follow the standing instructions in section 3. Start by checking the working-tree status, running `npm run verify`, and confirming whether migrations `016` and `017` have been applied in Supabase.
