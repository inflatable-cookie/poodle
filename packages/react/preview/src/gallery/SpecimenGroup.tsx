import type { ReactNode } from "react";
import { Eyebrow, Text } from "@inflatable-cookie/poodle-react";

export interface SpecimenGroupProps {
  label: string;
  description?: string;
  children?: ReactNode;
}

export function SpecimenGroup({ label, description, children }: SpecimenGroupProps) {
  return (
    <div className="poodle-specimen-group">
      <Eyebrow>{label}</Eyebrow>
      {description ? (
        <Text tone="muted" size="sm" spacing="compact">{description}</Text>
      ) : null}
      <div className="poodle-specimen-group__content">{children}</div>
    </div>
  );
}
