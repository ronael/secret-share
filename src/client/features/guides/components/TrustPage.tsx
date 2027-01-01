import { isPublished, projectConfig } from "../../../../project/config/index";
import { apiPaths } from "../../../../shared/protocol";
import { Slab } from "../../../design-system/Slab";
import { Template } from "../../../design-system/Template";
import { useLocale, useMessages } from "../../../i18n/context";
import { guidesMessages } from "../messages";
import { Cases, Guide, GuideSection, PageLink, Source, Steps } from "./Guide";

/** Le nom que l'onglet Réseau donne à une requête : la fin de son adresse. */
const rowOf = (path: string) => <Literal>{path.slice(path.lastIndexOf("/") + 1)}</Literal>;

/** « Peut-on faire confiance à un site de liens à usage unique ? » : quoi regarder soi-même, et ce que personne ne peut vérifier. */
export function TrustPage() {
  const { title, answer, intro, imitators, address, network, code, limits, promises, keeper, otherwise } = useMessages(guidesMessages).trust;
  const compare = isPublished("compare") ? <Template text={address.compare.text} slots={{ link: <PageLink name="compare" label={address.compare.label} /> }} /> : null;
  return (
    <Guide title={title} answer={answer} intro={intro}>
      <GuideSection id="adresse" title={imitators.title}>
        <p>
          <Template text={imitators.body} slots={{ fake: <Source {...imitators.fake} />, domain: <Literal>{projectConfig.domain}</Literal> }} />
        </p>
      </GuideSection>
      <GuideSection id="diese" title={address.title}>
        <LinkParts {...address.parts} />
        {address.body.map((paragraph) => (
          <p key={paragraph}>
            <Template text={paragraph} slots={{ rule: <Source {...address.rule} />, compare }} />
          </p>
        ))}
      </GuideSection>
      <GuideSection id="reseau" title={network.title}>
        <p>{network.intro}</p>
        <Steps>{network.steps}</Steps>
        <p>{network.expected}</p>
        <p>
          <Template text={network.ours} slots={{ row: rowOf(apiPaths.newText), service: rowOf(apiPaths.service) }} />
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
          <Template text={keeper.body} slots={{ legal: <PageLink name="legal" label={keeper.legal} /> }} />
          {projectConfig.supportUrl === null ? null : ` ${keeper.support}`}
        </p>
      </GuideSection>
      <GuideSection id="autrement" title={otherwise.title}>
        <p>{otherwise.body}</p>
      </GuideSection>
    </Guide>
  );
}

/** Ce qui se lit à l'écran, lettre pour lettre. */
function Literal({ children }: { children: string }) {
  return (
    <code translate="no" className="font-mono text-[0.9375em] text-foreground">
      {children}
    </code>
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
