/**
 * Resizes and compresses user-uploaded photos client-side before sending over
 * the network or storing in Google Sheets, keeping mobile camera uploads fast
 * and well below payload limits.
 */
export async function optimizeImageUpload(
  file: File,
  options: { maxDimension: number; maxBytes: number; initialQuality?: number }
): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Image must be a PNG, JPEG, or WebP file.');
  }
  if (file.size > 15_000_000) {
    throw new Error('Selected file is too large (maximum 15 MB before compression).');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('Could not read image file.'));
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });

  // Fast path if already small
  if (file.size <= options.maxBytes) {
    return rawDataUrl;
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
    el.src = rawDataUrl;
  });

  const scale = Math.min(1, options.maxDimension / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
  const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image optimization is unavailable in this browser.');
  }
  ctx.drawImage(img, 0, 0, width, height);

  const mimeTypes = ['image/webp', 'image/jpeg'];
  for (const mime of mimeTypes) {
    let quality = options.initialQuality ?? 0.82;
    while (quality >= 0.45) {
      const candidate = canvas.toDataURL(mime, quality);
      // Base64 overhead ~4/3 of binary bytes
      const approxBytes = Math.ceil(((candidate.split(',')[1] || '').length * 3) / 4);
      if (approxBytes <= options.maxBytes) {
        return candidate;
      }
      quality -= 0.12;
    }
  }

  // Final smaller fallback pass if still oversized
  const fallbackScale = 0.65;
  canvas.width = Math.max(1, Math.round(width * fallbackScale));
  canvas.height = Math.max(1, Math.round(height * fallbackScale));
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const finalDataUrl = canvas.toDataURL('image/jpeg', 0.68);
  const finalBytes = Math.ceil(((finalDataUrl.split(',')[1] || '').length * 3) / 4);
  if (finalBytes > options.maxBytes) {
    throw new Error(
      `Compressed image is still larger than ${Math.round(options.maxBytes / 1024)} KB. Please choose a smaller photo.`
    );
  }
  return finalDataUrl;
}
