import { Route, Switch } from '../../services/nouter';
import { lazyRetry } from '../../utils/retry-promise';
import Layout from './layout';

const ListPage = lazyRetry(() => import('./list'));

export function articlesRoute(rootPath) {
  return (
    <Route path={`${rootPath}`} component={Layout} nest>
      <Switch>
        <Route path="/" component={ListPage} />
      </Switch>
    </Route>
  );
}
