import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  captureVideoFrameJpeg, clampFrameTime, getFrameSliderRange, getInitialFrameTime, MAX_FRAME_BYTES,
} from '../src/utils/videoFrame.js';

// Canvas mock: the JPEG size depends on canvas area and quality, so the helper's
// quality and downscale loop can be exercised without a browser.
const mockCanvasFactory = (bytesFor) => {
  const canvases = [];
  const createCanvas = () => {
    const canvas = {
      width: 0,
      height: 0,
      draws: [],
      qualities: [],
      getContext: (type) => (type === '2d' ? { drawImage: (...args) => canvas.draws.push(args) } : null),
      toBlob: (callback, type, quality) => {
        canvas.qualities.push(quality);
        callback(new Blob([new Uint8Array(bytesFor(canvas, quality))], { type }));
      },
    };
    canvases.push(canvas);
    return canvas;
  };
  return { canvases, createCanvas };
};
const video = { videoWidth: 1920, videoHeight: 1080 };

test('slider range runs from 0 to the video duration', () => {
  assert.deepEqual(getFrameSliderRange(125.4), { min: 0, max: 125.4, step: 0.1, disabled: false });
  for (const duration of [0, -3, Number.NaN, Number.POSITIVE_INFINITY, undefined]) {
    assert.deepEqual(getFrameSliderRange(duration), { min: 0, max: 0, step: 0.1, disabled: true }, String(duration));
  }
});

test('frame times are clamped into the slider range', () => {
  assert.equal(clampFrameTime(-1, 60), 0);
  assert.equal(clampFrameTime('12.5', 60), 12.5);
  assert.equal(clampFrameTime(90, 60), 60);
  assert.equal(clampFrameTime('x', 60), 0);
  assert.equal(clampFrameTime(5, Number.NaN), 0);
  assert.equal(getInitialFrameTime(20), 2);
  assert.equal(getInitialFrameTime(600), 5);
  assert.equal(getInitialFrameTime(Number.NaN), 0);
});

test('captureVideoFrameJpeg returns a JPEG file scaled to the max dimension', async () => {
  const { canvases, createCanvas } = mockCanvasFactory(() => 200_000);
  const file = await captureVideoFrameJpeg(video, { createCanvas });
  assert.ok(file instanceof File);
  assert.equal(file.type, 'image/jpeg');
  assert.equal(file.name, 'video-frame.jpg');
  assert.equal(file.size, 200_000);
  assert.equal(canvases.length, 1);
  assert.deepEqual([canvases[0].width, canvases[0].height], [1280, 720]);
  assert.deepEqual(canvases[0].draws[0], [video, 0, 0, 1280, 720]);
  assert.deepEqual(canvases[0].qualities, [0.92]);
});

test('captureVideoFrameJpeg keeps the file under the 5 MB limit', async () => {
  // Too large at full size for every quality, small enough after one downscale at quality 0.75.
  const { canvases, createCanvas } = mockCanvasFactory((canvas, quality) => (
    canvas.width >= 1280 || quality > 0.75 ? MAX_FRAME_BYTES + 1 : MAX_FRAME_BYTES
  ));
  const file = await captureVideoFrameJpeg(video, { createCanvas });
  assert.equal(file.size, MAX_FRAME_BYTES);
  assert.ok(file.size <= 5 * 1024 * 1024);
  assert.equal(canvases.length, 2);
  assert.deepEqual([canvases[1].width, canvases[1].height], [1024, 576]);
  assert.deepEqual(canvases[1].qualities, [0.92, 0.85, 0.75]);
});

test('captureVideoFrameJpeg does not upscale small videos', async () => {
  const { canvases, createCanvas } = mockCanvasFactory(() => 10);
  await captureVideoFrameJpeg({ videoWidth: 640, videoHeight: 360 }, { createCanvas });
  assert.deepEqual([canvases[0].width, canvases[0].height], [640, 360]);
});

test('captureVideoFrameJpeg fails clearly when no frame is ready or it never fits', async () => {
  const { createCanvas } = mockCanvasFactory(() => MAX_FRAME_BYTES + 1);
  await assert.rejects(captureVideoFrameJpeg({ videoWidth: 0, videoHeight: 0 }, { createCanvas }), /not ready/);
  await assert.rejects(captureVideoFrameJpeg(video, { createCanvas }), /too large/);
});
