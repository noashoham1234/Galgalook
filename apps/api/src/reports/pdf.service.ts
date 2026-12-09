import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { chromium, type Browser } from 'playwright-core';
import { PDF_FOOTER } from './report-html.ts';

export class PdfUnavailableError extends Error {}

/**
 * "שמירה כ-PDF" (user 2026-12-09): the report's HTML page is printed to a PDF by a headless Chromium
 * – the same engine as the browser's print window, so Hebrew right to left, A4 and page numbers come
 * out like the printed report. One browser for the whole server (started on the first PDF, closed on
 * shutdown), one PDF at a time. The page runs without JavaScript and every network request is
 * refused: it can only show what is in the HTML.
 *
 * The browser: Playwright's own Chromium (`npx playwright install chromium` – already there wherever
 * the browser tests run; the production image installs it, see the deployment document). Without it
 * → `PdfUnavailableError` (503, "use הדפסה").
 */
@Injectable()
export class PdfService implements OnApplicationShutdown {
  private readonly logger = new Logger(PdfService.name);
  private browser: Promise<Browser> | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  private launch(): Promise<Browser> {
    if (!this.browser) {
      this.browser = chromium.launch({ headless: true }).catch((error: unknown) => {
        this.browser = null;
        this.logger.warn(`PDF: the browser did not start (${error instanceof Error ? error.message.split('\n')[0] : 'unknown'})`);
        throw new PdfUnavailableError();
      });
    }
    return this.browser;
  }

  /** The PDF bytes of an HTML page (A4, margins from its @page rule, "עמוד N מתוך M" at the bottom). */
  render(html: string): Promise<Buffer> {
    const run = this.queue.then(async () => {
      const browser = await this.launch();
      const context = await browser.newContext({ javaScriptEnabled: false });
      try {
        await context.route('**/*', (route) => route.abort());
        const page = await context.newPage();
        await page.setContent(html, { waitUntil: 'load' });
        await page.evaluate('document.fonts.ready.then(() => true)').catch(() => undefined);
        return await page.pdf({
          format: 'A4',
          preferCSSPageSize: true,
          printBackground: true,
          // 6c: a tagged PDF (headings, tables, reading order) that screen readers can read, with an outline.
          tagged: true,
          outline: true,
          displayHeaderFooter: true,
          headerTemplate: '<span></span>',
          footerTemplate: PDF_FOOTER,
          margin: { top: '14mm', bottom: '16mm', left: '12mm', right: '12mm' },
        });
      } finally {
        await context.close().catch(() => undefined);
      }
    });
    // The next PDF waits for this one, whatever its result.
    this.queue = run.catch(() => undefined);
    return run;
  }

  async onApplicationShutdown(): Promise<void> {
    const browser = await this.browser?.catch(() => null);
    await browser?.close().catch(() => undefined);
  }
}
