// 备份钩子（backups.pb.js）的判断和文件操作。普通 .js 文件，由处理函数 require。

/**
 * 备份文件夹（网盘的同步文件夹），本机运行时由 `npm run local -- --backup-dir` 设
 * （scripts/local-layout.ts 的 BACKUP_DIR_ENV）。没设就不拷，服务器上就是这样。
 */
const BACKUP_DIR_ENV = "TODO_LEDGER_BACKUP_DIR";
/** PocketBase 定时备份的文件名：@auto_pb_backup_<应用名>_<UTC 时间>.zip */
const AUTO_BACKUP =
  /^@auto_pb_backup_.*_(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})\.zip$/;

/** 定时备份做于哪个时间点；不是定时备份时是 null。 */
function autoBackupTime(name) {
  const m = AUTO_BACKUP.exec(name);
  if (!m) return null;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]));
}

/** 这台机器的时区里是哪天。 */
function localDay(date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].join("-");
}

function backupsDir(app) {
  return $filepath.join(app.dataDir(), "backups");
}

/** 文件夹里的文件名；文件夹还不存在（还没做过备份）时是空的。 */
function fileNames(dir) {
  try {
    return $os
      .readDir(dir)
      .filter((entry) => !entry.isDir())
      .map((entry) => entry.name());
  } catch {
    return [];
  }
}

/** 这次是定时备份，而且今天已经有一份定时备份了。 */
function alreadyBackedUpToday(app, name) {
  if (!autoBackupTime(name)) return false;
  const today = localDay(new Date());
  return fileNames(backupsDir(app)).some((other) => {
    const time = autoBackupTime(other);
    return time !== null && localDay(time) === today;
  });
}

/**
 * 设了备份文件夹就把刚做好的备份拷过去，那边的定时备份和这边一样只留最近几份（cronMaxKeep），
 * 别的文件不动。拷不过去（网盘没挂上之类）只记日志，备份本身照样算成功。
 */
function copyToBackupDir(app, name) {
  const dir = $os.getenv(BACKUP_DIR_ENV);
  if (!dir) return;
  try {
    $os.mkdirAll(dir, 0o755);
    const target = $filepath.join(dir, name);
    // 先写临时文件再改名，同步软件不会拿到写了一半的备份
    $os.writeFile(
      `${target}.partial`,
      $os.readFile($filepath.join(backupsDir(app), name)),
      0o644,
    );
    $os.rename(`${target}.partial`, target);

    const keep = app.settings().backups.cronMaxKeep;
    if (autoBackupTime(name) && keep > 0) {
      const autos = fileNames(dir)
        .filter((other) => autoBackupTime(other))
        .sort((a, b) => autoBackupTime(a) - autoBackupTime(b));
      for (const old of autos.slice(0, Math.max(0, autos.length - keep))) {
        $os.remove($filepath.join(dir, old));
      }
    }
  } catch (error) {
    app
      .logger()
      .error(
        "备份没能拷到备份文件夹",
        "dir",
        dir,
        "backup",
        name,
        "error",
        String(error),
      );
  }
}

module.exports = { alreadyBackedUpToday, copyToBackupDir };
