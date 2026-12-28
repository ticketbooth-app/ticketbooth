import { toast as sonner } from "sonner";

export const toast = ({ text, error, undo }: { text: string; error?: boolean; undo?: () => void }) =>
  (error ? sonner.error : sonner.success)(text, undo ? { duration: 7000, action: { label: "Undo", onClick: undo } } : undefined);
