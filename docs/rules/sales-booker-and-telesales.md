# Sales, Booker, Telesales, LoCa & OmiCall Rules

> Extracted from root/legacy `AGENTS.md` in Wave 0. Covers Booker metrics, allocation batches, LoCa touchpoint schedules, callback sync, and OmiCall diagnostics.

---

## 1. Booker Salary API Configuration & Privacy

- **No External Shared API**: Never call external `api.wingslashes.com` endpoints from CRM tools or reports.
- Always route Booker salary exports through the internal Fastify endpoint with its integration key:
  `GET /api/kpi/export-booker-salary?key=FDC0D0A177694777A&booker=...&date_from=...&date_to=...`

---

## 2. Booker "Booked / Tạo Lịch" Productivity Metric

- All Booker/Telesales reports, KPI widgets, modals, and leaderboards counting **"Booked / Đặt lịch / Tạo lịch"** MUST filter by **order creation timestamp (`order.date_created`)** within the selected period (measuring booking labor productivity).
- Never combine `order.date_created` with `OR order.booking_date_start` (appointment arrival date) when counting Booked productivity.

---

## 3. Telesales Leaderboard Ranking & Default Selection

- **Ranking Metric**: Backend (`/api/kpi/leaderboard`) and frontend leaderboard sorting MUST rank Telesales by actual productivity (`totalBooked` / `booked` count or `totalCheckin` / `done` count), NEVER by `totalEarnings` (base salary + allowances would push 0-booking staff without missed-call penalties to #1).
- **Default Selection**: When opening the Telesales Dashboard modal without an active selection (or if the selected person is absent in the filtered period), automatically select the **Top 1 Booker by Booked count** instead of array index `0` or hardcoded initials like `'TN'`.

---

## 4. Booker Selector Option & Chạm 24h Invariants

- **Booker Selector Label/Value**: Every Booker/Telesales `<Select>` on campaign pages (LoCa, NYC) MUST use option value `'ALL'` with display label **`All Bookers`** (never `'all'`, raw `'ALL'`, or `'Tất cả nhân sự'`).
- **Chạm 24h Yesterday-Only (`key: 'now'`)**: In LoCa campaigns, `Chạm 24h` MUST strictly filter customers who visited **yesterday only** (`daysMin: 1, daysMax: 1`, `DATEDIFF(NOW(), last_visit) = 1`) — strictly excluding today's visitors (`0 days`).

---

## 5. Booker Allocation Batch Workflow & Intersecting Queries

- **Auto-Select Latest Batch**: When a Booker opens `/dashboard/customers?assignedStaffId=me` and selects the `⚡ Đợt phân bổ` tab, automatically select the newest (or today's) batch so work starts immediately.
- **Real-Time Call Progress**:
  $$\text{Completion \%} = \frac{\text{Customers with interaction/call log since acceptedAt/createdAt}}{\text{Total customers in batch}} \times 100\%$$
  Display clearly as `Đã gọi: X KH | Còn lại: Y KH (Tổng Z KH)`.
- **URL F5 Persistence**: Sync active tab and batch onto URL as `?tab=ALLOCATION&batchId=<ID>&assignedStaffId=me` via `window.history.replaceState` so refreshing restores the exact active batch.
- **Call Outcome Badging & 1-Click Call**: Each row MUST display latest call outcome (`Chưa gọi`, `Đã nghe máy`, `Không nhấc máy` / `Máy bận`, `Hẹn gọi lại`) with a 1-click OmiCall action.
- **Intersecting Batch Query (`bStr` & `bStrStats`)**: In `GET /api/customers` and `/stats`, when `allocationBatchId` is supplied, query `customerId` from `crmAllocationBatchItem` (`where: { batchId }`) and **intersect** with `allowedUserIds` using a `Set` (`bSet.has(id)`). Never overwrite or bypass the Booker's permission set (`allowedUserIds`).

---

## 6. LoCa Campaign 8-Touchpoint Customer Care Schedule

- **Goal**: Help customers with active Combo Live packages complete all remaining new/touch-up visits before expiry and convert repeat visits.
- **8 Standard Touchpoints**:
  1. `Chạm 24h`: Post-visit satisfaction check (visited yesterday).
  2. `Chạm 17n`: First touch-up reminder (optimal touch-up window is within 21 days).
  3. `Chạm 19n`: Second reminder if not yet booked by day 17.
  4. `Chạm 21n`: Final day for 21-day touch-up pricing (single-visit customers).
  5. `Chạm 23n`: Reminder for Combo holders (who get 25 days for touch-up deductions).
  6. `Chạm 25n`: Final day for Combo holders to use a package touch-up visit.
  7. `Chạm 30n`: 5 days past the 25-day touch-up window; advise using a full new-set visit from their Combo.
  8. `Chạm 30n+`: Assist customer in consuming remaining new-set visits before Combo expiry.
- **1-Click Interaction (`LocaTouchpointCell.tsx`)**: Clicking a cell toggles the flag and opens `<Popover>` for customer feedback notes using high-contrast buttons (Gold `#D4A84B`, Emerald `#059669`, Red dashed `#EF4444`).

---

## 7. Unified Touchpoint Callback & Daily Plan Synchronization

- **Unified Callback Recognition (`has_callback = 1`)**: A customer qualifies for the **Callback Tab** if ANY of the 3 conditions holds:
  1. Touchpoint status = `'CALLBACK'` (`crm_loca_touchpoints.status = 'CALLBACK'`).
  2. `crm_daily_plans.planned_date >= CURDATE()`.
  3. `crm_call_logs.callback_date >= CURDATE()`.
- **Auto-Sync Daily Plan**: Selecting `'CALLBACK'` from `LocaTouchpointCell` or `CampaignTouchpointCell` MUST `upsert` a `crm_daily_plans` record with `plannedDate = callbackDate` under `'LOCA_CALLBACK'` / `'CAMPAIGN_CALLBACK'`, populating `callbackDate` so the UI renders the glowing purple `#a855f7` clock badge 🕒.
- **3-Way Dual-Query Alignment**: In `apps/api/src/modules/customers/routes.ts`, always update `bStr` (Listing), `bStrStats` (Stats), and `count_CALLBACK` (Count subquery) together so tab counts and table rows match 100%.

---

## 8. Proactive OmiCall SIP, Team Call 1 & 2 Rotation & Per-Staff Manual Opt-In

- Whenever users report call setup failures (`00:00 KHÔNG BẮT MÁY`, immediate hangup, trunk errors), do NOT assume it is a UI-only bug.
- **Real Gateway Diagnostic (`GET /api/omicall/diagnostic`)**: Always probe real `https://sig.omicrm.com` gateway reachability and user SIP credential configuration (never stub hardcoded `480` or force Simulation Mode).
- **2-Hotline Team Call Rotation (`0967525290` & `0968900390`)**: Outbound calls for BK Telesales, CSKH (`BK_CS`, `BK_CONTROL`, `cs`, `cskh`, `coca`, `control`), and default Admin use `ROTATE` (alternating between **Team Call 1 `0967525290`** and **Team Call 2 `0968900390`**, both Viettel multi-carrier capable) or an Admin-pinned Team Call number. Filter out inbound-only `18008154`, and hide `02866810755` / manual hotline switching from non-admin staff.
- **Strict Per-Staff Manual Opt-In & 5-SIP Shared Pool (`3 Chung + 1 CSKH + 1 Admin`)**:
  - All non-admin BK Telesales & CSKH default to `isEnabled = false` (`omicallEnabled: false`, `403` on `/api/omicall/sip-config` and `/api/omicall/pool/acquire`, zero SIP/WebSDK initialization).
  - The 5 OmiCall SIP accounts are managed in `crm_omicall_sip_pool` across 3 groups (outbound-only; inbound remains on `02866810755` & `18008154`): **3 SIPs** in `TELESALES_POOL` (rotated LRU across active BK Telesales), **1 SIP** in `CSKH` (`SHARED_POOL` by default, switchable to `DEDICATED`), and **1 SIP** in `ADMIN` (`SHARED_POOL`).
  - Enabled `SHARED_POOL` staff stay in standby without registering SIP on login (`resolveOmicallAutoInit = false`), acquire a lease on dial (`POST /api/omicall/pool/acquire`), and release + `unregister()` immediately on hangup/ended/unload (`POST /api/omicall/pool/release` + webhook hangup auto-release).
  - **Strict Wait on Pool Exhaustion**: When all slots in a staff member's pool group are busy (`409 POOL_EXHAUSTED`), enabled staff MUST wait (3s auto-retry + manual Retry / Cancel Wait) — NEVER fall back to Simulation / External Phone.
  - **Persistent Lease Attribution (`crm_omicall_sip_lease_logs`)**: Every pool lease records `(extension, staffId, leaseToken, customerPhone, callUuid, leasedAt, releasedAt)` so `upsertOmicallCdrRecord` always attributes KPI, recordings, and Happy Call AI to the exact caller.
- **Simulation-Only Mode (`Mô phỏng / Gọi ĐT ngoài`) for Disabled BK Telesales, CSKH & Growth Staff**:
  - When `isGrowthMember = true` and `omicallEnabled = false` (`isSimulationOnly = true`), `canAccessOmiCall` remains `true` so staff keep 1-click Call buttons and the Call Timer Widget to call using regular phones and log notes into `crm_call_logs` without burning or locking the Team Call hotlines.
  - Simulation-only mode NEVER loads `core.min.js`, NEVER calls `/api/omicall/sip-config`, NEVER enumerates microphone devices, hides `<WidgetDialpad />`, transitions immediately & silently from `"Bắt đầu gọi (ĐT ngoài)"` -> `'connected'` -> `"Kết thúc & Ghi chú"` -> auto-opens `CallLogModal`, and hides `<CallAiAnalysisPanel />` (zero fake `sample.wav` or fake AI scores).
- **No Silent Simulation Fallback for Real OmiCall**: For Admin or `omicallEnabled = true` staff, real SIP registration/call failures (`480`, `403`, `ALL_NUMBER_NOT_AVAILABLE`, timeout) MUST display the explicit SIP/carrier error and stop the call — NEVER silently flip into fake connected Simulation Mode. Admin-side manual Simulation Mode remains opt-in on Confirming/Idle controls (and `mos_testing_bot === 'true'` in automated E2E tests).
