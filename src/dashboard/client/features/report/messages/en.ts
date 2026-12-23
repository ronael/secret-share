import type { ReportMessages } from "./fr";

export function reportEn(): ReportMessages {
  return {
    title: "A reported link",
    body: "Paste the link someone reports. The page keeps only its id, never the key, and the secret is erased without being opened.",
    field: "Link or message received",
    placeholder: "https://…/#v1.…",
    hint: "A secret link, a status link, or the whole message that contains it.",
    unreadable: "There is no secret link in this text.",
    found: "Secret recognized",
    warning: "Once erased, nobody will be able to open it.",
    erase: "Erase this secret",
    erasing: "Erasing…",
    other: "Another link",
    outcome({ erased, reason }) {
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
