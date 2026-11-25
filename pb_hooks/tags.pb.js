/// <reference path="../pb_data/types.d.ts" />

// 标签合并（v0.2，M40）：POST /api/tags/merge，请求体 { from, into }（两个标签的记录 id）。
// 把 from 并进 into：历史操作记录里的 from 一起改成 into，from 留着、merged_into 指向 into，
// 以前并进 from 的也改指向 into（始终只有一跳）。全部在一个事务里，要么都改上，要么都没改。
// 操作记录在接口上只能新增、不能改（events 的 updateRule 是 null），只有这里能改它的标签。
// 规则和 src/domain/tags.ts 的 mergeBlocker 一致，由集成测试对照。
// 历史记录改了就改不回：改完分不清哪些记录原来是 from。from 本身能恢复成独立的（清掉 merged_into，见文件最后）。

routerAdd(
  "POST",
  "/api/tags/merge",
  (e) => {
    // 拒绝时按 PocketBase 字段错误的格式返回，和 items_checks.js 一样：data.<字段>.code 是给应用认的标识
    const refuse = (status, code, message) =>
      new ApiError(status, message, {
        tag: new ValidationError(code, message),
      });

    const body = e.requestInfo().body;
    const fromId = typeof body.from === "string" ? body.from : "";
    const intoId = typeof body.into === "string" ? body.into : "";
    if (fromId === "" || intoId === "") {
      throw new BadRequestError("Both from and into are required.");
    }
    if (fromId === intoId) {
      throw refuse(400, "same_tag", "A tag cannot be merged into itself.");
    }

    let changed = 0;
    e.app.runInTransaction((txApp) => {
      // 不在的标签：findRecordById 抛 404，应用按“别处已经改过”处理
      const from = txApp.findRecordById("tags", fromId);
      const into = txApp.findRecordById("tags", intoId);
      if (
        from.getString("merged_into") !== "" ||
        into.getString("merged_into") !== ""
      ) {
        throw refuse(409, "tag_merged", "One of the tags was already merged.");
      }

      changed = txApp.countRecords("events", $dbx.hashExp({ tag: fromId }));
      // 直接改表：一条条存记录要几百次，还会给每条推一次通知；这里只是换一个外键
      txApp
        .db()
        .newQuery("UPDATE events SET tag = {:into} WHERE tag = {:from}")
        .bind({ from: fromId, into: intoId })
        .execute();
      txApp
        .db()
        .newQuery(
          "UPDATE tags SET merged_into = {:into} WHERE merged_into = {:from}",
        )
        .bind({ from: fromId, into: intoId })
        .execute();
      // 这一条走正常的保存：别的设备开着的会收到推送，重新取标签
      from.set("merged_into", intoId);
      txApp.save(from);
    });

    return e.json(200, { events: changed });
  },
  $apis.requireAuth("users"),
);

// merged_into 只能经上面的合并接口设上（它会同时改掉历史记录）；经普通的记录接口只能清空，
// 也就是把被合并的标签恢复成独立的（M40 合并后加的）。新建标签时不能带着它。
// 合并接口自己保存旧标签时不经过这里（这两个只管经接口来的请求）。
onRecordCreateRequest((e) => {
  if (e.record.getString("merged_into") !== "") {
    throw new ApiError(400, "Use /api/tags/merge to merge tags.", {
      merged_into: new ValidationError(
        "merge_via_route",
        "Use /api/tags/merge to merge tags.",
      ),
    });
  }
  e.next();
}, "tags");

onRecordUpdateRequest((e) => {
  const merged = e.record.getString("merged_into");
  if (
    merged !== "" &&
    merged !== e.record.original().getString("merged_into")
  ) {
    throw new ApiError(400, "Use /api/tags/merge to merge tags.", {
      merged_into: new ValidationError(
        "merge_via_route",
        "Use /api/tags/merge to merge tags.",
      ),
    });
  }
  e.next();
}, "tags");
