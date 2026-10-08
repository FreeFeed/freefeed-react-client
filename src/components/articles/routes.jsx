import { useLayoutEffect } from 'react';
import { useSelector } from 'react-redux';
import { Route, Switch, useNouter } from '../../services/nouter';
import { lazyRetry } from '../../utils/retry-promise';
import Layout from './layout';

const ListPage = lazyRetry(() => import('./list'));
const ArticleEditorPage = lazyRetry(() => import('./new'));
const ArticlePage = lazyRetry(() => import('./view'));

const PublicLayout = ({ children }) => <Layout authenticatedOnly={false}>{children}</Layout>;

// The legacy '/articles' page: the list of the current user's articles
function OwnListRedirect() {
  const username = useSelector((state) => state.user.username);
  const { navigate } = useNouter();
  useLayoutEffect(
    () => navigate(`/${encodeURIComponent(username)}/articles`, { replace: true }),
    [navigate, username],
  );
  return null;
}

// Service pages and legacy URLs are under '/articles', public pages are under
// '/:userName/articles'
export function articlesRoute(rootPath) {
  return (
    <>
      <Route path={`${rootPath}`} nest>
        <Switch>
          <Route path="new" component={Layout}>
            <ArticleEditorPage />
          </Route>
          <Route path=":articleId/edit" component={Layout}>
            <ArticleEditorPage />
          </Route>
          <Route path=":articleId" component={PublicLayout}>
            <ArticlePage />
          </Route>
          <Route path="/" component={Layout}>
            <OwnListRedirect />
          </Route>
        </Switch>
      </Route>
      <Route path={`/:userName/${rootPath}`} nest>
        <Switch>
          <Route path=":articleId" component={PublicLayout}>
            <ArticlePage />
          </Route>
          <Route path="/" component={PublicLayout}>
            <ListPage />
          </Route>
        </Switch>
      </Route>
    </>
  );
}
