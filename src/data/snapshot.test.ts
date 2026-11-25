import { ClientResponseError } from "pocketbase";
import { beforeEach, expect, test } from "vitest";

import { isOffline, markOnline } from "./offline";
import { createSnapshotStore, type SnapshotStorage } from "./snapshot";

function memoryStorage(): SnapshotStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

const networkError = () => new ClientResponseError({ status: 0 });
const fails = (error: Error) => () => Promise.reject(error);
const gives =
  <T>(data: T) =>
  () =>
    Promise.resolve(data);

let storage: ReturnType<typeof memoryStorage>;
let store: ReturnType<typeof createSnapshotStore>;

beforeEach(() => {
  storage = memoryStorage();
  store = createSnapshotStore(() => storage);
  markOnline();
});

test("取到了：返回服务器的数据，存一份快照，算联网", async () => {
  const data = [{ id: "a" }];
  expect(await store.withSnapshot("pool-items", gives(data), () => 1000)).toBe(
    data,
  );
  expect(store.load("pool-items")).toEqual({ savedAt: 1000, data });
  expect(isOffline()).toBe(false);
});

test("没连上、有快照：返回快照，算离线", async () => {
  await store.withSnapshot("pool-items", gives(["旧的"]), () => 1000);
  expect(await store.withSnapshot("pool-items", fails(networkError()))).toEqual(
    ["旧的"],
  );
  expect(isOffline()).toBe(true);
});

test("离线后又取到了：回到联网，快照换成新的", async () => {
  await store.withSnapshot("settings", gives(1), () => 1000);
  await store.withSnapshot("settings", fails(networkError()));
  expect(isOffline()).toBe(true);
  await store.withSnapshot("settings", gives(2), () => 2000);
  expect(isOffline()).toBe(false);
  expect(store.load("settings")).toEqual({ savedAt: 2000, data: 2 });
});

test("没连上、没有快照（第一次打开就没网）：照常报错", async () => {
  const error = networkError();
  await expect(store.withSnapshot("pool-items", fails(error))).rejects.toBe(
    error,
  );
  expect(isOffline()).toBe(false);
});

test("别的错误（登录失效、数据坏了）：照常报错，不拿快照充数", async () => {
  await store.withSnapshot("settings", gives(1), () => 1000);
  const error = new ClientResponseError({ status: 401 });
  await expect(store.withSnapshot("settings", fails(error))).rejects.toBe(
    error,
  );
  const broken = new Error("设置的值不对");
  await expect(store.withSnapshot("settings", fails(broken))).rejects.toBe(
    broken,
  );
  expect(isOffline()).toBe(false);
});

test("数据截至：设置、日程、池子、周期事项里最早存的那份；标签不算", () => {
  expect(store.shownSince()).toBeNull();
  store.save("settings", 1, 3000);
  store.save("active-items", [], 2000);
  store.save("pool-items", [], 4000);
  store.save("tags", [], 1000);
  expect(store.shownSince()).toBe(2000);
});

test("退出登录：快照全部清掉", () => {
  store.save("settings", 1, 1000);
  store.save("tag-uses", [], 1000);
  store.clear();
  expect(storage.map.size).toBe(0);
  expect(store.load("settings")).toBeUndefined();
});

test("存的东西坏了、读写不了：当没有快照", () => {
  storage.map.set("todo-ledger:snapshot:settings", "{不是 JSON");
  expect(store.load("settings")).toBeUndefined();
  storage.map.set("todo-ledger:snapshot:settings", JSON.stringify({ data: 1 }));
  expect(store.load("settings")).toBeUndefined();

  const blocked = createSnapshotStore(() => {
    throw new Error("浏览器不让读写");
  });
  blocked.save("settings", 1, 1000);
  expect(blocked.load("settings")).toBeUndefined();
});
