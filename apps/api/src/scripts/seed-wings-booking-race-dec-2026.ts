import path from 'node:path';
import dotenv from 'dotenv';
import type { BkGameEntryRulesConfig } from '@mos-lab/shared';
import { PrismaClient as CrmPrismaClient } from '../generated/crm-client/index.js';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const DEC_2026_TITLE = 'WINGS BOOKING RACE — Tháng 12/2026';

const DEC_2026_RACERS = [
  { staffId: 50670, staffName: 'Bích Phượng', avatar: '/images/bk-games/racer-50670.webp' },
  { staffId: 52648, staffName: 'Thuý Kiều', avatar: '/images/bk-games/racer-52648.webp' },
  { staffId: 52796, staffName: 'Quốc Khánh', avatar: '/images/bk-games/racer-52796.webp' },
  { staffId: 52902, staffName: 'Ngọc Hân', avatar: '/images/bk-games/racer-52902.webp' },
];

const DEC_2026_STAGES = [
  {
    stageOrder: 1,
    name: 'Chặng 01 · Bờ Biển Thần Tiên',
    shortName: 'C1 Biển',
    badgeEmoji: '🏝️',
    themeKey: 'stage-1',
    posterUrl: '/images/bk-games/stage-1.webp',
    targetScore: 50,
    rewardAmount: 100000,
    deadlineAt: '2026-12-06T23:59:59+07:00',
    penaltyType: 'FUN',
    penaltyDescription: 'Làm DJ',
    penaltyAmount: 0,
  },
  {
    stageOrder: 2,
    name: 'Chặng 02 · Học Viện Đua Xe',
    shortName: 'C2 Học Viện',
    badgeEmoji: '🏎️',
    themeKey: 'stage-2',
    posterUrl: '/images/bk-games/stage-2.webp',
    targetScore: 100,
    rewardAmount: 400000,
    deadlineAt: '2026-12-13T23:59:59+07:00',
    penaltyType: 'FUN',
    penaltyDescription: 'Làm bình luận viên',
    penaltyAmount: 0,
  },
  {
    stageOrder: 3,
    name: 'Chặng 03 · Đại Lộ Ánh Trăng',
    shortName: 'C3 Ánh Trăng',
    badgeEmoji: '🌙',
    themeKey: 'stage-3',
    posterUrl: '/images/bk-games/stage-3.webp',
    targetScore: 150,
    rewardAmount: 600000,
    deadlineAt: '2026-12-20T23:59:59+07:00',
    penaltyType: 'FUN',
    penaltyDescription: 'Hát một đoạn nhạc',
    penaltyAmount: 0,
  },
  {
    stageOrder: 4,
    name: 'Chặng 04 · Đấu Trường La Mã',
    shortName: 'C4 La Mã',
    badgeEmoji: '🏛️',
    themeKey: 'stage-4',
    posterUrl: '/images/bk-games/stage-4.webp',
    targetScore: 200,
    rewardAmount: 1000000,
    deadlineAt: '2026-12-27T23:59:59+07:00',
    penaltyType: 'FUN',
    penaltyDescription: 'Đấm bóp vai 3 phút hoặc phục vụ nước',
    penaltyAmount: 0,
  },
  {
    stageOrder: 5,
    name: 'Chặng 05 · Công Viên Khủng Long',
    shortName: 'C5 Khủng Long',
    badgeEmoji: '🦖',
    themeKey: 'stage-5',
    posterUrl: '/images/bk-games/stage-5.webp',
    targetScore: 250,
    rewardAmount: 1200000,
    deadlineAt: '2026-12-28T23:59:59+07:00',
    penaltyType: 'FUN',
    penaltyDescription: 'Hóa thân thành khủng long',
    penaltyAmount: 0,
  },
  {
    stageOrder: 6,
    name: 'Chặng 06 · Thành Phố Tương Lai',
    shortName: 'C6 Tương Lai',
    badgeEmoji: '🤖',
    themeKey: 'stage-6',
    posterUrl: '/images/bk-games/stage-6.webp',
    targetScore: 300,
    rewardAmount: 1600000,
    deadlineAt: '2026-12-29T23:59:59+07:00',
    penaltyType: 'FUN',
    penaltyDescription: 'Hóa thân thành robot phục vụ nước',
    penaltyAmount: 0,
  },
  {
    stageOrder: 7,
    name: 'Chặng 07 · Đường Đua Sao Băng',
    shortName: 'C7 Sao Băng',
    badgeEmoji: '☄️',
    themeKey: 'stage-7',
    posterUrl: '/images/bk-games/stage-7.webp',
    targetScore: 350,
    rewardAmount: 2400000,
    deadlineAt: '2026-12-30T23:59:59+07:00',
    penaltyType: 'FUN',
    penaltyDescription: 'Làm thơ 4 câu',
    penaltyAmount: 0,
  },
  {
    stageOrder: 8,
    name: 'Chặng 08 · Đỉnh Cao Tốc Độ',
    shortName: 'C8 Đỉnh Cao',
    badgeEmoji: '👑',
    themeKey: 'stage-8',
    posterUrl: '/images/bk-games/stage-8.webp',
    targetScore: 400,
    rewardAmount: 3200000,
    deadlineAt: '2026-12-31T23:59:59+07:00',
    penaltyType: 'FUN',
    penaltyDescription: 'MC lễ trao giải',
    penaltyAmount: 0,
  },
];

