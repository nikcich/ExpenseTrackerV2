import { closeAllOverlays, Overlay } from "@/store/OverlayStore";
import { GenericModal } from "../GenericModal/GenericModal";
import { ModalHeader } from "../GenericModal/ModalHeader";
import { Alert, Button, VStack } from "@chakra-ui/react";
import { useCallback, useState } from "react";
import { setSelection, useSelection } from "@/store/SelectionStore";
import { useGetExpenseById } from "@/hooks/expenses";
import { ExpenseForm } from "../ExpenseForm/ExpenseForm";
import { Expense } from "@/types/types";
import { useExpenseTrackerService } from "@/services/ServiceProvider";

export const EditModal = () => {
  const service = useExpenseTrackerService();
  const selection = useSelection();
  const getExpenseById = useGetExpenseById();
  const [error, setError] = useState<string | null>(null);
  const [index, setIndex] = useState(0);

  const expenses = selection.map((id) => getExpenseById(id)).filter((e): e is Expense => e !== undefined);
  const count = expenses.length;
  const current = expenses[Math.min(index, count - 1)];
  const isLast = index >= count - 1;

  const onClose = useCallback(() => {
    setError(null);
    setIndex(0);
    setSelection([]);
    closeAllOverlays();
  }, []);

  const goTo = (next: number) => {
    setError(null);
    setIndex(Math.max(0, Math.min(next, count - 1)));
  };

  const handleSave = useCallback(
    async (partial: Partial<Expense>, expense: Expense) => {
      const updated: Expense = { ...expense, ...partial };
      const res = await service.updateExpense(updated.id, updated);
      if (res.status >= 400) {
        setError(res.header);
        return;
      }
      setError(null);
      if (isLast) onClose();
      else setIndex((i) => i + 1);
    },
    [service, isLast, onClose],
  );

  return (
    <GenericModal overlay={Overlay.EditModal}>
      <ModalHeader
        title={count > 1 ? `Edit expense ${index + 1} of ${count}` : "Edit expense"}
        description={
          count > 1 ? "Each expense is saved when you press Save, and the next one opens." : undefined
        }
        onClose={onClose}
      />
      {error && (
        <Alert.Root status="error" mb={4}>
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{error}</Alert.Title>
          </Alert.Content>
        </Alert.Root>
      )}
      <VStack>
        {current && (
          <div key={current.id} style={{ width: "100%" }}>
            <ExpenseForm
              expense={current}
              onSubmit={(partial) => handleSave(partial, current)}
              onCancel={onClose}
              cancelLabel={count > 1 ? "Done" : "Cancel"}
              type="edit"
              extraActions={
                count > 1 ? (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => goTo(index - 1)} disabled={index === 0}>
                      Previous
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => goTo(index + 1)} disabled={isLast}>
                      Skip
                    </Button>
                  </>
                ) : undefined
              }
            />
          </div>
        )}
      </VStack>

    </GenericModal>
  );
};
