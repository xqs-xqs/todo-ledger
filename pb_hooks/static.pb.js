/// <reference path="../pb_data/types.d.ts" />

// 网页的缓存头。PocketBase 托管网页时不写 Cache-Control，浏览器会按文件的修改时间自己估一个缓存时长：
// 发布后手机可能还拿着旧的 index.html 去找已经删掉的旧脚本，结果白屏。
// 所以页面每次都先问服务器（no-cache，没变就回 304，不重新下载）；
// /assets/ 下的文件名带内容哈希，内容变了名字就变，照常缓存。接口和后台不管。

routerUse((e) => {
  const path = e.request.url.path;
  const skip = ["/api/", "/_/", "/assets/"].some((prefix) =>
    path.startsWith(prefix),
  );
  if (!skip) e.response.header().set("Cache-Control", "no-cache");
  return e.next();
});
