import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Switch } from "@chakra-ui/react";
import { FiAlertTriangle, FiChevronRight, FiDatabase, FiSettings, FiTag, FiX } from "react-icons/fi";
import type { IconType } from "react-icons";
import { GenericModal } from "@/components/GenericModal/GenericModal";
import { NumberInput } from "@/components/RecordList/RecordList";
import { Overlay, closeAllOverlays } from "@/store/OverlayStore";
import { setSettingsStore, useSettingsStore, type Settings } from "@/store/SettingsStore";
import { setMockMode, useExpenseTrackerService } from "@/services/ServiceProvider";
import type { UpdateCheckResult } from "@/services/ExpenseTrackerService";
import { useAllGroups, useAllTags } from "@/utils/tags";
import { useHasRsuData, useHasSsdiData, useSsdiConfig } from "@/store/store";
import { useExpenses } from "@/hooks/expenses";
import { detectAnomalies } from "@/utils/anomalies";
import { exportAllData } from "@/utils/download";
import { importBackupWithUndo } from "@/utils/backup-import";
import { toaster } from "@/components/ui/toaster";
import { Pages } from "@/types/routes";
import styles from "./Settings.module.scss";

type SectionId = "general" | "categories" | "anomalies" | "data";

const SECTIONS: { id: SectionId; label: string; icon: IconType }[] = [
  { id: "general", label: "General", icon: FiSettings },
  { id: "categories", label: "Categories", icon: FiTag },
  { id: "anomalies", label: "Anomalies", icon: FiAlertTriangle },
  { id: "data", label: "Data", icon: FiDatabase },
];

const DEFAULT_SGA = 1620;

const Group = ({ title, footer, children }: { title?: string; footer?: ReactNode; children: ReactNode }) => (
  <section className={styles.group}>
    {title && <span className={styles.groupTitle}>{title}</span>}
    <div className={styles.groupBody}>{children}</div>
    {footer && <span className={styles.groupFooter}>{footer}</span>}
  </section>
);

const Row = ({ label, description, children }: { label: ReactNode; description?: ReactNode; children?: ReactNode }) => (
  <div className={styles.row}>
    <div className={styles.rowText}>
      <span className={styles.rowLabel}>{label}</span>
      {description && <span className={styles.rowDescription}>{description}</span>}
    </div>
    {children && <div className={styles.rowControl}>{children}</div>}
  </div>
);

