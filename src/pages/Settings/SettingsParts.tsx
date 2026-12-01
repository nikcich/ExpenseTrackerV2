import type { ReactNode } from "react";
import { Switch } from "@chakra-ui/react";
import styles from "./Settings.module.scss";

export const Group = ({ title, footer, children }: { title?: string; footer?: ReactNode; children: ReactNode }) => (
  <section className={styles.group}>
    {title && <span className={styles.groupTitle}>{title}</span>}
    <div className={styles.groupBody}>{children}</div>
    {footer && <span className={styles.groupFooter}>{footer}</span>}
  </section>
);

export const Row = ({
  label,
  description,
  stacked,
  children,
}: {
  label: ReactNode;
  description?: ReactNode;
  stacked?: boolean;
  children?: ReactNode;
}) => (
  <div className={stacked ? `${styles.row} ${styles.rowStacked}` : styles.row}>
    <div className={styles.rowText}>
      <span className={styles.rowLabel}>{label}</span>
      {description && <span className={styles.rowDescription}>{description}</span>}
    </div>
    {children && <div className={styles.rowControl}>{children}</div>}
  </div>
);

export const Toggle = ({
  checked,
  disabled,
  onChange,
  label,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) => (
  <Switch.Root colorPalette="blue" checked={checked} disabled={disabled} onCheckedChange={(e) => onChange(e.checked)}>
    <Switch.HiddenInput aria-label={label} />
    <Switch.Control />
  </Switch.Root>
);
