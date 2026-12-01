import { GenericPage } from "@/components/GenericPage/GenericPage";
import { useCategorizeRules, useCustomCsvDefinitions, useExpensesStore, useImportHistory } from "@/store/store";
import type { DynamicCsvDefinition, PreviewResult } from "@/types/types";
import { Button, Spinner } from "@chakra-ui/react";
import { FiCheckCircle, FiChevronRight, FiFileText, FiUpload, FiX } from "react-icons/fi";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { format, parseISO, isValid } from "date-fns";
import { useLocation, useNavigate } from "react-router-dom";
import { useExpenseTrackerService } from "@/services/ServiceProvider";
import { downloadExpensesCSV, exportAllData } from "@/utils/download";
import { toaster } from "@/components/ui/toaster";
import { NearbyShareCard } from "@/components/LocalShare/NearbyShareCard";
import { AutomaticBackups } from "@/components/AutomaticBackups/AutomaticBackups";
import { RecordList, RecordRow, RecordSection } from "@/components/RecordList/RecordList";
import { importBackupWithUndo } from "@/utils/backup-import";
import { setNavFilter } from "@/store/NavFilterStore";
import { Pages } from "@/types/routes";
import { runRulesOnStore } from "@/utils/categorize-rules";
import { enableOverlay, Overlay } from "@/store/OverlayStore";
import { plural } from "@/utils/text";
import { CsvFormatEditor, type FormatDraft } from "./CsvFormatEditor";
import styles from "./Data.module.scss";

const NEW_FORMAT = "__new__";

const BUILT_IN_LABELS: Record<string, string> = {
  WellsFargo: "Wells Fargo",
  WellsFargo2026: "Wells Fargo (2026)",
  CapitalOne: "Capital One",
  CapitalOneSavorOne: "Capital One SavorOne",
  Amex: "American Express",
  BankLeumi: "Bank Leumi",
  Max: "Max",
  NavyFederal: "Navy Federal",
  ExpenseTrackerV1: "Expense Tracker (v1 export)",
  ExpenseTrackerV2: "Expense Tracker export",
  ExpenseTrackerBackup: "Expense Tracker backup",
};

const builtInLabel = (key: string) => BUILT_IN_LABELS[key] ?? key.replace(/([a-z])([A-Z0-9])/g, "$1 $2");

const emptyForm = (): FormatDraft => ({
  name: "",
  hasHeaders: true,
  dateColumn: { index: 0, format: "%m/%d/%Y" },
  descriptionColumn: { index: 1 },
  amountColumn: { index: 2, inverted: false },
  tagColumn: undefined,
  groupColumn: undefined,
  creditDebitColumn: undefined,
});

const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;

