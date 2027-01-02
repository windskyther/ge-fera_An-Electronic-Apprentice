export const ACCEPTED_IMAGE_EXTENSIONS = '.png,.jpg,.jpeg,.webp';

export function isSupportedImageFile(file: File): boolean {
  if (file.type.startsWith('image/')) return true;
  const lower = file.name.toLowerCase();
  return (
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp')
  );
}

/**
 * Extracts pasted screenshot/image files from a clipboard DataTransfer event
 * and gives anonymous clipboard blobs a readable timestamped filename.
 */
export function extractClipboardImages(data: DataTransfer | null): File[] {
  if (!data) return [];
  const rawFiles: File[] = [];
  for (const item of Array.from(data.items ?? [])) {
    if (item.kind !== 'file') continue;
    const f = item.getAsFile();
    if (!f) continue;
    if (item.type.startsWith('image/') || isSupportedImageFile(f)) {
      rawFiles.push(f);
    }
  }
  if (rawFiles.length === 0) {
    for (const f of Array.from(data.files ?? [])) {
      if (isSupportedImageFile(f)) rawFiles.push(f);
    }
  }
  if (rawFiles.length === 0) return [];
  const d = new Date();
  const stamp = `${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(
    2,
    '0'
  )}${String(d.getSeconds()).padStart(2, '0')}`;
  return rawFiles.map((file, idx) => {
    const trimmedName = (file.name || '').trim();
    if (!trimmedName || trimmedName === 'image.png' || trimmedName === 'blob') {
      const ext = file.type === 'image/jpeg' ? 'jpg' : file.type === 'image/webp' ? 'webp' : 'png';
      const suffix = rawFiles.length > 1 ? `-${idx + 1}` : '';
      return new File([file], `screenshot-${stamp}${suffix}.${ext}`, {
        type: file.type || 'image/png',
      });
    }
    return file;
  });
}

/**
 * Downscales large phone camera board photos locally via Canvas so IndexedDB storage
 * remains lightweight and multimodal VLM uploads stay fast and crisp.
 */
export async function compressImageToDataUrl(
  file: File,
  maxDimension = 1440,
  quality = 0.84
): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`无法读取图片「${file.name}」`));
    reader.readAsDataURL(file);
  });

  if (typeof document === 'undefined') return rawDataUrl;

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const { naturalWidth: w, naturalHeight: h } = img;
      if (!w || !h || (w <= maxDimension && h <= maxDimension && file.size < 420_000)) {
        resolve(rawDataUrl);
        return;
      }
      const scale = Math.min(1, maxDimension / Math.max(w, h));
      const targetW = Math.max(1, Math.round(w * scale));
      const targetH = Math.max(1, Math.round(h * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}
