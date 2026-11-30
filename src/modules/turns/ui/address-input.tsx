"use client";

import { useId, type ComponentProps } from "react";
import { Input } from "@/components/ui/input";

/** How many suggestions go in the list: the browser filters them while the user types. */
const MAX_SUGGESTIONS = 300;

type InputProps = Omit<ComponentProps<typeof Input>, "list" | "autoComplete">;

/** A text input that suggests the addresses already used (native datalist: it filters as the user types). */
export function AddressInput({ addresses, ...props }: InputProps & { addresses: readonly string[] }) {
  const listId = useId();
  return (
    <>
      <Input {...props} list={listId} autoComplete="off" />
      <datalist id={listId}>
        {addresses.slice(0, MAX_SUGGESTIONS).map((address) => (
          <option key={address} value={address} />
        ))}
      </datalist>
    </>
  );
}
