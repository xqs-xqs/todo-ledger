// 每台设备各自的偏好（比如上次用的视图），存在本机的 localStorage，不进服务器。
// 没存过、存的值不认识（以后改了名字）、浏览器不让读写（无痕模式）时，都用默认值，不报错。

const PREFIX = "todo-ledger:";

export function readPref<T extends string>(
  key: string,
  allowed: readonly T[],
  fallback: T,
): T {
  try {
    const stored = localStorage.getItem(PREFIX + key);
    return allowed.find((option) => option === stored) ?? fallback;
  } catch {
    return fallback;
  }
}

export function writePref(key: string, value: string): void {
  try {
    localStorage.setItem(PREFIX + key, value);
  } catch {
    // 存不上就只在这次打开时有效
  }
}
