import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

type Props = Omit<React.ComponentProps<typeof NativeSelect>, "children"> & { options: (string | [value: string, label: string])[] };

/** The shadcn native select, fed from a list. */
export const Pick = ({ options, ...props }: Props) => (
  <NativeSelect {...props}>
    {options.map((o) => {
      const [value, label] = typeof o === "string" ? [o, o] : o;
      return <NativeSelectOption key={value} value={value}>{label}</NativeSelectOption>;
    })}
  </NativeSelect>
);
