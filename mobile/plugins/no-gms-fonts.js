// Stops AndroidX EmojiCompat from starting at launch. It asks Google Play
// Services for its emoji font, which ties the app's process to the Play
// Services font provider: whenever Play Services restarts (common when the
// camera or microphone starts, or under memory pressure), Android kills
// EDUCOM with it ("DEPENDENCY DIED"). Emoji still show with the system font.
const { withAndroidManifest } = require("@expo/config-plugins");

module.exports = function noGmsFonts(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest.$ = manifest.$ || {};
    manifest.$["xmlns:tools"] = "http://schemas.android.com/tools";
    const app = manifest.application[0];
    app.provider = app.provider || [];
    let startup = app.provider.find((p) => p.$["android:name"] === "androidx.startup.InitializationProvider");
    if (!startup) {
      startup = {
        $: {
          "android:name": "androidx.startup.InitializationProvider",
          "android:authorities": "${applicationId}.androidx-startup",
          "android:exported": "false",
          "tools:node": "merge",
        },
      };
      app.provider.push(startup);
    }
    startup["meta-data"] = (startup["meta-data"] || []).filter(
      (m) => m.$["android:name"] !== "androidx.emoji2.text.EmojiCompatInitializer",
    );
    startup["meta-data"].push({
      $: { "android:name": "androidx.emoji2.text.EmojiCompatInitializer", "tools:node": "remove" },
    });
    return cfg;
  });
};
