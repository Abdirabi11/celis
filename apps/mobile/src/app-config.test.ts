import appConfig from '../app.config';
import packageJson from '../package.json';

const KEYS = ['APP_VARIANT', 'EXPO_PUBLIC_API_URL', 'EAS_PROJECT_ID', 'SITE_URL'] as const;
const before = KEYS.map((key) => [key, process.env[key]] as const);

function build(env: Partial<Record<(typeof KEYS)[number], string>>) {
  for (const key of KEYS) Reflect.deleteProperty(process.env, key);
  Object.assign(process.env, env);
  return appConfig({ config: {} } as Parameters<typeof appConfig>[0]);
}

afterAll(() => {
  for (const [key, value] of before) if (value !== undefined) process.env[key] = value;
});

test('each variant is an app of its own', () => {
  const url = { EXPO_PUBLIC_API_URL: 'https://api.example.com', SITE_URL: 'https://celis.example' };
  expect(build({}).android?.package).toBe('so.celis.app.dev');
  expect(build({ APP_VARIANT: 'preview', ...url }).android?.package).toBe('so.celis.app.preview');
  expect(build({ APP_VARIANT: 'production', ...url })).toMatchObject({
    android: { package: 'so.celis.app', allowBackup: false },
    ios: { bundleIdentifier: 'so.celis.app' },
  });
});

test('refuses builds for other people without a safe API address', () => {
  expect(() => build({ APP_VARIANT: 'production' })).toThrow('EXPO_PUBLIC_API_URL');
  expect(() =>
    build({ APP_VARIANT: 'preview', EXPO_PUBLIC_API_URL: 'http://api.example.com' }),
  ).toThrow('https://');
  expect(() => build({ APP_VARIANT: 'prod' })).toThrow('APP_VARIANT');
});

test('asks for updates only when there is an EAS project', () => {
  expect(build({}).updates).toEqual({ enabled: false });
  expect(build({ EAS_PROJECT_ID: 'abc' }).updates).toMatchObject({
    url: 'https://u.expo.dev/abc',
  });
});

test('only the developer menu may draw over other apps', () => {
  const overlay = 'android.permission.SYSTEM_ALERT_WINDOW';
  expect(build({}).android?.blockedPermissions).not.toContain(overlay);
  const url = 'https://api.example.com';
  expect(
    build({ APP_VARIANT: 'production', EXPO_PUBLIC_API_URL: url, SITE_URL: url }).android
      ?.blockedPermissions,
  ).toContain(overlay);
});

test('opens listings and the link of the sign-in email', () => {
  const config = build({ SITE_URL: 'https://celis.example' });
  expect(config.scheme).toEqual(['celis-dev', 'celis']);
  expect(config.ios?.associatedDomains).toEqual(['applinks:celis.example']);
  expect(config.android?.intentFilters).toMatchObject([
    {
      autoVerify: true,
      data: [
        { scheme: 'https', host: 'celis.example', path: '/auth/email' },
        { scheme: 'https', host: 'celis.example', pathPrefix: '/listing/' },
        { pathPrefix: '/so/listing/' },
        { pathPrefix: '/en/listing/' },
        { pathPrefix: '/ar/listing/' },
      ],
    },
  ]);
  // Phones only trust https links.
  expect(build({ SITE_URL: 'http://localhost:3001' }).android?.intentFilters).toBeUndefined();
});

test('packages without their native half are not dependencies of ours', () => {
  for (const name of packageJson.expo.autolinking.exclude) {
    expect(packageJson.dependencies).not.toHaveProperty([name]);
  }
});

test('may use the camera for photos, and never the microphone', () => {
  const plugins = build({}).plugins ?? [];
  const picker = plugins.find((plugin) => plugin[0] === 'expo-image-picker');
  expect(picker?.[1]).toMatchObject({ microphonePermission: false });
});
