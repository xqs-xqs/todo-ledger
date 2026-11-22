/// <reference path="../pb_data/types.d.ts" />

// 网页的缓存头。PocketBase 托管网页时不写 Cache-Control，浏览器会按文件的修改时间自己估一个缓存时长：
// 发布后手机可能还拿着旧的 index.html 去找已经删掉的旧脚本，结果白屏。
// 所以页面每次都先问服务器（no-cache），而且服务器每次都给全文，不回 304：
// PocketBase 只看修改时间判断“没变”，回退到旧版本时旧文件的时间更早，浏览器带着新版本的时间来问，
// 会被告知“没变”，接着用新版本的页面。这些文件压缩后只有几百字节。
// /assets/ 下的文件名带内容哈希，内容变了名字就变，照常缓存。接口和后台不管。

routerUse((e) => {
  const path = e.request.url.path;
  const skip = ["/api/", "/_/", "/assets/"].some((prefix) =>
    path.startsWith(prefix),
  );
  if (!skip) {
    e.response.header().set("Cache-Control", "no-cache");
    e.request.header.del("If-Modified-Since");
  }
  return e.next();
});
