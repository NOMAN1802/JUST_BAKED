/// <reference lib="dom" />
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Browser, BrowserContext, CDPSession, Locator, Page } from '@playwright/test';

/**
 * Recording helpers for the illustrated manual and the workflow video (not a test).
 * A caption bar and a visible mouse pointer are drawn inside the page, so they appear in the
 * video frames; screenshots for the manual are taken without them.
 */

export const OUT_DIR = path.resolve(import.meta.dirname, '../../../Doc/manual');
export const IMG_DIR = path.join(OUT_DIR, 'img');

/** Injected on every page load: the caption bar, the chapter card and the pointer. */
const OVERLAY_SCRIPT = `(() => {
  const css = \`
    #jb-cur{position:fixed;left:0;top:0;width:22px;height:22px;z-index:2147483647;pointer-events:none;
      transform:translate(-3px,-2px);filter:drop-shadow(0 1px 2px rgba(0,0,0,.45))}
    #jb-cur.down::after{content:'';position:absolute;left:-9px;top:-9px;width:22px;height:22px;border-radius:50%;
      background:rgba(165,14,38,.35)}
    #jb-cap{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);max-width:78%;z-index:2147483646;
      pointer-events:none;background:rgba(32,24,26,.92);color:#fff;border-radius:6px;padding:12px 20px;
      font:500 17px/1.4 system-ui,'Segoe UI',sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.25);display:none}
    #jb-cap em{font-style:normal;font-weight:700;color:#fff}
    #jb-cap b{display:block;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#f28b9a;margin-bottom:2px}
    #jb-card{position:fixed;inset:0;z-index:2147483645;display:none;align-items:center;justify-content:center;
      flex-direction:column;background:linear-gradient(135deg,#820b1e,#a50e26 55%,#c2431a);color:#fff;
      font-family:system-ui,'Segoe UI',sans-serif;text-align:center}
    #jb-card small{font-size:18px;letter-spacing:.2em;text-transform:uppercase;opacity:.8}
    #jb-card h1{font-size:52px;margin:14px 0 10px;font-weight:700}
    #jb-card p{font-size:22px;opacity:.9;max-width:900px;margin:0}
    html[data-shot] #jb-cur, html[data-shot] #jb-cap, html[data-shot] [data-sonner-toaster]{display:none!important}\`;
  const mount = () => {
    if (document.getElementById('jb-cur')) return;
    const style = document.createElement('style'); style.textContent = css; document.head.appendChild(style);
    const cur = document.createElement('div'); cur.id = 'jb-cur';
    cur.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24"><path d="M3 2l7 19 2.6-7.4L20 11z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    const cap = document.createElement('div'); cap.id = 'jb-cap';
    const card = document.createElement('div'); card.id = 'jb-card';
    document.body.append(card, cap, cur);
    const pos = JSON.parse(sessionStorage.getItem('jb-cur') || '[683,400]');
    cur.style.transform = 'translate(' + (pos[0] - 3) + 'px,' + (pos[1] - 2) + 'px)';
    addEventListener('mousemove', (e) => {
      cur.style.transform = 'translate(' + (e.clientX - 3) + 'px,' + (e.clientY - 2) + 'px)';
      sessionStorage.setItem('jb-cur', JSON.stringify([e.clientX, e.clientY]));
    }, true);
    addEventListener('mousedown', () => cur.classList.add('down'), true);
    addEventListener('mouseup', () => setTimeout(() => cur.classList.remove('down'), 120), true);
    window.__jbCaption = (step, text) => {
      if (!text) { cap.style.display = 'none'; sessionStorage.removeItem('jb-cap'); return; }
      cap.innerHTML = (step ? '<b>' + step + '</b>' : '') + text;
      cap.style.display = 'block';
      sessionStorage.setItem('jb-cap', JSON.stringify([step, text]));
    };
    window.__jbCard = (kicker, title, sub) => {
      if (!title) { card.style.display = 'none'; return; }
      card.innerHTML = '<small>' + kicker + '</small><h1>' + title + '</h1><p>' + (sub || '') + '</p>';
      card.style.display = 'flex';
    };
    const saved = sessionStorage.getItem('jb-cap');
    if (saved) { const [s, t] = JSON.parse(saved); window.__jbCaption(s, t); }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();`;

interface Frame {
  t: number;
  jpeg: Buffer;
}

type OverlayWindow = {
  __jbCaption: (step: string, text?: string) => void;
  __jbCard: (kicker: string, title: string, sub: string) => void;
};

export class Studio {
  readonly frames: Frame[] = [];
  private cdp?: CDPSession;
  private paused = false;

  constructor(
    readonly context: BrowserContext,
    readonly page: Page,
  ) {}

  static async open(context: BrowserContext) {
    await context.addInitScript(OVERLAY_SCRIPT);
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    mkdirSync(IMG_DIR, { recursive: true });
    return new Studio(context, page);
  }

