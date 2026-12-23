import { projectConfig } from "../../../../project/config/index";
import { Disclosure } from "../../../design-system/Disclosure";
import { Template } from "../../../design-system/Template";
import { useMessages } from "../../../i18n/context";
import { openMessages } from "../messages";

/**
 * Pour qui reçoit un lien sans connaître le service : ce qu'il est, ce qu'il ne garantit
 * pas (qui l'envoie), et comment reconnaître la vraie page. Replié : la plupart savent déjà
 * qui leur écrit. `asked` : c'est la réponse à sa propre demande, et l'on se demande de qui elle est.
 */
export function LinkHelp({ asked }: { asked: boolean }) {
  const messages = useMessages(openMessages);
  const t = asked ? messages.answerHelp : messages.help;
  const address = (
    <span className="font-mono text-[0.875em] whitespace-nowrap text-foreground">{`https://${projectConfig.domain}/`}</span>
  );
  return (
    <div className="pt-8 sm:pt-10">
      <Disclosure question={t.question}>
        <div className="grid gap-5 pt-4 pb-1 text-[0.9375rem] text-muted-foreground [text-wrap:pretty]">
          <p>{t.intro}</p>
          <dl className="grid gap-4">
            {t.points.map((point) => (
              <div key={point.term}>
                <dt className="font-medium text-foreground">{point.term}</dt>
                <dd className="mt-1">
                  <Template text={point.text} slots={{ address }} />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </Disclosure>
    </div>
  );
}
