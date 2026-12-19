import { useInView } from "motion/react";
import { useRef, useState } from "react";
import { projectConfig } from "../../../../project/config/index";
import { TEXT_CIPHERTEXT_BYTES } from "../../../../shared/layout";
import { formatBytes, formatDuration } from "../../../core/format";
import { CipherText } from "../../../design-system/CipherText";
import { randomGlyphs } from "../../../design-system/glyphs";
import { Heading } from "../../../design-system/Heading";
import { Icon, type IconName } from "../../../design-system/Icon";
import { Reveal } from "./Reveal";

const NEVER: readonly string[] = [
  "Le secret en clair",
  "Le nom, le type et la taille exacte d'un fichier",
  "La clé, qui reste dans le lien",
  "La phrase de passe, s'il y en a une",
];

const LIMITS: readonly { icon: IconName; title: string; body: string }[] = [
  {
    icon: "laptop",
    title: "Un appareil infecté",
    body: "Un logiciel espion sur votre ordinateur ou sur celui du destinataire voit ce qui s'affiche. Aucun chiffrement n'y peut rien.",
  },
  {
    icon: "link",
    title: "Un lien intercepté",
    body: "Qui ouvre le lien en premier lit le secret. Le destinataire le saura, car il trouvera un lien déjà utilisé. Une phrase de passe, donnée autrement, ferme cette porte.",
  },
  {
    icon: "shield",
    title: "Le code servi à chaque visite",
    body: "Le chiffrement dépend du code que le site envoie à chaque visite. Ce code est public et comparé chaque jour à la version en ligne, mais une version piégée servie à une seule personne passerait inaperçue.",
  },
  {
    icon: "server",
    title: "Les traces de connexion",
    body: "Comme tout hébergeur, Cloudflare voit des adresses IP et des horaires. Le service n'en garde rien, et le contenu reste illisible pour tous.",
  },
];

/** Ce que garde le serveur, montré tel quel, puis ce que le chiffrement ne peut pas faire. */
export function ServerSection() {
  const record = useRef<HTMLDListElement>(null);
  const seen = useInView(record, { once: true, margin: "0px 0px -20% 0px" });
  const [values] = useState(() => ({ id: randomGlyphs(22), hash: randomGlyphs(43) }));

  const rows: readonly { label: string; value: string; note: string }[] = [
    { label: "identifiant", value: values.id, note: "Tiré au hasard. Il ne dit rien du contenu." },
    { label: "empreinte", value: `${values.hash.slice(0, 22)}…`, note: "Prouve qu'on détient le lien, sans le révéler." },
    {
      label: "contenu",
      value: formatBytes(TEXT_CIPHERTEXT_BYTES),
      note: "Chiffrés. Sans la clé, du bruit.",
    },
    { label: "essais", value: String(projectConfig.limits.openAttempts), note: "Pour la phrase de passe, avant effacement." },
    { label: "expiration", value: formatDuration(projectConfig.ttl.defaultSeconds), note: "Passé ce délai, tout est effacé." },
  ];

  return (
    <section aria-labelledby="serveur-titre" className="px-3 sm:px-4">
      <div className="ink-surface mx-auto w-full max-w-[82rem] rounded-[2rem] px-5 py-20 sm:rounded-[2.5rem] sm:px-10 lg:px-16 lg:py-28">
        <Reveal>
          <Heading
            id="serveur-titre"
            level={2}
            size="heading"
            tone="ink"
            lead="Volé, le stockage ne livre que du bruit."
            soft="Voici tout ce qu'il garde d'un secret."
            className="max-w-[44rem]"
          />
        </Reveal>

        <div className="mt-14 grid gap-12 lg:grid-cols-[1.25fr_1fr] lg:gap-16">
          <Reveal>
            <figure className="rounded-[22px] bg-ink-raised p-5 shadow-[inset_0_0_0_1px_var(--ink-border)] sm:p-7">
              <figcaption className="flex items-center gap-2 text-sm text-ink-muted">
                <Icon name="server" className="size-4" />
                Une fiche, telle qu'elle est stockée
              </figcaption>
              <dl ref={record} className="mt-6 grid gap-5">
                {rows.map((row) => (
                  <div key={row.label} className="grid gap-1 sm:grid-cols-[7.5rem_1fr] sm:gap-4">
                    <dt className="font-mono text-[0.8125rem] text-ink-muted">{row.label}</dt>
                    <dd className="min-w-0">
                      <p className="font-mono text-[0.875rem] break-all text-ink-foreground">
                        {seen ? <CipherText text={row.value} mode="decipher" /> : <span className="invisible">{row.value}</span>}
                      </p>
                      <p className="mt-0.5 text-sm text-ink-muted">{row.note}</p>
                    </dd>
                  </div>
                ))}
              </dl>
            </figure>
          </Reveal>

          <Reveal delay={0.1}>
            <h3 className="text-lg font-medium text-ink-foreground">Ce qu'il ne voit jamais</h3>
            <ul className="mt-5 grid gap-3.5">
              {NEVER.map((item) => (
                <li key={item} className="flex items-start gap-3 text-ink-foreground/90">
                  <Icon name="eye-off" className="mt-0.5 size-5 text-ink-muted" />
                  {item}
                </li>
              ))}
            </ul>
            <p className="mt-8 text-sm leading-relaxed text-ink-muted">
              Même avec un accès complet au serveur et à son stockage, ces fiches ne permettent de lire aucun secret.
            </p>
          </Reveal>
        </div>

        <div className="mt-24 border-t border-ink-border pt-14 lg:mt-28">
          <Reveal>
            <h3 className="text-heading text-ink-foreground">
              Ses limites, <span className="text-ink-muted">sans détour.</span>
            </h3>
          </Reveal>
          <div className="mt-10 grid gap-x-12 gap-y-10 sm:grid-cols-2">
            {LIMITS.map((limit, index) => (
              <Reveal key={limit.title} delay={index * 0.06}>
                <Icon name={limit.icon} className="size-5 text-ink-muted" />
                <h4 className="mt-4 font-medium text-ink-foreground">{limit.title}</h4>
                <p className="mt-2 text-ink-muted">{limit.body}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
