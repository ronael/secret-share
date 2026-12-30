import type { CompareMessages } from "./fr";

/** Les textes de la comparaison, en anglais. */
export function compareEn(): CompareMessages {
  return {
    title: "Which service should you use to send a password?",
    intro:
      "Here's how Onetime Secret compares with similar services, including ours. You don't have to take our word for it: every answer links to the page where we read it. Pick one of the others if your files are very large, if the link has to last for weeks or open several times, or if you need one that independent experts have checked. With ours, your recipient can try again if the connection drops while the link is opening, and you can {check}.",
    check: "check that what you receive matches the site's source code, which is public",
    table: {
      caption: "Answers checked on {date}",
      corner: "Question",
      kind: "What it is",
    },
    elsewhere: { title: "Also worth knowing", body: "These services aren't in the table, but one of them may suit you." },
    method: {
      title: "How we compared them",
      body: [
        "For each service, we read the website, the documentation and, when it's public, the source code. We didn't test any of the others.",
        "One limit applies to all of them: the email or chat app you send the link with can see it, and could open it if it has no passphrase.",
      ],
    },
    correction: {
      title: "See a mistake?",
      body: "If a service has changed, or if we misread something, write to {email}. We'll check again and correct the table.",
    },
  };
}
