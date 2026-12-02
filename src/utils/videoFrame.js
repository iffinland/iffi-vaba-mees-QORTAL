// Helpers for picking a video thumbnail from a frame of an uploaded video file.
// Kept free of React and Qortal calls so they run under node --test with a mocked canvas.

export const MAX_FRAME_BYTES = 5 * 1024 * 1024;
const FRAME_QUALITIES = [0.92, 0.85, 0.75, 0.65, 0.5];
const FRAME_STEP_SECONDS = 0.1;

// Slider range over the video duration. Unknown or streaming durations give an empty range.
export const getFrameSliderRange = (duration) => {
  const max = Number.isFinite(duration) && duration > 0 ? duration : 0;
  return { min: 0, max, step: FRAME_STEP_SECONDS, disabled: max === 0 };
};

export const clampFrameTime = (time, duration) => {
  const { max } = getFrameSliderRange(duration);
  const value = Number(time);
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(value, max);
};

// DEFAULT: the first frame preview starts at 10% of the duration (capped at 5 s) to skip black intros.
export const getInitialFrameTime = (duration) => clampFrameTime(Math.min(5, duration * 0.1), duration);

const canvasToBlob = (canvas, quality) => new Promise((resolve, reject) => {
  canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The video frame could not be encoded.'))), 'image/jpeg', quality);
});

// Draws the current frame of a <video> into a JPEG File no larger than maxBytes.
export const captureVideoFrameJpeg = async (video, {
  maxDimension = 1280,
  maxBytes = MAX_FRAME_BYTES,
  filename = 'video-frame.jpg',
  createCanvas = () => document.createElement('canvas'),
} = {}) => {
  const sourceWidth = video?.videoWidth || 0;
  const sourceHeight = video?.videoHeight || 0;
  if (!sourceWidth || !sourceHeight) {
    throw new Error('The video frame is not ready yet. Move the slider and try again.');
  }

  const ratio = Math.min(1, maxDimension / Math.max(sourceWidth, sourceHeight));
  let width = Math.max(1, Math.round(sourceWidth * ratio));
  let height = Math.max(1, Math.round(sourceHeight * ratio));

  for (let scaleAttempt = 0; scaleAttempt < 5; scaleAttempt += 1) {
    const canvas = createCanvas();
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Video frame capture is not available.');
    context.drawImage(video, 0, 0, width, height);

    for (const quality of FRAME_QUALITIES) {
      const blob = await canvasToBlob(canvas, quality);
      if (blob.size <= maxBytes) {
        return new File([blob], filename, { type: 'image/jpeg', lastModified: Date.now() });
      }
    }

    width = Math.max(1, Math.round(width * 0.8));
    height = Math.max(1, Math.round(height * 0.8));
  }

  throw new Error('The video frame is too large to use as a thumbnail.');
};
