import { projectConfig } from "../../../../project/config/index";
import { apiPaths } from "../../../../shared/protocol";
import { IN_PLACE } from "../../../core/links";
import { Slab } from "../../../design-system/Slab";
import { Template } from "../../../design-system/Template";
import { TEXT_LINK } from "../../../design-system/text-link";
import { useLocale, useMessages } from "../../../i18n/context";
import { guidesMessages } from "../messages";
import { Cases, Guide, GuideSection, Source, Steps } from "./Guide";

/** Le nom que l'onglet Réseau donne à l'envoi d'un texte : la fin de son adresse. */
const SENT_ROW = apiPaths.newText.slice(apiPaths.newText.lastIndexOf("/") + 1);

/** « Peut-on faire confiance à un site de liens à usage unique ? » : quoi regarder soi-même, et ce que personne ne peut vérifier. */
export function TrustPage() {
  const locale = useLocale();
  const { title, answer, intro, address, network, code, limits, promises, keeper, otherwise } = useMessages(guidesMessages).trust;
  return (
    <Guide title={title} answer={answer} intro={intro}>
      <GuideSection id="diese" title={address.title}>
        <LinkParts {...address.parts} />
        {address.body.map((paragraph) => (
          <p key={paragraph}>
            <Template text={paragraph} slots={{ rule: <Source {...address.rule} /> }} />
          </p>
        ))}
      </GuideSection>
      <GuideSection id="reseau" title={network.title}>
        <p>{network.intro}</p>
        <Steps>{network.steps}</Steps>
        <p>{network.expected}</p>
        <p>
          <Template text={network.ours} slots={{ row: <code className="font-mono text-[0.9375em] text-foreground">{SENT_ROW}</code> }} />
        </p>
      </GuideSection>
      <PublishedCode {...code} />
      <GuideSection id="limites" title={limits.title}>
        {limits.body.map((paragraph) => (
          <p key={paragraph}>
            <Template text={paragraph} slots={{ mozilla: <Source {...limits.mozilla} />, webcat: <Source {...limits.webcat} /> }} />
          </p>
        ))}
      </GuideSection>
      <GuideSection id="promesses" title={promises.title}>
        <Cases>
          {promises.items.map((each) => (
            <Template key={each} text={each} slots={{ requests: <Source {...promises.requests} /> }} />
          ))}
        </Cases>
      </GuideSection>
      <GuideSection id="editeur" title={keeper.title}>
        <p>
          <Template
            text={keeper.body}
            slots={{
              legal: (
                <a href={projectConfig.pages.legal[locale].path} {...IN_PLACE} className={TEXT_LINK}>
                  {keeper.legal}
                </a>
              ),
            }}
          />
        </p>
      </GuideSection>
      <GuideSection id="autrement" title={otherwise.title}>
        <p>{otherwise.body}</p>
      </GuideSection>
    </Guide>
  );
}

/** Un lien coupé au « # » : ce que reçoit le site, et ce que garde le navigateur. La fin est inventée, et n'ouvre rien. */
function LinkParts({ sent, kept }: { sent: string; kept: string }) {
  return (
    <Slab variant="inset" className="mb-2 px-5 py-4.5">
      <dl className="flex flex-wrap gap-y-4 text-sm">
        <div>
          <dt className="text-ink-muted">{sent}</dt>
          <dd translate="no" className="mt-1 font-mono text-ink-muted">
            https://{projectConfig.domain}/
          </dd>
        </div>
        <div>
          <dt className="text-ink-foreground">{kept}</dt>
          <dd translate="no" className="mt-1 font-mono text-ink-foreground">
            #v1.q7YxT2mB…Kd93nRw8
          </dd>
        </div>
      </dl>
    </Slab>
  );
}

/** Seulement si le code est publié : c'est ce que dit cette partie. */
function PublishedCode({ title, body, source, daily, visit }: { title: string; body: readonly string[]; source: string; daily: string; visit: string }) {
  const locale = useLocale();
  const { sourceUrl, evidence } = projectConfig;
  if (sourceUrl === null) return null;
  const slots = {
    source: <Source href={sourceUrl} label={source} />,
    daily: <Source href={`${sourceUrl}/actions/workflows/${evidence.dailyCheck}`} label={daily} />,
    visit: <Source href={`${sourceUrl}/blob/main/${evidence.visitCheck[locale]}`} label={visit} />,
  };
  return (
    <GuideSection id="code" title={title}>
      {body.map((paragraph) => (
        <p key={paragraph}>
          <Template text={paragraph} slots={slots} />
        </p>
      ))}
    </GuideSection>
  );
}
