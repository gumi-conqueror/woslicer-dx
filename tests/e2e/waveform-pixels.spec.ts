import { expect, test } from '@playwright/test';
import { wavFile } from '../support/audio';
import { atEachScale, wheelZoom } from './pages';

test('keeps a constant waveform one device pixel thick across zoom and fractional DPR', async ({
  browser,
}, info) => {
  const pcm = new Int16Array(48000).fill(8192);
  await atEachScale(browser, info, 'constant', wavFile([pcm], 48000), async (page, dpr) => {
    await page
      .getByRole('checkbox', { name: 'RMS band (mean level inside the peaks)', exact: true })
      .uncheck();
    for (const zoomSteps of [0, 11, 12, 8]) {
      await wheelZoom(page, -1, zoomSteps);
      const columns = await page
        .locator('canvas.timeline-canvas')
        .first()
        .evaluate((canvas) => {
          if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Missing waveform canvas');
          const drawing = canvas.getContext('2d');
          if (!drawing) throw new Error('Missing waveform context');
          return [50, 75, 100].map((x) => {
            const data = drawing.getImageData(x, 0, 1, canvas.height).data;
            let exact = 0,
              tinted = 0;
            const pixels: number[][] = [];
            for (let i = 0; i < data.length; i += 4) {
              // The dark theme's wave color, #227a7e in src/ui/palette.ts.
              // GPU rasterizers can round an RGB component by one unit.
              if (
                Math.abs(data[i] - 34) <= 1 &&
                Math.abs(data[i + 1] - 122) <= 1 &&
                Math.abs(data[i + 2] - 126) <= 1
              )
                exact++;
              if (data[i + 1] - data[i] > 15 && data[i + 2] - data[i] > 15) {
                tinted++;
                pixels.push(Array.from(data.slice(i, i + 4)));
              }
            }
            return { exact, tinted, pixels };
          });
        });
      expect(
        columns.map(({ exact, tinted }) => ({ exact, tinted })),
        `DPR ${dpr}, zoom steps ${zoomSteps}: ${JSON.stringify(columns)}`,
      ).toEqual(Array.from({ length: 3 }, () => ({ exact: 1, tinted: 1 })));
    }
    await page.screenshot({ path: info.outputPath(`waveform-dpr-${dpr}.png`) });
  });
});