const DEC_ENTRY_RULES: BkGameEntryRulesConfig = {
  summary:
    'Toàn bộ 4 chiến binh BK Telesales tự động tham gia miễn phí (0đ). Tính tổng Done cá nhân cộng dồn từ 01/12/2026 đến hạn chót từng chặng. Mỗi chặng mở khoá độc lập, đạt mốc trước hạn là nhận đủ thưởng chặng đó!',
  checklist: [
    'Miễn phí tham gia (0đ) — tự động ghi danh 4 chiến binh BK',
    'Điểm tính theo tổng Done cá nhân cộng dồn từ 01/12/2026 (đồng bộ 100% tab Done)',
    'Mỗi chặng mở khoá độc lập: lỡ chặng trước vẫn ăn trọn thưởng chặng sau',
    'Nhiều người cùng đạt mốc đều nhận đủ thưởng chặng (tối đa 10.500.000đ/người)',
  ],
  requireOptIn: false,
  exemptPenaltyIfTargetReached: false,
};

async function upsertGameByTitle(
  crm: CrmPrismaClient,
  payload: {
    title: string;
    description: string;
    cadenceType: string;
    status: string;
    isTemplate: boolean;
    startDate: Date;
    endDate: Date;
    targetScore: number;
    rewardPool: number;
    rewardDescription: string;
    penaltyDescription: string;
    entryRulesConfig: BkGameEntryRulesConfig;
    stages: typeof DEC_2026_STAGES;
  }
) {
  const existing = await crm.crmBkGame.findFirst({
    where: { title: payload.title },
    select: { id: true },
  });

  const gameData = {
    title: payload.title,
    description: payload.description,
    gameType: 'INDIVIDUAL',
    metricType: 'DONE',
    cadenceType: payload.cadenceType,
    coverUrl: '/images/bk-games/cover-default.webp',
    entryRulesConfig: JSON.stringify(payload.entryRulesConfig),
    stageMode: 'PERSONAL_CUMULATIVE',
    progressionMode: 'INDEPENDENT',
    payoutMode: 'FULL_PER_ACHIEVER',
    isTemplate: payload.isTemplate,
    targetScore: payload.targetScore,
    startDate: payload.startDate,
    endDate: payload.endDate,
    status: payload.status,
    entryFee: 0,
    rewardPool: payload.rewardPool,
    rewardDescription: payload.rewardDescription,
    penaltyDescription: payload.penaltyDescription,
    winnerCriteria: 'REACH_TARGET',
    createdByStaffId: 1,
  };

  let gameId: number;
  if (existing) {
    await crm.crmBkGame.update({
      where: { id: existing.id },
      data: gameData,
    });
    gameId = existing.id;
  } else {
    const created = await crm.crmBkGame.create({ data: gameData });
    gameId = created.id;
  }

  for (const s of payload.stages) {
    await crm.crmBkGameStage.upsert({
      where: { gameId_stageOrder: { gameId, stageOrder: s.stageOrder } },
      update: {
        name: s.name,
        shortName: s.shortName,
        badgeEmoji: s.badgeEmoji,
        themeKey: s.themeKey,
        posterUrl: s.posterUrl,
        targetScore: s.targetScore,
        rewardAmount: s.rewardAmount,
        deadlineAt: new Date(s.deadlineAt),
        penaltyType: s.penaltyType,
        penaltyDescription: s.penaltyDescription,
        penaltyAmount: s.penaltyAmount,
      },
      create: {
        gameId,
        stageOrder: s.stageOrder,
        name: s.name,
        shortName: s.shortName,
        badgeEmoji: s.badgeEmoji,
        themeKey: s.themeKey,
        posterUrl: s.posterUrl,
        targetScore: s.targetScore,
        rewardAmount: s.rewardAmount,
        deadlineAt: new Date(s.deadlineAt),
        penaltyType: s.penaltyType,
        penaltyDescription: s.penaltyDescription,
        penaltyAmount: s.penaltyAmount,
        penaltyCompleted: false,
        status: 'OPEN',
      },
    });
  }

  for (const r of DEC_2026_RACERS) {
    await crm.crmBkGameParticipant.upsert({
      where: { gameId_staffId: { gameId, staffId: r.staffId } },
      update: {
        staffName: r.staffName,
        avatar: r.avatar,
        optedIn: true,
      },
      create: {
        gameId,
        staffId: r.staffId,
        staffName: r.staffName,
        avatar: r.avatar,
        betAmount: 0,
        score: 0,
        rewardAmount: 0,
        status: 'ACTIVE',
        optedIn: true,
        optedInAt: new Date(),
        feePaid: false,
        cheersCount: 0,
      },
    });
  }

  return gameId;
}