const describeFormat = (def: DynamicCsvDefinition) =>
  [
    `date in column ${def.dateColumn.index + 1}`,
    `description in ${def.descriptionColumn.index + 1}`,
    `amount in ${def.amountColumn.index + 1}${def.amountColumn.inverted ? " (sign flipped)" : ""}`,
    def.tagColumn ? `tags in ${def.tagColumn.index + 1}` : null,
    def.groupColumn ? `group in ${def.groupColumn.index + 1}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

type ImportOutcome =
  | { ok: true; added: number | null; skipped: number | null; categorized: number; text: string }
  | { ok: false; text: string };

const parseOutcome = (text: string, categorized: number): ImportOutcome => {
  const m = text.match(/Added (\d+) entries, ignored (\d+) duplicate/);
  return { ok: true, added: m ? Number(m[1]) : null, skipped: m ? Number(m[2]) : null, categorized, text };
};

export function Data() {
  const service = useExpenseTrackerService();
  const navigate = useNavigate();
  const location = useLocation();
  const { definitions, addDefinition, updateDefinition, removeDefinition } = useCustomCsvDefinitions();
  const { value: allStoreExpenses } = useExpensesStore();
  const { importHistory, setImportHistory } = useImportHistory();
  const { rules } = useCategorizeRules();
  const formatsRef = useRef<HTMLDivElement>(null);

  const [importFile, setImportFile] = useState<string | null>(null);
  const [matches, setMatches] = useState<string[] | null>(null);
  const [selectedFormat, setSelectedFormat] = useState("");
  const [importing, setImporting] = useState(false);
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormatDraft>(emptyForm());
  const [sampleData, setSampleData] = useState<string[][]>([]);
  const [samplePath, setSamplePath] = useState<string | null>(null);
  const [sampleLoading, setSampleLoading] = useState(false);
  const [testResults, setTestResults] = useState<PreviewResult[]>([]);
  const [testLoading, setTestLoading] = useState(false);
  const [testedSnapshot, setTestedSnapshot] = useState<string | null>(null);

  const customJson = definitions.length > 0 ? JSON.stringify(definitions) : undefined;
  const lastImport = importHistory && importHistory.length > 0 ? importHistory[importHistory.length - 1] : null;

  const chooseImportFile = useCallback(async () => {
    const picked = (await service.openFileDialog({
      multiple: false,
      directory: false,
      filters: [{ name: "CSV", extensions: ["csv"] }],
    })) as string | null;
    if (!picked) return;
    setOutcome(null);
    setImportFile(picked);
    setImporting(true);
    const res = await service.openCsvFromPath(picked, customJson);
    setImporting(false);
    const keys = res.status < 400 && Array.isArray(res.message) ? res.message : [];
    setMatches(keys);
    setSelectedFormat(keys.length === 1 ? keys[0] : "");
  }, [service, customJson]);

  useEffect(() => {
    if (location.state?.csvImport) {
      chooseImportFile();
      window.history.replaceState({}, "");
    }
  }, [chooseImportFile]);

  const clearImport = () => {
    setImportFile(null);
    setMatches(null);
    setSelectedFormat("");
  };

  const runImport = useCallback(async () => {
    if (!importFile || !selectedFormat) return;
    setImporting(true);
    const res = await service.parseCsvFromPath(importFile, selectedFormat, customJson);
    if (res.status < 400 && res.message) {
      setImportHistory([...(importHistory ?? []), res.message.importDate]);
      const categorized = await runRulesOnStore(service, rules);
      setImporting(false);
      setOutcome(parseOutcome(res.message.message, categorized.count));
      clearImport();
    } else {
      setImporting(false);
      setOutcome({ ok: false, text: res.header });
    }
  }, [importFile, selectedFormat, service, customJson, importHistory, setImportHistory, rules]);

  const loadSample = useCallback(
    async (path: string) => {
      setSampleLoading(true);
      try {
        const res = await service.readCsvPreview(path, 12);
        setSamplePath(path);
        setSampleData(res.message ?? []);
        setTestResults([]);
        setTestedSnapshot(null);
      } catch {
        setSampleData([]);
        setSamplePath(null);
      }
      setSampleLoading(false);
    },
    [service],
  );

  const pickSample = useCallback(async () => {
    const picked = await service.openFileDialog({
      multiple: false,
      directory: false,
      filters: [{ name: "CSV", extensions: ["csv"] }],
    });
    if (!picked) return;
    await loadSample(typeof picked === "string" ? picked : picked[0]);
  }, [service, loadSample]);

  const startNewFormat = useCallback(
    async (fromFile?: string) => {
      setForm(emptyForm());
      setEditingId(NEW_FORMAT);
      setTestResults([]);
      setTestedSnapshot(null);
      if (fromFile) await loadSample(fromFile);
      formatsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    [loadSample],
  );

  const toggleFormat = (def: DynamicCsvDefinition) => {
    if (editingId === def.id) {
      setEditingId(null);
      return;
    }
    const { id: _id, ...rest } = def;
    setForm(structuredClone(rest));
    setEditingId(def.id);
    setTestResults([]);
    setTestedSnapshot(null);
  };

  const saveFormat = () => {
    if (!form.name.trim()) return;
    if (editingId === NEW_FORMAT) addDefinition({ ...form, id: crypto.randomUUID() } as DynamicCsvDefinition);
    else if (editingId) updateDefinition({ ...form, id: editingId } as DynamicCsvDefinition);
    toaster.create({ title: editingId === NEW_FORMAT ? "Format saved" : "Format updated", type: "success" });
    setEditingId(null);
  };

  const testFormat = useCallback(async () => {
    if (!samplePath) return;
    setTestLoading(true);
    try {
      const res = await service.previewCsvParse(samplePath, JSON.stringify({ ...form, id: "preview" }));
      setTestResults(res.message ?? []);
      setTestedSnapshot(JSON.stringify({ form, samplePath }));
    } catch {
      setTestResults([]);
    }
    setTestLoading(false);
  }, [samplePath, form, service]);

  const testStale = useMemo(
    () => testResults.length > 0 && testedSnapshot !== JSON.stringify({ form, samplePath }),
    [testResults.length, testedSnapshot, form, samplePath],
  );

  const handleExportCsv = useCallback(async () => {
    const path = await downloadExpensesCSV(allStoreExpenses);
    if (path) {
      toaster.create({
        title: "CSV exported",
        type: "success",
        action: { label: "Show in folder", onClick: () => service.revealItemInDir(path) },
      });
    }
  }, [allStoreExpenses, service]);

  const handleExportBackup = useCallback(async () => {
    try {
      const path = await exportAllData();
      if (path) toaster.create({ title: "Backup saved", description: path, type: "success" });
    } catch (e) {
      toaster.create({ title: "Export failed", description: String(e), type: "error" });
    }
  }, []);

  const viewImported = () => {
    setNavFilter([], "Data · Import");
    navigate(Pages.TableView);
  };

  const detected = (matches ?? []).filter((k) => !definitions.some((d) => d.id === k));
  const custom = (matches ?? []).filter((k) => definitions.some((d) => d.id === k));

  const editorProps = {
    draft: form,
    onChange: setForm,
    sampleData,
    samplePath,
    sampleLoading,
    onPickSample: pickSample,
    testResults,
    testLoading,
    testStale,
    onTest: testFormat,
    onSave: saveFormat,
    onCancel: () => setEditingId(null),
  };

  return (
    <GenericPage title="Data" hasRange={false} needsData={false}>
      <div className={styles.page}>
        <section className={styles.importCard}>
          <div className={styles.importHeader}>
            <div className={styles.importHeading}>
              <span className={styles.importTitle}>Import transactions</span>
              <span className={styles.importSubtitle}>
                Add a CSV export from your bank. Transactions you've already imported are skipped automatically.
                {lastImport && isValid(parseISO(lastImport)) ? ` Last import: ${format(parseISO(lastImport), "MMM d, yyyy")}.` : ""}
              </span>
            </div>
          </div>

          {outcome && (
            <div className={outcome.ok ? styles.outcomeOk : styles.outcomeError}>
              {outcome.ok && <FiCheckCircle />}
              <span className={styles.outcomeText}>
                {outcome.ok && outcome.added !== null
                  ? `Imported ${outcome.added.toLocaleString()} ${outcome.added === 1 ? "transaction" : "transactions"}${
                      outcome.skipped ? ` · ${outcome.skipped.toLocaleString()} already here` : ""
                    }${outcome.categorized ? ` · ${plural(outcome.categorized, "categorized", "categorized")} by your rules` : ""}`
                  : outcome.text}
              </span>
              {outcome.ok && rules.length > 0 && (
                <button className={styles.linkBtn} onClick={() => enableOverlay(Overlay.AutoCategorizeModal)}>
                  Rules
                </button>
              )}
              {outcome.ok && (
                <button className={styles.linkBtn} onClick={viewImported}>
                  View in Transactions <FiChevronRight />
                </button>
              )}
              <button className={styles.iconBtn} onClick={() => setOutcome(null)} aria-label="Dismiss">
                <FiX />
              </button>
            </div>
          )}

          {!importFile ? (
            <button className={styles.dropButton} onClick={chooseImportFile}>
              <FiUpload />
              <span>Choose a CSV file…</span>
            </button>
          ) : (
            <div className={styles.importForm}>
              <div className={styles.fileChip}>
                <FiFileText />
                <span className={styles.fileChipName}>{fileName(importFile)}</span>
                <button className={styles.iconBtn} onClick={clearImport} aria-label="Remove file">
                  <FiX />
                </button>
              </div>

              {importing && matches === null ? (
                <span className={styles.muted}>
                  <Spinner size="xs" /> Reading file…
                </span>
              ) : matches && matches.length > 0 ? (
                <div className={styles.importRow}>
                  <label className={styles.formatField}>
                    <span className={styles.fieldLabel}>Which bank or format is this?</span>
                    <select
                      className={styles.select}
                      value={selectedFormat}
                      onChange={(e) => setSelectedFormat(e.target.value)}
                    >
                      <option value="">Choose a format…</option>
                      {detected.length > 0 && (
                        <optgroup label="Detected">
                          {detected.map((k) => (
                            <option key={k} value={k}>
                              {builtInLabel(k)}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {custom.length > 0 && (
                        <optgroup label="Your formats">
                          {custom.map((k) => (
                            <option key={k} value={k}>
                              {definitions.find((d) => d.id === k)?.name ?? k}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </label>
                  <Button colorPalette="blue" onClick={runImport} disabled={!selectedFormat} loading={importing} loadingText="Importing…">
                    Import
                  </Button>
                </div>
              ) : (
                <div className={styles.noMatch}>
                  <span>
                    No saved format matches this file. Create one by telling the app which column holds the date,
                    description and amount.
                  </span>
                  <Button size="sm" variant="outline" onClick={() => startNewFormat(importFile)}>
                    Create a format from this file
                  </Button>
                </div>
              )}
              {matches && matches.length > 0 && (
                <button className={styles.subtleLink} onClick={() => startNewFormat(importFile)}>
                  Not listed? Create a format from this file
                </button>
              )}
            </div>
          )}
        </section>

        <div className={styles.section}>
          <span className={styles.sectionTitle}>Export & backup</span>
          <span className={styles.emptyText}>
            Export transactions to CSV, or back up everything to a single file. Importing a backup saves your current
            data first, so you can undo it.
          </span>
          <div className={styles.actionsRow}>
            <button className={styles.btn} onClick={handleExportCsv}>
              Export transactions (CSV)
            </button>
            <button className={styles.btn} onClick={handleExportBackup}>
              Export full backup
            </button>
            <button className={styles.btn} onClick={importBackupWithUndo}>
              Import backup…
            </button>
          </div>
          <AutomaticBackups />
        </div>

        <NearbyShareCard />

        <div ref={formatsRef}>
          <RecordSection
            title="CSV formats"
            description="Tell the app how to read your bank's CSV files. Built-in formats for common banks are detected automatically."
            addLabel="Add format"
            onAdd={() => startNewFormat()}
          >
            <RecordList empty="No custom formats yet.">
              {editingId === NEW_FORMAT && (
                <RecordRow title="New format" expanded onToggle={() => setEditingId(null)}>
                  <CsvFormatEditor {...editorProps} isNew />
                </RecordRow>
              )}
              {definitions.map((def) => (
                <RecordRow
                  key={def.id}
                  title={def.name}
                  summary={describeFormat(def)}
                  expanded={editingId === def.id}
                  onToggle={() => toggleFormat(def)}
                >
                  <CsvFormatEditor
                    {...editorProps}
                    isNew={false}
                    onDelete={() => {
                      removeDefinition(def.id);
                      setEditingId(null);
                    }}
                  />
                </RecordRow>
              ))}
            </RecordList>
          </RecordSection>
        </div>
      </div>
    </GenericPage>
  );
}
