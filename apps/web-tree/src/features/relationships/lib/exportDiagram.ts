/**
 * Скачивание и печать схемы «Отношения». Работает в браузере (fetch, canvas,
 * iframe), без новых зависимостей.
 *
 * Фото в SVG-картинке из файла или печати нельзя подгрузить по адресу: картинка
 * живёт в изолированном документе. Поэтому миниатюры сначала читаются в
 * data-URI с того же сайта (с cookie входа) и подставляются в разметку.
 */

import { escapeXml, pngScale } from '../model/diagramSvg.ts';

/** Миниатюры одним проходом: адрес → data-URI. Не прочитанные остаются как есть. */
export async function inlineThumbnails(hrefs: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  await Promise.all(
    [...new Set(hrefs)].map(async (href) => {
      try {
        const response = await fetch(href, { credentials: 'same-origin' });
        if (!response.ok) return;
        const blob = await response.blob();
        const uri = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(blob);
        });
        out.set(href, uri);
      } catch {
        /* фото не прочиталось — вызывающий нарисует кружок с человечком вместо него */
      }
    })
  );
  return out;
}

function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** SVG-файл. */
export function downloadSvg(svg: string, fileName: string): void {
  saveBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${fileName}.svg`);
}

/**
 * PNG из SVG. Возвращает false, если картинка не умещается в пределы браузера
 * (масштаб ниже 0,5) или браузер не отдал файл — тогда вызывающий предлагает SVG.
 */
export async function downloadPng(svg: string, width: number, height: number, fileName: string): Promise<boolean> {
  const scale = pngScale(width, height);
  if (scale === null) return false;
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('svg-load'));
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const context = canvas.getContext('2d');
    if (!context) return false;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return false;
    saveBlob(blob, `${fileName}.png`);
    return true;
  } catch {
    return false;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Печать только схемы: она выводится в невидимый iframe с одной страницей,
 * поэтому шапка, панель инструментов и подвал сайта в печать не попадают.
 */
export function printSvg(svg: string, title: string): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.setAttribute('tabindex', '-1');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) {
    frame.remove();
    return;
  }
  doc.open();
  doc.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>${escapeXml(title)}</title>` +
      '<style>@page{margin:10mm}html,body{margin:0;background:#10202e;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
      'svg{display:block;width:100%;height:auto;max-height:277mm}</style></head><body>' +
      svg +
      '</body></html>'
  );
  doc.close();
  const cleanup = () => frame.remove();
  win.addEventListener('afterprint', cleanup, { once: true });
  window.setTimeout(cleanup, 120_000);
  window.setTimeout(() => {
    win.focus();
    win.print();
  }, 250);
}
