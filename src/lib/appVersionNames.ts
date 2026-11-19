// 打包时写版本号（vite.config.ts）和页面读版本号（appVersion.ts）共用的两个名字。
// 单独放一个文件、不导入别的：vite.config.ts 加载时会把它导入的文件一起读进来。

/** index.html 里写版本号的 <meta> 的 name */
export const VERSION_META = "app-version";

/** 服务器上写着当前版本号的文件，在网页的根目录 */
export const VERSION_FILE = "version.json";