const Toggle = ({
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

const VisibilityList = ({
  items,
  hidden,
  onChange,
  noun,
}: {
  items: string[];
  hidden: string[];
  onChange: (hidden: string[]) => void;
  noun: string;
}) => {
  const [query, setQuery] = useState("");
  const visibleItems = items.filter((i) => i.toLowerCase().includes(query.trim().toLowerCase()));
  const hiddenCount = items.filter((i) => hidden.includes(i)).length;

  return (
    <>
      <div className={styles.listToolbar}>
        <input
          className={styles.search}
          type="search"
          placeholder={`Search ${noun}s`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <span className={styles.listCount}>{hiddenCount > 0 ? `${hiddenCount} hidden` : "All shown"}</span>
        <button className={styles.linkBtn} onClick={() => onChange([])} disabled={hiddenCount === 0}>
          Show all
        </button>
        <button className={styles.linkBtn} onClick={() => onChange([...items])} disabled={hiddenCount === items.length}>
          Hide all
        </button>
      </div>
      <div className={styles.toggleGrid}>
        {visibleItems.map((item) => {
          const isShown = !hidden.includes(item);
          return (
            <label key={item} className={`${styles.toggleItem} ${isShown ? "" : styles.toggleItemOff}`}>
              <span className={styles.toggleName}>{item}</span>
              <Toggle
                label={`Show ${item}`}
                checked={isShown}
                onChange={(show) =>
                  onChange(show ? hidden.filter((h) => h !== item) : hidden.includes(item) ? hidden : [...hidden, item])
                }
              />
            </label>
          );
        })}
        {visibleItems.length === 0 && <span className={styles.empty}>No {noun}s match “{query}”.</span>}
      </div>
    </>
  );
};

export function SettingsModal() {
  const navigate = useNavigate();
  const [activeSection, setActiveSection] = useState<SectionId>("general");
  const service = useExpenseTrackerService();
  const [appVersion, setAppVersion] = useState<string | null>(null);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [installError, setInstallError] = useState<string | null>(null);

  const disabledTags = useSettingsStore("disabledTags");
  const disabledGroups = useSettingsStore("disabledGroups");
  const mockDataEnabled = useSettingsStore("mockDataEnabled");
  const rsuTabEnabled = useSettingsStore("rsuTabEnabled");
  const ssdiTabEnabled = useSettingsStore("ssdiTabEnabled");
  const anomalyMultiplier = useSettingsStore("anomalyMultiplier");
  const anomalyMinOver = useSettingsStore("anomalyMinOver");
  const anomalyWindow = useSettingsStore("anomalyWindow");
  const compactAmounts = useSettingsStore("compactAmounts");
  const allTags = useAllTags();
  const allGroups = useAllGroups();
  const hasRsuData = useHasRsuData();
  const hasSsdiData = useHasSsdiData();
  const expenses = useExpenses();
  const { config: ssdiConfig, saveConfig: saveSsdiConfig } = useSsdiConfig();
  const currentYear = new Date().getFullYear();
  const sgaAmount = ssdiConfig?.sgaByYear?.[currentYear] ?? DEFAULT_SGA;

  useEffect(() => {
    let mounted = true;
    service
      .getAppVersion()
      .then((v) => mounted && setAppVersion(v))
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [service]);

  const spikeCount = useMemo(
    () =>
      activeSection === "anomalies"
        ? detectAnomalies(expenses, { multiplier: anomalyMultiplier, minOver: anomalyMinOver, windowMonths: anomalyWindow })
            .length
        : 0,
    [activeSection, expenses, anomalyMultiplier, anomalyMinOver, anomalyWindow],
  );

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setSettingsStore((prev) => ({ ...prev, [key]: value }));

  const checkForUpdates = async () => {
    setChecking(true);
    setUpdateResult(null);
    setInstallError(null);
    try {
      setUpdateResult(await service.checkForUpdates());
    } catch {
      setUpdateResult(null);
    } finally {
      setChecking(false);
    }
  };

  const installUpdate = async () => {
    setInstalling(true);
    try {
      await service.installUpdate();
    } catch (e) {
      setInstallError(String(e));
    } finally {
      setInstalling(false);
    }
  };

  const exportBackup = async () => {
    try {
      const path = await exportAllData();
      if (path) toaster.create({ title: "Backup saved", description: path, type: "success" });
    } catch (e) {
      toaster.create({ title: "Export failed", description: String(e), type: "error" });
    }
  };

  const goTo = (page: Pages) => {
    closeAllOverlays();
    navigate(page);
  };

  const showSsdi = ssdiTabEnabled || hasSsdiData;
  const active = SECTIONS.find((s) => s.id === activeSection) ?? SECTIONS[0];

  return (
    <GenericModal overlay={Overlay.SettingsModal} fullscreen>
      <div className={styles.layout}>
        <nav className={styles.sidebar}>
          <span className={styles.sidebarTitle}>Settings</span>
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={`${styles.tab} ${activeSection === id ? styles.tabActive : ""}`}
              onClick={() => setActiveSection(id)}
            >
              <Icon className={styles.tabIcon} />
              {label}
            </button>
          ))}
        </nav>

        <div className={styles.contentArea}>
          <div className={styles.header}>
            <span className={styles.headerTitle}>{active.label}</span>
            <button className={styles.closeBtn} onClick={closeAllOverlays} aria-label="Close settings" data-modal-close>
              <FiX size={18} />
            </button>
          </div>

          <div className={styles.body}>
            {activeSection === "general" && (
              <>
                <Group title="Sidebar">
                  <Row
                    label="RSU"
                    description={hasRsuData ? "Always shown because you have RSU records." : "Track stock grants, vests and sales."}
                  >
                    <Toggle
                      label="Show RSU in the sidebar"
                      checked={rsuTabEnabled || hasRsuData}
                      disabled={hasRsuData}
                      onChange={(v) => set("rsuTabEnabled", v)}
                    />
                  </Row>
                  <Row
                    label="SSDI"
                    description={
                      hasSsdiData ? "Always shown because you have SSDI records." : "Track earnings against the monthly SSDI limit."
                    }
                  >
                    <Toggle
                      label="Show SSDI in the sidebar"
                      checked={showSsdi}
                      disabled={hasSsdiData}
                      onChange={(v) => set("ssdiTabEnabled", v)}
                    />
                  </Row>
                  {showSsdi && (
                    <Row label={`SSDI earnings limit (${currentYear})`} description="The monthly SGA amount earnings are compared against.">
                      <div className={styles.numberField}>
                        <span className={styles.prefix}>$</span>
                        <NumberInput
                          value={sgaAmount}
                          onChange={(n) =>
                            saveSsdiConfig({
                              ...(ssdiConfig ?? { year: currentYear, sgaByYear: {} }),
                              sgaByYear: { ...ssdiConfig?.sgaByYear, [currentYear]: n },
                            })
                          }
                        />
                      </div>
                    </Row>
                  )}
                </Group>

                <Group title="Display">
                  <Row label="Compact amounts" description="Show large amounts in tables as $1.2k instead of $1,200.">
                    <Toggle label="Compact amounts" checked={compactAmounts} onChange={(v) => set("compactAmounts", v)} />
                  </Row>
                </Group>

                <Group
                  title="Demo mode"
                  footer="Nothing you do in demo mode touches your real data. Turning it off brings your data back."
                >
                  <Row label="Use sample data" description="Replace everything with realistic fake data — handy for screenshots and demos.">
                    <Toggle
                      label="Use sample data"
                      checked={mockDataEnabled}
                      onChange={(enabled) => {
                        setMockMode(enabled);
                        set("mockDataEnabled", enabled);
                      }}
                    />
                  </Row>
                </Group>

                <Group title="About">
                  <Row
                    label="Expense Tracker"
                    description={
                      updateResult
                        ? updateResult.updateAvailable
                          ? `Version ${updateResult.latestVersion} is available.`
                          : "You're up to date."
                        : `Version ${appVersion ?? "—"}`
                    }
                  >
                    {updateResult?.updateAvailable ? (
                      <Button size="xs" colorPalette="blue" loading={installing} loadingText="Installing…" onClick={installUpdate}>
                        Install and restart
                      </Button>
                    ) : (
                      <Button size="xs" variant="outline" loading={checking} loadingText="Checking…" onClick={checkForUpdates}>
                        Check for updates
                      </Button>
                    )}
                  </Row>
                  {installError && <Row label={<span className={styles.error}>Install failed</span>} description={installError} />}
                  {service.signOut && (
                    <Row label="Signed in" description="Sign out of this browser. Your data stays on the server.">
                      <Button size="xs" variant="outline" onClick={() => void service.signOut?.()}>
                        Sign out
                      </Button>
                    </Row>
                  )}
                </Group>
              </>
            )}

            {activeSection === "categories" && (
              <>
                <Group
                  title="Tags"
                  footer="Hidden tags are left out of Overview, Budget and the charts. Their transactions stay in Transactions."
                >
                  <VisibilityList
                    items={[...allTags].sort()}
                    hidden={disabledTags}
                    noun="tag"
                    onChange={(next) => set("disabledTags", next)}
                  />
                </Group>
                <Group title="Groups" footer="Hidden groups are left out the same way.">
                  {allGroups.length === 0 ? (
                    <Row label="No groups yet" description="Select transactions and choose Group to create one." />
                  ) : (
                    <VisibilityList
                      items={allGroups}
                      hidden={disabledGroups}
                      noun="group"
                      onChange={(next) => set("disabledGroups", next)}
                    />
                  )}
                </Group>
              </>
            )}

            {activeSection === "anomalies" && (
              <Group
                title="Sensitivity"
                footer={
                  <span className={styles.preview}>
                    With these settings, {spikeCount} {spikeCount === 1 ? "spike is" : "spikes are"} found.{" "}
                    <button className={styles.linkBtn} onClick={() => goTo(Pages.Anomalies)}>
                      View anomalies <FiChevronRight />
                    </button>
                  </span>
                }
              >
                <Row
                  label="Times more than usual"
                  description="Flag a category's month when it's this many times its usual amount. Lower finds more."
                >
                  <div className={styles.numberField}>
                    <NumberInput value={anomalyMultiplier} onChange={(n) => set("anomalyMultiplier", n)} placeholder="1.5" />
                    <span className={styles.suffix}>×</span>
                  </div>
                </Row>
                <Row label="Or this much over usual" description="Also flag it when it's at least this many dollars over its usual amount.">
                  <div className={styles.numberField}>
                    <span className={styles.prefix}>$</span>
                    <NumberInput value={anomalyMinOver} onChange={(n) => set("anomalyMinOver", n)} placeholder="150" />
                  </div>
                </Row>
                <Row label="Usual is based on" description="The median of this many previous months.">
                  <div className={styles.numberField}>
                    <NumberInput integer value={anomalyWindow} onChange={(n) => set("anomalyWindow", Math.max(1, n))} placeholder="12" />
                    <span className={styles.suffix}>months</span>
                  </div>
                </Row>
              </Group>
            )}

            {activeSection === "data" && (
              <>
                <Group
                  title="Backup"
                  footer="Importing saves your current data first, so you can undo it from the notification or from Automatic backups on the Data page."
                >
                  <Row label="Export a full backup" description="Expenses, accounts, RSU, budgets, forecast and CSV formats in one JSON file.">
                    <Button size="xs" variant="outline" onClick={exportBackup}>
                      Export…
                    </Button>
                  </Row>
                  <Row label="Restore from a backup file" description="Replaces your data with the file's contents.">
                    <Button size="xs" variant="outline" onClick={importBackupWithUndo}>
                      Import…
                    </Button>
                  </Row>
                </Group>
                <Group>
                  <Row label="Data page" description="Import bank CSVs, design CSV formats, share with another device and restore automatic backups.">
                    <button className={styles.linkBtn} onClick={() => goTo(Pages.Data)}>
                      Open <FiChevronRight />
                    </button>
                  </Row>
                </Group>
              </>
            )}
          </div>
        </div>
      </div>
    </GenericModal>
  );
}

