import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const outDir = path.resolve('public/icons');
fs.mkdirSync(outDir, { recursive: true });

// SVG Content based on Header.tsx brand logo
function getSvgHtml({ size, isMaskable = false, isApple = false }) {
  // Brand colors:
  // Background: #3b0764 (acai-900) or #24043f (acai-950) with inner amber card #fde047 / #fcd34d
  const bg = '#24043f';
  const cardBg = '#fde047';
  
  // Safe zone for maskable icon is center 80% (size * 0.8)
  const cardScale = isMaskable ? 0.65 : (isApple ? 0.8 : 0.82);
  const cardSize = size * cardScale;
  const cardRadius = cardSize * 0.28;
  const cardOffset = (size - cardSize) / 2;

  // Inner icon size
  const iconScale = 0.68;
  const iconSize = cardSize * iconScale;
  const iconOffset = (size - iconSize) / 2;

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      width: ${size}px;
      height: ${size}px;
      background: ${isMaskable ? bg : 'transparent'};
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .container {
      width: ${size}px;
      height: ${size}px;
      position: relative;
    }
    .badge {
      position: absolute;
      left: ${cardOffset}px;
      top: ${cardOffset}px;
      width: ${cardSize}px;
      height: ${cardSize}px;
      background: linear-gradient(145deg, #fef08a, #fcd34d 40%, #f59e0b 100%);
      border-radius: ${cardRadius}px;
      box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.4), inset 0 2px 4px rgba(255, 255, 255, 0.6);
    }
    .svg-icon {
      position: absolute;
      left: ${iconOffset}px;
      top: ${iconOffset}px;
      width: ${iconSize}px;
      height: ${iconSize}px;
      filter: drop-shadow(0 4px 6px rgba(59, 7, 100, 0.35));
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="badge"></div>
    <svg class="svg-icon" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="24" cy="24" r="10" fill="#581C87" />
      <circle cx="38" cy="22" r="11" fill="#6B21A8" />
      <circle cx="31" cy="16" r="9" fill="#7E22CE" />
      <path d="M46 10L53 5" stroke="#9333EA" stroke-width="4" stroke-linecap="round" />
      <circle cx="23" cy="21" r="2" fill="#FEF08A" />
      <circle cx="35" cy="18" r="2" fill="#FEF08A" />
      <circle cx="41" cy="24" r="2" fill="#FEF08A" />
      <path d="M10 28H54C54 42.3594 44.1503 54 32 54C19.8497 54 10 42.3594 10 28Z" fill="#3B0764" />
      <path d="M14 33H50" stroke="#FDE047" stroke-width="3" stroke-linecap="round" />
      <rect x="22" y="54" width="20" height="4" rx="2" fill="#3B0764" />
    </svg>
  </div>
</body>
</html>`;
}

// Generate favicon SVG directly
const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="18" fill="#FCD34D" />
  <circle cx="24" cy="24" r="10" fill="#581C87" />
  <circle cx="38" cy="22" r="11" fill="#6B21A8" />
  <circle cx="31" cy="16" r="9" fill="#7E22CE" />
  <path d="M46 10L53 5" stroke="#9333EA" stroke-width="4" stroke-linecap="round" />
  <circle cx="23" cy="21" r="2" fill="#FEF08A" />
  <circle cx="35" cy="18" r="2" fill="#FEF08A" />
  <circle cx="41" cy="24" r="2" fill="#FEF08A" />
  <path d="M10 28H54C54 42.3594 44.1503 54 32 54C19.8497 54 10 42.3594 10 28Z" fill="#3B0764" />
  <path d="M14 33H50" stroke="#FDE047" stroke-width="3" stroke-linecap="round" />
  <rect x="22" y="54" width="20" height="4" rx="2" fill="#3B0764" />
</svg>`;

fs.writeFileSync(path.join(outDir, 'favicon.svg'), faviconSvg, 'utf8');
fs.writeFileSync(path.resolve('public/favicon.svg'), faviconSvg, 'utf8');

async function main() {
  const browser = await chromium.launch({
    executablePath: '/home/eduardosevero/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome',
    headless: true
  });

  const targets = [
    { name: 'icon-192.png', size: 192, isMaskable: false },
    { name: 'icon-512.png', size: 512, isMaskable: false },
    { name: 'icon-512-maskable.png', size: 512, isMaskable: true },
    { name: 'apple-touch-icon.png', size: 180, isApple: true },
    { name: 'favicon-32.png', size: 32, isMaskable: false }
  ];

  for (const target of targets) {
    const page = await browser.newPage({
      viewport: { width: target.size, height: target.size },
      deviceScaleFactor: 1
    });

    const html = getSvgHtml(target);
    await page.setContent(html);
    const dest = path.join(outDir, target.name);
    await page.screenshot({ path: dest, omitBackground: !target.isMaskable });
    console.log(`Generated: ${target.name} (${target.size}x${target.size})`);
    await page.close();
  }

  await browser.close();
  console.log('All icons generated successfully!');
}

main().catch(err => {
  console.error('Error generating icons:', err);
  process.exit(1);
});
