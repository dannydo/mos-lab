'use client';

import '../../suppress-warnings';
import React from 'react';
import { useRouter } from 'next/navigation';
import { Typography, Space, Button } from 'antd';
import { Users, LayoutDashboard, BookOpen } from 'lucide-react';
import CbLiveTelemetryWidget from './components/CbLiveTelemetryWidget';

const { Title, Text, Paragraph } = Typography;

export default function CbDashboardPage() {
  const router = useRouter();

  return (
    <div className="responsive-page responsive-workspace cb-page w-full space-y-6">
      {/* PAGE HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 m-0">Dashboard $CB</h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Live Streaming 100% Real-Time
            </span>
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 mb-0">
            Đường truyền dữ liệu trực tiếp từ cơ sở dữ liệu lõi mOS Lab theo Điều răn Khoa học & Chân thành (MOS-002)
          </p>
        </div>

        {/* TOP QUICK NAVIGATION */}
        <Space wrap size={10}>
          <Button
            icon={<Users className="w-4 h-4" />}
            onClick={() => router.push('/dashboard/cc')}
            className="flex items-center gap-1.5"
          >
            Báo Cáo CC
          </Button>
          <Button
            type="primary"
            icon={<LayoutDashboard className="w-4 h-4" />}
            onClick={() => router.push('/dashboard/telesale-target')}
            className="flex items-center gap-1.5 bg-amber-600 hover:bg-amber-500 border-none"
          >
            War Room Telesales
          </Button>
        </Space>
      </div>

      {/* CORE LIVE TELEMETRY PIPELINE WIDGET */}
      <CbLiveTelemetryWidget autoRefreshIntervalSec={15} />

      {/* COLLAPSIBLE BUSINESS CANON NOTE */}
      <details className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/95 px-4 py-3 shadow-xs text-xs text-slate-600 dark:text-slate-400">
        <summary className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2 cursor-pointer select-none">
          <BookOpen className="w-4 h-4 text-amber-500 shrink-0" aria-hidden />
          <span>Quy chuẩn đường truyền dữ liệu $CB Live (Kinh Thánh Wings MOS-002)</span>
        </summary>
        <p className="text-xs mt-2.5 mb-0 text-slate-600 dark:text-slate-400 leading-relaxed">
          <strong>1. Doanh thu Gói &amp; Sản phẩm Live:</strong> Quét đơn{' '}
          <code className="text-emerald-600 dark:text-emerald-400 font-mono">Completed</code> theo{' '}
          <code className="font-mono">booking_date_start</code>, bóc tách{' '}
          <code className="font-mono">total_price - tax_amount</code> từ{' '}
          <code className="font-mono">order_service_combo</code> và <code className="font-mono">order_product</code>.
          <br />
          <strong>2. Vòng Xanh Live:</strong> Đếm lượt Done khách lẻ có cờ Vòng Xanh so với mục tiêu tháng và thời gian
          đã chạy; tỷ lệ chốt Live = <code className="font-mono">[Đơn gói / Done VX]</code>.
          <br />
          <strong>3. Khách Đang Dùng Gói:</strong> Đếm lượt Done có giao dịch trừ lượt{' '}
          <code className="font-mono">user_service_balance_transaction_id</code> so với mốc mục tiêu và nhịp thời gian.
        </p>
      </details>
    </div>
  );
}
