import { Input } from "../components/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/select";
import { Textarea } from "../components/textarea";
import { FormField } from "./form-field";

export function LabeledInput({
  label,
  value,
  onValueChange,
  placeholder,
  description,
  error,
  disabled,
}: {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  description?: string;
  error?: string;
  disabled?: boolean;
}) {
  return (
    <FormField
      label={label}
      {...(description ? { description } : {})}
      {...(error ? { error } : {})}
      {...(disabled !== undefined ? { disabled } : {})}
      renderControl={(controlProps) => (
        <Input
          {...controlProps}
          value={value}
          placeholder={placeholder}
          onChange={(event) => onValueChange(event.target.value)}
        />
      )}
    />
  );
}

export function LabeledTextarea({
  label,
  value,
  onValueChange,
  rows = 4,
  description,
  error,
  disabled,
}: {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  rows?: number;
  description?: string;
  error?: string;
  disabled?: boolean;
}) {
  return (
    <FormField
      label={label}
      {...(description ? { description } : {})}
      {...(error ? { error } : {})}
      {...(disabled !== undefined ? { disabled } : {})}
      renderControl={(controlProps) => (
        <Textarea
          {...controlProps}
          value={value}
          rows={rows}
          onChange={(event) => onValueChange(event.target.value)}
        />
      )}
    />
  );
}

export function LabeledSelect({
  label,
  value,
  onValueChange,
  options,
  description,
  disabled,
}: {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  options: ReadonlyArray<{ value: string; label: string }>;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <FormField
      label={label}
      {...(description ? { description } : {})}
      {...(disabled !== undefined ? { disabled } : {})}
      renderControl={({ name, required, ...triggerProps }) => (
        <Select
          value={value}
          onValueChange={(next) => {
            if (next !== null) onValueChange(next);
          }}
          {...(name ? { name } : {})}
          {...(required ? { required } : {})}
          {...(disabled !== undefined ? { disabled } : {})}
        >
          <SelectTrigger {...triggerProps} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      )}
    />
  );
}
