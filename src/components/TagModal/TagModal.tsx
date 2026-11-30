import { closeAllOverlays, Overlay } from "@/store/OverlayStore";
import { GenericModal } from "../GenericModal/GenericModal";
import { ModalHeader } from "../GenericModal/ModalHeader";
import { Button, VStack } from "@chakra-ui/react";
import { useCallback, useState } from "react";
import { setSelection, useSelection } from "@/store/SelectionStore";
import { useGetExpenseById } from "@/hooks/expenses";
import { Expense, Tag } from "@/types/types";
import { MultiSelectInput } from "../ExpenseForm/MultiSelectInput";
import { useAllTagsOptions } from "@/utils/tags";
import { preventDoubleClick, SHORTCUT_COOLDOWN } from "@/utils/utils";
import { useExpenseTrackerService } from "@/services/ServiceProvider";

export const TagModal = () => {
  const service = useExpenseTrackerService();
  const ALL_TAGS_OPTIONS = useAllTagsOptions();
  const selection = useSelection();
  const getExpenseById = useGetExpenseById();
  const [saving, setSaving] = useState(false);
  const [tags, setTags] = useState<string[]>([]);

  const onClose = useCallback(() => {
    setTags([]);
    setSelection([]);
    closeAllOverlays();
  }, []);

  const handleSave = useCallback(
    preventDoubleClick(async (nextTags: string[]) => {
      setSaving(true);
      const expenses = selection
        .map((id) => getExpenseById(id))
        .filter((e): e is Expense => e !== undefined);
      await service.updateBulkExpenses(
        expenses.map((e) => e.id),
        expenses.map((e) => ({ ...e, tags: nextTags as Tag[] })),
      );
      setSaving(false);
      onClose();
    }, SHORTCUT_COOLDOWN),
    [selection, service, getExpenseById, onClose],
  );

  const count = selection.length;

  return (
    <GenericModal overlay={Overlay.TagModal}>
      <ModalHeader
        title={`Tag ${count} ${count === 1 ? "expense" : "expenses"}`}
        description={`Replaces the existing tags on ${count === 1 ? "this expense" : `all ${count} expenses`}. Leave empty to remove their tags.`}
        onClose={onClose}
      />
      <VStack>
        <MultiSelectInput
          options={ALL_TAGS_OPTIONS}
          value={ALL_TAGS_OPTIONS.filter((o) => tags.includes(o.value))}
          onChange={setTags}
          label="Tags"
          placeholder="Select tags"
        />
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
          onClick={() => handleSave(tags)}
        >
          {tags.length === 0 ? "Remove tags" : "Save"}
        </Button>
      </div>
    </GenericModal>
  );
};
