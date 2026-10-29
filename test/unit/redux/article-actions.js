import { describe, it } from 'vitest';
import expect from 'unexpected';

import { getArticle, getArticles } from '../../../src/redux/action-creators';
import { requiresAuth } from '../../../src/redux/action-helpers';

describe('Article reading actions', () => {
  // The auth middleware drops actions that require authorization for anonymous users
  it('should not require authorization', () => {
    expect(requiresAuth(getArticle('article-id')), 'to be false');
    expect(requiresAuth(getArticles(true, { author: 'luna' })), 'to be false');
  });
});
