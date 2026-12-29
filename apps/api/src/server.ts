process.env.TZ = 'Asia/Ho_Chi_Minh';

import Fastify from 'fastify';
import cluster from 'node:cluster';
import zlib from 'node:zlib';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import compress from '@fastify/compress';
import websocket from '@fastify/websocket';
import multipart from '@fastify/multipart';
import dotenv from 'dotenv';
import prismaPlugin from './plugins/prisma.js';
import slowQueryLoggerPlugin from './plugins/slow-query-logger.js';
import cachePlugin from './plugins/cache.js';
import { healthRoutes } from './modules/health/routes.js';
import { payrollLedgerRoutes } from './modules/payroll-ledger/routes.js';
import { authRoutes } from './modules/auth/routes.js';
import { customerRoutes } from './modules/customers/routes.js';
import { planRoutes } from './modules/plans/routes.js';
import { callRoutes } from './modules/calls/routes.js';
import { kpiRoutes } from './modules/kpi/routes.js';
import { ccCampaignRoutes } from './modules/cc-campaigns/routes.js';
import { marketingHubRoutes } from './modules/cc-campaigns/marketing-hub.routes.js';
import { staffRoutes } from './modules/staff/routes.js';
import { rolesRoutes } from './modules/roles/routes.js';
import { tableConfigRoutes } from './modules/table-config/routes.js';
import { pinnedLinksRoutes } from './modules/user-preferences/pinned-links.routes.js';
import { omicallRoutes } from './modules/omicall/routes.js';
import { gamificationRoutes } from './modules/gamification/routes.js';
import { catalogRoutes } from './modules/catalog/routes.js';
import { teamRoutes } from './modules/teams/routes.js';
import { menuAccessRoutes } from './modules/menu-access/routes.js';
import { smsRoutes } from './modules/sms/routes.js';
import { allocationRoutes } from './modules/allocation/routes.js';
import { campaignRoutes } from './modules/campaigns/routes.js';
import { csRoutes } from './modules/cs/routes.js';
import { qaShopRoutes } from './modules/qa-shop/routes.js';
import { cskh24hRoutes } from './modules/cskh-24h/routes.js';
import { customerCare24hRoutes } from './modules/customer-care-24h/routes.js';
import { falRoutes } from './modules/fal/routes.js';
import { postHubRoutes } from './modules/post-hub/routes.js';
import { academySalesRoutes } from './modules/academy-sales/routes.js';
import { academySocialRoutes, startSocialRadarSlaScheduler } from './modules/academy-social/routes.js';
import { academyWorkshopRoutes } from './modules/academy-workshops/routes.js';
import { academyWorkshopPublicRoutes } from './modules/academy-workshops/public.routes.js';
import { holidayWorkRoutes } from './modules/holiday-work/routes.js';
import { uiExperienceRoutes } from './modules/ui-experiences/routes.js';
import { experienceJournalRoutes } from './modules/experience-journal/routes.js';
import { ExperienceJournalService } from './modules/experience-journal/experience-journal.service.js';
import { bugReportRoutes } from './modules/bug-reports/routes.js';
import { frontendTelemetryRoutes } from './modules/telemetry/routes.js';
import { aiRoutes } from './modules/ai/routes.js';
import { pilotRoutes } from './modules/pilot/routes.js';
import { careerRoutes } from './modules/career/career.routes.js';
import { fmQuestRoutes } from './modules/fm-quests/fm-quests.routes.js';
import { fmMapsRoutes } from './modules/fm-maps/fm-maps.routes.js';
import { telesaleCompetencyRoutes } from './modules/telesale-competency/telesale-competency.routes.js';
import { mosChatRoutes } from './modules/chat/routes.js';
import { calendarRoutes } from './modules/calendar/calendar.routes.js';
import { startCalendarReminderScheduler } from './modules/calendar/calendar-reminder.scheduler.js';
import { bibleRoutes } from './modules/bible/bible.routes.js';
import { cashFlowRoutes } from './modules/cash-flow/routes.js';
import { cashFloatRoutes } from './modules/cash-float/routes.js';
import { dailyReconciliationRoutes } from './modules/daily-reconciliation/routes.js';
import { startCashFloatScheduler } from './modules/cash-float/cash-float-scheduler.service.js';
import { fundRoutes } from './modules/funds/routes.js';
import notificationRoutes from './modules/notifications/routes.js';
import { iosRoutes } from './modules/ios/routes.js';
import { wingsGardenRoutes } from './modules/wings-garden/routes.js';
import { inventoryRoutes } from './modules/inventory/routes.js';
import { companyAssetsRoutes } from './modules/company-assets/routes.js';
import { dashboardShellRoutes } from './modules/dashboard-shell/routes.js';
import { closeInventoryPool } from './modules/inventory/services/inventory-db.js';
import { startInventoryCronScheduler } from './modules/inventory/services/inventory-jobs-runner.service.js';
import { registerStandaloneBackgroundWorkers } from './workers/register-background-workers.js';

