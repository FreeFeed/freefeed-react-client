/**
 * Convert an untrusted address to the path within the current site. Returns '/'
 * if the address leads outside of the site.
 *
 * @param {string|string[]|undefined} address
 * @returns {string}
 */
export function localPath(address) {
  if (typeof address !== 'string') {
    return '/';
  }
  try {
    const { origin, protocol, pathname, search, hash } = new URL(address, window.location.origin);
    // The 'blob:' addresses have the site's origin but the full URL as a pathname
    if (origin === window.location.origin && protocol === window.location.protocol) {
      // The path like '//example.com' is treated by browsers as another site
      return pathname.replace(/^\/+/, '/') + search + hash;
    }
  } catch {
    // Invalid address
  }
  return '/';
}
