import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

// 紀錄存成專案裡的 data/momentum.json，設定（每週範本等）存成 data/settings.json（dev 與 preview 都可用）
const FILES: Record<string, string> = {
  '/api/data': path.resolve(import.meta.dirname, 'data', 'momentum.json'),
  '/api/settings': path.resolve(import.meta.dirname, 'data', 'settings.json'),
};

type Next = () => void;

async function handler(req: IncomingMessage, res: ServerResponse, next: Next) {
  const url = req.url?.split('?')[0] ?? '';
  const file = Object.hasOwn(FILES, url) ? FILES[url] : undefined;
  if (!file) return next();
  try {
    if (req.method === 'GET') {
      const text = await fs.readFile(file, 'utf8').catch(() => '{}');
      res.setHeader('Content-Type', 'application/json');
      res.end(text);
    } else if (req.method === 'PUT') {
      let body = '';
      for await (const chunk of req) body += chunk;
      JSON.parse(body); // 驗證是合法 JSON
      await fs.mkdir(path.dirname(file), { recursive: true });
      const tmp = file + '.tmp';
      await fs.writeFile(tmp, body, 'utf8');
      await fs.rename(tmp, file); // 先寫暫存再改名，避免寫到一半損毀
      res.statusCode = 204;
      res.end();
    } else {
      res.statusCode = 405;
      res.end();
    }
  } catch (e) {
    res.statusCode = 500;
    res.end(String(e));
  }
}

function dataApi(): Plugin {
  return {
    name: 'momentum-data-api',
    configureServer(server) { server.middlewares.use(handler); },
    configurePreviewServer(server) { server.middlewares.use(handler); },
  };
}

// 可安裝的網頁（PWA）：建置時產生 manifest 與 service worker，把頁面快取起來，離線也能打開。
// 新版本等所有分頁都關掉、下次打開才換上，不會在調整時間表到一半時重新整理。npm run dev 不啟用
const pwa = VitePWA({
  registerType: 'prompt',
  includeAssets: ['icons/apple-touch-icon.png', 'icons/icon.svg'],
  manifest: {
    name: 'Momentum 律動計畫',
    short_name: 'Momentum',
    description: '每天打開就知道現在該做什麼的個人時間表',
    lang: 'zh-Hant',
    start_url: '/#/today',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#00778a',
    icons: [
      { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  },
  workbox: {
    // 資料 API 與 Firebase 登入用的網址不能回傳快取的頁面
    navigateFallbackDenylist: [/^\/api\//, /^\/__\//],
  },
});

export default defineConfig({
  plugins: [dataApi(), pwa],
  // 版本號（package.json 的 version）寫進程式，顯示在頁尾，打開網站就知道是哪一版
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // 雲端帳號的程式（Firebase 登入與資料庫）約 650 KB，只有雲端版登入時才載入
  build: { chunkSizeWarningLimit: 700 },
});
