import './suppress-warnings';
import '@ant-design/v5-patch-for-react-19';
import type { Metadata, Viewport } from 'next';
import { AntdRegistry } from '@ant-design/nextjs-registry';
import { coreThemeRegistry, DEFAULT_CORE_THEME_ID } from '@mos-lab/shared';
import './globals.css';

const defaultTheme = coreThemeRegistry[DEFAULT_CORE_THEME_ID];

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: defaultTheme.modes[defaultTheme.defaultMode].colors.bgLayout,
};

export const metadata: Metadata = {
  title: 'mos-lab — Wings Lashes CRM',
  description: 'Living Lab CRM Telesales for Wings Lashes',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'mOS',
  },
  icons: {
    apple: '/apple-touch-icon.png',
  },
};

// Only serialize first-paint colors. ThemeProvider supplies the full palette on mount.
const initialThemes = Object.values(coreThemeRegistry).map(({ id, defaultMode, modes }) => {
  const preview = ({ bgLayout, textPrimary, primary }: typeof modes.light.colors) => ({
    bgLayout,
    textPrimary,
    primary,
  });
  return [id, { defaultMode, light: preview(modes.light.colors), dark: preview(modes.dark.colors) }];
});

const PRE_HYDRATION_THEME_SCRIPT = `(function () {
  var themes = new Map(${JSON.stringify(initialThemes)});
  var fallback = ${JSON.stringify(DEFAULT_CORE_THEME_ID)};
  var id, preference, savedMode, custom;
  try {
    id = localStorage.getItem('mos_core_theme');
    preference = localStorage.getItem('mos_theme_preference');
    savedMode = localStorage.getItem('mos_theme');
    custom = JSON.parse(localStorage.getItem('mos_custom_themes') || '{}')?.[id];
  } catch (_) {}
  if (!custom || custom.id !== id || !custom.colors || !['light','dark'].includes(custom.base)) custom = null;
  if (!id || (!custom && !themes.has(id))) id = fallback;
  var preset = themes.get(id) || themes.get(fallback);
  if (!['light','dark','auto'].includes(preference)) {
    preference = ['light','dark'].includes(savedMode) ? savedMode : (custom ? custom.base : preset.defaultMode);
  }
  var mode = preference === 'auto'
    ? (window.matchMedia && !window.matchMedia('(prefers-color-scheme: dark)').matches ? 'light' : 'dark')
    : preference;
  var colors = custom && custom.base === mode ? custom.colors : preset[mode];
  var root = document.documentElement;
  root.classList.add(mode + '-theme', 'theme-' + id.replace(/\\s+/g, '-'));
  root.classList.toggle('dark', mode === 'dark');
  root.dataset.theme = id;
  root.dataset.themeBase = mode;
  root.dataset.themePreference = preference;
  root.style.setProperty('--background', colors.bgLayout);
  root.style.setProperty('--foreground', colors.textPrimary);
  root.style.setProperty('--mos-accent', custom ? custom.colors.primary : colors.primary);
  root.style.backgroundColor = colors.bgLayout;
  var scheme = document.querySelector('meta[name="color-scheme"]');
  if (scheme) scheme.content = preference === 'auto' ? 'light dark' : mode;
  document.querySelectorAll('meta[name="theme-color"]').forEach(function (meta) {
    meta.removeAttribute('media');
    meta.content = colors.bgLayout;
  });
})();`;

import { Suspense } from 'react';
import { ThemeProvider } from '../context/ThemeContext';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { BugReportSurfacePortal } from '../components/bug-reports/BugReportSurfacePortal';
import { MosBibleSurfacePortal } from '../components/mos-bible/MosBibleSurfacePortal';
import { ImpersonationViewportFrame } from '../components/layout/ImpersonationViewportFrame';
import { FrontendTelemetryProvider } from '../components/telemetry/FrontendTelemetryProvider';

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className="h-full" suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light dark" />
        <script dangerouslySetInnerHTML={{ __html: PRE_HYDRATION_THEME_SCRIPT }} />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){var K="mos_chunk_reload_ts";function isChunkError(e){if(!e)return false;var m=typeof e==="string"?e:(e.message||(e.reason&&e.reason.message)||e.reason||"");var n=e.name||(e.reason&&e.reason.name)||"";var s=String(n)+" "+String(m);return/ChunkLoadError/i.test(s)||/Loading chunk [\\w-]+ failed/i.test(s)||/Failed to load chunk/i.test(s)||/CSS_CHUNK_LOAD_FAILED/i.test(s)||/Failed to fetch dynamically imported module/i.test(s)||/Loading CSS chunk/i.test(s)}function tryReload(err){if(window.__mos_chunk_reloading)return;if(!isChunkError(err))return;try{var l=sessionStorage.getItem(K);var now=Date.now();if(l&&(now-parseInt(l,10))<15000)return;sessionStorage.setItem(K,String(now));window.__mos_chunk_reloading=true;console.warn("[ChunkReloader] Stale chunk detected, auto-reloading once...",err);window.location.reload()}catch(x){}}window.addEventListener("error",function(ev){if(ev.target&&(ev.target.tagName==="SCRIPT"||ev.target.tagName==="LINK")){var src=ev.target.src||ev.target.href||"";if(src.indexOf("/_next/static/")!==-1){tryReload("Failed to load chunk asset: "+src);return}}tryReload(ev.error||ev.message)},true);window.addEventListener("unhandledrejection",function(ev){tryReload(ev.reason)})})();`,
          }}
        />
      </head>
      <body className="h-full m-0 p-0 antialiased" suppressHydrationWarning>
        <AntdRegistry>
          <ThemeProvider>
            <Suspense fallback={null}>
              <FrontendTelemetryProvider />
            </Suspense>
            <ErrorBoundary>{children}</ErrorBoundary>
            <BugReportSurfacePortal />
            <MosBibleSurfacePortal />
            <ImpersonationViewportFrame />
          </ThemeProvider>
        </AntdRegistry>
      </body>
    </html>
  );
}
