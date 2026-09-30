import { Route, Switch } from '../../services/nouter';
import { lazyRetry } from '../../utils/retry-promise';
import Layout from './layout';

const ListPage = lazyRetry(() => import('./list'));
const ArticleEditorPage = lazyRetry(() => import('./new'));
const ArticlePage = lazyRetry(() => import('./view'));

const PublicLayout = ({ children }) => <Layout authenticatedOnly={false}>{children}</Layout>;

export function articlesRoute(rootPath) {
  return (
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
          <ListPage />
        </Route>
      </Switch>
    </Route>
  );
}
