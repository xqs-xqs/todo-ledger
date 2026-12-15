import { createContext, useContext } from "react";

export const ComposerContext = createContext<((date: string) => void) | null>(
  null,
);
export function useComposer() {
  const compose = useContext(ComposerContext);
  if (!compose) throw new Error("Missing ComposerContext");
  return compose;
}
