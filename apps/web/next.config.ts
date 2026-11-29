import type { NextConfig } from 'next';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// Touch next.config.ts to trigger dev server reload
import withBundleAnalyzer from '@next/bundle-analyzer';

const __configDir = path.dirname(fileURLToPath(import.meta.url));

if (process.env.NODE_ENV !== 'production' && process.platform !== 'darwin' && !process.env.WATCHPACK_POLLING) {
  process.env.WATCHPACK_POLLING = 'true';
}

function localIpv4Hosts(): string[] {
  return Array.from(
    new Set(
      Object.values(networkInterfaces())
        .flatMap((entries) => entries || [])
        .filter((entry) => entry.family === 'IPv4' && !entry.internal)
        .map((entry) => entry.address)
    )
  );
}

const nextConfig: NextConfig = {
  compress: true,
  env: {
    NEXT_PUBLIC_APP_COMMIT_SHA:
      process.env.NEXT_PUBLIC_APP_COMMIT_SHA || process.env.VERCEL_GIT_COMMIT_SHA || process.env.DEPLOY_COMMIT || '',
    NEXT_PUBLIC_LOCAL_DEV_MOCK_LOGIN: process.env.PERFORMANCE_QA_PROXY === '1' ? '1' : '',
  },
  // Staff opens the dev app from localhost, while workshop participants scan
  // a LAN QR. Next 16 blocks its dev runtime/WebSocket when that LAN host is
  // not explicitly trusted, which leaves Safari on the server-rendered
  // "Đang vào workshop…" shell forever.
  // Resolve the current interfaces at server start so DHCP changes do not
  // silently break newly generated workshop QR links.
  allowedDevOrigins: [...localIpv4Hosts(), '*.trycloudflare.com'],
  // Keeps an explicit production build isolated from the live dev server when
  // responsive performance QA runs locally. Defaults to Next's `.next`.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  reactStrictMode: true,
  transpilePackages: [
    '@mos-lab/shared',
    'antd',
    '@ant-design/icons',
    '@ant-design/cssinjs',
    'rc-util',
    'rc-pagination',
    'rc-picker',
    'rc-table',
    'rc-tree',
    'rc-select',
    'dayjs',
    'lucide-react',
  ],
  turbopack: {
    root: process.cwd().endsWith('apps/web') ? path.resolve(process.cwd(), '../..') : process.cwd(),
    resolveAlias: {
      '@mos-lab/shared': '../../packages/shared/dist/index.js',
    },
  },
  typescript: {
    ignoreBuildErrors: process.env.MOS_WEB_SKIP_NEXT_TYPECHECK === '1',
  },
  experimental: {
    optimizePackageImports: ['lucide-react', 'antd', '@ant-design/icons', 'dayjs'],
    webpackMemoryOptimizations: true,
  },
  webpack: (config, { dev }) => {
    config.resolve = config.resolve || {};
    config.resolve.alias = {
      ...(config.resolve.alias || {}),
      '@mos-lab/shared$': path.resolve(__configDir, '../../packages/shared/dist/index.js'),
    };
    if (dev) {
      config.watchOptions = {
        ignored: ['**/node_modules/**', '**/.git/**', '**/.next/**'],
      };
    }
    return config;
  },
  async rewrites() {
    // LAN devices must use the web origin so iOS does not need a second local
    // network connection/CORS grant for Fastify on :4001. Production keeps its
    // configured API origin unless the dedicated performance proxy is enabled.
    const shouldProxyApi = process.env.NODE_ENV === 'development' || process.env.PERFORMANCE_QA_PROXY === '1';
    if (shouldProxyApi) {
      const apiOrigin = process.env.PERFORMANCE_QA_API_ORIGIN || 'http://localhost:4001';
      return [{ source: '/api/:path*', destination: `${apiOrigin}/api/:path*` }];
    }
    const productionApiOrigin =
      process.env.NEXT_PUBLIC_API_URL?.replace(/\/api\/?$/, '') || 'https://api.lab.masteros.app';
    return [
      {
        source: '/api/kpi/telesale-target/live-celebration-audio',
        destination: `${productionApiOrigin}/api/kpi/telesale-target/live-celebration-audio`,
      },
      { source: '/api/pilot/media/:filename', destination: `${productionApiOrigin}/api/pilot/media/:filename` },
      { source: '/api/staff/media/:path*', destination: `${productionApiOrigin}/api/staff/media/:path*` },
      { source: '/api/chat/media/:path*', destination: `${productionApiOrigin}/api/chat/media/:path*` },
      { source: '/api/ios/:path*', destination: `${productionApiOrigin}/api/ios/:path*` },
    ];
  },
  async headers() {
    if (process.env.NODE_ENV !== 'production') {
      return [
        {
          source: '/:path*',
          headers: [
            {
              key: 'Cache-Control',
              value: 'no-cache, no-store, must-revalidate',
            },
          ],
        },
      ];
    }
    return [
      {
        // Static assets have content hashes in their filename and are safe to cache immutably
        source: '/_next/static/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        // Ensure HTML pages revalidate so users fetch the latest chunk hashes after deployment
        source: '/((?!_next/static|_next/image|favicon.ico).*)',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate',
          },
        ],
      },
    ];
  },
};

export default withBundleAnalyzer({
  enabled: process.env.ANALYZE === 'true',
})(nextConfig);
