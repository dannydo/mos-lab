# Development & AI Agent Quickstart

This is the short, current entrypoint for working in `mos-lab`. Business invariants remain authoritative in the applicable `AGENTS.md` files; this guide explains where to work and how to verify it.

## Workspace map

| Package           | Purpose                                                         | Local runtime           |
| ----------------- | --------------------------------------------------------------- | ----------------------- |
| `packages/shared` | Shared DTOs, constants, roles, theme tokens, and utilities      | TypeScript watcher      |
| `apps/api`        | Fastify 5 API, CRM writes, approved legacy reads/catalog writes | `http://localhost:4001` |
| `apps/web`        | Next.js 16 CRM and operational dashboards                       | `http://localhost:4000` |
| `apps/ads-portal` | Next.js 16 ads/lead portal                                      | `http://localhost:8000` |

Requirements: Node.js 20+, pnpm 9.15.2, Python 3 for Mission tests, and the environment files required by the package being run.

```bash
pnpm install --frozen-lockfile
pnpm --filter @mos-lab/api prisma:generate
pnpm dev
```

## Feature Registry

Inbox planning, clarification and the CLI use `scripts/feature-lookup.ts`. Start from the screen URL, a menu key or an action in Vietnamese. Query strings and fragments are ignored. The longest registered parent wins for nested screens. When several actions match, use the suggested keys to narrow the task.

| User action           | Find sources and rules                                        | Run focused tests                     |
| --------------------- | ------------------------------------------------------------- | ------------------------------------- |
| Bàn chăm sóc LoCa     | `pnpm feature:context /dashboard/loca/ban-cham-soc --compact` | `pnpm feature:test loca-care`         |
| Lưu cuộc gọi          | `pnpm feature:context "lưu cuộc gọi" --compact`               | `pnpm feature:test save-call`         |
| Phiếu lương CV        | `pnpm feature:context "phiếu lương CV" --compact`             | `pnpm feature:test cv-paystub`        |
| Thêm tip iOS          | `pnpm feature:context "thêm tip" --compact`                   | `pnpm feature:test ios-add-tip`       |
| Tua CVL               | `pnpm feature:context "tua CVL" --compact`                    | `pnpm feature:test ios-cvl-queue`     |
| Nội dung chuyển khoản | `pnpm feature:context "nội dung VietQR" --compact`            | `pnpm feature:test ios-transfer-memo` |
| Đọc Google Workspace  | `pnpm feature:context chat-workspace --compact`               | `pnpm feature:test chat-workspace`    |

Add an action with its sources and focused tests to `scripts/feature-workflows.ts`. Register additional test owners in `scripts/feature-test-groups.ts`. Use `pnpm feature:test platform` for cross-domain utilities. CI rejects unmapped core tests and checks the three SDK/HTTP pairs. The QA Shop check tracks the two existing audit delete and restore gaps. Remove each baseline entry when resolved.

Use `pnpm feature:context cc --compact` for the main entry points, scoped guides and test count. Run `pnpm feature:affected` to preview the keys and tests for staged, unstaged and untracked changes. Run `pnpm feature:test --affected` to execute that plan. Both accept `--base origin/main` to include committed changes since the merge base. Fetch the desired base first. Use a dedicated worktree per task. The diff excludes nested Git worktrees registered in this repository.

Selection follows static TypeScript imports and registry mappings. It includes changed tests directly, expands shared DTOs and SDK changes to their feature groups, and falls back to the registry checks and workspace tests, including Shared and workers, for deletions or unmapped source files. Markdown-only changes skip tests. Dynamic imports with computed paths and indirect service calls can require additional tests. Keep `pnpm verify` as the release gate.

Run `pnpm feature:context --help` for feature groups and aliases. For example, `pnpm feature:context my-customers` lists both customer views and their shared modules. `pnpm feature:test inventory-orders` runs the inventory group. The aliases on each line use the same test scope. Some groups have only registry or sidebar coverage. Check the listed test files for domain coverage.

Maintain existing business modules in `packages/shared/src/types/menu-access/business-features.ts`. Link each screen to its Fastify modules, SDK, shared types and component directories. The CLI derives menu aliases from page paths. CI checks alias uniqueness, coverage of the permission matrix, source paths, plugin registrations and SDK exports. Access grants come from the menu policy.

