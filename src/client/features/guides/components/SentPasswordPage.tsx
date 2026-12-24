import { isPublished } from "../../../../project/config/index";
import { Template } from "../../../design-system/Template";
import { useMessages } from "../../../i18n/context";
import { guidesMessages } from "../messages";
import { ChannelTable } from "./ChannelTable";
import { Cases, Guide, GuideSection, PageLink, Source, Steps } from "./Guide";

/** « Peut-on envoyer un mot de passe par mail ? » : ce que disent les services eux-mêmes, puis ce qu'on peut faire. */
export function SentPasswordPage() {
  const { title, intro, table, already, instead, useless } = useMessages(guidesMessages).sentPassword;
  const others = isPublished("compare") ? <PageLink name="compare" label={instead.others} /> : instead.others;
  return (
    <Guide title={title} intro={intro}>
      <ChannelTable {...table} />
      <GuideSection id="deja-envoye" title={already.title}>
        <p>{already.body}</p>
      </GuideSection>
      <GuideSection id="a-la-place" title={instead.title}>
        <Steps>
          {instead.steps.map((step) => (
            <Template key={step} text={step} slots={{ authority: <Source {...instead.authority} />, ncsc: <Source {...instead.ncsc} />, others }} />
          ))}
        </Steps>
      </GuideSection>
      <GuideSection id="inutile" title={useless.title}>
        <Cases>
          {useless.cases.map((each) => (
            <Template key={each} text={each} slots={{ signal: <Source {...useless.signal} />, scams: <Source {...useless.scams} /> }} />
          ))}
        </Cases>
      </GuideSection>
    </Guide>
  );
}
