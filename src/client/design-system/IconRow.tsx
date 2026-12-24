import { type ReactNode, type Ref, useId } from "react";
import { AutoHeight } from "./AutoHeight";
import { cn } from "./cn";
import { Crossfade } from "./Crossfade";
import { DrawnCheck } from "./DrawnCheck";
import { Icon, type IconName } from "./Icon";
import { Swap } from "./Swap";
import { useArrivals } from "./use-arrivals";

/** Ce qui change sur une ligne où l'on peut faire quelque chose. */
export interface RowProgress {
  /** C'est fait : une coche se trace à la place de l'icône. */
  done: boolean;
  /** Pourquoi cela n'a pas abouti : prend la place du texte, et s'annonce aussitôt. */
  error: string | null;
}

export interface IconRowProps {
  icon: IconName;
  title: string;
  titleRef?: Ref<HTMLHeadingElement>;
  /** 3 : la liste a elle-même un titre. */
  level?: 2 | 3;
  text: string;
  /** Absent : la ligne ne fait que dire, et se lit aussi sans JavaScript. */
  progress?: RowProgress;
  /** Son bouton, à droite du titre. */
  action?: ReactNode;
  /** Ce qui se déplie en dessous. */
  children?: ReactNode;
}

/** Une ligne d'une liste, avec son icône : ce que c'est, et le geste qui va avec, s'il y en a un. */
export function IconRow({ icon, title, titleRef, level = 2, text, progress, action, children }: IconRowProps) {
  const Title = level === 2 ? "h2" : "h3";
  const alone = action === undefined;
  const titleId = useId();
  return (
    <li className="py-4 text-[0.9375rem]">
      {/* Sur un téléphone, le texte passe sous le bouton : il a toute la largeur. */}
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3.5 [text-wrap:pretty]">
        <span className="h-5 self-center text-muted-foreground">
          {progress === undefined ? <Icon name={icon} /> : <Mark icon={icon} done={progress.done} />}
        </span>
        <Title
          ref={titleRef}
          id={alone ? undefined : titleId}
          tabIndex={titleRef === undefined ? undefined : -1}
          className={cn("col-start-2 self-center font-medium outline-none", alone && "col-end-4")}
        >
          {title}
        </Title>
        <div className={cn("col-start-2 col-end-4 row-start-2", !alone && "sm:col-end-3")}>
          {progress === undefined ? <p className="pt-1 text-muted-foreground">{text}</p> : <Outcome text={text} error={progress.error} />}
        </div>
        {/* D'une ligne à l'autre, « Copier » ne copie pas la même chose : le bouton se lit avec le titre de la sienne. */}
        {alone ? null : (
          <div role="group" aria-labelledby={titleId} className="col-start-3 row-start-1 sm:row-end-3">
            {action}
          </div>
        )}
      </div>
      {children}
    </li>
  );
}

function Mark({ icon, done }: { icon: IconName; done: boolean }) {
  return <Swap showAlt={done} main={<Icon name={icon} />} alt={<DrawnCheck drawn={done} className="size-5 text-foreground" />} />;
}

function Outcome({ text, error }: { text: string; error: string | null }) {
  const arrivals = useArrivals(error !== null);
  return (
    <AutoHeight>
      <Crossfade id={error === null ? "texte" : `${arrivals} ${error}`} className="pt-1">
        {error === null ? (
          <p className="text-muted-foreground">{text}</p>
        ) : (
          <p role="alert" className="text-danger-text">
            {error}
          </p>
        )}
      </Crossfade>
    </AutoHeight>
  );
}
