import { describe, expect, it } from 'vitest';
import { localPath } from '../../../src/utils/local-path';

const { origin } = window.location;

describe('localPath', () => {
  it.each([
    ['/filter/direct?to=alice#top', '/filter/direct?to=alice#top'],
    [`${origin}/alice`, '/alice'],
    ['alice', '/alice'],
    ['', '/'],
    [undefined, '/'],
  ])('should accept local address %j', (address, expected) => {
    expect(localPath(address)).toBe(expected);
  });

  it.each([
    'https://evil.example/',
    '//evil.example/',
    '/\\evil.example/',
    '/\t/evil.example/',
    '/.//evil.example/',
    `${origin}//evil.example/`,
    ' javascript:alert(1)',
    'data:text/html,test',
  ])('should not leave the site with %j', (address) => {
    const path = localPath(address);
    expect(new URL(path, origin).origin).toBe(origin);
  });

  it.each(['https://evil.example/x', 'javascript:alert(1)', 'https://', `blob:${origin}//x`])(
    'should replace %j with the home page',
    (address) => {
      expect(localPath(address)).toBe('/');
    },
  );

  it('should replace repeated parameters with the home page', () => {
    expect(localPath(['//evil.example/', '/alice'])).toBe('/');
    expect(localPath(['/alice', '/bob'])).toBe('/');
  });
});
