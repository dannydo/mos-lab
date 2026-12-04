import dayjs from 'dayjs';
import type { BkGameCadenceType, BkGameEntryRulesConfig, BkGameStageInput } from '@mos-lab/shared';

export interface BkGameStudioPreset {
  key: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  label: string;
  cadenceType: BkGameCadenceType;
  title: string;
  description: string;
  targetScore: number;
  rewardPool: number;
  rewardDescription: string;
  penaltyDescription: string;
  entryRulesConfig: BkGameEntryRulesConfig;
  stages: BkGameStageInput[];
}

export function buildStudioPresets(): BkGameStudioPreset[] {
  const todayStart = dayjs().startOf('day').toISOString();
  const todayEnd = dayjs().endOf('day').toISOString();
  const weekMid = dayjs().add(3, 'day').endOf('day').toISOString();
  const weekEnd = dayjs().add(6, 'day').endOf('day').toISOString();

  return [
    {
      key: 'DAILY',
      label: '🌸 Game Ngày',
      cadenceType: 'DAILY',
      title: `Idol Booking PK Ngày ${dayjs().format('DD/MM')}`,
      description: 'Tăng tốc chốt đơn Done trong ngày — chốt thưởng cuối ca!',
      targetScore: 15,
      rewardPool: 100000,
      rewardDescription: 'Đạt 15 Done trong ngày nhận ngay +100.000đ/người',
      penaltyDescription: 'Về cuối ngày khao trà sữa hoặc làm DJ ca chiều',
      entryRulesConfig: {
        summary: 'Áp dụng toàn đội BK trực ca ngày · Miễn phí 0đ · Tính đơn Done phát sinh trong ngày.',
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
          deadlineAt: todayEnd,
          penaltyType: 'FUN',
          penaltyDescription: 'Làm DJ hoặc hát 1 bài cuối ca',
          penaltyAmount: 0,
        },
      ],
    },
    {
      key: 'WEEKLY',
      label: '💜 Game Tuần',
      cadenceType: 'WEEKLY',
      title: `Đường Đua Tuần (${dayjs().format('DD/MM')} – ${dayjs(weekEnd).format('DD/MM')})`,
      description: 'Thi đua 2 chặng Giữa tuần & Cuối tuần cho team BK Telesales.',
      targetScore: 60,
      rewardPool: 600000,
      rewardDescription: 'C1 (30 Done): +200.000đ · C2 (60 Done): +400.000đ · Tổng 600.000đ',
      penaltyDescription: 'Về cuối giữa tuần phục vụ nước · Về cuối tuần làm MC họp tuần',
      entryRulesConfig: {
        summary: 'Toàn team BK · Mở khoá độc lập từng chặng · Đạt mốc trước hạn chót là ăn thưởng.',
        requireOptIn: false,
        exemptPenaltyIfTargetReached: false,
      },
      stages: [
        {
          stageOrder: 1,
          name: 'Chặng 01 · Tăng Tốc Giữa Tuần',
          shortName: 'C1 Giữa Tuần',
          badgeEmoji: '🏝️',
          themeKey: 'stage-1',
          posterUrl: '/images/bk-games/stage-1.webp',
          targetScore: 30,
          rewardAmount: 200000,
          deadlineAt: weekMid || todayStart,
          penaltyType: 'FUN',
          penaltyDescription: 'Phục vụ nước cả team',
          penaltyAmount: 0,
        },
        {
          stageOrder: 2,
          name: 'Chặng 02 · Về Đích Cuối Tuần',
          shortName: 'C2 Cuối Tuần',
          badgeEmoji: '👑',
          themeKey: 'stage-8',
          posterUrl: '/images/bk-games/stage-8.webp',
          targetScore: 60,
          rewardAmount: 400000,
          deadlineAt: weekEnd,
          penaltyType: 'FUN',
          penaltyDescription: 'Làm MC tổng kết tuần',
          penaltyAmount: 0,
        },
      ],
    },
    {
      key: 'MONTHLY',
      label: '👑 Tháng 8 Chặng',
      cadenceType: 'MONTHLY',
      title: `WINGS BOOKING RACE — Tháng ${dayjs().format('MM/YYYY')}`,
      description: 'Tăng tốc Booking · Bứt phá doanh số · Chinh phục đỉnh thưởng 10.500.000đ/người',
      targetScore: 400,
      rewardPool: 10500000,
      rewardDescription: '8 chặng cộng dồn từ 100k đến 3.2M — tối đa 10.500.000đ/người',
      penaltyDescription: 'Về cuối mỗi chặng thực hiện thử thách vui của chặng đó',
      entryRulesConfig: {
        summary: 'Đội BK Telesales · Miễn phí 0đ · Cộng dồn Done từ đầu tháng đến hạn từng chặng · Mở khoá độc lập.',
        requireOptIn: false,
        exemptPenaltyIfTargetReached: false,
      },
      stages: [
        {
          stageOrder: 1,
          name: 'Chặng 01 · Bờ Biển Thần Tiên',
          shortName: 'C1 Biển',
          badgeEmoji: '🏝️',
          themeKey: 'stage-1',
          posterUrl: '/images/bk-games/stage-1.webp',
          targetScore: 50,
          rewardAmount: 100000,
          deadlineAt: dayjs().date(6).endOf('day').toISOString(),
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
          deadlineAt: dayjs().date(13).endOf('day').toISOString(),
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
          deadlineAt: dayjs().date(20).endOf('day').toISOString(),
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
          deadlineAt: dayjs().date(27).endOf('day').toISOString(),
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
          deadlineAt: dayjs().date(28).endOf('day').toISOString(),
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
          deadlineAt: dayjs().date(29).endOf('day').toISOString(),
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
          deadlineAt: dayjs().date(30).endOf('day').toISOString(),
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
          deadlineAt: dayjs().endOf('month').endOf('day').toISOString(),
          penaltyType: 'FUN',
          penaltyDescription: 'MC lễ trao giải',
          penaltyAmount: 0,
        },
      ],
    },
  ];
}
