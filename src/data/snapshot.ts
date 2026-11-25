// 数据快照（v0.2 M41）：每次从服务器取到数据，都在本机存一份；没连上服务器时，读取改用这份，界面进入离线只读。
// 存在 localStorage：打开时同步就能读到，不用等。池子的条目几百条、日程几十条，加起来几百 KB 以内。
// 只存显示要用的几样（设置、日程、池子、周期事项、标签）；周报和搜索在服务器上算，离线时照常显示“连不上服务器”。
// 退出登录时清掉。
import { PREF_PREFIX } from "../lib/devicePrefs";
import { classifyError } from "./errors";
import { markOffline, markOnline } from "./offline";

/** 存了快照的几样数据。active-items 不带日期：跨过日界线后没网，照样用跨过之前取到的那份 */
export const SNAPSHOTS = [
  "settings",
  "active-items",
  "pool-items",
  "recurring",
  "tags",
  "tag-uses",
] as const;
export type SnapshotName = (typeof SNAPSHOTS)[number];

/** “数据截至”按这几样里最早存的那份算：日程、池子是同一个时候的才不会对不上 */
const SHOWN_DATA: readonly SnapshotName[] = [
  "settings",
  "active-items",
  "pool-items",
  "recurring",
];

const KEY_PREFIX = `${PREF_PREFIX}snapshot:`;

interface Saved<T> {
  savedAt: number;
  data: T;
}

/** localStorage 里用到的那几个方法，测试时换成内存里的 */
export type SnapshotStorage = Pick<
  Storage,
  "getItem" | "setItem" | "removeItem"
>;

export function createSnapshotStore(storage: () => SnapshotStorage) {
  function save(name: SnapshotName, data: unknown, savedAt: number): void {
    try {
      storage().setItem(
        KEY_PREFIX + name,
        JSON.stringify({ savedAt, data } satisfies Saved<unknown>),
      );
    } catch {
      // 存不上（空间满了、浏览器不让存）：离线时就没有这一样，照常显示“连不上服务器”
    }
  }

  function load<T>(name: SnapshotName): Saved<T> | undefined {
    try {
      const stored = storage().getItem(KEY_PREFIX + name);
      if (stored === null) return undefined;
      const value = JSON.parse(stored) as Partial<Saved<T>>;
      if (typeof value.savedAt !== "number" || !("data" in value)) {
        return undefined;
      }
      return value as Saved<T>;
    } catch {
      return undefined;
    }
  }

  /** 显示的数据截至什么时候：设置、日程、池子、周期事项里最早存的那份；一份都没有时是 null。 */
  function shownSince(): number | null {
    const times = SHOWN_DATA.flatMap((name) => load(name)?.savedAt ?? []);
    return times.length > 0 ? Math.min(...times) : null;
  }

  function clear(): void {
    for (const name of SNAPSHOTS) {
      try {
        storage().removeItem(KEY_PREFIX + name);
      } catch {
        // 读写不了的话本来也没存上
      }
    }
  }

  /**
   * 读取时包一层：取到了就存一份快照、算作联网；没连上服务器（network）而且有快照，就返回快照、算作离线。
   * 别的错误（登录失效、数据坏了）照常抛出。
   */
  async function withSnapshot<T>(
    name: SnapshotName,
    fetcher: () => Promise<T>,
    now: () => number = Date.now,
  ): Promise<T> {
    let data: T;
    try {
      data = await fetcher();
    } catch (error) {
      const saved = classifyError(error).kind === "network" && load<T>(name);
      if (!saved) throw error;
      markOffline();
      return saved.data;
    }
    save(name, data, now());
    markOnline();
    return data;
  }

  return { save, load, shownSince, clear, withSnapshot };
}

export const snapshots = createSnapshotStore(() => localStorage);
