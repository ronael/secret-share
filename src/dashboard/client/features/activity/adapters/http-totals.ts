import type { CountedDay } from "../../../../../shared/daily-totals";
import { totalsPath, type TotalsResponse } from "../../../../protocol";
import type { WorkerClient } from "../../../core/http";
import type { TotalsReader } from "../ports";

export class HttpTotals implements TotalsReader {
  constructor(private readonly ask: WorkerClient) {}

  /** Le service rend les jours par paquets, les plus récents d'abord : on remonte jusqu'à les avoir tous. */
  async read(count: number, before?: string): Promise<readonly CountedDay[]> {
    const { days } = await this.ask<TotalsResponse>(totalsPath(count, before));
    const oldest = days[0];
    if (oldest === undefined || days.length >= count) return days;
    return [...(await this.read(count - days.length, oldest.day)), ...days];
  }
}
