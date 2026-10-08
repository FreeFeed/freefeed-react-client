// Canonical post URI (pathname)
export function canonicalURI(post) {
  // If posted _only_ into groups, use first recipient's username
  let urlName = post.createdBy.username;
  if (post.recipients.length > 0 && !post.recipients.some((r) => r.type === 'user')) {
    urlName = post.recipients[0].username;
  }
  return `/${encodeURIComponent(urlName)}/${encodeURIComponent(post.shortId)}`;
}

// Canonical article URI (pathname). Without the author's username (when it is
// unknown) it falls back to the legacy '/articles/:id' form, which the article
// page replaces with the canonical one.
export function articleURI(article, username) {
  const key = encodeURIComponent(article.shortId || article.id);
  return username ? `/${encodeURIComponent(username)}/articles/${key}` : `/articles/${key}`;
}
