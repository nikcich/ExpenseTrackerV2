import { GenericPage } from "@/components/GenericPage/GenericPage";
import { BrushScrubber } from "@/components/Brush/BrushScrubber";
import { useNavigate } from "react-router-dom";
import { FiChevronRight } from "react-icons/fi";
import { Pages } from "@/types/routes";
import { CHART_WIDGET_DEFS } from "./widgets";
import { ChartPreview } from "./ChartPreview";
import { useChartInsights } from "./chartInsights";
import styles from "./Charts.module.scss";

export function Charts() {
  const navigate = useNavigate();
  const insights = useChartInsights();

  return (
    <GenericPage title="Charts" needsData={false} footer={<BrushScrubber />}>
      <div className={styles.grid}>
        {CHART_WIDGET_DEFS.map((def) => {
          const insight = insights[def.type];
          return (
            <button
              key={def.type}
              type="button"
              className={styles.card}
              onClick={() => navigate(`${Pages.Charts}/${def.type}`)}
            >
              <span className={styles.cardHeader}>
                <span className={styles.cardTitle}>{def.label}</span>
                <FiChevronRight className={styles.cardChevron} />
              </span>
              <span className={styles.cardBody}>
                <span className={styles.cardInsight}>
                  {insight ? (
                    <>
                      <span
                        className={`${styles.insightValue} ${
                          insight.tone === "positive" ? styles.positive : insight.tone === "negative" ? styles.negative : ""
                        }`}
                      >
                        {insight.value}
                      </span>
                      <span className={styles.insightCaption}>{insight.caption}</span>
                    </>
                  ) : (
                    <span className={styles.insightCaption}>Not enough data in this range yet.</span>
                  )}
                </span>
                <span className={styles.cardPreview} aria-hidden>
                  <ChartPreview type={def.type} />
                </span>
              </span>
              <span className={styles.cardDesc}>{def.description}</span>
            </button>
          );
        })}
      </div>
    </GenericPage>
  );
}
