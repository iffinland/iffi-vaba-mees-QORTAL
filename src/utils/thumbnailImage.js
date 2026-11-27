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
