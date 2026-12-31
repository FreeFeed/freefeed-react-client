import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('App startup', () => {
  const appLoaded = vi.fn();
  const autotrackRequested = vi.fn();
  let warn;

  beforeEach(() => {
    appLoaded.mockClear();
    autotrackRequested.mockClear();
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.resetModules();
    document.body.innerHTML = `
      <script></script>
      <div class="startup"><p class="startup__error-text"></p></div>
    `;
    vi.stubGlobal('CUSTOM_CONFIG', {});
    vi.stubGlobal('ga', vi.fn());
    vi.doMock('../../src/app', () => {
      appLoaded();
      return {};
    });
    // Emulate an ad blocker
    vi.doMock('autotrack', () => {
      autotrackRequested();
      throw new Error('blocked');
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.doUnmock('../../src/app');
    vi.doUnmock('autotrack');
    vi.unstubAllGlobals();
  });

  it('should not request autotrack when Google Analytics is not configured', async () => {
    vi.stubGlobal('CONFIG', { analytics: { google: null } });
    await import('../../src/index');
    await vi.waitFor(() => expect(appLoaded).toHaveBeenCalled());
    expect(autotrackRequested).not.toHaveBeenCalled();
  });

  it('should start the app when autotrack is blocked', async () => {
    vi.stubGlobal('CONFIG', { analytics: { google: 'UA-1' } });
    await import('../../src/index');
    await vi.waitFor(() => {
      expect(autotrackRequested).toHaveBeenCalled();
      expect(warn).toHaveBeenCalledWith('Cannot load autotrack:', expect.any(Error));
      expect(appLoaded).toHaveBeenCalled();
    });
    expect(document.querySelector('.startup--has-error')).toBeNull();
  });
});
