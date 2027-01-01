const { getDefaultConfig } = require('expo/metro-config');

const { expo } = require('./package.json');

/**
 * Expo finds the pnpm workspace by itself: it watches the shared packages (`watchFolders`),
 * follows pnpm's links and reads `exports` maps. The isolated node_modules stay (ADR-0022).
 */
const config = getDefaultConfig(__dirname);

/**
 * pnpm installs these because expo-router could use them; we do not. Their native half is left
 * out of the app (`expo.autolinking.exclude`), so their JavaScript must be missing too: Nitro
 * loads Worklets when it finds it, and that fails without the native half. To use one of them,
 * add it to the dependencies with `expo install` and take it off the list.
 */
const unused = new Set(expo.autolinking.exclude);

const { resolveRequest } = config.resolver;
config.resolver.resolveRequest = (context, name, platform) => {
  if (unused.has(name)) return { type: 'empty' };
  return (resolveRequest ?? context.resolveRequest)(context, name, platform);
};

module.exports = config;
