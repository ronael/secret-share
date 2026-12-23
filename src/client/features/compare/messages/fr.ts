/**
 * Les textes de la comparaison, en français : la référence des autres langues. Les réponses, elles,
 * sont dans src/project/comparison.ts : une phrase d'ici ne cite donc ni un service, ni un chiffre
 * qu'une correction du tableau rendrait faux.
 */
export function compareFr() {
  return {
    lead: "Les mêmes questions pour tous.",
    soft: "Même là où nous perdons.",
    intro:
      "Ce service sait reprendre une ouverture coupée, et chacun peut comparer le site à son code. D'autres acceptent de plus gros fichiers, gardent un lien plus longtemps, l'ouvrent plusieurs fois, ou publient des audits indépendants.",
    table: {
      /** `{date}` : le jour de la lecture. */
      caption: "C'est nous qui comparons. Chaque réponse mène donc à la page où nous l'avons lue, le {date}.",
      corner: "Question",
      kind: "Ce que c'est",
    },
    elsewhere: { title: "À connaître aussi", body: "Des services proches, que le tableau ne détaille pas." },
    method: {
      title: "Comment nous avons lu",
      body: [
        "Sur les sites, dans les documentations et dans le code public des services. Nous n'avons ouvert aucun compte ni créé aucun secret chez eux\u00a0: rien n'y a été essayé.",
        "«\u00a0Non trouvé\u00a0» veut dire cherché ce jour-là, sans résultat. Et «\u00a0ceux qui ont le lien\u00a0» comprend la messagerie par laquelle vous l'envoyez.",
      ],
    },
    correction: {
      title: "Une erreur\u00a0?",
      /** `{email}` : l'adresse de contact. */
      body: "Un service a changé, ou nous avons mal lu\u00a0? Écrivez à {email}\u00a0: nous rouvrirons la source et corrigerons la réponse.",
    },
  };
}

export type CompareMessages = ReturnType<typeof compareFr>;
