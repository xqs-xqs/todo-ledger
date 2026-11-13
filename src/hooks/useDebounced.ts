import { useEffect, useState } from "react";

/** value 停下来 delay 毫秒没变，才换成它（边打字边搜索时，不是每敲一个字查一次）。 */
export function useDebounced<T>(value: T, delay: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}
