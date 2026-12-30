import './suppress-warnings';
import '@ant-design/v5-patch-for-react-19';
import type { Metadata } from 'next';
import { AntdRegistry } from '@ant-design/nextjs-registry';
import { ThemeProvider } from '../context/ThemeContext';
import { getCoreThemeDefinition } from '@mos-lab/shared';
import './globals.css';

const { light, dark } = getCoreThemeDefinition().modes;
const initialColors = JSON.stringify({ light: light.colors.bgLayout, dark: dark.colors.bgLayout });
const initialTheme = `(function () {
  var mode = 'light';
  try { if (localStorage.getItem('wings_ads_theme') === 'dark') mode = 'dark'; } catch (_) {}
  var root = document.documentElement;
  root.classList.add(mode, mode + '-theme');
  root.style.setProperty('--background', ${initialColors}[mode]);
})();`;

export const metadata: Metadata = {
  title: 'Wings Ads & Lead Portal',
  description: 'Wings Lashes & Academy Marketing and Lead Pipeline Management Portal',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className="h-full" suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light dark" />
        <script dangerouslySetInnerHTML={{ __html: initialTheme }} />
      </head>
      <body className="h-full m-0 p-0 antialiased font-sans">
        <a href="#main-content" className="visually-hidden">
          Chuyển sang nội dung chính
        </a>
        <AntdRegistry>
          <ThemeProvider>{children}</ThemeProvider>
        </AntdRegistry>
      </body>
    </html>
  );
}
