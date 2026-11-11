# 部署

把 todo-ledger 部署到一台 Ubuntu 服务器上：PocketBase 托管数据和网页，带域名启动时自动申请 HTTPS 证书。第一次按 1–9 步做一遍，之后每次更新只要第 10 步。

命令里的 `你的域名`、`服务器IP` 换成自己的。标着 **Windows** 的在自己电脑的 PowerShell 里运行，在仓库目录下；标着 **服务器** 的在 SSH 登录服务器后运行。

## 服务器上是什么样子

```text
/opt/todo-ledger/              todo-ledger 用户的家目录，服务以这个用户运行（不是 root）
├── pb_data/                   数据，发布不会动它
│   └── backups/               定时备份（@auto_pb_backup_*.zip）和发布前备份（pre_deploy_*.zip）
├── releases/<版本号>/          发布包：pocketbase 程序、迁移、钩子、网页（dist/）、启动脚本 pb.sh
├── current -> releases/<版本号> 正在用的版本
└── app.env                    域名，发布时写入，systemd 服务从这里读
```

- 发布包由 `scripts/release.ts` 生成。`pb.sh` 的启动参数和本机 `npm run pb` 用的是同一个函数（`scripts/pocketbase.ts` 的 `pocketBaseArgs`），PocketBase 的版本也跟着那个文件走。
- 服务的配置在 `deploy/todo-ledger.service`。部署用户只能用 sudo 启停这一个服务（`deploy/todo-ledger.sudoers`）。
- 定时备份由迁移开启：每天北京时间 4:00，留最近 7 份。每次发布前，发布脚本先停服务，再打一份 `pre_deploy_*.zip`（留最近 10 份）。两种备份都能在后台恢复。

## 1. 准备服务器和域名

- 腾讯云轻量应用服务器，地域选中国香港，镜像选 Ubuntu（24.04 LTS）。
- 域名完成实名认证，在域名解析里加一条 A 记录指向服务器 IP。几分钟后检查（**Windows**）：

  ```powershell
  nslookup 你的域名
  ```

  返回的地址是服务器 IP 就行。

## 2. 开放端口

轻量服务器控制台 → 防火墙：放通 TCP 80 和 443（22 默认已放通）。80 用来申请证书和跳转到 HTTPS，443 是网页本身。

## 3. 登录服务器

腾讯云 Ubuntu 镜像的默认用户是 `ubuntu`，先在控制台“重置密码”。然后（**Windows**）：

```powershell
ssh ubuntu@服务器IP
```

第一次连接会问是否信任，输入 `yes`。

## 4. 建部署用户

**服务器**：

```bash
sudo apt update && sudo apt install -y zip
sudo useradd --system --create-home --home-dir /opt/todo-ledger --shell /bin/bash todo-ledger
sudo chmod 750 /opt/todo-ledger
```

`zip` 用来打发布前备份。

## 5. 部署用的 SSH 密钥

GitHub Actions 用这把钥匙登录服务器。它只用于部署，不要和自己登录用的混用。

**Windows**：

```powershell
ssh-keygen -t ed25519 -f $HOME\.ssh\todo-ledger-deploy -C todo-ledger-deploy
```

问密码时直接回车两次（GitHub 用的钥匙不能带密码）。生成两个文件：`todo-ledger-deploy` 是私钥，只放进 GitHub；`todo-ledger-deploy.pub` 是公钥，放到服务器上：

```powershell
scp $HOME\.ssh\todo-ledger-deploy.pub ubuntu@服务器IP:/tmp/
```

**服务器**：

```bash
sudo install -d -m 700 -o todo-ledger -g todo-ledger /opt/todo-ledger/.ssh
echo "restrict $(cat /tmp/todo-ledger-deploy.pub)" | sudo tee /opt/todo-ledger/.ssh/authorized_keys
sudo chown todo-ledger:todo-ledger /opt/todo-ledger/.ssh/authorized_keys
sudo chmod 600 /opt/todo-ledger/.ssh/authorized_keys
rm /tmp/todo-ledger-deploy.pub
```

`restrict` 让这把钥匙只能执行命令和传文件，不能开交互终端、不能转发端口。

## 6. 装服务

**Windows**（仓库目录下）：

```powershell
scp deploy\todo-ledger.service deploy\todo-ledger.sudoers ubuntu@服务器IP:/tmp/
```

**服务器**：

```bash
sudo visudo -cf /tmp/todo-ledger.sudoers
sudo install -m 440 /tmp/todo-ledger.sudoers /etc/sudoers.d/todo-ledger
sudo install -m 644 /tmp/todo-ledger.service /etc/systemd/system/todo-ledger.service
sudo systemctl daemon-reload
sudo systemctl enable todo-ledger
rm /tmp/todo-ledger.service /tmp/todo-ledger.sudoers
```

第一行检查 sudoers 的格式，要看到 `parsed OK` 再往下做（格式坏了的 sudoers 会让 sudo 整个不能用）。现在服务还启动不了，第一次发布时才会启动。

顺便记下服务器的指纹，下一步要用（**服务器**）：

```bash
echo "你的域名 $(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)"
```

## 7. 配置 GitHub

在仓库的 Settings → Secrets and variables → Actions 里：

