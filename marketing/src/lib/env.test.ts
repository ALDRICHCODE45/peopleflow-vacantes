import { describe, expect, it } from 'vitest';
import { ConfigError, STAGING_DEFAULTS, loadConfig, parsePublicUrl } from './env';

describe('parsePublicUrl', () => {
  it('accepts an absolute https URL and drops a trailing slash for base URLs', () => {
    expect(parsePublicUrl('PUBLIC_APP_URL', 'https://app.staging.peopleflow.tech/', 'base')).toBe(
      'https://app.staging.peopleflow.tech',
    );
  });

  it('keeps the path and its trailing slash for page URLs', () => {
    expect(
      parsePublicUrl('PUBLIC_TALENT_UPLOAD_URL', 'https://talento.staging.peopleflow.tech/sube-tu-cv/', 'page'),
    ).toBe('https://talento.staging.peopleflow.tech/sube-tu-cv/');
  });

  it('keeps a base path without its trailing slash', () => {
    expect(parsePublicUrl('PUBLIC_APP_URL', 'https://example.com/app/', 'base')).toBe('https://example.com/app');
  });

  it.each(['http://localhost:3000', 'http://127.0.0.1:4321', 'http://[::1]:8080'])(
    'allows http for loopback host %s',
    (value) => {
      expect(parsePublicUrl('PUBLIC_APP_URL', value, 'base')).toBe(value);
    },
  );

  it.each([
    ['plain http on a public host', 'http://app.staging.peopleflow.tech'],
    ['a relative path', '/candidatos'],
    ['a host without scheme', 'app.staging.peopleflow.tech'],
    ['another scheme', 'ftp://app.staging.peopleflow.tech'],
    ['javascript scheme', 'javascript:alert(1)'],
    ['embedded credentials', 'https://user:pass@app.staging.peopleflow.tech'],
    ['a query string on a base URL', 'https://app.staging.peopleflow.tech/?x=1'],
    ['a fragment on a base URL', 'https://app.staging.peopleflow.tech/#top'],
    ['http on a localhost look-alike', 'http://localhost.evil.com'],
  ])('rejects %s', (_label, value) => {
    expect(() => parsePublicUrl('PUBLIC_APP_URL', value, 'base')).toThrow(ConfigError);
  });

  it('names the variable in the error message', () => {
    expect(() => parsePublicUrl('PUBLIC_API_URL', 'http://api.example.com', 'base')).toThrow(/PUBLIC_API_URL/);
  });
});

describe('loadConfig', () => {
  it('falls back to the staging values when a variable is unset or blank', () => {
    expect(loadConfig({ PUBLIC_APP_URL: '  ' })).toEqual(STAGING_DEFAULTS);
  });

  it('documents the staging map from L6/L8', () => {
    expect(STAGING_DEFAULTS).toEqual({
      siteUrl: 'https://staging.peopleflow.tech',
      appUrl: 'https://app.staging.peopleflow.tech',
      talentUploadUrl: 'https://talento.staging.peopleflow.tech/sube-tu-cv/',
      talentPanelUrl: 'https://talento.staging.peopleflow.tech/panel/',
      apiUrl: 'https://api.staging.peopleflow.tech',
    });
  });

  it('reads every PUBLIC_ variable', () => {
    expect(
      loadConfig({
        PUBLIC_SITE_URL: 'http://localhost:4321/',
        PUBLIC_APP_URL: 'http://localhost:3000',
        PUBLIC_TALENT_UPLOAD_URL: 'https://talento.example.com/sube-tu-cv/',
        PUBLIC_TALENT_PANEL_URL: 'https://talento.example.com/panel/',
        PUBLIC_API_URL: 'https://api.example.com/',
      }),
    ).toEqual({
      siteUrl: 'http://localhost:4321',
      appUrl: 'http://localhost:3000',
      talentUploadUrl: 'https://talento.example.com/sube-tu-cv/',
      talentPanelUrl: 'https://talento.example.com/panel/',
      apiUrl: 'https://api.example.com',
    });
  });

  it('reports every invalid variable at once', () => {
    let error: unknown;
    try {
      loadConfig({ PUBLIC_APP_URL: 'http://app.example.com', PUBLIC_API_URL: 'nope' });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(ConfigError);
    expect(String((error as Error).message)).toMatch(/PUBLIC_APP_URL[\s\S]*PUBLIC_API_URL/);
  });
});
