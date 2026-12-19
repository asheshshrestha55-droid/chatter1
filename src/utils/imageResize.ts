import { Capacitor } from '@capacitor/core';

const API_ORIGIN = 'https://chatter-133o.onrender.com';

export function resolveMediaUrl(url: string): string {
  if (Capacitor.isNativePlatform() && url.startsWith('/api/')) {
    return `${API_ORIGIN}${url}`;
  }
  return url;
}

export async function fileToUploadDataUrl(
  file: File,
  maxDimension = 1600
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a PNG, JPEG, WEBP, or GIF image.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Image file must be smaller than 15 MB.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });

  // Preserve animated GIFs. Other formats are normalized to PNG/JPEG so
  // formats such as AVIF can be uploaded even though the API stores a
  // smaller, browser-compatible set of image types.
  if (file.type === 'image/gif') {
    return rawDataUrl;
  }

  const canKeepOriginal = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type);

  return new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const { width, height } = img;
      if (canKeepOriginal && width <= maxDimension && height <= maxDimension && file.size <= 1_500_000) {
        resolve(rawDataUrl);
        return;
      }
      const scale = Math.min(1, maxDimension / Math.max(width, height));
      const targetW = Math.max(1, Math.round(width * scale));
      const targetH = Math.max(1, Math.round(height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Your browser could not prepare this image. Please try a JPG or PNG photo.'));
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const outputMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
      const convertedDataUrl = canvas.toDataURL(outputMime, 0.86);
      if (!/^data:image\/(png|jpeg);base64,/.test(convertedDataUrl)) {
        reject(new Error('Your browser could not convert this image. Please try a JPG or PNG photo.'));
        return;
      }
      resolve(convertedDataUrl);
    };
    img.onerror = () => reject(new Error('This image format cannot be opened by your browser. Please convert it to JPG or PNG and try again.'));
    img.src = rawDataUrl;
  });
}

export async function uploadImageFile(
  file: File,
  maxDimension = 1600,
  authToken: string
): Promise<string> {
  const dataUrl = await fileToUploadDataUrl(file, maxDimension);
  // Capacitor's Android WebView is served from https://localhost, so a
  // relative API URL would incorrectly target the device instead of Render.
  const uploadEndpoint = Capacitor.isNativePlatform()
    ? `${API_ORIGIN}/api/uploads`
    : '/api/uploads';
  const response = await fetch(uploadEndpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
    },
    body: JSON.stringify({ dataUrl, filename: file.name }),
  });
  const payload = (await response.json()) as { url?: string; error?: string };
  if (!response.ok || !payload.url) {
    throw new Error(payload.error ?? 'Failed to upload image.');
  }
  return resolveMediaUrl(payload.url);
}
