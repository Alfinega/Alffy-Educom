/* SMS credits (C-EDU-105). Pure, so it is unit-tested. One SMS holds 160 plain characters (153 each when split). Letters outside the
   GSM alphabet, such as Arabic or some accents, make the whole message Unicode: 70 characters (67 each when split). Translated
   messages are counted the way they are billed. */
const GSM = /^[A-Za-z0-9 \r\n@£$¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ!"#¤%&'()*+,\-./:;<=>?¡ÄÖÑÜ§¿äöñüà^{}\\[~\]|€]*$/;
export const smsCredits = (body: string) => {
  const [one, part] = GSM.test(body) ? [160, 153] : [70, 67];
  return body.length <= one ? 1 : Math.ceil(body.length / part);
};
