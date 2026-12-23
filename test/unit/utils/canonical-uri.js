import { describe, expect, it } from 'vitest';
import { articleURI } from '../../../src/utils/canonical-uri';

describe('articleURI', () => {
  it('uses the author username and the short id', () => {
    expect(articleURI({ id: 'uuid', shortId: 'abc123' }, 'alice')).toBe('/alice/articles/abc123');
  });

  it('uses the id if there is no short id', () => {
    expect(articleURI({ id: 'uuid' }, 'alice')).toBe('/alice/articles/uuid');
  });

  it('encodes the parts of the path', () => {
    expect(articleURI({ id: 'uuid', shortId: 'a/b' }, 'a b')).toBe('/a%20b/articles/a%2Fb');
  });

  it('falls back to the legacy URL without the username', () => {
    expect(articleURI({ id: 'uuid', shortId: 'abc123' })).toBe('/articles/abc123');
  });
});
