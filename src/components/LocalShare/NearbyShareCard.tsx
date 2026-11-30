import { FiShare2 } from "react-icons/fi";
import { enableOverlay, Overlay } from "@/store/OverlayStore";
import styles from "./LocalShare.module.scss";

export const NearbyShareCard = () => (
  <div className={styles.panel}>
    <div className={styles.panelHeader}>
      <span className={styles.panelTitle}>Nearby Share</span>
      <button className={styles.primaryBtn} onClick={() => enableOverlay(Overlay.NearbyShareModal)}>
        <FiShare2 /> Open Nearby Share
      </button>
    </div>
    <span className={styles.hint}>
      Send your data to your other computer on the same Wi-Fi, or receive theirs. Pairing uses a one-time code and
      everything is encrypted. Your data is backed up automatically before anything you receive is applied — see
      Automatic backups under Export & Backup.
    </span>
  </div>
);
