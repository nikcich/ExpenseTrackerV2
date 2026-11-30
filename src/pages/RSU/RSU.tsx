import { useEffect, useMemo, useState } from "react";
import { Button, SegmentGroup } from "@chakra-ui/react";
import { FaCoins } from "react-icons/fa";
import { GenericPage } from "@/components/GenericPage/GenericPage";
import { EmptyState } from "@/components/ui/empty-state";
import {
  useRsuVests,
  useRsuSettlements,
  useStocks,
  useGrants,
  useSales,
  useHasRsuData,
} from "@/store/store";
import { computeRsuPortfolioValue } from "@/utils/rsu-forecast";
import { StocksSection } from "./StocksSection";
import { GrantsSection } from "./GrantsSection";
import { VestsSection } from "./VestsSection";
import { SettlementsSection } from "./SettlementsSection";
import { SalesSection } from "./SalesSection";
import { RsuOverview } from "./RsuOverview";
import {
  buildEntityMaps,
  computeStockAppreciation,
  computeUnvestedSummary,
  computePendingSettlementSummary,
  buildValueTimeline,
  buildForecastChartData,
  buildTotalValueRows,
} from "./rsuPageUtils";
import styles from "./RSU.module.scss";

type View = "overview" | "manage";

const VIEW_ITEMS = [
  { value: "overview", label: "Overview" },
  { value: "manage", label: "Records" },
];

export function RSU() {
  const { vests, addVest, updateVest, removeVest } = useRsuVests();
  const { settlements, addSettlement, updateSettlement, removeSettlement } = useRsuSettlements();
  const { stocks, addStock, updateStock, removeStock } = useStocks();
  const { grants, addGrant, updateGrant, removeGrant } = useGrants();
  const { sales, addSale, updateSale, removeSale } = useSales();
  const hasData = useHasRsuData();

  const [view, setView] = useState<View>("overview");
  const [selectedForecastGrantId, setSelectedForecastGrantId] = useState<string | null>(null);
  const [forecastUnit, setForecastUnit] = useState<"shares" | "dollars">("shares");
  const [forecastPrices, setForecastPrices] = useState<Map<string, number>>(new Map());
  const [summaryMode, setSummaryMode] = useState<"stock" | "grant">("grant");

  const { stockMap, grantMap } = useMemo(() => buildEntityMaps(stocks, grants), [stocks, grants]);

  useEffect(() => {
    setForecastPrices((prev) => {
      let changed = false;
      const next = new Map(prev);
      for (const g of grants) {
        if (!next.has(g.stockId)) {
          next.set(g.stockId, stockMap.get(g.stockId)?.currentPrice ?? g.grantPrice);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [grants, stockMap]);

  const totalRsuValue = useMemo(
    () => computeRsuPortfolioValue(settlements, grantMap, stockMap),
    [settlements, grantMap, stockMap]
  );

  const stockAppreciation = useMemo(
    () => computeStockAppreciation(stocks, grants, settlements),
    [stocks, grants, settlements]
  );

  const valueTimeline = useMemo(
    () => buildValueTimeline(grants, vests, settlements, stockMap),
    [grants, vests, settlements, stockMap]
  );

  const unvestedSummary = useMemo(
    () => computeUnvestedSummary(grants, vests, stocks),
    [grants, vests, stocks]
  );

  const pendingSettlementSummary = useMemo(
    () => computePendingSettlementSummary(grants, vests, settlements, stockMap),
    [grants, vests, settlements, stockMap]
  );

  const forecastChartData = useMemo(
    () => buildForecastChartData(grants, vests, stocks, grantMap, stockMap, forecastPrices, forecastUnit),
    [grants, vests, stocks, grantMap, stockMap, forecastPrices, forecastUnit]
  );

  const totalValueRows = useMemo(
    () => buildTotalValueRows(summaryMode, stocks, grants, vests, settlements, stockMap, forecastPrices),
    [summaryMode, stocks, grants, vests, settlements, stockMap, forecastPrices]
  );

  return (
    <GenericPage
      title="RSU"
      hasRange={false}
      needsData={false}
      actions={
        hasData || view === "manage" ? (
          <SegmentGroup.Root value={view} onValueChange={(e) => setView(e.value as View)} size="sm">
            <SegmentGroup.Indicator />
            <SegmentGroup.Items items={VIEW_ITEMS} />
          </SegmentGroup.Root>
        ) : undefined
      }
    >
      {!hasData && view !== "manage" ? (
        <EmptyState
          icon={<FaCoins />}
          title="No RSU data yet"
          description="Track your grants as they vest and settle, and see what your shares are worth. Start by adding the stock your grants are in."
          action={
            <Button size="sm" colorPalette="blue" onClick={() => setView("manage")}>
              Add your first stock
            </Button>
          }
        />
      ) : view === "overview" ? (
        <RsuOverview
          settlements={settlements}
          grants={grants}
          stockMap={stockMap}
          totalRsuValue={totalRsuValue}
          timeline={valueTimeline}
          unvested={unvestedSummary}
          pendingSettlement={pendingSettlementSummary}
          totalValueRows={totalValueRows}
          groupMode={summaryMode}
          setGroupMode={setSummaryMode}
          appreciation={stockAppreciation}
          forecast={forecastChartData}
          unit={forecastUnit}
          setUnit={setForecastUnit}
          prices={forecastPrices}
          setPrices={setForecastPrices}
          selectedGrantId={selectedForecastGrantId}
          setSelectedGrantId={setSelectedForecastGrantId}
        />
      ) : (
        <div className={styles.page}>
          <StocksSection
            stocks={stocks}
            grants={grants}
            onAdd={addStock}
            onUpdate={updateStock}
            onRemove={removeStock}
          />

          <GrantsSection
            grants={grants}
            stocks={stocks}
            stockMap={stockMap}
            vests={vests}
            settlements={settlements}
            onAdd={addGrant}
            onUpdate={updateGrant}
            onRemove={removeGrant}
          />

          <VestsSection
            vests={vests}
            grants={grants}
            grantMap={grantMap}
            onAdd={addVest}
            onUpdate={updateVest}
            onRemove={removeVest}
          />

          <SettlementsSection
            settlements={settlements}
            grants={grants}
            grantMap={grantMap}
            onAdd={addSettlement}
            onUpdate={updateSettlement}
            onRemove={removeSettlement}
          />

          <SalesSection
            sales={sales}
            stocks={stocks}
            stockMap={stockMap}
            onAdd={addSale}
            onUpdate={updateSale}
            onRemove={removeSale}
          />
        </div>
      )}
    </GenericPage>
  );
}
