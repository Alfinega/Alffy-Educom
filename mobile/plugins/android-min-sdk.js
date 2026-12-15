// The oldest Android EDUCOM installs on: Android 11 (API level 30), as the school asked.
const { withGradleProperties } = require("@expo/config-plugins");

const MIN_SDK = "30";

module.exports = function androidMinSdk(config) {
  return withGradleProperties(config, (cfg) => {
    cfg.modResults = cfg.modResults.filter((p) => !(p.type === "property" && p.key === "android.minSdkVersion"));
    cfg.modResults.push({ type: "property", key: "android.minSdkVersion", value: MIN_SDK });
    return cfg;
  });
};
