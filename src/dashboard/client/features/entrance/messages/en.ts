import type { EntranceMessages } from "./fr";

export function entranceEn(): EntranceMessages {
  return {
    heading: {
      closed: { lead: "Private entrance.", soft: "Your passkey is the only key." },
      left: { lead: "Session closed.", soft: "Your passkey opens a new one." },
      expired: { lead: "Your session has expired.", soft: "Your passkey opens a new one." },
      creating: { lead: "Create your passkey.", soft: "It will be this dashboard's only key." },
    },
    enter: "Open with my passkey",
    create: "Create my passkey",
    waiting: "Waiting…",
    how: "Keep it in your password manager, or on your device. You only create it once.",
    passkeyName: "Dashboard",
    today: "Today",
    notCreated: "No passkey was created. Try again whenever you like.",
    refusals: {
      cancelled: "Nothing was opened. Is your password manager unlocked? If the passkey is lost, the {command} command, in the project folder, creates another one.",
      unsupported: "This browser cannot use a passkey. Open this page in a recent version of Safari, Chrome, Edge or Firefox.",
      "no-passkey": "This dashboard has no passkey yet. The {command} command, in the project folder, gives the link to create it.",
      "unknown-passkey": "This passkey does not open this dashboard, or no longer does. Try another one, or create one with the {command} command, in the project folder.",
      "link-over": "This link has already been used, or has expired. The {command} command, in the project folder, gives another one.",
      "not-accepted": "The passkey's answer was not accepted, most likely because it took too long. Try again.",
    },
  };
}
