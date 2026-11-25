#!/usr/bin/env bash
# 服务器上的发布步骤。发布 workflow 经 SSH 以 todo-ledger 用户运行它（脚本从标准输入传进去），
# 发布包事先已上传到 incoming/<版本号>.tar.gz。目录结构见 docs/deploy.md。
# 用法：remote-deploy.sh <版本号> <域名>
set -euo pipefail

release_id="$1"
domain="$2"
app_dir=/opt/todo-ledger # 和 deploy/todo-ledger.service 一致
service=todo-ledger
keep_releases=3 # 留几个旧版本，回退时用
keep_backups=10 # 留几份发布前备份（定时备份由 PocketBase 自己清理）

[[ "$release_id" =~ ^[0-9a-z-]+$ ]] || { echo "版本号格式不对：$release_id" >&2; exit 1; }
[[ "$domain" =~ ^[0-9a-z.-]+$ ]] || { echo "域名格式不对：$domain" >&2; exit 1; }
command -v zip > /dev/null || { echo "服务器上没有 zip，先运行 sudo apt install zip" >&2; exit 1; }

cd "$app_dir"

# 1. 解压到 releases/<版本号>/
mkdir -p "releases/$release_id"
tar -xzf "incoming/$release_id.tar.gz" -C "releases/$release_id"
rm "incoming/$release_id.tar.gz"

# 2. 域名写进服务读的环境文件；时区固定成东八区：周期事项的邮件提醒（M37）按服务器的本机时间算“今天”和几点
printf 'APP_DOMAIN=%s\nTZ=Asia/Shanghai\n' "$domain" > app.env

# 3. 停服务，备份数据。从这里起不管怎么退出，都要把服务启动回来（没切换成功的话还是旧版本）：
#    出错退出时由 EXIT 这一行启动；连接中途断开也不停下，接着做完
#    （忽略挂断信号，往已经断开的连接上写提示时也不退出）
trap '' HUP PIPE
trap 'sudo systemctl start "$service"' EXIT
sudo systemctl stop "$service"
if [[ -f pb_data/data.db ]]; then
  backup="pre_deploy_$(date -u +%Y%m%d_%H%M%S).zip"
  mkdir -p pb_data/backups
  # 内容和格式与 PocketBase 自己的备份一样（不含备份目录、临时文件、证书缓存），后台能直接恢复
  (cd pb_data && zip -qr "backups/$backup" . \
    -x 'backups/*' '.pb_temp_to_delete/*' '.notify/*' '.autocert_cache/*' 'lost+found/*')
  echo "发布前备份：pb_data/backups/$backup" || true
fi

# 4. 切换到新版本，启动
ln -sfn "releases/$release_id" current.new
mv -Tf current.new current
sudo systemctl start "$service"
trap - EXIT
echo "已切换到 $release_id" || true

# 5. 清理：文件名以时间开头，按名字排就是从旧到新
backups=(pb_data/backups/pre_deploy_*.zip)
if [[ -f "${backups[0]}" ]] && ((${#backups[@]} > keep_backups)); then
  rm -- "${backups[@]:0:${#backups[@]}-keep_backups}"
fi
releases=(releases/*/)
if ((${#releases[@]} > keep_releases)); then
  rm -rf -- "${releases[@]:0:${#releases[@]}-keep_releases}"
fi
