/**
 * Le navigateur intégré d'une application, quand il se trahit : sur iPhone, il ne se dit pas
 * Safari (Chrome et Firefox pour iPhone, eux, le font) ; sur Android, une vue web porte « ; wv) ».
 * Ces navigateurs perdent parfois un fichier téléchargé. Rend la plateforme, pour conseiller
 * son navigateur, ou null quand rien ne le signale.
 */
export function inAppBrowser(userAgent: string): "ios" | "android" | null {
  if (/\b(iPhone|iPad|iPod)\b/.test(userAgent) && !userAgent.includes("Safari/")) return "ios";
  if (userAgent.includes("Android") && userAgent.includes("; wv)")) return "android";
  return null;
}
