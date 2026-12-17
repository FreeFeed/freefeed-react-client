/* global describe, it, beforeEach, afterEach, vi */
import expect from 'unexpected';
import {
  deleteAllDrafts,
  deleteDraft,
  deleteEmptyDraft,
  existingArticleURI,
  getDraft,
  hasDraft,
  initializeDrafts,
  newArticleURI,
  newPostURI,
  setDraftField,
  setDraftFields,
  subscribeToDraftChanges,
  setSavingEnabled,
} from '../../../src/services/drafts';

describe('drafts', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setSavingEnabled('user-id', true);
    deleteAllDrafts();
  });
  afterEach(() => {
    deleteAllDrafts();
    vi.useRealTimers();
  });

  describe('article keys', () => {
    it('builds the key of a new article draft', () => {
      expect(newArticleURI(), 'to be', 'new-article:/articles/new');
    });

    it('builds the key of an existing article draft', () => {
      expect(existingArticleURI('article-id'), 'to be', 'article:/articles/article-id/edit');
    });
  });

  describe('setDraftFields', () => {
    const key = existingArticleURI('article-id');

    it('sets several fields in one update', () => {
      let emits = 0;
      const unsubscribe = subscribeToDraftChanges(() => emits++);
      setDraftFields(key, { text: 'Body', digest: 'Digest', tags: 'one', version: 3 });
      unsubscribe();

      expect(emits, 'to be', 1);
      expect(getDraft(key), 'to satisfy', {
        text: 'Body',
        digest: 'Digest',
        tags: 'one',
        version: 3,
      });
    });

    it('keeps fields that are not passed', () => {
      setDraftFields(key, { text: 'Body', version: 3 });
      setDraftFields(key, { digest: 'Digest' });

      expect(getDraft(key), 'to satisfy', { text: 'Body', digest: 'Digest', version: 3 });
    });

    it('fills file ids when files are set', () => {
      setDraftFields(key, { files: [{ id: 'f1' }, { id: 'f2' }] });

      expect(getDraft(key).fileIds, 'to equal', ['f1', 'f2']);
    });
  });

  describe('article data', () => {
    const key = newArticleURI();

    it('stores text, digest, tags and version', () => {
      const existingKey = existingArticleURI('article-id');
      setDraftField(existingKey, 'text', '# Title');
      setDraftField(existingKey, 'digest', 'Digest');
      setDraftField(existingKey, 'tags', 'one, two');
      setDraftField(existingKey, 'version', 3);

      expect(getDraft(existingKey), 'to satisfy', {
        text: '# Title',
        digest: 'Digest',
        tags: 'one, two',
        version: 3,
      });
    });

    it('persists the draft to localStorage', () => {
      setDraftField(key, 'text', '# Title');
      setDraftField(key, 'digest', 'Digest');
      setDraftField(key, 'tags', 'one, two');
      vi.advanceTimersByTime(1000);

      expect(JSON.parse(localStorage.getItem(`draft:${key}`)), 'to satisfy', {
        text: '# Title',
        digest: 'Digest',
        tags: 'one, two',
      });
    });

    it('does not keep a draft with empty fields', () => {
      setDraftField(key, 'text', '  ');
      setDraftField(key, 'digest', ' ');
      setDraftField(key, 'tags', '');

      expect(hasDraft(key), 'to be false');
    });

    it('keeps a draft that has only a digest', () => {
      setDraftField(key, 'digest', 'Digest');

      expect(hasDraft(key), 'to be true');
    });

    it('keeps a draft that has only tags', () => {
      setDraftField(key, 'tags', 'one');

      expect(hasDraft(key), 'to be true');
    });

    it('removes the draft when all meaningful fields become empty', () => {
      setDraftField(key, 'text', 'Body');
      setDraftField(key, 'digest', 'Digest');
      setDraftField(key, 'version', 2);
      setDraftField(key, 'text', '');
      expect(hasDraft(key), 'to be true');
      setDraftField(key, 'digest', '');

      expect(hasDraft(key), 'to be false');
    });

    it('does not treat the version alone as a content', () => {
      setDraftField(key, 'version', 2);

      expect(hasDraft(key), 'to be false');
    });

    it('does not create drafts when saving is disabled', () => {
      setSavingEnabled('user-id', false);
      setDraftField(key, 'text', 'Body');

      expect(hasDraft(key), 'to be false');
    });
  });

  describe('deleteEmptyDraft', () => {
    const key = newArticleURI();

    // Empty drafts can appear only from the storage, so load them from there
    const loadStoredDraft = (data) => {
      setSavingEnabled('user-id', true);
      localStorage.setItem(`draft:${key}`, JSON.stringify({ ts: Date.now(), ...data }));
      initializeDrafts({
        getState: () => ({ user: { id: 'user-id', frontendPreferences: { saveDrafts: true } } }),
        dispatch: () => {},
      });
    };

    it('loads the stored draft', () => {
      loadStoredDraft({ text: '', digest: '', tags: '' });

      expect(hasDraft(key), 'to be true');
    });

    it('deletes a draft without text, files, digest and tags', () => {
      loadStoredDraft({ text: ' ', digest: ' ', tags: '', version: 2 });
      deleteEmptyDraft(key);

      expect(hasDraft(key), 'to be false');
    });

    it('keeps a draft with a digest', () => {
      loadStoredDraft({ text: '', digest: 'Digest' });
      deleteEmptyDraft(key);

      expect(hasDraft(key), 'to be true');
    });

    it('keeps a draft with tags', () => {
      loadStoredDraft({ tags: 'one' });
      deleteEmptyDraft(key);

      expect(hasDraft(key), 'to be true');
    });

    it('keeps a draft with text', () => {
      loadStoredDraft({ text: 'Body' });
      deleteEmptyDraft(key);

      expect(hasDraft(key), 'to be true');
    });

    it('keeps a draft with an attached article', () => {
      loadStoredDraft({ text: ' ', articleId: 'article-id' });
      deleteEmptyDraft(key);

      expect(hasDraft(key), 'to be true');
    });
  });

  describe('posts and comments', () => {
    const key = newPostURI('/');

    it('keeps a post draft with text only', () => {
      setDraftField(key, 'text', 'Hello');

      expect(getDraft(key), 'to satisfy', { text: 'Hello' });
    });

    it('keeps a post draft with feeds only', () => {
      setDraftField(key, 'feeds', ['alice']);

      expect(hasDraft(key), 'to be true');
    });

    it('does not keep a post draft with blank text', () => {
      setDraftField(key, 'text', '   ');

      expect(hasDraft(key), 'to be false');
    });

    it('deletes a draft explicitly', () => {
      setDraftField(key, 'text', 'Hello');
      deleteDraft(key);

      expect(hasDraft(key), 'to be false');
    });

    describe('attached article', () => {
      const articleId = 'article-id';

      it('keeps a post draft with an attached article only', () => {
        setDraftField(key, 'articleId', articleId);

        expect(getDraft(key), 'to satisfy', { articleId });
      });

      it('keeps a post draft with blank text and an attached article', () => {
        setDraftField(key, 'text', '  ');
        setDraftField(key, 'articleId', articleId);

        expect(hasDraft(key), 'to be true');
      });

      it('persists the article id to localStorage', () => {
        // A separate key, because the saving timers of the other keys are not reset between tests
        const storedKey = newPostURI('/persisted');
        setDraftField(storedKey, 'articleId', articleId);
        vi.advanceTimersByTime(1000);

        expect(JSON.parse(localStorage.getItem(`draft:${storedKey}`)), 'to satisfy', { articleId });
      });

      it('removes the draft when the only article is detached', () => {
        setDraftField(key, 'articleId', articleId);
        setDraftFields(key, { articleId: undefined });

        expect(hasDraft(key), 'to be false');
      });

      it('keeps the other fields when the article is detached', () => {
        setDraftField(key, 'text', 'Hello');
        setDraftField(key, 'articleId', articleId);
        setDraftFields(key, { articleId: undefined });

        expect(getDraft(key), 'to satisfy', { text: 'Hello' });
        expect(getDraft(key), 'not to have key', 'articleId');
      });

      it('keeps the draft when the text is cleared but the article stays', () => {
        setDraftField(key, 'text', 'Hello');
        setDraftField(key, 'articleId', articleId);
        setDraftField(key, 'text', '');

        expect(getDraft(key), 'to satisfy', { articleId });
      });
    });
  });
});
