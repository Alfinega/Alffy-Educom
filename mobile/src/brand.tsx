import { Image } from "react-native";

/** The official Alffy (Alfinega) emblem, used as EDUCOM's logo for now (from the brand kit on alfinega.com). */
const LOGO = require("../assets/logo.png");

export function BrandLogo({ size = 32 }: { size?: number }) {
  return <Image source={LOGO} style={{ width: size, height: size }} accessibilityIgnoresInvertColors accessible={false} />;
}