Run `pnpm feature:test fal` or `pnpm feature:test ios-billing` to execute the tests listed by `feature:context`. Dashboard selections include the registry and sidebar checks plus tests in the dashboard, component and API module folders. Billing includes checkout and billing tests and Web tests referencing the billing helpers. API selections build shared and generate Prisma clients before running the selected Node tests.

Use `pnpm feature:context ios-billing` for the checkout modules inside the iOS app.

Run `pnpm feature:check` after editing a registered dashboard. CI checks both configurable and admin-only entries against the source sidebar, access guards, page, Fastify registration and SDK wiring. The check uses the module layout generated below. Shared SDK exceptions live in `scripts/feature-catalog.ts`.

## Scaffold an admin dashboard

Run `pnpm feature:new stock-insights --title "Báo cáo tồn kho" --dry-run` from the repository root to preview the files. Omit `--dry-run` to create the dashboard, DTO, Fastify GET route, SDK method and access test. The registry adds the system menu and restricts access to admin and super_admin. The GET handler returns an empty list until you connect the domain service.

Run `pnpm --filter @mos-lab/shared build`, then `pnpm feature:test stock-insights` with your slug.

## Canonical commands

| Intent                     | Command                               | Coverage                                                                            |
| -------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------- |
| Fast feedback              | `pnpm verify:quick`                   | Lint/UI contract, all-package typecheck, API, Web, Shared, crawler and worker tests |
| Release confidence         | `pnpm verify`                         | Quick gate plus production builds across the workspace                              |
| Build everything           | `pnpm build`                          | Turborepo build graph, including API and both Next.js apps                          |
| Build only the CRM web app | `pnpm build:web`                      | Shared package then `apps/web`                                                      |
| Remove build artifacts     | `pnpm clean`                          | Package `dist`, `.next`, `out`, and Turbo cache; dependencies stay installed        |
| API tests only             | `pnpm --filter @mos-lab/api test`     | Source `*.test.ts` files only; never scans `dist` or scratch scripts                |
| Web tests only             | `pnpm --filter @mos-lab/web test:run` | Vitest run mode                                                                     |

`scripts/night-shift-runner.sh --quick` and CI delegate to these commands; do not create a second verification recipe.

## Source-of-truth routing

- Cross-package request/response types and system constants: `packages/shared/src` and the `@mos-lab/shared` barrel.
- Frontend HTTP calls: `apps/web/lib/api-client.ts`; avoid raw route strings in components.
- Reused business calculations: one Fastify service under `apps/api/src/modules/**/services`, with shared DTOs.
- Customer endpoints currently run from `apps/api/src/modules/customers/routes.ts` plus the sub-routes imported at its top.
- KPI endpoints currently run from `apps/api/src/modules/kpi/routes.ts` plus its explicitly imported sub-routes.
- OmiCall endpoints currently run from `apps/api/src/modules/omicall/routes.ts`.
- iOS Consultation & Checkout App (`/ios-app` & `/api/ios`): follow `apps/web/app/ios-app/AGENTS.md`, `apps/api/src/modules/ios/AGENTS.md`, shared rules in `packages/shared/src/types/ios-app.ts`, and `apiClient.ios`.
- Prisma output under `apps/api/src/generated` and Next.js `.next*` folders are generated; never review or edit them as source.

## Fast agent workflow

1. Run `git status --short` and preserve unrelated user changes.
2. Read the root `AGENTS.md` and the nearest scoped `AGENTS.md` for files in scope.
3. Locate symbols with `rg`; confirm a route/component is imported before editing it.
4. Change the smallest canonical service/component instead of copying logic.
5. Run the narrow package test while iterating, then `pnpm verify:quick` before handoff.
6. Run `pnpm verify` for release, CI, dependency, build-config, or cross-package changes.

## Secrets

Never commit passwords, private keys, session cookies, or JWT caches. Use environment variables, the approved secret manager, or local SSH aliases. `apps/ads-portal/configs/pancake_jwt.json` is a gitignored local cache; `PANCAKE_JWT` may be injected instead. Ads Portal runs Python scripts with `python3` from `PATH`, so activate the intended virtualenv before starting the app.
