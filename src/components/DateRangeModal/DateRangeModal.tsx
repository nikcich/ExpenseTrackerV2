import { closeAllOverlays, Overlay, useActiveOverlay } from "@/store/OverlayStore";
import { instantBrushRange$ } from "@/store/store";
import { Box, Button, Field, Input, Stack, Text } from "@chakra-ui/react";
import { endOfDay, format } from "date-fns";
import { useEffect, useState } from "react";
import { GenericModal } from "../GenericModal/GenericModal";
import { ModalHeader } from "../GenericModal/ModalHeader";

const toInputValue = (ts: number): string => format(new Date(ts), "yyyy-MM-dd");

const parseLocalDate = (value: string): Date => {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export const DateRangeModal = () => {
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const isOpen = useActiveOverlay() === Overlay.DateRangeModal;

  useEffect(() => {
    if (!isOpen) return;
    const range = instantBrushRange$.getValue();
    setStartDate(range ? toInputValue(range[0]) : "");
    setEndDate(range ? toInputValue(range[1]) : "");
  }, [isOpen]);

  const start = startDate ? parseLocalDate(startDate).getTime() : NaN;
  const end = endDate ? endOfDay(parseLocalDate(endDate)).getTime() : NaN;
  const complete = !Number.isNaN(start) && !Number.isNaN(end);
  const reversed = complete && start > end;

  const apply = () => {
    if (!complete || reversed) return;
    instantBrushRange$.next([start, end]);
    closeAllOverlays();
  };

  return (
    <GenericModal overlay={Overlay.DateRangeModal}>
      <ModalHeader
        title="Date range"
        description="Every page with a date range shows data between these dates, including both days."
      />
      <Stack direction="row" gap={3}>
        <Field.Root>
          <Field.Label>From</Field.Label>
          <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </Field.Root>
        <Field.Root>
          <Field.Label>To</Field.Label>
          <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </Field.Root>
      </Stack>
      {reversed && (
        <Text fontSize="sm" color="fg.error" mt={2}>
          The start date is after the end date.
        </Text>
      )}

      <Box mt={6} display="flex" justifyContent="flex-end" gap={2}>
        <Button variant="ghost" onClick={closeAllOverlays}>
          Cancel
        </Button>
        <Button data-primary="true" colorPalette="blue" onClick={apply} disabled={!complete || reversed}>
          Apply
        </Button>
      </Box>
    </GenericModal>
  );
};