1. **Secrets** → New repository secret，加两个：
   - `DEPLOY_SSH_KEY`：私钥文件的全部内容。**Windows** 里 `Get-Content $HOME\.ssh\todo-ledger-deploy -Raw | Set-Clipboard` 复制，再粘贴。
   - `DEPLOY_KNOWN_HOSTS`：上一步最后那条命令输出的一整行。发布时只认这个指纹，服务器被冒充时会拒绝连接。
2. **Variables** → New repository variable：`APP_DOMAIN`，值是域名本身（不带 `https://`）。桌面安装包也用它。

密钥放在仓库级，意思是这个仓库里任何分支上的 workflow 都能读到它，不只是 main 上的“发布”。所以往仓库推分支的人（或工具）改一下 workflow 就能拿到部署钥匙，不用等合并。仓库只有自己在用时，这一点可以接受。

想把钥匙限制成“只有合并进 main 的代码能用”，要用 GitHub 的 Environments；私有仓库用它需要 Pro 套餐。换了之后：建一个只允许 `main` 的环境 `production`，把两个密钥从仓库级挪进去，再在 `deploy.yml` 的 `deploy` 任务下加一行 `environment: production`。

## 8. 第一次发布

GitHub 仓库 → Actions → 左边选“发布” → Run workflow（分支 main）。

几分钟后跑完，最后一步“确认服务正常”是绿的就成功了。第一次启动要申请 HTTPS 证书，这一步会多等一会儿。失败时看服务的日志（**服务器**）：

```bash
sudo journalctl -u todo-ledger -n 100
```

## 9. 建账号

**服务器**，建后台的超级管理员（命令前加一个空格，密码不进命令历史）：

```bash
 sudo -u todo-ledger /opt/todo-ledger/current/pb.sh superuser upsert 你的邮箱 一个强密码
```

然后浏览器打开 `https://你的域名/_/`，用刚才的账号登录后台：

- 在 `users` 表里建应用的登录账号（和本机开发时一样）。
- Settings → Backups：能看到定时备份已开启。

最后打开 `https://你的域名`，用 `users` 里的账号登录。iPhone 上用 Safari 打开，分享 → 添加到主屏幕。

## 10. 以后更新

改动合并到 main 之后：Actions → 发布 → Run workflow。

发布会先停服务、打一份发布前备份，再切换到新版本并启动，中间大约停几秒。发布期间点了保存的操作会提示没连上，重试即可。

## 电脑上的安装包

网页能用之后再打安装包：它打开的就是 `https://你的域名`。

1. GitHub 仓库 → Actions → 左边选“桌面安装包” → Run workflow。第一次要编译十几分钟，以后有缓存会快一些。
2. 跑完后在这次运行的页面底部 Artifacts 里下载 `todo-ledger-windows`，解压出 `.exe` 安装包，双击安装。
3. 安装包没有代码签名，Windows 会提示“已保护你的电脑”：点“更多信息”→“仍要运行”。
4. 装好后打开，登录一次（和浏览器里的登录是分开的）。

之后网页的更新随发布生效，不用重装；只有外壳本身改了（`src-tauri/` 有变化）才要重新打包安装。开机自启在安装时登记，要关就在任务管理器的“启动应用”里关。

## 检查清单

- 手机和电脑浏览器打开域名能登录使用；iPhone 能添加到主屏幕。
- 后台 Settings → Backups 显示定时备份已开启。
- 再发布一次，后台 Backups 里多出一份 `pre_deploy_*.zip`。
- 电脑上装好安装包：关掉窗口后托盘里还有图标，左键单击能打开；重启电脑后自动启动（只在托盘里）。
- 电脑窗口打开放两分钟，在“新任务”里打几个字：页面不会自己刷新，字还在。
- 手机上完成一条任务，再从托盘打开电脑窗口：列表马上跟着变。
- 收尾提醒：后台 `settings` 表里把 `review_reminder_time` 改成几分钟后（值是带引号的 JSON 文本，比如 `"15:05"`），然后点一下电脑上的窗口让它马上拿到新设置（不点的话最多等 5 分钟），再关掉窗口让它待在托盘里。今天还有没处理的任务时，到点后一分钟内弹通知，点通知能打开窗口；都处理完了就不弹。试完改回 `"22:30"`。
- 用部署用户登录服务器，确认不是 root（**Windows**）：

  ```powershell
  ssh -i $HOME\.ssh\todo-ledger-deploy todo-ledger@你的域名 whoami
  ```

  输出 `todo-ledger`。

## 备份和恢复

- **每周下载一份**到自己电脑（PRD）：后台 Settings → Backups，点备份右边的下载。
- **恢复**：同一个页面点备份右边的恢复。PocketBase 会换上那份数据并自己重启。恢复之后的改动都会丢掉，先下载一份当前的备份再恢复。

## 回退到上一个版本

新版本有问题时，先看 `releases/` 里有哪些版本（最多留 3 个），再把 `current` 指回去（**服务器**）：

```bash
ls /opt/todo-ledger/releases
sudo -u todo-ledger ln -sfn releases/要回退到的版本号 /opt/todo-ledger/current
sudo systemctl restart todo-ledger
```

新版本带了新的迁移时，表结构已经改了，只回退程序可能对不上。这时到后台恢复这次的 `pre_deploy_*.zip`。

## 升级 PocketBase

改 `scripts/pocketbase.ts` 里的版本号和两个校验值，合并后发布一次即可：发布包里的程序跟着换。
