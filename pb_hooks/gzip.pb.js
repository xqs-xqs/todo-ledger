/// <reference path="../pb_data/types.d.ts" />

// 回给浏览器的内容先用 gzip 压缩，浏览器自己解压，内容不变。PocketBase 默认不压缩：
// 网页的脚本原样是 550 KB 左右，压缩后 170 KB 左右，手机第一次打开、每次发布后第一次打开都快得多；
// 接口返回的 JSON 也小到三分之一左右。服务器的出流量按量算，也省一点。
// 浏览器没说能解压（请求里没有 Accept-Encoding: gzip）时照常不压缩。
// 实时推送（/api/realtime）是一条一直开着的连接，每条消息发出时会立刻冲刷出去，压缩不会把它憋住（集成测试 realtime.test.ts）。

routerUse($apis.gzip());
