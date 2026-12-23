import type { ReportMessages } from "./fr";

export function reportEn(): ReportMessages {
  const answered = "their secret can still be opened: tell them to erase it with their status link, and to change what it contained.";
  return {
    title: "A reported link",
    body: "Paste the link someone reports. The page keeps only its id, never the key, and everything is erased without being opened.",
    field: "Link or message received",
    placeholder: "https://…/#v1.…",
    hint: "A secret, status or request link, or the whole message that contains it.",
    unreadable: "There is no such link in this text.",
    found: { secret: "Secret recognized", request: "Secret request recognized" },
    warning: {
      secret: "Once erased, nobody will be able to open it.",
      request: "Once erased, nobody will be able to answer it. A secret already sent as an answer can still be opened.",
    },
    erase: { secret: "Erase this secret", request: "Erase this request" },
    erasing: "Erasing…",
    other: "Another link",
    outcome(kind, { erased, reason }) {
      if (kind === "request" || reason === "cancelled") {
        if (erased) return { lead: "Request erased.", body: `Its link can no longer be used to answer, and you can tell the person who reported it. If they had already answered, ${answered}` };
        if (reason === "cancelled") return { lead: "The request is already cancelled.", body: `The person who made it cancelled it, or you had already erased it. If the person reporting it had answered, ${answered}` };
        if (reason === "expired") return { lead: "Nothing to do, the request expired.", body: "The service had already erased it on time." };
        return { lead: "No request with this id.", body: "It never existed, or it has been gone for more than 30\u00a0days." };
      }
      if (erased) return { lead: "Erased, without being read.", body: "The link now leads nowhere. You can answer the person who reported it." };
      switch (reason) {
        case "opened":
          return { lead: "Too late, it was already opened.", body: "Nobody else can read it, and the service erases its content." };
        case "unreceived":
          return { lead: "It was opened, then erased.", body: "The page that opened it did not receive everything, and the time to try again has passed." };
        case "expired":
          return { lead: "Nothing to do, it expired.", body: "The service had already erased it on time, and nobody had read it." };
        case "withdrawn":
          return { lead: "Nothing to do, it is already erased.", body: "The person who created it erased it themselves." };
        case "attempts":
          return { lead: "Nothing to do, it is already destroyed.", body: "That happened after too many attempts, or because you had already erased it." };
        case null:
          return { lead: "No secret with this id.", body: "It never existed, or it has been gone for more than 30\u00a0days." };
      }
    },
  };
}
