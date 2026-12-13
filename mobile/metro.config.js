// Expo's default Metro config already understands npm workspaces, so brain/ resolves like any package.
const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// The web app uses a slightly newer React than this Expo SDK, so the two sit in different node_modules.
// Make every import of react in the mobile bundle (including from react-native at the repo root) use mobile's copy.
const ownReact = path.dirname(require.resolve("react/package.json", { paths: [__dirname] }));
const upstream = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === "react" || moduleName.startsWith("react/") || moduleName === "react-dom" || moduleName.startsWith("react-dom/")) {
    return context.resolveRequest({ ...context, originModulePath: path.join(ownReact, "..", "..", "package.json") }, moduleName, platform);
  }
  return (upstream ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
