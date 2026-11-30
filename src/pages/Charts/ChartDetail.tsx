import { GenericPage } from "@/components/GenericPage/GenericPage";
import { BrushScrubber } from "@/components/Brush/BrushScrubber";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { SegmentGroup } from "@chakra-ui/react";
import { FiChevronLeft, FiMousePointer } from "react-icons/fi";
import { Mode, MODE_LABELS } from "@/types/types";
import { Pages } from "@/types/routes";
import { getChartWidgetDef } from "./widgets";
import { useChartInsights } from "./chartInsights";
import { useIsMobile } from "@/hooks/useIsMobile";
import {
  ChartWidgetType,
  setChartMode,
  useChartMode,
} from "@/store/ChartsStore";
import styles from "./ChartDetail.module.scss";

export function ChartDetail() {
  const { type } = useParams<{ type: string }>();
  const navigate = useNavigate();
  const def = getChartWidgetDef(type as ChartWidgetType);
  const insights = useChartInsights();
  const isMobile = useIsMobile();
  const mode = useChartMode(
    def?.type as ChartWidgetType,
    def?.defaultMode ?? Mode.MONTHLY
  );

  if (!def) {
    return <Navigate to={Pages.Charts} replace />;
  }

  const Comp = def.Component;
  const insight = insights[def.type];
  return (
    <GenericPage
      title={def.label}
      footer={<BrushScrubber />}
      leading={
        <button
          type="button"
          className={styles.back}
          onClick={() => navigate(Pages.Charts)}
          aria-label="Back to all charts"
        >
          <FiChevronLeft /> Charts
        </button>
      }
      actions={
        <>
          {def.modes && (
            <SegmentGroup.Root
              value={mode}
              onValueChange={(e) => setChartMode(def.type, e.value as Mode)}
            >
              <SegmentGroup.Indicator />
              <SegmentGroup.Items items={def.modes.map((m) => ({ value: m, label: MODE_LABELS[m] }))} />
            </SegmentGroup.Root>
          )}
        </>
      }
    >
      <div className={styles.page}>
        {(insight || def.drillable) && (
          <div className={styles.insightStrip}>
            {insight && (
              <span className={styles.insight}>
                <strong
                  className={insight.tone === "positive" ? styles.positive : insight.tone === "negative" ? styles.negative : undefined}
                >
                  {insight.value}
                </strong>
                <span className={styles.insightCaption}>{insight.caption}</span>
              </span>
            )}
            {def.drillable && (
              <span className={styles.hint}>
                <FiMousePointer /> Click a bar to see the transactions behind it
              </span>
            )}
          </div>
        )}
        {isMobile && def.minMobileWidth && <span className={styles.hint}>Swipe sideways to see the whole diagram</span>}
        <div className={styles.chart}>
          <div className={styles.chartInner} style={isMobile ? { minWidth: def.minMobileWidth } : undefined}>
            <Comp mode={mode} />
          </div>
        </div>
      </div>
    </GenericPage>
  );
}