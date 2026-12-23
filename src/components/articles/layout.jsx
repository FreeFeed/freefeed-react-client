/* global CONFIG */
import { Suspense, useEffect } from 'react';
import { useSelector } from 'react-redux';
import { Helmet } from 'react-helmet';

import { useNouter } from '../../services/nouter';
import { Delayed } from '../lazy-component';
import { Throbber } from '../throbber';

const loadingPage = (
  <Delayed>
    <p>
      Loading page... <Throbber />
    </p>
  </Delayed>
);

export default function Layout({ children, authenticatedOnly = true, title = 'Articles' }) {
  const authenticated = useSelector((state) => state.authenticated);
  const { location, navigate } = useNouter();
  useEffect(
    () =>
      void (
        authenticatedOnly &&
        !authenticated &&
        navigate(
          `/signin?back=${encodeURIComponent(location.pathname + location.search + location.hash)}`,
        )
      ),
    [authenticated, authenticatedOnly, navigate, location.hash, location.pathname, location.search],
  );

  if (authenticatedOnly && !authenticated) {
    return null;
  }

  return (
    <div className="content">
      <Helmet
        titleTemplate={`%s - Articles - ${CONFIG.siteTitle}`}
        defaultTitle={`Articles - ${CONFIG.siteTitle}`}
      />
      <div className="box">
        <div className="box-header-timeline" role="heading">
          {title}
        </div>
        <div className="box-body">
          <Suspense fallback={loadingPage}>{children}</Suspense>
        </div>
      </div>
    </div>
  );
}
