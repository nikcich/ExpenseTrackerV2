import type { CSSProperties } from "react";
import { FiChevronLeft, FiChevronRight } from "react-icons/fi";
import styles from "./PeriodStepper.module.scss";

/** The "‹ Nov 2026 ›" control for stepping through periods (months, years, ...). */
export function PeriodStepper({
  label,
  onPrev,
  onNext,
  canPrev,
  canNext,
  prevLabel = "Previous period",
  nextLabel = "Next period",
  minLabelWidth,
  mobileMinLabelWidth,
  className,
}: {
  label: string;
  onPrev: () => void;
  onNext: () => void;
  canPrev: boolean;
  canNext: boolean;
  prevLabel?: string;
  nextLabel?: string;
  minLabelWidth?: string;
  mobileMinLabelWidth?: string;
  className?: string;
}) {
  const vars = {
    ...(minLabelWidth ? { "--step-min": minLabelWidth } : {}),
    ...(mobileMinLabelWidth ? { "--step-min-mobile": mobileMinLabelWidth } : {}),
  } as CSSProperties;
  return (
    <div className={`${styles.stepper} ${className ?? ""}`.trim()} style={vars}>
      <button className={styles.stepBtn} onClick={onPrev} disabled={!canPrev} aria-label={prevLabel}>
        <FiChevronLeft />
      </button>
      <span className={styles.stepLabel}>{label}</span>
      <button className={styles.stepBtn} onClick={onNext} disabled={!canNext} aria-label={nextLabel}>
        <FiChevronRight />
      </button>
    </div>
  );
}