  /** Starts collecting screencast frames (with their timestamps) for the video. */
  async startRecording() {
    const cdp = await this.context.newCDPSession(this.page);
    this.cdp = cdp;
    cdp.on('Page.screencastFrame', (f) => {
      if (!this.paused)
        this.frames.push({
          t: f.metadata.timestamp ?? Date.now() / 1000,
          jpeg: Buffer.from(f.data, 'base64'),
        });
      cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => undefined);
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, everyNthFrame: 1 });
  }

  async stopRecording() {
    await this.cdp?.send('Page.stopScreencast');
  }

  wait = (ms: number) => this.page.waitForTimeout(ms);

  /** The caption bar at the bottom of the video. */
  async caption(step: string, text?: string) {
    await this.page.evaluate(([s, t]) => (window as unknown as OverlayWindow).__jbCaption(s, t), [
      step,
      text,
    ] as const);
  }

  /** A full-screen chapter card, shown for `ms`. */
  async card(kicker: string, title: string, sub = '', ms = 3200) {
    const show = (k: string, t: string, s: string) =>
      this.page.evaluate(([a, b, c]) => (window as unknown as OverlayWindow).__jbCard(a, b, c), [
        k,
        t,
        s,
      ] as const);
    // Park the pointer in a corner so it doesn't sit on the title.
    const vp = this.page.viewportSize();
    if (vp) await this.page.mouse.move(vp.width - 60, vp.height - 60, { steps: 10 });
    await show(kicker, title, sub);
    await this.wait(ms);
    await show('', '', '');
  }

  /** Moves the visible pointer smoothly onto an element. */
  async point(target: Locator) {
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    if (!box) return;
    await this.page.mouse.move(box.x + box.width / 2, box.y + Math.min(box.height / 2, 18), {
      steps: 18,
    });
    await this.wait(250);
  }

  async click(target: Locator, after = 700) {
    await this.point(target);
    await target.click();
    await this.wait(after);
  }

  async type(target: Locator, text: string) {
    await this.point(target);
    await target.click();
    await target.fill('');
    await target.pressSequentially(text, { delay: 70 });
    await this.wait(300);
  }

  async select(target: Locator, label: string) {
    await this.point(target);
    await target.selectOption({ label });
    await this.wait(500);
  }

  /** Smoothly scrolls under the pointer so the viewer can read the page. */
  async scroll(dy: number) {
    const steps = 12;
    for (let i = 0; i < steps; i++) {
      await this.page.mouse.wheel(0, dy / steps);
      await this.wait(40);
    }
    await this.wait(500);
  }

  /** A screenshot for the manual, without the caption or pointer. Returns the file name. */
  async shot(name: string, opts: { fullPage?: boolean; clip?: Locator } = {}) {
    this.paused = true;
    await this.page.evaluate(() => document.documentElement.setAttribute('data-shot', ''));
    const file = `${name}.png`;
    const target = path.join(IMG_DIR, file);
    if (opts.clip) await opts.clip.screenshot({ path: target });
    else await this.page.screenshot({ path: target, fullPage: opts.fullPage ?? false });
    await this.page.evaluate(() => document.documentElement.removeAttribute('data-shot'));
    await this.wait(150);
    this.paused = false;
    return file;
  }

  /**
   * Turns the recorded frames into a video file, in real time, inside the browser: each frame is
   * drawn on a canvas at its own moment and MediaRecorder encodes the canvas (H.264 MP4 where the
   * browser offers it, else WebM). No ffmpeg needed. Returns the file written.
   */
  async encode(browser: Browser, outBase: string) {
    const t0 = this.frames[0]?.t ?? 0;
    const times = this.frames.map((f) => Math.round((f.t - t0) * 1000));
    const vp = this.page.viewportSize() ?? { width: 1366, height: 768 };
    const ctx = await browser.newContext({ viewport: vp, acceptDownloads: true });
    const page = await ctx.newPage();
    const origin = 'http://frames.local';
    await page.route(`${origin}/**`, (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/')
        return route.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><body style="margin:0;background:#000"></body>',
        });
      const frame = this.frames[Number(url.pathname.slice(3))];
      return frame
        ? route.fulfill({ contentType: 'image/jpeg', body: frame.jpeg })
        : route.fulfill({ status: 404 });
    });
    await page.goto(`${origin}/`);
    const download = page.waitForEvent('download', { timeout: 0 });
    const mime = await page.evaluate(
      async ({ times, w, h }) => {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        document.body.appendChild(canvas);
        const g = canvas.getContext('2d')!;
        const types = [
          'video/mp4;codecs=avc1.640028',
          'video/mp4;codecs=avc1.4D401F',
          'video/mp4;codecs=avc1.42E01F',
          'video/mp4',
          'video/webm;codecs=vp9',
          'video/webm',
        ];
        const mimeType = types.find((t) => MediaRecorder.isTypeSupported(t)) ?? 'video/webm';
        const rec = new MediaRecorder(canvas.captureStream(30), {
          mimeType,
          videoBitsPerSecond: 6_000_000,
        });
        const chunks: Blob[] = [];
        rec.ondataavailable = (e) => chunks.push(e.data);
        const load = async (i: number) => createImageBitmap(await (await fetch(`/f/${i}`)).blob());
        const sleep = (ms: number) => new Promise((r) => setTimeout(r, Math.max(0, ms)));
        // Keep the canvas repainting so long still scenes keep producing video frames.
        let last: ImageBitmap | undefined;
        const tick = setInterval(() => last && g.drawImage(last, 0, 0, w, h), 100);
        rec.start(1000);
        const start = performance.now();
        let next = load(0);
        for (let i = 0; i < times.length; i++) {
          const img = await next;
          if (i + 1 < times.length) next = load(i + 1);
          await sleep(start + times[i]! - performance.now());
          g.drawImage(img, 0, 0, w, h);
          last?.close();
          last = img;
        }
        await sleep(1200);
        clearInterval(tick);
        const stopped = new Promise((r) => (rec.onstop = r));
        rec.stop();
        await stopped;
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob(chunks, { type: mimeType }));
        a.download = 'video';
        a.click();
        return mimeType;
      },
      { times, w: vp.width, h: vp.height },
    );
    const file = `${outBase}.${mime.startsWith('video/mp4') ? 'mp4' : 'webm'}`;
    await (await download).saveAs(file);
    await ctx.close();
    return file;
  }
}
