/**
 * Extensions de programmes, de scripts, d'images disque et de documents à macros :
 * ouverts sans méfiance, ils agissent sur l'appareil. Un lien de secret est un bon
 * déguisement pour en envoyer un ; le destinataire est prévenu avant d'enregistrer.
 */
const PROGRAM_EXTENSIONS: ReadonlySet<string> = new Set([
  // Windows
  "exe", "msi", "msix", "appx", "bat", "cmd", "com", "scr", "pif", "cpl", "hta", "lnk", "reg",
  "js", "jse", "vbs", "vbe", "wsf", "wsh", "ps1", "psm1",
  // macOS, Linux, Android, Java
  "app", "pkg", "dmg", "command", "sh", "apk", "jar",
  // Images disque et documents à macros
  "iso", "img", "vhd", "vhdx", "docm", "xlsm", "pptm",
]);

export function isProgram(name: string): boolean {
  const dot = name.lastIndexOf(".");
  return dot >= 0 && PROGRAM_EXTENSIONS.has(name.slice(dot + 1).toLowerCase());
}
