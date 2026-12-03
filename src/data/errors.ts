// 写入失败的统一分类。界面按分类决定怎么提示：
// - network：没连上服务器（包括开发代理、反向代理报的 502–504）。输入保留，可以重试。
// - stale：别处已经改过（版本冲突、记录不在了、要合并的标签刚被合并过、要删的条目别处刚处理过、说明别处刚改过）。不重试，刷新后让用户重新操作。
// - day_full：服务器复核时发现那天满了。刷新后提示。
// - pool_full：服务器复核时发现池子满了。刷新后提示。
// - recurring_active：周期事项已经有一期在日程里，不能再有一期（v0.2，取消完成上一期时会碰到）。刷新后提示。
// - already_saved：重试时服务器说 id 已存在，说明上一次其实存上了，按成功处理。
// - auth：登录失效，回到登录页。
// - unknown：其他错误，带上服务器的说明，可以重试。
import { ClientResponseError } from "pocketbase";

export type Failure =
  | { kind: "network" }
  | { kind: "stale" }
  | { kind: "day_full" }
  | { kind: "pool_full" }
  | { kind: "recurring_active" }
  | { kind: "already_saved" }
  | { kind: "auth" }
  | { kind: "unknown"; message: string };

/** 本机发现登录已过期时抛这个，不发请求。 */
export class AuthExpiredError extends Error {
  constructor() {
    super("登录已过期");
    this.name = "AuthExpiredError";
  }
}

const GATEWAY_ERRORS = [502, 503, 504];

export function classifyError(error: unknown): Failure {
  if (error instanceof AuthExpiredError) return { kind: "auth" };
  if (!(error instanceof ClientResponseError)) {
    return { kind: "unknown", message: String(error) };
  }
  if (error.status === 0 || error.isAbort) return { kind: "network" };
  // PocketBase 自己不返回这几个，只有它前面的代理在连不上它时才返回
  if (GATEWAY_ERRORS.includes(error.status)) return { kind: "network" };

  const responses = innerResponses(error.response);
  const has = (field: string, code: string) =>
    responses.some((response) => fieldCode(response, field) === code);
  const statuses = [error.status, ...responses.map(statusOf)];

  if (has("id", "validation_not_unique")) return { kind: "already_saved" };
  if (
    has("version", "version_conflict") ||
    has("tag", "tag_merged") ||
    has("item", "not_deletable") ||
    has("note", "note_changed") ||
    statuses.includes(404)
  ) {
    return { kind: "stale" };
  }
  if (has("planned_date", "day_full")) return { kind: "day_full" };
  if (has("pool", "pool_full")) return { kind: "pool_full" };
  if (has("recurring", "recurring_active")) return { kind: "recurring_active" };
  if (statuses.includes(401)) return { kind: "auth" };
  return { kind: "unknown", message: error.message };
}

/** 响应体本身，加上 batch 里失败的那一步的响应体。 */
function innerResponses(response: unknown): unknown[] {
  const requests = get(get(response, "data"), "requests");
  if (typeof requests !== "object" || requests === null) return [response];
  return [
    response,
    ...Object.values(requests).map((request) => get(request, "response")),
  ];
}

/** PocketBase 字段错误的格式：data.<字段>.code */
function fieldCode(response: unknown, field: string): unknown {
  return get(get(get(response, "data"), field), "code");
}

function statusOf(response: unknown): number {
  const status = get(response, "status");
  return typeof status === "number" ? status : 0;
}

function get(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)[key]
    : undefined;
}