import { CampaignPromotionSyncService } from './modules/campaigns/campaign-promotion-sync.service.js';
import { CampaignService } from './modules/campaigns/campaign.service.js';
import { assertSafeDevConfiguration, isSafeDev, runtimeListenHost } from './safe-dev/runtime.js';
import { safeDevRoutes } from './safe-dev/routes.js';
import { shouldSuppressFastifyErrorLog } from './utils/logger-filter.js';

// Load environment variables
dotenv.config();
assertSafeDevConfiguration();

// BigInt JSON serialization patch
(BigInt.prototype as unknown as SafeAny).toJSON = function () {
  return Number(this);
};

const isProductionRuntime = process.env.NODE_ENV === 'production';

const server = Fastify({
  logger: {
    level: process.env.LOG_LEVEL || (isProductionRuntime ? 'warn' : 'info'),
    hooks: {
      logMethod(inputArgs, method, level) {
        if (shouldSuppressFastifyErrorLog(inputArgs, level)) return;
        return method.apply(this, inputArgs);
      },
    },
  },
  // Complete requests already handed to this worker during PM2's listener swap.
  return503OnClosing: false,
  disableRequestLogging: isProductionRuntime,
  bodyLimit: 64 * 1024 * 1024, // 64MB payload limit matching Nginx client_max_body_size
});

function isDevelopmentLanOrigin(origin: string): boolean {
  if (process.env.NODE_ENV === 'production') return false;
  try {
    const url = new URL(origin);
    if (url.protocol !== 'http:' || url.port !== '4000') return false;
    if (/^10\./.test(url.hostname) || /^192\.168\./.test(url.hostname)) return true;
    const match = url.hostname.match(/^172\.(\d{1,2})\./);
    return Boolean(match && Number(match[1]) >= 16 && Number(match[1]) <= 31);
  } catch {
    return false;
  }
}

function isSafeDevLoopbackOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    return url.protocol === 'http:' && url.port === '4100' && ['127.0.0.1', 'localhost', '::1'].includes(url.hostname);
  } catch {
    return false;
  }
}

