import { upperFirst } from 'lodash-es';
import { Route, Switch, useNouter } from '../../services/nouter';
import { lazyRetry } from '../../utils/retry-promise';
import Layout from './layout';

const ListPage = lazyRetry(() => import('./list'));
const ArticleEditorPage = lazyRetry(() => import('./new'));
const ArticlePage = lazyRetry(() => import('./view'));
const HelpPage = lazyRetry(() => import('./help'));

const PublicLayout = ({ children }) => <Layout authenticatedOnly={false}>{children}</Layout>;
const NewArticleLayout = ({ children }) => <Layout title="New article">{children}</Layout>;
const EditArticleLayout = ({ children }) => <Layout title="Edit article">{children}</Layout>;
const HelpLayout = ({ children }) => (
  <Layout authenticatedOnly={false} title="Writing articles">
    {children}
  </Layout>
);

// The author's article list is a personal page
function AuthorListLayout({ children }) {
  const { userName } = useNouter().params;
  return (
    <Layout authenticatedOnly={false} title={`${upperFirst(userName)}'s articles`}>
      {children}
    </Layout>
  );
}

// Service pages and legacy URLs are under '/articles', public pages are under
// '/:userName/articles'
export function articlesRoute(rootPath) {
  return (
    <>
      <Route path={`${rootPath}`} nest>
        <Switch>
          <Route path="new" component={NewArticleLayout}>
            <ArticleEditorPage />
          </Route>
          <Route path="help" component={HelpLayout}>
            <HelpPage />
          </Route>
          <Route path=":articleId/edit" component={EditArticleLayout}>
            <ArticleEditorPage />
          </Route>
          <Route path=":articleId" component={PublicLayout}>
            <ArticlePage />
          </Route>
          {/* Published articles of all authors (optionally on the '?tag=' topic) */}
          <Route path="/" component={PublicLayout}>
            <ListPage />
          </Route>
        </Switch>
      </Route>
      <Route path={`/:userName/${rootPath}`} nest>
        <Switch>
          <Route path=":articleId" component={PublicLayout}>
            <ArticlePage />
          </Route>
          <Route path="/" component={AuthorListLayout}>
            <ListPage />
          </Route>
        </Switch>
      </Route>
    </>
  );
}
