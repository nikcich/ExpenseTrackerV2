import { closeAllOverlays, Overlay } from "@/store/OverlayStore";
import { GenericModal } from "../GenericModal/GenericModal";
import { ModalHeader } from "../GenericModal/ModalHeader";
import { Button, Input, Text, VStack } from "@chakra-ui/react";
import { useCallback, useState } from "react";
import { setSelection, useSelection } from "@/store/SelectionStore";
import { useGetExpenseById } from "@/hooks/expenses";
import { Expense } from "@/types/types";
import { useAllGroups } from "@/utils/tags";
import { INCOME_GROUP, SAVINGS_GROUP } from "@/utils/expense-utils";
import { preventDoubleClick, SHORTCUT_COOLDOWN } from "@/utils/utils";
import { useExpenseTrackerService } from "@/services/ServiceProvider";

export const GroupModal = () => {
  const service = useExpenseTrackerService();
  const ALL_GROUPS = useAllGroups();
  const selection = useSelection();
  const getExpenseById = useGetExpenseById();
  const [saving, setSaving] = useState(false);
  const [group, setGroup] = useState("");

  const onClose = useCallback(() => {
    setGroup("");
    setSelection([]);
    closeAllOverlays();
  }, []);

  const handleSave = useCallback(
    preventDoubleClick(async (groupStr: string) => {
      setSaving(true);
      const nextGroup = groupStr.trim() || undefined;
      const expenses = selection
        .map((id) => getExpenseById(id))
        .filter((e): e is Expense => e !== undefined);
      await service.updateBulkExpenses(
        expenses.map((e) => e.id),
        expenses.map((e) => ({ ...e, group: nextGroup })),
      );
      setSaving(false);
      onClose();
    }, SHORTCUT_COOLDOWN),
    [selection, service, getExpenseById, onClose],
  );

  const count = selection.length;
  const trimmed = group.trim();

  return (
    <GenericModal overlay={Overlay.GroupModal}>
      <ModalHeader
        title={`Set group for ${count} ${count === 1 ? "expense" : "expenses"}`}
        description={`Replaces the current group on ${count === 1 ? "this expense" : `all ${count} expenses`}. Leave empty to remove them from their group.`}
        onClose={onClose}
      />
      <VStack align="stretch">
        <Input
          type="text"
          value={group}
          onChange={(e) => setGroup(e.target.value)}
          placeholder="Group name (e.g. Japan Trip)"
          list="group-modal-groups"
        />
        <datalist id="group-modal-groups">
          {ALL_GROUPS.map((g) => (
            <option key={g} value={g} />
          ))}
        </datalist>
        {trimmed === INCOME_GROUP && (
          <Text fontSize="sm" color="green.400">
            These will be counted as income, not spending.
          </Text>
        )}
        {trimmed === SAVINGS_GROUP && (
          <Text fontSize="sm" color="yellow.400">
            These will be counted as savings, not spending.
          </Text>
        )}
      </VStack>

      <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", marginTop: "16px" }}>
        <Button variant="ghost" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button
          data-primary="true"
          colorPalette="green"
          loading={saving}
          loadingText="Saving…"
          onClick={() => handleSave(group)}
        >
          {trimmed ? "Save" : "Remove from group"}
        </Button>
      </div>
    </GenericModal>
  );
};
