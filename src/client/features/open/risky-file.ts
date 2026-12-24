import { trimEndWhere } from "../../../shared/trim-end";

/**
 * Fichiers qui agissent sur l'appareil dès qu'on les ouvre : programmes, scripts,
 * raccourcis, réglages, images disque, documents à macros, pages web et images SVG,
 * qui portent aussi des scripts. Un lien de secret est un bon déguisement pour en
 * envoyer un ; le destinataire est prévenu avant d'enregistrer. La liste part de celle
 * que Gmail refuse en pièce jointe.
 */
const RISKY_EXTENSIONS: ReadonlySet<string> = new Set(
  `
  exe ex ex_ com scr pif bat cmd msi msix msixbundle msp mst msu appx appxbundle appinstaller application appref-ms
  dll sys ocx drv cpl lib vxd nsh cab hta chm hlp lnk url scf reg inf ins isp msc jnlp gadget
  js jse mjs vb vbs vbe ws wsf wsh wsc sct shb shs ps1 psm1 psd1 ps1xml psc1
  settingcontent-ms library-ms search-ms searchconnector-ms diagcab diagcfg diagpkg xll

  app pkg mpkg dmg sparseimage xip command tool terminal scpt scptd applescript workflow action
  mobileconfig webloc inetloc fileloc prefpane kext

  sh bash zsh csh tcsh ksh fish run desktop appimage deb rpm snap flatpak flatpakref
  py pyw pyc pyz pl rb php lua jar class apk apks xapk ipa

  iso img vhd vhdx

  docm dotm xlsm xltm xlam xlsb pptm potm ppsm ppam sldm ade adp mdb mde accdb accde one
  doc dot xls xlt xla ppt pot pps ppa

  html htm xhtml xht shtml mht mhtml svg svgz
  `
    .trim()
    .split(/\s+/),
);

/**
 * L'extension d'un fichier, en minuscules, ou rien. Un espace ou un caractère invisible n'y compte
 * pas : il peut disparaître à l'enregistrement.
 */
export function visibleExtension(name: string): string {
  const visible = trimEndWhere(name.replace(/[\s\p{Default_Ignorable_Code_Point}]/gu, ""), (character) => character === ".");
  const dot = visible.lastIndexOf(".");
  return dot < 0 ? "" : visible.slice(dot + 1).toLowerCase();
}

/** L'extension qui rend un fichier risqué, « exe » par exemple ; null s'il ne l'est pas. */
export function riskyExtension(name: string): string | null {
  const extension = visibleExtension(name);
  return RISKY_EXTENSIONS.has(extension) ? extension : null;
}

export function isRiskyFile(name: string): boolean {
  return riskyExtension(name) !== null;
}
