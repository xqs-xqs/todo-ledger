/// <reference path="../pb_data/types.d.ts" />

// 补写、修改说明（v0.5 2.3）：POST /api/events/note，请求体 { id, note, before }。
// 操作记录在接口上只能新增、不能改（events 的 updateRule 是 null），只有这里能改它的说明，别的字段都不动。
// - 只有要交代原因的动作能写说明（顺延、改期、拆分、放回、放弃、续期、归档）。
// - before 是改之前看到的说明：和库里的对不上，说明别处刚改过，拒绝（409），不悄悄覆盖。
//   说明没有版本号，按值比对就够了：只有这里能改它，比对和写入在同一个事务里。
// - 没选标签的，说明不能清空（标签和说明至少一样）。
// - 不留旧的说明，不写操作记录，也不进编辑历史。
// 规则和 src/domain/history.ts 的 noteEdit 一致，由集成测试对照。

routerAdd(
  "POST",
  "/api/events/note",
  (e) => {
    // 拒绝时按 PocketBase 字段错误的格式返回：data.note.code 是给应用认的标识
    const refuse = (status, code, message) =>
      new ApiError(status, message, {
        note: new ValidationError(code, message),
      });
    const REASON_ACTIONS = [
      "defer",
      "reschedule",
      "split",
      "return",
      "abandon",
      "renew",
      "archive",
    ];

    const body = e.requestInfo().body;
    const id = typeof body.id === "string" ? body.id : "";
    if (
      id === "" ||
      typeof body.note !== "string" ||
      typeof body.before !== "string"
    ) {
      throw new BadRequestError("id, note and before are required.");
    }
    const note = body.note.trim();

    e.app.runInTransaction((txApp) => {
      // 不在的记录（条目刚被删了）：findRecordById 抛 404，应用按“别处已经改过”处理
      const event = txApp.findRecordById("events", id);
      if (!REASON_ACTIONS.includes(event.getString("action"))) {
        throw refuse(400, "note_not_allowed", "This action takes no note.");
      }
      if (event.getString("note") !== body.before) {
        throw refuse(409, "note_changed", "The note was changed elsewhere.");
      }
      if (note === "" && event.getStringSlice("tags").length === 0) {
        throw refuse(
          400,
          "reason_required",
          "A note is required when no tag was picked.",
        );
      }
      // 走正常的保存：别的设备开着的会收到推送，重新取
      event.set("note", note);
      txApp.save(event);
    });

    return e.json(200, { id, note });
  },
  $apis.requireAuth("users"),
);
