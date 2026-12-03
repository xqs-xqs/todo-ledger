import { ClientResponseError } from "pocketbase";
import { describe, expect, test } from "vitest";

import { AuthExpiredError, classifyError } from "./errors";

/** 响应体的形状照 PocketBase 0.40 的真实返回（集成测试里核对过） */
const responseError = (status: number, response: object) =>
  new ClientResponseError({ status, response });

const fieldError = (field: string, code: string, status = 400) =>
  responseError(status, {
    status,
    message: "Failed.",
    data: { [field]: { code, message: "..." } },
  });

/** batch 失败时，失败那一步的响应包在 data.requests.<第几个>.response 里 */
const inBatch = (inner: ClientResponseError, index = 0) =>
  responseError(400, {
    status: 400,
    message: "Batch transaction failed.",
    data: {
      requests: {
        [String(index)]: {
          code: "batch_request_failed",
          response: inner.response,
        },
      },
    },
  });

describe("classifyError", () => {
  test("没连上服务器：状态码 0，或者请求被中止", () => {
    expect(classifyError(new ClientResponseError({ status: 0 }))).toEqual({
      kind: "network",
    });
    expect(classifyError(new ClientResponseError({ isAbort: true })).kind).toBe(
      "network",
    );
  });

  test("代理连不上 PocketBase（开发时的 Vite、部署时的反向代理）：502–504 也算没连上", () => {
    for (const status of [502, 503, 504]) {
      expect(classifyError(responseError(status, {})).kind).toBe("network");
    }
  });

  test("版本冲突：单条请求和 batch 里都认得出", () => {
    const conflict = fieldError("version", "version_conflict", 409);
    expect(classifyError(conflict).kind).toBe("stale");
    expect(classifyError(inBatch(conflict, 1)).kind).toBe("stale");
  });

  test("记录不在了（404）也算别处改过", () => {
    expect(classifyError(responseError(404, { status: 404 })).kind).toBe(
      "stale",
    );
    expect(
      classifyError(inBatch(responseError(404, { status: 404, data: {} })))
        .kind,
    ).toBe("stale");
  });

  test("那天满了", () => {
    const full = fieldError("planned_date", "day_full");
    expect(classifyError(full).kind).toBe("day_full");
    expect(classifyError(inBatch(full)).kind).toBe("day_full");
  });

  test("池子满了", () => {
    const full = fieldError("pool", "pool_full");
    expect(classifyError(full).kind).toBe("pool_full");
    expect(classifyError(inBatch(full, 1)).kind).toBe("pool_full");
  });

  test("周期事项已经有一期在日程里（v0.2）", () => {
    const active = fieldError("recurring", "recurring_active");
    expect(classifyError(inBatch(active, 2)).kind).toBe("recurring_active");
  });

  test("要合并的标签刚被合并过（v0.2）：算别处改过", () => {
    expect(classifyError(fieldError("tag", "tag_merged", 409)).kind).toBe(
      "stale",
    );
  });

  test("要删的条目别处刚处理过（v0.3）：算别处改过", () => {
    expect(classifyError(fieldError("item", "not_deletable", 409)).kind).toBe(
      "stale",
    );
  });

  test("说明别处刚改过（v0.5）：算别处改过", () => {
    expect(classifyError(fieldError("note", "note_changed", 409)).kind).toBe(
      "stale",
    );
  });

  test("重试时 id 已存在：上一次其实存上了", () => {
    const duplicate = fieldError("id", "validation_not_unique");
    expect(classifyError(inBatch(duplicate)).kind).toBe("already_saved");
  });

  test("登录失效", () => {
    expect(classifyError(new AuthExpiredError()).kind).toBe("auth");
    expect(classifyError(responseError(401, { status: 401 })).kind).toBe(
      "auth",
    );
  });

  test("其他错误带上服务器的说明", () => {
    expect(
      classifyError(
        responseError(400, { message: "Failed to create record.", data: {} }),
      ),
    ).toEqual({ kind: "unknown", message: "Failed to create record." });
    expect(classifyError(new Error("boom"))).toEqual({
      kind: "unknown",
      message: "Error: boom",
    });
  });
});
