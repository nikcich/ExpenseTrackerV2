import type { ReactNode } from "react";
import { FiX } from "react-icons/fi";
import { closeAllOverlays } from "@/store/OverlayStore";
import styles from "./ModalHeader.module.scss";

type ModalHeaderProps = {
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  onClose?: () => void;
};

export const ModalHeader = ({ title, description, icon, onClose = closeAllOverlays }: ModalHeaderProps) => (
  <div className={styles.header}>
    <div className={styles.titleRow}>
      <span className={styles.title}>
        {icon}
        {title}
      </span>
      <button className={styles.close} onClick={onClose} aria-label="Close" data-modal-close>
        <FiX />
      </button>
    </div>
    {description && <span className={styles.description}>{description}</span>}
  </div>
);
