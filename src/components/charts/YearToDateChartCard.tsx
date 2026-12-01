import { ChartCard } from "./ChartCard";
import { LineChart } from "./LineChart";

type Datum = string | number | Date | null;

export function YearToDateChartCard({
  charts,
  groups,
  legend = true,
  legendDirection = "h",
}: {
  charts: { name: string; y: (number | null)[]; color: string; dashed?: boolean }[];
  groups: Datum[];
  legend?: boolean;
  legendDirection?: "v" | "h";
}) {
  return (
    <ChartCard plain>
      <LineChart
        legend={legend}
        legendDirection={legendDirection}
        x={groups}
        barCharts={charts}
      />
    </ChartCard>
  );
}
