import type { Grant, RsuSettlement, RsuVest, Stock, VestingFrequency } from "@/types/types";

export type ForecastVest = {
  date: string;
  shares: number;
  projectedValue: number;
  isPast: boolean;
};

const FREQUENCY_MONTHS: Record<VestingFrequency, number> = {
  monthly: 1,
  quarterly: 3,
  "semi-annual": 6,
  annual: 12,
};

function addMonthsIso(iso: string, months: number): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, lastDay));
  return first.toISOString().slice(0, 10);
}

function todayIso(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function computeForecast(
  grant: Grant,
  vests: RsuVest[],
  stocks: Stock[],
): ForecastVest[] {
  const schedule = grant.vestingSchedule;
  if (!schedule) return [];

  const stock = stocks.find((s) => s.id === grant.stockId);
  const currentPrice = stock?.currentPrice ?? grant.grantPrice;

  const intervalMonths = FREQUENCY_MONTHS[schedule.frequency];
  const totalEvents = (schedule.totalYears * 12) / intervalMonths;
  const eventsPerYear = 12 / intervalMonths;

  const distribution = schedule.distribution;
  const distributionSum = distribution.reduce((a, b) => a + b, 0);
  const normalizedDist =
    distributionSum > 0
      ? distribution.map((d) => d / distributionSum)
      : Array(distribution.length).fill(1 / distribution.length);

  const recorded = vests
    .filter((v) => v.grantId === grant.id)
    .sort((a, b) => a.vestDate.localeCompare(b.vestDate));
  const recordedShares = recorded.reduce((s, v) => s + v.shares, 0);
  const remaining = Math.max(0, grant.totalShares - recordedShares);

  const eventWeights = Array.from({ length: totalEvents }, (_, i) =>
    normalizedDist[Math.min(Math.floor(i / eventsPerYear), normalizedDist.length - 1)] / eventsPerYear,
  );

  const upcoming: { date: string; weight: number }[] = [];
  const lastRecorded = recorded[recorded.length - 1];
  if (lastRecorded) {
    let covered = 0;
    let cumulative = 0;
    let bestGap = recordedShares;
    for (let i = 0; i < totalEvents; i++) {
      cumulative += eventWeights[i] * grant.totalShares;
      const gap = Math.abs(cumulative - recordedShares);
      if (gap < bestGap) {
        bestGap = gap;
        covered = i + 1;
      }
    }
    for (let i = covered; i < totalEvents; i++) {
      upcoming.push({
        date: addMonthsIso(lastRecorded.vestDate, (i - covered + 1) * intervalMonths),
        weight: eventWeights[i],
      });
    }
  } else {
    const today = todayIso();
    for (let i = 0; i < totalEvents; i++) {
      const date = addMonthsIso(schedule.startDate, i * intervalMonths);
      if (date >= today) upcoming.push({ date, weight: eventWeights[i] });
    }
  }

  const forecastVests: ForecastVest[] = recorded.map((v) => ({
    date: v.vestDate,
    shares: v.shares,
    projectedValue: round2(v.shares * currentPrice),
    isPast: true,
  }));

  const weightSum = upcoming.reduce((s, u) => s + u.weight, 0);
  if (remaining > 0 && upcoming.length > 0) {
    let allocated = 0;
    upcoming.forEach((u, i) => {
      const isLast = i === upcoming.length - 1;
      const share = weightSum > 0 ? u.weight / weightSum : 1 / upcoming.length;
      const shares = isLast ? round2(remaining - allocated) : round2(remaining * share);
      allocated += shares;
      forecastVests.push({
        date: u.date,
        shares,
        projectedValue: round2(shares * currentPrice),
        isPast: false,
      });
    });
  }

  return forecastVests;
}

export function settlementNetShares(settlement: RsuSettlement): number {
  return settlement.shares - (settlement.sharesWithheld ?? 0);
}

export function computeRsuPortfolioValue(
  settlements: RsuSettlement[],
  grantMap: Map<string, Grant>,
  stockMap: Map<string, Stock>
): number {
  return settlements.reduce((sum, settlement) => {
    const grant = grantMap.get(settlement.grantId);
    const stock = grant ? stockMap.get(grant.stockId) : undefined;
    const netShares = settlementNetShares(settlement);
    return sum + netShares * (stock?.currentPrice ?? settlement.basisPrice);
  }, 0);
}
