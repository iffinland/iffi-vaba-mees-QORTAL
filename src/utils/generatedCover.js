// A plain title card for cross-published items that have no thumbnail or featured image.
// DEFAULT: Subwire requires a cover and only generates covers from uploaded video frames in its own
// editor, so an item without any image gets this 1280x720 card: the title on a dark background
// with the site name. Browser only (canvas).

const WIDTH = 1280;
const HEIGHT = 720;
const MARGIN = 96;
const SITE_NAME = 'iffi vaba mees';

const wrapLines = (context, text, maxWidth, maxLines) => {
  const lines = [];
  let line = '';
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (!line || context.measureText(candidate).width <= maxWidth) {
      line = candidate;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = `${lines[maxLines - 1].replace(/\s+\S*$/, '')}...`;
  }
  return lines;
};

// Returns JPEG base64 without the data: prefix, the form Subwire stores.
export const generateTitleCoverBase64 = ({ title, createCanvas = () => document.createElement('canvas') }) => {
  const canvas = createCanvas();
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('A cover image cannot be generated here.');

  const gradient = context.createLinearGradient(0, 0, WIDTH, HEIGHT);
  gradient.addColorStop(0, '#1f2a24');
  gradient.addColorStop(1, '#3b4a3f');
  context.fillStyle = gradient;
  context.fillRect(0, 0, WIDTH, HEIGHT);

  context.fillStyle = '#ffd877';
  context.fillRect(MARGIN, MARGIN, 120, 8);

  context.fillStyle = '#ffffff';
  context.textBaseline = 'top';
  context.font = 'bold 68px system-ui, sans-serif';
  const lines = wrapLines(context, String(title || '').trim() || SITE_NAME, WIDTH - MARGIN * 2, 4);
  lines.forEach((line, index) => context.fillText(line, MARGIN, MARGIN + 48 + index * 84));

  context.fillStyle = 'rgba(255, 255, 255, 0.75)';
  context.font = '36px system-ui, sans-serif';
  context.fillText(SITE_NAME, MARGIN, HEIGHT - MARGIN - 36);

  return canvas.toDataURL('image/jpeg', 0.85).split(',')[1] || '';
};
