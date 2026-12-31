/**
 * Resolve an untrusted address to a path within the current site, or null if
 * the address is invalid or leads outside of the site.
 *
 * @param {string|string[]|undefined} address
 * @param {string|URL} [base]
 * @returns {string|null}
 */
export function resolveLocalPath(address, base = window.location.origin) {
  if (typeof address !== 'string') {
    return null;
  }
  try {
    const { origin, protocol, pathname, search, hash } = new URL(address, base);
    // The 'blob:' addresses have the site's origin but the full URL as a pathname
    if (origin === window.location.origin && protocol === window.location.protocol) {
      // The path like '//example.com' is treated by browsers as another site
      return pathname.replace(/^\/+/, '/') + search + hash;
    }
  } catch {
    // Invalid address
  }
  return null;
}

/**
 * Convert an untrusted address to the path within the current site. Returns '/'
 * if the address leads outside of the site.
 *
 * @param {string|string[]|undefined} address
 * @returns {string}
 */
export function localPath(address) {
  return resolveLocalPath(address) ?? '/';
}
