import { Route, Switch } from '../../services/nouter';
import { lazyRetry } from '../../utils/retry-promise';
import Layout from './layout';

const ListPage = lazyRetry(() => import('./list'));
const NewArticlePage = lazyRetry(() => import('./new'));

export function articlesRoute(rootPath) {
  return (
    <Route path={`${rootPath}`} component={Layout} nest>
      <Switch>
        <Route path="new" component={NewArticlePage} />
        <Route path="/" component={ListPage} />
      </Switch>
    </Route>
  );
}
