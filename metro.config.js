const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Only expo-router's native tabs use expo-symbols, and Atahon has its own tab bar.
// It would add 14 icon fonts to the APK, about 8 MB.
const UNUSED = new Set(['expo-symbols']);

config.resolver.resolveRequest = (context, moduleName, platform) =>
  UNUSED.has(moduleName) ? { type: 'empty' } : context.resolveRequest(context, moduleName, platform);

module.exports = config;
