// Read the selected file into a data URL first: some embedded WebViews
// cannot decode object URLs backed by the Android file picker.
const readImageDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string' || !reader.result.split(',')[1]) {
        reject(new Error('Image file is empty or could not be read.'));
        return;
      }
      resolve(reader.result);
    };
    reader.onerror = () => reject(new Error('Image file could not be read.'));
    reader.onabort = () => reject(new Error('Image file reading was cancelled.'));
    reader.readAsDataURL(file);
  });

const decodeImage = (src) =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Image decoding failed.'));
    image.src = src;
  });

export const loadThumbnailImage = async (file) => {
  try {
    return await decodeImage(await readImageDataUrl(file));
  } catch {
    // Keep support for hosts that restrict data URLs but allow blob URLs.
    let url;
    try {
      url = URL.createObjectURL(file);
      return await decodeImage(url);
    } catch {
      throw new Error('Image could not be read or decoded. Select the file again, or use a valid JPG, PNG or WebP image.');
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
  }
};

const MAX_COVER_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_QDN_COVER_BYTES = 500000;

const getBase64ByteSize = (base64) => {
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
};

export const validateCoverFile = (file) => {
  if (file.type && file.type !== 'application/octet-stream' && !file.type.startsWith('image/')) {
    throw new Error('Cover must be an image file.');
  }

  if (file.size > MAX_COVER_UPLOAD_BYTES) {
    throw new Error('Cover image is too large. Maximum upload size is 5 MB.');
  }
};

export const renderCoverBase64 = async (file, maxDimension) => {
  validateCoverFile(file);
  const image = await loadThumbnailImage(file);
  const ratio = Math.min(1, maxDimension / Math.max(image.width, image.height));
  let width = Math.max(1, Math.round(image.width * ratio));
  let height = Math.max(1, Math.round(image.height * ratio));

  for (let scaleAttempt = 0; scaleAttempt < 5; scaleAttempt += 1) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Cover image processing is not available.');
    }

    context.drawImage(image, 0, 0, width, height);

    for (const quality of [0.9, 0.8, 0.7, 0.6, 0.5]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      const base64 = dataUrl.split(',')[1] || '';

      if (base64 && getBase64ByteSize(base64) <= MAX_QDN_COVER_BYTES) {
        return base64;
      }
    }

    width = Math.max(1, Math.round(width * 0.82));
    height = Math.max(1, Math.round(height * 0.82));
  }

  throw new Error('Cover image could not be optimized for QDN.');
};

// Longest side of the covers each section publishes as its THUMBNAIL resource.
export const VIDEO_THUMBNAIL_MAX_DIMENSION = 1280;
export const BLOG_COVER_MAX_DIMENSION = 1600;

const renderedCovers = new WeakMap();

// Renders a file once per size and returns the same base64 to every caller, so the THUMBNAIL
// resource and the cross-publish copies (Q-Tube videoImage, Subwire cover) carry identical bytes.
export const renderCoverBase64Once = (file, maxDimension) => {
  let bySize = renderedCovers.get(file);
  if (!bySize) {
    bySize = new Map();
    renderedCovers.set(file, bySize);
  }
  if (!bySize.has(maxDimension)) {
    const rendering = renderCoverBase64(file, maxDimension);
    // A failed render is not cached, so a retry renders again.
    rendering.catch(() => bySize.delete(maxDimension));
    bySize.set(maxDimension, rendering);
  }
  return bySize.get(maxDimension);
};