async function run() {
  const timer = setTimeout(() => {
    console.error('[seed-wings-booking-race] Timeout 25s');
    process.exit(1);
  }, 25000);
  timer.unref();

  const crm = new CrmPrismaClient({
    datasources: { db: { url: process.env.CRM_DATABASE_URL } },
  });

  try {
    await crm.$connect();

    const mainGameId = await upsertGameByTitle(crm, {
      title: DEC_2026_TITLE,
      description: 'Tăng tốc Booking · Bứt phá doanh số · Chinh phục đỉnh thưởng 10.500.000đ/người',
      cadenceType: 'MONTHLY',
      status: 'ACTIVE',
      isTemplate: false,
      startDate: new Date('2026-12-01T00:00:00+07:00'),
      endDate: new Date('2026-12-31T23:59:59+07:00'),
      targetScore: 400,
      rewardPool: 10500000,
      rewardDescription: '8 chặng thưởng cộng dồn từ 100k đến 3.2M — tối đa 10.500.000đ/chiến binh',
      penaltyDescription:
        'Về cuối mỗi chặng thực hiện thử thách vui: DJ, BLV, Hát, Đấm bóp vai, Khủng long, Robot, Làm thơ, MC',
      entryRulesConfig: DEC_ENTRY_RULES,
      stages: DEC_2026_STAGES,
    });

    await upsertGameByTitle(crm, {
      title: '[Mẫu Ngày] Bứt Tốc Done Trong Ngày',
      description: 'Mẫu game siêu tốc 1 ngày cho đội BK Telesales — tạo 1 chạm và nhân bản qua ngày mới.',
      cadenceType: 'DAILY',
      status: 'DRAFT',
      isTemplate: true,
      startDate: new Date('2026-12-04T00:00:00+07:00'),
      endDate: new Date('2026-12-04T23:59:59+07:00'),
      targetScore: 15,
      rewardPool: 100000,
      rewardDescription: 'Đạt 15 Done trong ngày nhận ngay 100.000đ/người',
      penaltyDescription: 'Về cuối ngày khao trà sữa / làm DJ ca chiều',
      entryRulesConfig: {
        summary: 'Áp dụng cho toàn đội BK trực ca ngày. Tính đơn Done phát sinh trong ngày.',
        checklist: ['Điểm tính theo đơn Done trong ngày', 'Đạt mốc 15 Done là nhận thưởng ngay'],
        requireOptIn: false,
        exemptPenaltyIfTargetReached: true,
      },
      stages: [
        {
          stageOrder: 1,
          name: 'Chặng 01 · Bứt Tốc Trong Ngày',
          shortName: 'C1 Ngày',
          badgeEmoji: '⚡',
          themeKey: 'stage-7',
          posterUrl: '/images/bk-games/stage-7.webp',
          targetScore: 15,
          rewardAmount: 100000,
          deadlineAt: '2026-12-04T23:59:59+07:00',
          penaltyType: 'FUN',
          penaltyDescription: 'Khao nước hoặc hát 1 bài cuối ca',
          penaltyAmount: 0,
        },
      ],
    });

    await upsertGameByTitle(crm, {
      title: '[Mẫu Tuần] Đường Đua 7 Ngày Rực Lửa',
      description: 'Mẫu game tuần 2 chặng (Giữa tuần & Cuối tuần) kèm thưởng phạt rõ ràng.',
      cadenceType: 'WEEKLY',
      status: 'DRAFT',
      isTemplate: true,
      startDate: new Date('2026-12-07T00:00:00+07:00'),
      endDate: new Date('2026-12-13T23:59:59+07:00'),
      targetScore: 60,
      rewardPool: 600000,
      rewardDescription: 'C1 (Thứ 5): 30 Done (+200k) · C2 (Chủ Nhật): 60 Done (+400k)',
      penaltyDescription: 'Về cuối giữa tuần phục vụ nước · Về cuối tuần làm MC tổng kết tuần',
      entryRulesConfig: {
        summary: 'Thi đua tích lũy Done từ Thứ 2 đến Chủ Nhật. Đạt mốc nào ăn mốc đó.',
        checklist: ['Mở khoá độc lập giữa Chặng 1 và Chặng 2', 'Đạt đủ 2 chặng nhận 600.000đ'],
        requireOptIn: false,
        exemptPenaltyIfTargetReached: false,
      },
      stages: [
        {
          stageOrder: 1,
          name: 'Chặng 01 · Vượt Sóng Giữa Tuần',
          shortName: 'C1 Thứ 5',
          badgeEmoji: '🏝️',
          themeKey: 'stage-1',
          posterUrl: '/images/bk-games/stage-1.webp',
          targetScore: 30,
          rewardAmount: 200000,
          deadlineAt: '2026-12-10T23:59:59+07:00',
          penaltyType: 'FUN',
          penaltyDescription: 'Phục vụ nước cả team Thứ 6',
          penaltyAmount: 0,
        },
        {
          stageOrder: 2,
          name: 'Chặng 02 · Về Đích Cuối Tuần',
          shortName: 'C2 Chủ Nhật',
          badgeEmoji: '👑',
          themeKey: 'stage-8',
          posterUrl: '/images/bk-games/stage-8.webp',
          targetScore: 60,
          rewardAmount: 400000,
          deadlineAt: '2026-12-13T23:59:59+07:00',
          penaltyType: 'FUN',
          penaltyDescription: 'Làm MC họp tuần đầu tuần sau',
          penaltyAmount: 0,
        },
      ],
    });

    await upsertGameByTitle(crm, {
      title: '[Mẫu Tháng] Wings Booking Race 8 Chặng',
      description: 'Mẫu chuẩn 8 chặng tháng — copy và điều chỉnh mốc/thời gian cho tháng mới chỉ trong 10 giây.',
      cadenceType: 'MONTHLY',
      status: 'DRAFT',
      isTemplate: true,
      startDate: new Date('2026-12-01T00:00:00+07:00'),
      endDate: new Date('2026-12-31T23:59:59+07:00'),
      targetScore: 400,
      rewardPool: 10500000,
      rewardDescription: '8 chặng thưởng cộng dồn tối đa 10.500.000đ/người',
      penaltyDescription: 'Thử thách vui cuối mỗi chặng',
      entryRulesConfig: DEC_ENTRY_RULES,
      stages: DEC_2026_STAGES,
    });

    console.log(`[seed-wings-booking-race] Done! Main Dec 2026 game id=${mainGameId} + 3 templates synced.`);
  } finally {
    clearTimeout(timer);
    await crm.$disconnect();
  }
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
