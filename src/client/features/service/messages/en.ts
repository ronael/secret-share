import { nextUtcDay } from "../../../../shared/day";
import type { Format } from "../../../i18n/format";
import type { ServiceMessages } from "./fr";

export function serviceEn(f: Format): ServiceMessages {
  const midnight = () => f.time(nextUtcDay(Date.now()));
  return {
    status(status) {
      switch (status) {
        case "ready":
          return "Up and running";
        case "limited":
          return `File sending limited until ${midnight()}`;
        case "full":
          return `Sending paused until ${midnight()}`;
        case "quota":
          return `Service down until ${midnight()}`;
        case "server":
          return "Service down";
        case "network":
        case "blocked":
        case "throttled":
          return "Service status unknown";
        case "checking":
          return "Checking the service…";
      }
    },
  };
}
