import { Route, Switch } from '../../services/nouter';
import { lazyRetry } from '../../utils/retry-promise';
import Layout from './layout';

const ListPage = lazyRetry(() => import('./list'));
const ArticleEditorPage = lazyRetry(() => import('./new'));

export function articlesRoute(rootPath) {
  return (
    <Route path={`${rootPath}`} component={Layout} nest>
      <Switch>
        <Route path="new" component={ArticleEditorPage} />
        <Route path=":articleId/edit" component={ArticleEditorPage} />
        <Route path="/" component={ListPage} />
      </Switch>
    </Route>
  );
}
