/// <reference path="../pb_data/types.d.ts" />

// 标签合并（v0.2，M40）：POST /api/tags/merge，请求体 { from, into }（两个标签的记录 id）。
// 把 from 并进 into：历史操作记录里的 from 一起改成 into，from 留着、merged_into 指向 into，
// 以前并进 from 的也改指向 into（始终只有一跳）。全部在一个事务里，要么都改上，要么都没改。
// 操作记录在接口上只能新增、不能改（events 的 updateRule 是 null），只有这里能改它的标签。
// 规则和 src/domain/tags.ts 的 mergeBlocker 一致，由集成测试对照。
// 同一个文件里还有转成说明的接口（v0.5 2.5），在合并后面。
// 历史记录改了就改不回：改完分不清哪些记录原来是 from。from 本身能恢复成独立的（清掉 merged_into，见文件最后）。
// v0.5 起一条记录能有几个标签（tags 是 JSON 数组）：数组里的 from 换成 into，换完重复的只留一个、位置取靠前的。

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

      // 用了 from 的记录：tags 里有它
      const usesFrom =
        "EXISTS (SELECT 1 FROM json_each(events.tags) WHERE json_each.value = {:from})";
      changed = txApp.countRecords(
        "events",
        $dbx.exp(usesFrom, { from: fromId }),
      );
      // 直接改表：一条条存记录要几百次，还会给每条推一次通知；这里只是换外键
      txApp
        .db()
        .newQuery(
          "UPDATE events SET tags = (" +
            "SELECT json_group_array(tag) FROM (" +
            "SELECT CASE WHEN value = {:from} THEN {:into} ELSE value END AS tag, MIN(key) AS position " +
            "FROM json_each(events.tags) GROUP BY tag ORDER BY position)" +
            ") WHERE " +
            usesFrom,
        )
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

// 转成说明（v0.5 2.5）：POST /api/tags/to-note，请求体 { tag, attach, name }。
// tag 是要转的标签；attach 是挂上的短标签的 id，不挂是空字符串；name 给了就是当场新建的短标签（id 用 attach）。
// 用过 tag 的每条记录：标签里的 tag 换成 attach（不挂就去掉，换完重复的只留一个、位置取靠前的），
// 这句话（tag 的名字）放进说明，原来有说明的换行接在后面。然后删掉 tag；以前并进它的，挂了的改指向 attach，没挂的一起删。
// 全部在一个事务里。规则和 src/domain/tags.ts 的 toNoteBlocker、convertedReason 一致，由集成测试对照。
// 和合并一样改了就改不回。
routerAdd(
  "POST",
  "/api/tags/to-note",
  (e) => {
    const refuse = (status, code, message) =>
      new ApiError(status, message, {
        tag: new ValidationError(code, message),
      });

    const body = e.requestInfo().body;
    const tagId = typeof body.tag === "string" ? body.tag : "";
    const attachId = typeof body.attach === "string" ? body.attach : "";
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (tagId === "") throw new BadRequestError("tag is required.");
    if (name !== "" && attachId === "") {
      throw new BadRequestError("A new tag needs an id in attach.");
    }
    if (tagId === attachId) {
      throw refuse(400, "same_tag", "A tag cannot be attached to itself.");
    }

    let changed = 0;
    e.app.runInTransaction((txApp) => {
      // 不在的标签：findRecordById 抛 404，应用按“别处已经改过”处理
      const tag = txApp.findRecordById("tags", tagId);
      if (tag.getString("merged_into") !== "") {
        throw refuse(409, "tag_merged", "The tag was already merged.");
      }
      if (name !== "") {
        // 当场新建的短标签；重名由唯一索引拦下
        const created = new Record(txApp.findCollectionByNameOrId("tags"));
        created.set("id", attachId);
        created.set("name", name);
        txApp.save(created);
      } else if (attachId !== "") {
        const attach = txApp.findRecordById("tags", attachId);
        if (attach.getString("merged_into") !== "") {
          throw refuse(409, "tag_merged", "The tag was already merged.");
        }
      }

      const usesTag =
        "EXISTS (SELECT 1 FROM json_each(events.tags) WHERE json_each.value = {:tag})";
      changed = txApp.countRecords("events", $dbx.exp(usesTag, { tag: tagId }));
      // 直接改表，和合并一样：只是换外键、拼说明。SET 里两个式子读的都是改之前的值
      const tags =
        attachId === ""
          ? "SELECT json_group_array(value) FROM (" +
            "SELECT value, MIN(key) AS position FROM json_each(events.tags) " +
            "WHERE value != {:tag} GROUP BY value ORDER BY position)"
          : "SELECT json_group_array(tag) FROM (" +
            "SELECT CASE WHEN value = {:tag} THEN {:attach} ELSE value END AS tag, MIN(key) AS position " +
            "FROM json_each(events.tags) GROUP BY tag ORDER BY position)";
      txApp
        .db()
        .newQuery(
          "UPDATE events SET tags = (" +
            tags +
            "), note = CASE WHEN note = '' THEN {:sentence} ELSE {:sentence} || char(10) || note END" +
            " WHERE " +
            usesTag,
        )
        .bind({ tag: tagId, attach: attachId, sentence: tag.getString("name") })
        .execute();

      // 以前并进它的：挂了的改指向短标签，没挂的一起删（只剩名字，没有记录用它）
      const merged = txApp.findRecordsByFilter(
        "tags",
        "merged_into = {:tag}",
        "",
        0,
        0,
        { tag: tagId },
      );
      for (const old of merged) {
        if (attachId === "") {
          txApp.delete(old);
        } else {
          old.set("merged_into", attachId);
          txApp.save(old);
        }
      }
      // 走正常的删除：别的设备开着的会收到推送，重新取标签
      txApp.delete(tag);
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
