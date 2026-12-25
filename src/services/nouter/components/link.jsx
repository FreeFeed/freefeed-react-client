import { useEvent } from 'react-use-event-hook';
import { forwardRef } from 'react';
import { createPath } from 'history';
import { useNouter } from '../hooks';
import { navigate, withoutQuery } from '../utils';

export const Link = forwardRef(function Link(
  { to: originalTo, as: As = 'a', onClick: passedOnClick, ...props },
  ref,
) {
  const { history } = useNouter();

  let to = originalTo;
  if (typeof originalTo === 'object' && originalTo !== null && !Array.isArray(originalTo)) {
    to = withoutQuery(originalTo);
    if (!to.pathname && history) {
      to = { ...to, pathname: history.location.pathname };
    }
  }

  const href = createHref(to);

  const onClick = useEvent((e) => {
    passedOnClick?.(e);

    // Outside of a Router the browser follows the link
    if (
      !history ||
      isExternalLink(href) ||
      props.target ||
      props.download ||
      e.shiftKey ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      e.button !== 0 ||
      e.defaultPrevented
    ) {
      return;
    }

    e.preventDefault();
    navigate(history, to, 'auto');
  });
  return <As ref={ref} {...props} href={href} onClick={onClick} />;
});

function isExternalLink(to) {
  if (typeof to !== 'string') {
    return false;
  }
  try {
    const url = new URL(to, window.location.href);
    return url.origin !== window.location.origin || url.protocol !== window.location.protocol;
  } catch {
    return false;
  }
}

function createHref(to) {
  return typeof to === 'string' ? to : createPath(to);
}
