import type { CompareMessages } from "./fr";

/** Les textes de la comparaison, en anglais. */
export function compareEn(): CompareMessages {
  return {
    lead: "The same questions for everyone.",
    soft: "Even where we lose.",
    intro:
      "This service can resume an opening that was cut off, and anyone can compare the site with its code. Others take bigger files, keep a link longer, open it several times, or publish independent audits.",
    table: {
      caption: "We are the ones comparing, so every answer links to the page where we read it, on {date}.",
      corner: "Question",
      kind: "What it is",
    },
    elsewhere: { title: "Also worth knowing", body: "Similar services that the table does not cover in detail." },
    method: {
      title: "How we read them",
      body: [
        "On the services' websites, in their documentation and in their public code. We opened no account and created no secret there: nothing was tried on them.",
        "“Not found” means looked for that day, without result. And “whoever has the link” includes the messaging app you send it through.",
      ],
    },
    correction: {
      title: "A mistake?",
      body: "Has a service changed, or did we misread something? Write to {email}: we will reopen the source and correct the answer.",
    },
  };
}
