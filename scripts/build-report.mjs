#!/usr/bin/env node
/**
 * Builds docs/PROJECT_REPORT.pdf from docs/PROJECT_REPORT.md.
 *
 *   npm run report:pdf
 *
 * 1. Renders every docs/report-assets/*.mmd (Mermaid) to .svg and .png with
 *    the local mermaid package in headless Chrome (Playwright). The report
 *    Markdown links the PNGs, so it reads the same on GitHub and in the PDF.
 * 2. Converts the Markdown to HTML (marked) with a print stylesheet.
 * 3. Prints it to A4 PDF with Chrome (page numbers in the footer).
 * Nothing is fetched from the network.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { marked } from 'marked';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const docs = join(root, 'docs');
const assets = join(docs, 'report-assets');
const mermaidJs = join(root, 'node_modules', 'mermaid', 'dist', 'mermaid.min.js');

const browser = await chromium.launch({ channel: 'chrome' });
try {
  // ── 1. Diagrams ─────────────────────────────────────────────────────────
  const page = await browser.newPage({ deviceScaleFactor: 2 });
  await page.setContent('<!doctype html><html><body style="margin:0;background:#fff"><div id="out"></div></body></html>');
  await page.addScriptTag({ path: mermaidJs });
  await page.evaluate(() =>
    window.mermaid.initialize({
      startOnLoad: false,
      theme: 'base',
      securityLevel: 'strict',
      fontFamily: 'Inter, Segoe UI, Arial, sans-serif',
      themeVariables: { primaryColor: '#e7f1ec', primaryBorderColor: '#175643', primaryTextColor: '#1f2a24', lineColor: '#4b5a52', fontSize: '15px' },
    }),
  );
  for (const file of readdirSync(assets).filter((f) => f.endsWith('.mmd')).sort()) {
    const name = file.replace(/\.mmd$/, '');
    const source = readFileSync(join(assets, file), 'utf8');
    const svg = await page.evaluate(async ([id, src]) => (await window.mermaid.render(id, src)).svg, [`d-${name}`, source]);
    writeFileSync(join(assets, `${name}.svg`), svg);
    await page.evaluate((s) => {
      document.getElementById('out').innerHTML = s;
    }, svg);
    await page.locator('#out svg').screenshot({ path: join(assets, `${name}.png`), omitBackground: false });
    console.log(`diagram ${name}`);
  }
  await page.close();

  // ── 2. HTML ────────────────────────────────────────────────────────────
  const md = readFileSync(join(docs, 'PROJECT_REPORT.md'), 'utf8')
    // Page breaks marked in the Markdown as <!-- pagebreak -->
    .replace(/<!--\s*pagebreak\s*-->/g, '<div class="pagebreak"></div>');
  const body = await marked.parse(md, { gfm: true });
  const css = `
    @page { size: A4; margin: 22mm 20mm 22mm 22mm; }
    body { font-family: "Inter Variable", Inter, "Segoe UI", Arial, sans-serif; font-size: 10.5pt; line-height: 1.5; color: #1f2a24; }
    h1, h2, h3 { font-family: "Fraunces Variable", Georgia, serif; color: #123f31; line-height: 1.2; break-after: avoid; }
    h1 { font-size: 22pt; margin: 0 0 8pt; }
    h2 { font-size: 15pt; margin: 18pt 0 6pt; border-bottom: 1px solid #d8e6de; padding-bottom: 3pt; }
    h3 { font-size: 12pt; margin: 12pt 0 4pt; }
    p, li { orphans: 3; widows: 3; }
    table { border-collapse: collapse; width: 100%; margin: 6pt 0 10pt; font-size: 9pt; break-inside: auto; }
    th, td { border: 1px solid #cfdcd4; padding: 3pt 5pt; vertical-align: top; text-align: left; }
    th { background: #eef5f1; }
    tr { break-inside: avoid; }
    code { font-family: Consolas, "Cascadia Mono", monospace; font-size: 8.8pt; background: #f3f5f4; padding: 0 2pt; border-radius: 2pt; }
    pre { background: #f3f5f4; padding: 6pt; font-size: 8.5pt; white-space: pre-wrap; break-inside: avoid; }
    img { max-width: 100%; max-height: 190mm; display: block; margin: 6pt auto; break-inside: avoid; }
    img[alt^="Screenshot"] { max-height: 110mm; border: 1px solid #d8e6de; }
    blockquote { margin: 6pt 0; padding: 4pt 10pt; border-left: 3pt solid #175643; background: #f4f8f6; }
    .pagebreak { break-after: page; }
    .title { text-align: center; padding-top: 40mm; }
    a { color: #175643; text-decoration: none; }
  `;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><base href="${pathToFileURL(docs).href}/"><title>Project report — Donate &amp; Reuse</title><style>${css}</style></head><body>${body}</body></html>`;
  // Intermediate HTML lives in the temp folder; <base> keeps image paths relative to docs/.
  const htmlPath = join(tmpdir(), 'donate-reuse-report.html');
  writeFileSync(htmlPath, html);

  // ── 3. PDF ─────────────────────────────────────────────────────────────
  const doc = await browser.newPage();
  await doc.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });
  await doc.pdf({
    path: join(docs, 'PROJECT_REPORT.pdf'),
    format: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    footerTemplate: '<div style="width:100%;font-size:8pt;color:#6b7a72;text-align:center;font-family:Arial">Donate &amp; Reuse — Project report · page <span class="pageNumber"></span> of <span class="totalPages"></span></div>',
    margin: { top: '20mm', bottom: '20mm', left: '20mm', right: '18mm' },
  });
  console.log('Wrote docs/PROJECT_REPORT.pdf');
} finally {
  await browser.close();
}
