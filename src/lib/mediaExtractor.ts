export interface ExtractedFrame {
  mimeType: 'image/jpeg';
  base64: string; // raw base64 without data:... prefix
  dataUrl: string;
  label: string;
}

const MAX_DIM = 768;
const JPEG_QUALITY = 0.8;

function drawResizedToCanvas(
  source: HTMLImageElement | HTMLVideoElement,
  srcW: number,
  srcH: number
): { base64: string; dataUrl: string } {
  const scale = Math.min(1, MAX_DIM / Math.max(srcW, srcH, 1));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ Canvas 2D.');
  ctx.drawImage(source, 0, 0, w, h);

  const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  const base64 = dataUrl.split(',')[1] || '';
  return { base64, dataUrl };
}

export function extractImageFrame(file: File): Promise<ExtractedFrame[]> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const { base64, dataUrl } = drawResizedToCanvas(img, img.naturalWidth, img.naturalHeight);
        resolve([
          {
            mimeType: 'image/jpeg',
            base64,
            dataUrl,
            label: file.name || 'Ảnh tải lên',
          },
        ]);
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Không đọc được file ảnh. Hãy thử ảnh PNG, JPG hoặc WEBP.'));
    };
    img.src = url;
  });
}

/**
 * Extracts up to 4 evenly spaced keyframes from a gameplay/ad video directly in the browser.
 */
export function extractVideoFrames(file: File, frameCount = 4): Promise<ExtractedFrame[]> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = url;

    const cleanup = () => {
      URL.revokeObjectURL(url);
      video.src = '';
    };

    video.onerror = () => {
      cleanup();
      reject(new Error('Không đọc được file video. Hãy dùng định dạng MP4 hoặc WebM.'));
    };

    video.onloadedmetadata = async () => {
      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
      const ratios = frameCount === 1 ? [0.2] : [0.1, 0.35, 0.62, 0.85].slice(0, frameCount);
      const frames: ExtractedFrame[] = [];

      const seekTo = (sec: number) =>
        new Promise<void>((resSeek, rejSeek) => {
          const onSeeked = () => {
            video.removeEventListener('seeked', onSeeked);
            resSeek();
          };
          const onErr = () => {
            video.removeEventListener('error', onErr);
            rejSeek(new Error('Lỗi tua khung hình video.'));
          };
          video.addEventListener('seeked', onSeeked, { once: true });
          video.addEventListener('error', onErr, { once: true });
          video.currentTime = Math.min(Math.max(0.05, sec), Math.max(0.05, duration - 0.05));
        });

      try {
        for (const r of ratios) {
          const sec = duration * r;
          await seekTo(sec);
          const { base64, dataUrl } = drawResizedToCanvas(video, video.videoWidth, video.videoHeight);
          frames.push({
            mimeType: 'image/jpeg',
            base64,
            dataUrl,
            label: `${sec.toFixed(1)}s`,
          });
        }
        cleanup();
        resolve(frames);
      } catch (err) {
        cleanup();
        reject(err);
      }
    };
  });
}

export async function extractMediaFrames(file: File): Promise<ExtractedFrame[]> {
  if (file.type.startsWith('video/')) {
    return extractVideoFrames(file, 4);
  }
  if (file.type.startsWith('image/')) {
    return extractImageFrame(file);
  }
  throw new Error('Chỉ hỗ trợ file ảnh (PNG/JPG/WEBP) hoặc video (MP4/WebM/MOV).');
}
