import { closeAllOverlays, Overlay } from "@/store/OverlayStore";
import { GenericModal } from "../GenericModal/GenericModal";
import { ModalHeader } from "../GenericModal/ModalHeader";
import { Alert, VStack } from "@chakra-ui/react";
import { useCallback, useState } from "react";
import { ExpenseForm } from "../ExpenseForm/ExpenseForm";
import { Expense } from "@/types/types";
import { useExpenseTrackerService } from "@/services/ServiceProvider";

export const CreateExpenseModal = () => {
  const service = useExpenseTrackerService();
  const [error, setError] = useState<string | null>(null);

  const onClose = useCallback(() => {
    setError(null);
    closeAllOverlays();
  }, []);

  const handleCreateExpense = useCallback(
    async (partial: Partial<Expense>) => {
      const res = await service.addExpenseManual({
        id: "",
        amount: 0,
        description: "",
        date: "",
        tags: [],
        ...partial,
      });
      if (res.status >= 400) {
        setError(res.header);
        return;
      }
      onClose();
    },
    [service, onClose],
  );

  return (
    <GenericModal overlay={Overlay.ManualModal}>
      <ModalHeader
        title="New expense"
        description="Add a transaction by hand. Choose Income or Savings at the top to record money coming in or set aside."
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
        <ExpenseForm expense={undefined} onSubmit={handleCreateExpense} onCancel={onClose} type="create" />
      </VStack>
    </GenericModal>
  );
};
