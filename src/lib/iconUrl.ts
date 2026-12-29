/** Asks the store CDN for an icon near its display size instead of the 512px original. */
export function iconUrl(url: string, displayPx: number): string {
  const px = displayPx * 2; // sharp on high-density screens
  if (url.includes('play-lh.googleusercontent.com') && !/=[a-z0-9-]+$/i.test(url)) {
    return `${url}=s${px}`;
  }
  if (url.includes('mzstatic.com')) {
    return url.replace(/\/\d+x\d+bb\.(jpg|png|webp)$/, `/${px}x${px}bb.$1`);
  }
  return url;
}