const start = async () => {
  try {
    // Register CORS
    const configuredCorsOrigin = process.env.CORS_ORIGIN || 'http://localhost:3000';
    await server.register(cors, {
      origin: (origin, callback) => {
        if (isSafeDev()) {
          callback(null, !origin || isSafeDevLoopbackOrigin(origin));
          return;
        }
        callback(null, !origin || origin === configuredCorsOrigin || isDevelopmentLanOrigin(origin));
      },
      credentials: true,
      maxAge: 86400,
    });

    // Must be registered before any route which opts into websocket handling.
    await server.register(websocket);

    // Register Multipart plugin for file & video uploads (MOS-CHAT-VIDEO: 105MB limit for streamed/chunked uploads)
    await server.register(multipart, {
      limits: {
        fileSize: 105 * 1024 * 1024,
        files: 1,
      },
    });

    // Register JWT
    await server.register(jwt, {
      secret: process.env.JWT_SECRET || 'super_secret_mos_lab_jwt_key_development_only',
    });

    // Register Swagger Documentation only outside production unless explicitly enabled
    if (!isProductionRuntime || process.env.ENABLE_SWAGGER === 'true') {
      await server.register(swagger, {
        openapi: {
          info: {
            title: 'mos-lab CRM API',
            description: 'Fastify Backend API for mos-lab CRM & KPI Gamification Platform',
            version: '1.0.0',
          },
          components: {
            securitySchemes: {
              bearerAuth: {
                type: 'http',
                scheme: 'bearer',
                bearerFormat: 'JWT',
              },
            },
          },
        },
      });

      await server.register(swaggerUi, {
        routePrefix: '/documentation',
      });
    }

    // Register Compression (Gzip / Brotli quality 4 avoids event-loop stalls on large JSON)
    await server.register(compress, {
      threshold: 1024, // Only compress responses larger than 1KB
      global: true,
      brotliOptions: {
        params: {
          [zlib.constants.BROTLI_PARAM_QUALITY]: 4,
        },
      },
    });

    // Register In-Memory Cache Plugin
    await server.register(cachePlugin);

    // Register Prisma plugin
    await server.register(prismaPlugin);

    // Register Slow Query Logger Plugin
    await server.register(slowQueryLoggerPlugin);

    // Seed default roles if empty
    const roleCount = await server.prisma.crm.crmRole.count();
    if (roleCount === 0) {
      await server.prisma.crm.crmRole.createMany({
        data: [
          {
            key: 'super_admin',
            name: 'Super Admin',
            color: 'magenta',
            viewKPI: true,
            viewTeamKPI: true,
            manageStaff: true,
            isSystem: true,
            description: 'Quản trị tối cao: cấu hình quyền hệ thống và audit bảo mật',
          },
          {
            key: 'admin',
            name: 'Administrator',
            color: 'red',
            viewKPI: true,
            viewTeamKPI: true,
            manageStaff: true,
            isSystem: true,
            description: 'Toàn quyền quản trị hệ thống',
          },
          {
            key: 'manager',
            name: 'Manager',
            color: 'purple',
            viewKPI: true,
            viewTeamKPI: true,
            manageStaff: false,
            isSystem: true,
            description: 'Quản lý bộ phận',
          },
          {
            key: 'oc',
            name: 'Operations Coordinator',
            color: 'blue',
            viewKPI: true,
            viewTeamKPI: true,
            manageStaff: false,
            isSystem: true,
            description: 'Điều phối vận hành',
          },
          {
            key: 'cc',
            name: 'Customer Care',
            color: 'cyan',
            viewKPI: true,
            viewTeamKPI: false,
            manageStaff: false,
            isSystem: true,
            description: 'Chăm sóc khách hàng',
          },
          {
            key: 'ls',
            name: 'Leader Sales',
            color: 'gold',
            viewKPI: true,
            viewTeamKPI: true,
            manageStaff: false,
            isSystem: true,
            description: 'Trưởng nhóm Telesales',
          },
          {
            key: 'telesales',
            name: 'Telesales Executive',
            color: 'orange',
            viewKPI: true,
            viewTeamKPI: false,
            manageStaff: false,
            isSystem: true,
            description: 'Nhân viên Telesales',
          },
          {
            key: 'technician',
            name: 'Technician',
            color: 'green',
            viewKPI: false,
            viewTeamKPI: false,
            manageStaff: false,
            isSystem: true,
            description: 'Chuyên viên',
          },
          {
            key: 'qa_qc',
            name: 'QA & QC',
            color: 'purple',
            viewKPI: true,
            viewTeamKPI: true,
            manageStaff: false,
            isSystem: true,
            description: 'Kiểm soát & Đảm bảo chất lượng',
          },
        ],
      });
      server.log.info('Seeded default roles successfully');
    } else {
      // Ensure system roles introduced after the initial seed also exist.
      const missingSystemRoles = [
        {
          key: 'super_admin',
          name: 'Super Admin',
          color: 'magenta',
          viewKPI: true,
          viewTeamKPI: true,
          manageStaff: true,
          isSystem: true,
          description: 'Quản trị tối cao: cấu hình quyền hệ thống và audit bảo mật',
        },
        {
          key: 'qa_qc',
          name: 'QA & QC',
          color: 'purple',
          viewKPI: true,
          viewTeamKPI: true,
          manageStaff: false,
          isSystem: true,
          description: 'Kiểm soát & Đảm bảo chất lượng',
        },
        {
          key: 'fm',
          name: 'Floor Manager',
          color: 'gold',
          viewKPI: true,
          viewTeamKPI: true,
          manageStaff: false,
          isSystem: true,
          description: 'Quản lý vận hành sàn, kho hàng và CSVC',
        },
        {
          key: 'cho',
          name: 'Chief Happiness Officer',
          color: 'pink',
          viewKPI: true,
          viewTeamKPI: true,
          manageStaff: true,
          isSystem: true,
          description: 'Trưởng ban Hạnh phúc: phát triển nhân sự và trải nghiệm khách',
        },
        {
          key: 'boss',
          name: 'Partner / Co-Owner',
          color: 'volcano',
          viewKPI: true,
          viewTeamKPI: true,
          manageStaff: true,
          isSystem: true,
          description: 'Đồng sở hữu chi nhánh, cổ đông P&L',
        },
      ];
      for (const systemRole of missingSystemRoles) {
        const existingRole = await server.prisma.crm.crmRole.findUnique({ where: { key: systemRole.key } });
        if (!existingRole) {
          await server.prisma.crm.crmRole.create({ data: systemRole });
          server.log.info(`Auto-seeded missing ${systemRole.key} role successfully`);
        }
      }
    }

    // Register routes
    await server.register(healthRoutes, { prefix: '/api' });
    await server.register(payrollLedgerRoutes, { prefix: '/api' });
    if (isSafeDev()) await server.register(safeDevRoutes, { prefix: '/api' });
    await server.register(authRoutes, { prefix: '/api' });
    await server.register(customerRoutes, { prefix: '/api' });
    await server.register(planRoutes, { prefix: '/api' });
    await server.register(callRoutes, { prefix: '/api' });
    await server.register(kpiRoutes, { prefix: '/api' });
    await server.register(ccCampaignRoutes, { prefix: '/api' });
    await server.register(marketingHubRoutes, { prefix: '/api' });
    await server.register(staffRoutes, { prefix: '/api' });
    await server.register(rolesRoutes, { prefix: '/api' });
    await server.register(tableConfigRoutes, { prefix: '/api' });
    await server.register(pinnedLinksRoutes, { prefix: '/api' });
    await server.register(omicallRoutes, { prefix: '/api' });
    await server.register(gamificationRoutes, { prefix: '/api' });
    await server.register(catalogRoutes, { prefix: '/api' });
    await server.register(teamRoutes, { prefix: '/api' });
    await server.register(menuAccessRoutes, { prefix: '/api' });
    await server.register(smsRoutes, { prefix: '/api' });
    await server.register(allocationRoutes, { prefix: '/api' });
    await server.register(campaignRoutes, { prefix: '/api' });
    await server.register(csRoutes, { prefix: '/api' });
    await server.register(cskh24hRoutes, { prefix: '/api' });
    await server.register(customerCare24hRoutes, { prefix: '/api' });
    await server.register(qaShopRoutes, { prefix: '/api' });
    await server.register(falRoutes, { prefix: '/api' });
    await server.register(postHubRoutes, { prefix: '/api' });
    await server.register(academySalesRoutes, { prefix: '/api' });
    await server.register(academySocialRoutes, { prefix: '/api' });
    await server.register(academyWorkshopRoutes, { prefix: '/api' });
    await server.register(academyWorkshopPublicRoutes, { prefix: '/api' });
    await server.register(holidayWorkRoutes, { prefix: '/api' });
    await server.register(uiExperienceRoutes, { prefix: '/api' });
    await server.register(experienceJournalRoutes, { prefix: '/api' });
    await server.register(bugReportRoutes, { prefix: '/api' });
    await server.register(frontendTelemetryRoutes, { prefix: '/api' });
    await server.register(aiRoutes, { prefix: '/api' });
    await server.register(pilotRoutes, { prefix: '/api' });
    await server.register(careerRoutes, { prefix: '/api' });
    await server.register(fmQuestRoutes, { prefix: '/api' });
    await server.register(fmMapsRoutes, { prefix: '/api' });
    await server.register(telesaleCompetencyRoutes, { prefix: '/api' });
    await server.register(mosChatRoutes, { prefix: '/api' });
    await server.register(calendarRoutes, { prefix: '/api' });
    await server.register(bibleRoutes, { prefix: '/api' });
    await server.register(cashFlowRoutes, { prefix: '/api' });
    await server.register(cashFloatRoutes, { prefix: '/api' });
    await server.register(dailyReconciliationRoutes, { prefix: '/api' });
    await server.register(fundRoutes, { prefix: '/api' });
    await server.register(notificationRoutes, { prefix: '/api' });
    await server.register(iosRoutes, { prefix: '/api' });
    await server.register(wingsGardenRoutes, { prefix: '/api' });
    await server.register(inventoryRoutes, { prefix: '/api' });
    await server.register(companyAssetsRoutes, { prefix: '/api' });
    await server.register(dashboardShellRoutes, { prefix: '/api' });

    server.addHook('onClose', async () => {
      await closeInventoryPool();
    });

    if (isSafeDev()) {
      server.log.info('Safe Dev enabled: background jobs and external synchronization are disabled.');
    } else {
      if (process.env.ENABLE_BACKGROUND_WORKERS !== 'false') {
        registerStandaloneBackgroundWorkers(server);
      } else {
        server.log.info('Standalone background workers disabled in API process (ENABLE_BACKGROUND_WORKERS=false).');
      }

      if (process.env.RUN_CAMPAIGN_PROMO_BACKFILL === 'true') {
        CampaignPromotionSyncService.backfillExistingPromotions(server).catch((err) => {
          server.log.warn('Backfill campaign promotions error:', err);
        });
      }

      // Schedulers that publish to in-process SSE brokers or in-memory chat state stay in the API process.
      CampaignService.startMaintenanceWorker(server);
      startInventoryCronScheduler(server);
      startCashFloatScheduler(server);
      startCalendarReminderScheduler(server);
      startSocialRadarSlaScheduler(server);
    }

    const port = Number(process.env.PORT) || 3001;
    await server.listen({ port, host: runtimeListenHost() });

    if (process.send) {
      const drain = async () => {
        try {
          await server.close();
          process.exit(0);
        } catch (err) {
          server.log.error(err, 'Failed to drain API requests');
          process.exit(1);
        }
      };
      const stop = () => {
        // Stop accepting new sockets before releasing resources used by in-flight writes.
        const worker = cluster.worker;
        if (!worker) return void drain();
        worker.once('disconnect', drain);
        worker.disconnect();
      };
      process.once('SIGINT', stop);
      process.once('SIGTERM', stop);
      process.send('ready');
    }

    server.log.info(`Server is running at http://localhost:${port}`);
  } catch (err) {
    server.log.error(err);
    process.exit(1);
  }
};

start();
