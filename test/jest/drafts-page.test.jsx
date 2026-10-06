/* global beforeEach, describe, expect, it */
import { render, screen } from '@testing-library/react';
import { act } from 'react';
import { createStore } from 'redux';
import { Provider } from 'react-redux';

import DraftsPage from '../../src/components/drafts-page';
import { Router } from '../../src/services/nouter';
import {
  deleteAllDrafts,
  existingArticleURI,
  newArticleURI,
  setDraftField,
  setSavingEnabled,
} from '../../src/services/drafts';

describe('Drafts page', () => {
  const state = {
    serverTimeAhead: 0,
    user: {
      id: 'user-id',
      username: 'alice',
      profilePictureMediumUrl: 'http://example.com/alice.png',
      frontendPreferences: {
        saveDrafts: true,
        readMoreStyle: 'compact',
        timeDisplay: { amPm: false, absolute: false },
      },
    },
  };

  const renderPage = () =>
    render(
      <Provider store={createStore((s) => s, state)}>
        <Router>
          <DraftsPage />
        </Router>
      </Provider>,
    );

  beforeEach(() => {
    setSavingEnabled('user-id', true);
    deleteAllDrafts();
  });

  it('shows a new article draft', () => {
    setDraftField(newArticleURI(), 'text', '# Brand new article');
    renderPage();

    expect(screen.getByRole('link', { name: /creating a new article/ })).toHaveAttribute(
      'href',
      '/articles/new',
    );
    expect(screen.getByText(/Brand new article/)).toBeInTheDocument();
    expect(screen.getByAltText('Profile picture of alice')).toBeInTheDocument();
  });

  it('shows an existing article draft', () => {
    setDraftField(existingArticleURI('article-id'), 'text', '# Edited article');
    setDraftField(existingArticleURI('article-id'), 'version', 2);
    renderPage();

    expect(screen.getByRole('link', { name: /editing an article/ })).toHaveAttribute(
      'href',
      '/articles/article-id/edit',
    );
    expect(screen.getByText(/Edited article/)).toBeInTheDocument();
    expect(screen.getByAltText('Profile picture of alice')).toBeInTheDocument();
  });

  it('shows an article draft that has only a digest', () => {
    setDraftField(newArticleURI(), 'digest', 'Only digest');
    renderPage();

    expect(screen.getByRole('link', { name: /creating a new article/ })).toBeInTheDocument();
  });

  it('removes the entry when the draft is deleted', () => {
    setDraftField(newArticleURI(), 'text', '# Brand new article');
    renderPage();
    expect(screen.getByText(/Brand new article/)).toBeInTheDocument();

    act(() => deleteAllDrafts());

    expect(screen.queryByText(/Brand new article/)).not.toBeInTheDocument();
    expect(screen.getByText('You have no drafts for now.')).toBeInTheDocument();
  });
});
