'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { resolveRoleLandingRoute } from '../lib/resolve-landing-route';

export default function HomePage() {
  const router = useRouter();
  const [targetRoute, setTargetRoute] = useState<string | null>(null);

  useEffect(() => {
    const token = localStorage.getItem('mos_token');
    const user = localStorage.getItem('mos_user');
    if (!token || !user) {
      setTargetRoute('/login');
      router.replace('/login');
      return;
    }
    let parsed: { role?: string | null; teamCodes?: string[] | null } | null = null;
    try {
      parsed = JSON.parse(user);
    } catch {
      parsed = null;
    }
    let cancelled = false;
    void resolveRoleLandingRoute(parsed).then((destination) => {
      if (cancelled) return;
      setTargetRoute(destination);
      router.replace(destination);
    });
    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--mos-surface)] p-6 text-[var(--mos-text)]">
      <section className="max-w-md text-center">
        <h1 className="m-0 text-2xl font-bold">Wings Lashes CRM</h1>
        <p role="status" className="mb-5 mt-2 text-[var(--mos-text-muted)]">
          Đang chuyển hướng...
        </p>
        {targetRoute && (
          <Link
            href={targetRoute}
            className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
          >
            Mở CRM
          </Link>
        )}
      </section>
    </main>
  );
}
