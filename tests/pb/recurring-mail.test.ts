// pb_hooks/recurring_mail.pb.js：周期事项的邮件提醒（M37）。
// 起一个只会收信的假 SMTP 服务器，在后台的设置里把发信指向它；检查用 PocketBase 的 crons 接口马上运行一次
// （它在后台跑，等 mail_log 里出现记录再看收到了什么）。
import { createServer, type AddressInfo, type Server } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";

import { afterAll, beforeAll, expect, test, vi } from "vitest";

import { addDays, logicalDate } from "../../src/domain/dates.ts";
import { isRemindDay } from "../../src/domain/recurring.ts";
import { startPocketBase, type TestServer } from "./server.ts";

vi.setConfig({ testTimeout: 20_000 });

/** 收到的信：收件人和原文 */
interface Mail {
  to: string[];
  data: string;
}

/** 只会收信的 SMTP 服务器：不加密、不登录，什么都说好。 */
function startSmtp(): Promise<{ server: Server; port: number; mails: Mail[] }> {
  const mails: Mail[] = [];
  const server = createServer((socket) => {
    socket.write("220 localhost ESMTP\r\n");
    let buffer = "";
    let data: string | null = null;
    let to: string[] = [];
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      let end: number;
      while ((end = buffer.indexOf("\r\n")) !== -1) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (data !== null) {
          if (line === ".") {
            mails.push({ to, data });
            data = null;
            to = [];
            socket.write("250 OK\r\n");
          } else {
            data += `${line}\n`;
          }
          continue;
        }
        const command = line.slice(0, 4).toUpperCase();
        if (command === "EHLO" || command === "HELO") {
          socket.write("250 localhost\r\n");
        } else if (command === "RCPT") {
          to.push(/<(.*)>/.exec(line)?.[1] ?? "");
          socket.write("250 OK\r\n");
        } else if (command === "DATA") {
          data = "";
          socket.write("354 go ahead\r\n");
        } else if (command === "QUIT") {
          socket.end("221 bye\r\n");
        } else {
          socket.write("250 OK\r\n"); // MAIL、RSET、NOOP
        }
      }
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () =>
      resolve({ server, port: (server.address() as AddressInfo).port, mails }),
    );
  });
}

let pb: TestServer;
let smtp: Awaited<ReturnType<typeof startSmtp>>;
beforeAll(async () => {
  smtp = await startSmtp();
  pb = await startPocketBase();
});
afterAll(async () => {
  await pb.stop();
  smtp.server.close();
});

const records = (table: string, id = "") =>
  `/api/collections/${table}/records${id && `/${id}`}`;

async function setSetting(key: string, value: unknown) {
  const list = await pb.user<{ items: { id: string }[] }>(
    "GET",
    `${records("settings")}?filter=${encodeURIComponent(`key='${key}'`)}`,
  );
  const { status } = await pb.user(
    "PATCH",
    records("settings", list.body.items[0]?.id),
    { value },
  );
  expect(status).toBe(200);
}

async function enableSmtp() {
  const { status } = await pb.superuser("PATCH", "/api/settings", {
    meta: { senderAddress: "sender@example.com", senderName: "todo-ledger" },
    smtp: { enabled: true, host: "127.0.0.1", port: smtp.port, tls: false },
  });
  expect(status).toBe(200);
}

const logs = async () =>
  (
    await pb.superuser<{
      items: { day: string; time: string; count: number }[];
    }>("GET", `${records("mail_log")}?perPage=200`)
  ).body.items;

/** 马上检查一次；做了的等 mail_log 多出一条，跳过的等一会儿 */
async function runCheck(expectLog: boolean) {
  const before = (await logs()).length;
  expect((await pb.superuser("POST", "/api/crons/recurring_mail")).status).toBe(
    204,
  );
  if (!expectLog) {
    await sleep(1000);
    return;
  }
  await vi.waitFor(async () => expect((await logs()).length).toBe(before + 1), {
    timeout: 10_000,
  });
}

// 日界线 04:00，检查时间也设成 04:00：任何时候都算过了检查时间
const BOUNDARY = "04:00";
const today = () => logicalDate(new Date(), BOUNDARY);

const recurring = async (
  name: string,
  daysAhead: number,
  remind_days: number[],
  stopped = false,
) => {
  const fields = {
    name,
    rule: { kind: "every_days", days: 30 },
    next_due: addDays(today(), daysAhead),
    remind_days,
    note: name === "Rent-A" ? "pay the landlord" : "",
    stopped,
  };
  const { status } = await pb.user("POST", records("recurring"), fields);
  expect(status).toBe(200);
  return fields;
};

test("接口上读不到发信记录（只给钩子和后台用）", async () => {
  expect((await pb.user("GET", records("mail_log"))).status).toBe(403);
});

test("没配发信时什么都不做（本机运行那一份就是这样）", async () => {
  await setSetting("recurring_email_to", "me@example.com");
  await setSetting("recurring_email_time", BOUNDARY);
  await recurring("Rent-A", 3, [3, 1]);
  await runCheck(false);
  expect(smtp.mails).toEqual([]);
  expect(await logs()).toEqual([]);
});

test("到了检查时间：只发今天是提醒日的，一封信列出来；同一天、同一个检查时间只发一次", async () => {
  await enableSmtp();
  const all = [
    await recurring("Bill-D", 0, [0]),
    await recurring("Fee-B", 2, [3, 1]),
    await recurring("Club-C", 3, [3], true),
  ];
  await runCheck(true);

  expect(smtp.mails).toHaveLength(1);
  const [mail] = smtp.mails;
  expect(mail?.to).toEqual(["me@example.com"]);
  expect(mail?.data).toContain("Rent-A");
  expect(mail?.data).toContain("pay the landlord");
  expect(mail?.data).toContain("Bill-D");
  expect(mail?.data).not.toContain("Fee-B");
  expect(mail?.data).not.toContain("Club-C");
  // 和 domain 的 isRemindDay 挑出来的一致
  const rent = {
    next_due: addDays(today(), 3),
    remind_days: [3, 1],
    stopped: false,
  };
  expect(isRemindDay(rent, today())).toBe(true);
  expect(all.map((entry) => isRemindDay(entry, today()))).toEqual([
    true,
    false,
    false,
  ]);
  expect(await logs()).toEqual([
    expect.objectContaining({ day: today(), time: BOUNDARY, count: 2 }),
  ]);

  await runCheck(false);
  expect(smtp.mails).toHaveLength(1);
});

test("开关关着、收件地址空着都不发", async () => {
  // 换个检查时间，等于当天重新定闹钟
  await setSetting("recurring_email_time", "04:01");
  await setSetting("recurring_email_enabled", false);
  await runCheck(false);
  await setSetting("recurring_email_enabled", true);
  await setSetting("recurring_email_to", "");
  await runCheck(false);
  expect(smtp.mails).toHaveLength(1);
});

test("改了检查时间：当天按新时间再发一次", async () => {
  const now = new Date();
  // 正好是 04:00 那一分钟时 04:01 还没到，这一分钟跳过
  if (now.getHours() === 4 && now.getMinutes() === 0) return;
  await setSetting("recurring_email_to", "me@example.com");
  await runCheck(true);
  expect(smtp.mails).toHaveLength(2);
});
