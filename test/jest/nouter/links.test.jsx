import { fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory } from 'history';
import userEvent from '@testing-library/user-event';
import { Link, Route, Router, Switch } from '../../../src/services/nouter';

describe('Nouter: Link test', () => {
  describe('should follow links', () => {
    let history, page;
    beforeAll(() => {
      history = createMemoryHistory();
      page = (
        <Router history={history}>
          <main>
            <div>Header</div>
            <ul>
              <li>
                <Link to="/">Index</Link>
              </li>
              <li>
                <Link to="/foo">Foo</Link>
              </li>
              <li>
                <Link to="/bar">Bar</Link>
              </li>
            </ul>
            <Switch>
              <Route name="index" path="/">
                <div>Index page</div>
              </Route>
              <Route name="foo" path="/foo">
                <div>Foo page</div>
              </Route>
              <Route name="bar" path="/bar">
                <div>Bar page</div>
              </Route>
              <Route path="*">
                <div>Page not found</div>
              </Route>
            </Switch>
            <div>Footer</div>
          </main>
        </Router>
      );
    });

    it('should show index page at first', () => {
      render(page);
      expect(screen.getByText('Index page')).toBeDefined();
    });

    it('should show pages after clicking links', async () => {
      render(page);

      await userEvent.click(screen.getByText('Foo'));
      expect(screen.getByText('Foo page')).toBeDefined();

      await userEvent.click(screen.getByText('Bar'));
      expect(screen.getByText('Bar page')).toBeDefined();

      await userEvent.click(screen.getByText('Index'));
      expect(screen.getByText('Index page')).toBeDefined();
    });
  });

  it('should leave the navigation to the browser outside of a Router', () => {
    let prevented;
    render(
      // The wrapper stops jsdom from trying to navigate
      <div
        onClick={(e) => {
          prevented = e.defaultPrevented;
          e.preventDefault();
        }}
      >
        <Link to="/foo">Foo</Link>
      </div>,
    );
    expect(screen.getByText('Foo')).toHaveAttribute('href', '/foo');
    expect(() => fireEvent.click(screen.getByText('Foo'))).not.toThrow();
    expect(prevented).toBe(false);
  });

  it.each(['https://example.com/page', '//example.com/page', 'mailto:user@example.com'])(
    'should leave external link %j to the browser without mutating history',
    (to) => {
      const history = createMemoryHistory({ initialEntries: ['/start/page'] });
      const initialLocation = history.location;
      const listener = vi.fn();
      history.listen(listener);
      let prevented;

      render(
        <div
          onClick={(e) => {
            prevented = e.defaultPrevented;
            e.preventDefault();
          }}
        >
          <Router history={history}>
            <Link to={to}>External</Link>
          </Router>
        </div>,
      );

      const link = screen.getByText('External');
      expect(link).toHaveAttribute('href', to);
      fireEvent.click(link);
      expect(prevented).toBe(false);
      expect(listener).not.toHaveBeenCalled();
      expect(history.location).toBe(initialLocation);
    },
  );

  it.each([
    [
      'same-origin absolute URL',
      `${window.location.origin}/foo?a=1#h`,
      `${window.location.origin}/foo?a=1#h`,
      { pathname: '/foo', search: '?a=1', hash: '#h' },
    ],
    [
      'object destination with query and hash',
      { pathname: '/foo', query: { a: '1', b: ['2', '3'] }, hash: '#h' },
      '/foo?a=1&b=2&b=3#h',
      { pathname: '/foo', search: '?a=1&b=2&b=3', hash: '#h' },
    ],
    [
      'relative path',
      'next?x=1',
      'next?x=1',
      { pathname: '/start/next', search: '?x=1', hash: '' },
    ],
  ])('should navigate internally for %s', (_label, to, expectedHref, expectedLocation) => {
    const history = createMemoryHistory({ initialEntries: ['/start/page'] });
    let prevented;

    render(
      <div
        onClick={(e) => {
          prevented = e.defaultPrevented;
          e.preventDefault();
        }}
      >
        <Router history={history}>
          <Link to={to}>Internal</Link>
        </Router>
      </div>,
    );

    const link = screen.getByText('Internal');
    expect(link).toHaveAttribute('href', expectedHref);
    fireEvent.click(link);
    expect(prevented).toBe(true);
    expect(history.action).toBe('PUSH');
    expect(history.index).toBe(1);
    expect(history.location).toMatchObject(expectedLocation);
  });

  it.each([
    ['root-relative path', '/foo?a=1#h', '/foo?a=1#h'],
    [
      'same-origin absolute URL',
      `${window.location.origin}/foo?a=1#h`,
      `${window.location.origin}/foo?a=1#h`,
    ],
    ['object missing pathname', { query: { a: '1' }, hash: '#h' }, '/foo?a=1#h'],
  ])(
    'should replace history when clicking a link to the current location (%s)',
    (_label, to, expectedHref) => {
      const history = createMemoryHistory({ initialEntries: ['/foo?a=1#h'] });
      let prevented;

      render(
        <div
          onClick={(e) => {
            prevented = e.defaultPrevented;
            e.preventDefault();
          }}
        >
          <Router history={history}>
            <Link to={to}>Same</Link>
          </Router>
        </div>,
      );

      const link = screen.getByText('Same');
      expect(link).toHaveAttribute('href', expectedHref);
      fireEvent.click(link);
      expect(prevented).toBe(true);
      expect(history.action).toBe('REPLACE');
      expect(history.index).toBe(0);
      expect(history.location).toMatchObject({ pathname: '/foo', search: '?a=1', hash: '#h' });
    },
  );
});
