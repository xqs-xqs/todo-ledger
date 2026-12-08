# 部署

两种跑法，同一套程序、迁移、钩子和网页：

- **服务器**（阶段 10 起用的）：部署到一台 Ubuntu 服务器上，PocketBase 托管数据和网页，带域名启动时自动申请 HTTPS 证书。第一次按 1–9 步做一遍，再按“把本机的数据搬过来”搬一次数据，之后每次更新只要第 10 步。
- **本机运行**（阶段 9 用的，现在是退路）：PocketBase 跑在自己的 Windows 电脑上，外壳加载本机的网页。见下一节。服务器出问题时，用服务器的备份换回本机，见“换回本机运行”。

命令里的 `你的域名`、`服务器IP` 换成自己的。标着 **Windows** 的在自己电脑的 PowerShell 里运行，在仓库目录下；标着 **服务器** 的在 SSH 登录服务器后运行。

## 本机运行

PocketBase 跑在这台电脑上，网址是 `http://127.0.0.1:8091`，只有这台电脑能访问。外壳（桌面程序）打开时自己在后台拉起它，从托盘退出时关掉它。数据只在这台电脑上，备份由 OneDrive 传到云上一份。

阶段 9 每天用的是这一份；阶段 10 搬到服务器以后（见“把本机的数据搬过来”），外壳改成加载域名，这一份就停着不用了，留作服务器出问题时的退路（见“换回本机运行”）。下面写的是它在用时的样子。

### 先弄清几个词

- **`%LOCALAPPDATA%`**：Windows 给每个用户放程序数据的文件夹，就是 `C:\Users\你的用户名\AppData\Local`，在 C 盘，默认隐藏。在资源管理器的地址栏里输入 `%LOCALAPPDATA%` 回车就能打开。
- **安装位置**：`npm run local` 把 PocketBase 程序、网页和**你的数据**放在一个文件夹里。默认是 `%LOCALAPPDATA%\todo-ledger-data\`（C 盘），用 `--dir` 可以换到 D 盘，比如 `D:\todo-ledger-data\`。下面写的“安装位置”就是这个文件夹。
- **`APP_URL`**：外壳打开的网址。外壳只是一个带托盘图标的窗口，里面的界面是网页；打开哪个网址在打安装包时就写死在程序里。本机运行时是 `http://127.0.0.1:8091`：`127.0.0.1` 指这台电脑自己，`8091` 是这份 PocketBase 的端口。安装包在 GitHub 上打，所以这个网址设在 GitHub 仓库的变量里；以后上了服务器（阶段 10）换成域名，重新打一次安装包。
- **备份文件夹**：硬盘上 OneDrive 文件夹里的一个普通文件夹。`npm run local` 和 PocketBase 只是把备份文件复制进去，传到云上是 OneDrive 做的，这里不连 OneDrive、也不用登录它。
- **`$env:OneDrive`**：在 PowerShell 里写它，会换成 OneDrive 文件夹的完整路径（一般是 `C:\Users\你的用户名\OneDrive`）。运行 `echo $env:OneDrive` 能看到；什么都没打印的话，是这台电脑上还没登录 OneDrive。

### 东西都放在哪

```text
D:\todo-ledger-data\           安装位置（--dir 给的；没给就是 %LOCALAPPDATA%\todo-ledger-data\）
├── app\                       正在用的版本：pocketbase.exe、迁移、钩子、网页（dist\）、version.txt（装的是哪一版）
├── app.prev\                  上一版，回退用
├── pb_data\                   数据，更新不会动它
│   └── backups\               定时备份、更新前备份（pre_update_*.zip）、恢复前备份（pre_restore_*.zip）
└── pocketbase.log             PocketBase 的输出，它起不来时看这里

%LOCALAPPDATA%\todo-ledger-data\config\   配置，一直在 C 盘，不随 --dir 换：外壳只认这里
├── launch.json                外壳怎么启动 PocketBase，由 npm run local 生成
└── options.json               记住的安装位置和备份文件夹

%LOCALAPPDATA%\todo-ledger\    外壳（桌面程序），安装包装在这里
%OneDrive%\todo-ledger-backup\   备份文件夹，OneDrive 把它传到云上
```

- 占多大：程序三十多 MB，留两份（正在用的和上一版）；数据刚开始不到 1 MB，每份备份和数据差不多大。备份文件夹里最多二十几份 zip（每天的 7 份，更新前、恢复前的各 10 份），OneDrive 免费的 5 GB 足够。
- 端口是 8091。开发用的 `npm run pb` 是 8090、数据在仓库的 `pb_data\`，两边互不影响，验证 PR 时碰不到真数据。
- 运行的是复制过去的那一份，不是仓库里的文件：仓库切到别的分支时，真数据不会跟着跑那个分支的迁移和钩子。
- 卸载外壳不会删掉数据：两个在不同的文件夹。
- 安装位置不能放在 OneDrive 文件夹里（`npm run local` 会拒绝）：OneDrive 会在数据库写到一半时去同步它。也别放在“桌面”“文档”里，开了 OneDrive 备份的话，它们也在 OneDrive 下面。只有备份文件夹放在 OneDrive 里。
- 外壳打开时，8091 没人监听就在后台拉起 PocketBase（不弹命令行窗口），等它起来再加载页面。PocketBase 中途停了，外壳一分钟内重新拉起。

### 第一次

1. GitHub 仓库 → Settings → Secrets and variables → Actions → **Variables** 这一栏 → New repository variable：名字 `APP_URL`，值 `http://127.0.0.1:8091`。它不是密码，不用放进 Secrets。
2. 按下面“电脑上的安装包”的第 1–3 步打安装包、装上。
3. 确认 OneDrive 已经登录（**Windows**）：

   ```powershell
   echo $env:OneDrive
   ```

   打印出 OneDrive 文件夹的路径就行。

4. **Windows**，仓库目录下，在 main 上（还在验证 PR 时，把头两行换成切到 PR 的分支、`git pull`；它会问“继续安装吗”，输入 `y`）：

   ```powershell
   git switch main
   git pull
   npm ci
   npm run local -- --dir "D:\todo-ledger-data" --backup-dir "$env:OneDrive\todo-ledger-backup"
   ```

   两个路径都要用双引号：路径里可能有空格，`$env:OneDrive` 也只在双引号里才会被换成真实路径。两个文件夹不存在会自动建。

5. 建账号（**Windows**）：

   ```powershell
   npm run local -- serve
   ```

   浏览器打开它打印的那个链接（`http://127.0.0.1:8091/_/#/pbinstall/...`），建后台的超级管理员；然后在后台的 `users` 表里建应用的登录账号。回到 PowerShell 按 Ctrl+C 停掉。

   如果它说“已经在运行了”，是外壳已经拉起了 PocketBase：链接在安装位置的 `pocketbase.log` 里（`D:\todo-ledger-data\pocketbase.log`）。

6. 从开始菜单打开 todo-ledger，登录。

### 以后更新

改动合并到 main 之后（**Windows**）：

```powershell
git switch main
git pull
npm ci
npm run local
```

`npm run local` 先打包网页，再让外壳正常退出（它会关掉 PocketBase），打一份更新前备份，换上新版本，最后把外壳重新打开。不在 main 上、或者有没提交的改动时，它会先问一句：真数据会跑这一版的迁移。安装位置和备份文件夹第一次给了以后会记住，不用每次给。

只改了网页、迁移、钩子时不用重装外壳；`src-tauri/` 改了才要重新打安装包。

### 备份和恢复

平时不用手动备份，都是自动的：

- **每天的备份**：todo-ledger 在运行时（托盘里有它的图标；开机会自己启动），PocketBase 每 10 分钟看一次今天有没有备份过，没有就做一份。电脑睡一夜，第二天醒来十分钟内就有当天的那份。从托盘退出了就不会备份，下次打开后十分钟内补上。留最近 7 份，更早的自动删掉。在后台（`http://127.0.0.1:8091/_/`）Settings → Backups 里能看到、下载。
- **更新前、恢复前的备份**：每次 `npm run local` 更新、`npm run local -- restore` 恢复之前，先打一份。各留最近 10 份。
- **拷到 OneDrive**：上面每一份做完都复制一份到备份文件夹（后台手动点的备份也算），OneDrive 再把它传上去。备份文件夹里同样只留最近 7 份每天的、各 10 份更新前和恢复前的；后台手动做的不删。
  - 传没传上去：在资源管理器里打开 `%OneDrive%\todo-ledger-backup`，看文件的“状态”一栏：绿色的勾（实心的、空心的都算）是传好了，蓝色的转圈箭头是还在传。也可以在 OneDrive 网页版里看。
  - OneDrive 没在运行、或者没联网时，文件先留在硬盘上，等它运行了再传。
  - 复制失败（比如 OneDrive 文件夹被挪走了）时，备份本身照样做在本机，原因在后台 Logs 里。
- **换备份文件夹**：`npm run local -- --backup-dir "<新的文件夹>"`；`npm run local -- --no-backup-dir` 不再拷，备份只留在本机。备份文件夹不能放在安装位置里面，反过来也不行。

**恢复**：不要用后台 Backups 里的“恢复”，它在 Windows 上不能用（PocketBase 要重启自己，Windows 上做不到）。用（**Windows**）：

```powershell
npm run local -- restore "$env:OneDrive\todo-ledger-backup\pre_update_20261113_020000.zip"
```

文件名换成要恢复的那一份。它会停掉外壳和 PocketBase，先打一份恢复前备份，再换上那份数据，最后把外壳打开。安装位置的 `pb_data\backups\` 里的备份也可以直接给。恢复之后的改动都会丢掉。

### 换安装位置

```powershell
npm run local -- --dir "E:\新的位置"
```

- 原来的位置有数据、新位置没有：把数据复制过去，原来的文件夹不动，用一阵确认没问题后自己删掉。
- 两边都有数据（比如搬走以后又换回来，那边是旧的）：它会停下来，说两边都有，不知道用哪一份。把不要的那边的 `pb_data` 文件夹改名或删掉，再运行一次。
- 回到默认位置（C 盘）：`npm run local -- --default-dir`，规则和上面一样。

### 忘了密码

账号只是登录的门，数据在安装位置的 `pb_data\` 里，不属于哪个账号，忘了密码数据也不会丢。

- **忘了应用的登录密码**：用超级管理员登录后台 `http://127.0.0.1:8091/_/`，在 `users` 表里点那个账号，直接改密码。
- **忘了超级管理员的密码**（**Windows**，应用开着也可以运行）：

  ```powershell
  D:\todo-ledger-data\app\pocketbase.exe superuser upsert 你的邮箱 一个临时密码 --dir=D:\todo-ledger-data\pb_data
  ```

  看到 `Successfully saved superuser` 就是改好了：旧密码作废，用临时密码登录后台，再在后台右上角把密码改成真正要用的。PowerShell 会把命令记进历史，所以命令里只放临时密码。路径里的 `D:\todo-ledger-data` 换成自己的安装位置。
- **邮箱也忘了**：上面那条命令换一个新邮箱，会再建一个超级管理员，原来的数据都还在。

上了服务器之后是同一条命令，在服务器上运行，见“9. 建账号”。

### 外壳拉不起 PocketBase 时

窗口里是连不上的出错页：先看安装位置的 `pocketbase.log`。急着用的话，运行 `npm run local -- serve` 并开着这个 PowerShell 窗口，外壳一分钟内会自己加载出来。

### 回退到上一版

从托盘退出，在安装位置里把 `app` 改名（比如 `app.bad`），`app.prev` 改名成 `app`，再打开 todo-ledger。新版本带了新的迁移时，表结构已经改了，还要用这次的更新前备份恢复数据（`npm run local -- restore`，见“备份和恢复”）。

### 调试外壳

`npm run desktop` 和装好的外壳共用一把单实例锁：先从托盘退出装好的那个。调试版默认加载 `npm run dev` 的页面，不会去拉起本机的 PocketBase；要调试拉起这一块：

```powershell
$env:APP_URL = "http://127.0.0.1:8091"; npm run desktop
```

### 本机运行的检查清单

- 装好后能登录使用。
- 关掉窗口后托盘里还有图标，左键单击能打开。
- 重启电脑后自动启动：只在托盘里，没有多出命令行窗口；任务管理器的“详细信息”里有 `pocketbase.exe`。
- 把窗口拖到别处、拉大，打开“事项池”，在某一列里往下滚，在“新任务”或灵感的输入框里写几个字（不提交）。从托盘退出再打开、重启电脑后从托盘打开，窗口的大小和位置、停在的页面、滚到哪、写了一半的字都和关之前一样。最大化后再试一次。
- 有外接显示器的话：窗口放在外接屏上，从托盘退出，拔掉外接屏再打开：窗口在主屏中间。
- 收尾提醒：按“检查清单”里收尾提醒那一条试一遍，后台在 `http://127.0.0.1:8091/_/`。
- 池子卡片上有链接的标题，点了用系统浏览器打开，外壳里不弹新窗口。把它“安排到”今天，日程卡片上的标题照样能点开；带备注的条目排进日程后，备注写在标题下面。
- `npm run pb` 和 `npm run dev` 照常能开：`http://localhost:5173` 里看不到真数据，真数据里也没有开发时建的东西。
- 程序和数据在 `D:\todo-ledger-data\` 里，`%LOCALAPPDATA%\todo-ledger-data\` 里只有 `config\`。
- 备份：让电脑睡眠一夜，第二天醒来后十分钟内，后台 Backups 和备份文件夹里各出现一份当天的 `@auto_pb_backup_*.zip`；过一会儿在 OneDrive 网页版里也能看到它。
- 再更新一次（`npm run local`）：两边都多出一份 `pre_update_*.zip`。
- 用备份文件夹里的一份备份 `npm run local -- restore` 一次：恢复之后的改动没了，外壳自己重新打开，两边多出一份 `pre_restore_*.zip`。

## 服务器上是什么样子

```text
/opt/todo-ledger/              todo-ledger 用户的家目录，服务以这个用户运行（不是 root）
├── pb_data/                   数据，发布不会动它
│   └── backups/               定时备份（@auto_pb_backup_*.zip）和发布前备份（pre_deploy_*.zip）
├── releases/<版本号>/          发布包：pocketbase 程序、迁移、钩子、网页（dist/）、启动脚本 pb.sh
├── current -> releases/<版本号> 正在用的版本
└── app.env                    域名和时区，发布时写入，systemd 服务从这里读
```

- 发布包由 `scripts/release.ts` 生成。`pb.sh` 的启动参数和本机 `npm run pb` 用的是同一个函数（`scripts/pocketbase.ts` 的 `pocketBaseArgs`），PocketBase 的版本也跟着那个文件走。
- 服务的配置在 `deploy/todo-ledger.service`。部署用户只能用 sudo 启停这一个服务（`deploy/todo-ledger.sudoers`）。
- 定时备份由迁移开启：每 10 分钟看一次，今天还没有就做一份，留最近 7 份。每次发布前，发布脚本先停服务，再打一份 `pre_deploy_*.zip`（留最近 10 份）。两种备份都能在后台恢复。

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

1. **Secrets** → New repository secret，加三个：
   - `DEPLOY_SSH_KEY`：私钥文件的全部内容。**Windows** 里 `Get-Content $HOME\.ssh\todo-ledger-deploy -Raw | Set-Clipboard` 复制，再粘贴。
   - `DEPLOY_KNOWN_HOSTS`：上一步最后那条命令输出的一整行。发布时只认这个指纹，服务器被冒充时会拒绝连接。
   - `APP_DOMAIN`：域名本身（不带 `https://`）。桌面安装包也用它。它不是密码，放进 Secrets 是为了不出现在运行日志里：Variables 的值会原样印在日志里，仓库公开后谁都看得到；Secrets 的值会被打成 `***`。以前放在 Variables 里的，在 Secrets 里加好后把那个变量删掉。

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

## 把本机的数据搬过来

只做一次：把本机运行（阶段 9）攒下的数据换到服务器上。做法是在本机打一份备份，在服务器后台上传、恢复。服务器上原来的东西（第 9 步建的账号、试着加的任务）会被整个换掉。

1. **两边装同一版。** 本机按“以后更新”运行一次 `npm run local`（在 main 上），服务器按第 10 步发布一次，中间别合并新的改动。不放心的话对一下：本机安装位置的 `app\version.txt` 里 `main@` 后面的提交号，和服务器上 `ls /opt/todo-ledger/releases` 最后一个名字末尾的 7 位，开头一样就是同一版。版本不一样时，迁移可能对不上。
2. **本机打一份最新的备份。** 从这一步起别再在电脑上记东西，之后的改动不会跟过去。打开本机后台 `http://127.0.0.1:8091/_/` → Settings → Backups → 新建一份备份。它会出现在备份文件夹（`%OneDrive%\todo-ledger-backup`）里，也可以点右边的下载。
3. **在服务器后台上传并恢复。** 打开 `https://你的域名/_/` → Settings → Backups → 上传，选刚才那份 zip（30 MB 左右的备份能直接传，实测过 45 MB）。传完点它右边的恢复，按提示输入名字确认。PocketBase 换上数据后自己重启，后台过几秒自己刷新。
4. **用本机的账号登录。** 恢复的是整个数据库，超级管理员和应用账号也一起换成了本机的：第 9 步在服务器上建的超级管理员没了，后台用本机后台的邮箱和密码登录；应用（网页、iPhone）用本机的应用账号登录。忘了密码见“忘了密码”，服务器上的命令写在第 9 步。
5. **核对。** 两边后台各点开 `items`、`events`、`tags`，列表上面写着一共几条，两边一样就是全过去了。再打开 `https://你的域名`，今天的任务、各个池子和本机看到的一样。iPhone 上用 Safari 打开，分享 → 添加到主屏幕。
6. **外壳改成指向域名。** GitHub 仓库 → Settings → Secrets and variables → Actions → Variables，删掉 `APP_URL`（Secrets 里的 `APP_DOMAIN` 留着）。然后按“电脑上的安装包”重新打安装包；装之前先从托盘退出正在用的那个（它会关掉本机的 PocketBase），直接装在上面，不用先卸载。打开后登录一次。窗口的大小、位置还在；停在的页面、写了一半的字不在了，这些是网页存的，跟着网址走，换了网址就从头开始。

搬完以后：

- 外壳不再启动本机的 PocketBase（它只管自己编译进去的本机网址），本机每天的备份、拷到 OneDrive 也跟着停了。备份改由服务器做，每周下载一份，见下面的“备份和恢复”。
- 本机安装位置（`D:\todo-ledger-data\`）留着别删，当作搬家前的存档，也是退路要用的地方。`%OneDrive%\todo-ledger-backup` 里的旧备份同样留着。

### 换回本机运行

服务器用不了、一时修不好时：

1. 拿到服务器最新的一份备份：后台还能打开就在 Backups 里下载；打不开就只能用之前每周下载的那份。
2. **Windows**：`npm run local -- restore <那份备份.zip>`，用它换掉本机的数据（本机原来的数据先打一份恢复前备份）。
3. 加回仓库变量 `APP_URL`（`http://127.0.0.1:8091`），重新打安装包、装上。

修好服务器后，反过来按上面“把本机的数据搬过来”再搬一次。

## 10. 以后更新

改动合并到 main 之后：Actions → 发布 → Run workflow。

发布会先停服务、打一份发布前备份，再切换到新版本并启动，中间大约停几秒。发布期间点了保存的操作会提示没连上，重试即可。

发布时开着的页面（电脑窗口，藏在托盘里的也算；手机）重新连上后，顶上会提示“已发布新版本，刷新后生效”，点“刷新”就换成新的。不点也能照常用，数据照样实时更新，只是界面还是旧的。只改了钩子或迁移、网页没变的发布不提示。

## 周期事项的邮件提醒（163 邮箱）

服务器每天到点把当天是提醒日的周期事项发到你的邮箱（M37），电脑关着也能收到。发信用一个 163 邮箱，授权码只填在服务器后台，不进仓库。

1. **163 邮箱开 SMTP、拿授权码。** 网页版 163 邮箱 → 设置 → POP3/SMTP/IMAP → 开启“IMAP/SMTP 服务”（或“POP3/SMTP 服务”），按提示用手机验证，拿到一串授权码。授权码只显示一次，先记下来；它不是登录密码，以后不用了可以在同一个页面删掉。
2. **在服务器后台填发信设置。** 打开 `https://你的域名/_/` → Settings → Mail settings：
   - Sender name 写 `todo-ledger`，Sender address 写这个 163 地址（必须和下面的用户名是同一个，不然 163 会拒发）。
   - 打开 “Use SMTP mail server”：SMTP server host `smtp.163.com`，Port `465`，Username 写完整的 163 地址，Password 填授权码，TLS encryption 选 Always（465 一连上就加密）。
   - 不用 25 端口：腾讯云的服务器默认不让往外连 25。
   - 保存后点 “Send test email” 给自己发一封，收到了就是通了。
3. **在应用里填收件地址。** 设置页 → 周期事项：邮件提醒选“开”，收件邮箱写你要收信的地址，每天几点发默认 09:00。随时可以把开关关掉，关着时服务器什么都不发。
4. **试一次。** 找一条周期事项，把下次到期改到 3 天后、提前提醒写 3，再在后台 Settings → Crons 里找到 `recurring_mail` 点运行（或者把设置页的“每天几点发”改成几分钟后）。一封信里列出当天是提醒日的全部周期事项。同一天、同一个时间只发一次；改了时间，当天会按新时间再发一次。

没收到时：

- 后台 Logs 里搜“周期事项提醒邮件没发出去”，看 163 回了什么（常见的是授权码或发件地址不对）。发信失败后 30 分钟再试一次。
- 后台的 `mail_log` 表里有当天的记录、`count` 是 0：检查过了，今天没有正好是提醒日的周期事项，没发。
- 163 偶尔把这类自动发的信放进垃圾箱。

授权码要知道的：

- 服务器每次发信都用授权码登录 163，第一次时 163 会发一封“新设备登录提醒”，IP 是服务器的（香港）。提醒里的 IP 和时间对得上就是它；对不上要马上改密码、删授权码。
- 授权码登不了网页版、改不了密码，但能用 IMAP/POP3 读这个邮箱的信。它存在服务器的数据库里，没有加密，下载的备份里也有。最好专门开一个只用来发信的 163 邮箱，收件邮箱照样填自己的。
- 不想用了，在 163 的 POP3/SMTP/IMAP 设置里删掉授权码，服务器就发不出信了。

“今天”和“几点”按服务器的时间算：发布脚本往 `app.env` 里写了 `TZ=Asia/Shanghai`，这个版本发布之后生效。本机运行那一份没配发信，不会发。

## 电脑上的安装包

外壳加载的网址在打安装包时定下：设了仓库变量 `APP_URL`（本机运行）就是它，没设就是 `https://你的域名`（密钥 `APP_DOMAIN`）。用服务器时要先让网页能用，再打安装包。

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
- 电脑窗口开着（藏在托盘里也行），发布一次有界面改动的版本：发布完几秒内顶上出现“已发布新版本”，点“刷新”后是新的。
- 手机上完成一条任务，电脑窗口开着、什么都不碰：一两秒内跟着变。电脑窗口藏在托盘里时也一样，从托盘打开时已经是新的。
- 腾讯云控制台 → 云监控里给这台服务器设一个流量告警（比如月流量包用到 50%）。超出流量包的部分按 GB 计费，账户欠费两小时后才停服，留一点余额就不会停。
- 收尾提醒：后台 `settings` 表里把 `review_reminder_time` 改成几分钟后（值是带引号的 JSON 文本，比如 `"15:05"`），然后点一下电脑上的窗口让它马上拿到新设置（不点的话最多等 5 分钟），再关掉窗口让它待在托盘里。今天还有没处理的任务时，到点后一分钟内弹通知，点通知能打开窗口；都处理完了就不弹。试完改回 `"22:30"`。
- 周期事项的邮件提醒：按“周期事项的邮件提醒”第 4 步试一次，邮箱里收到信；设置页把开关关掉再试，收不到。
- 用部署用户登录服务器，确认不是 root（**Windows**）：

  ```powershell
  ssh -i $HOME\.ssh\todo-ledger-deploy todo-ledger@你的域名 whoami
  ```

  输出 `todo-ledger`。

## 备份和恢复

- **每周下载一份**到自己电脑（PRD）：后台 Settings → Backups，点备份右边的下载。放进 `%OneDrive%\todo-ledger-backup`，OneDrive 会再传一份到云上；服务器上的备份不会自己拷过来。
- **恢复**：同一个页面点备份右边的恢复。PocketBase 会换上那份数据并自己重启。恢复之后的改动都会丢掉，先下载一份当前的备份再恢复。

## 回退到上一个版本

新版本有问题时，先看 `releases/` 里有哪些版本（最多留 3 个），再把 `current` 指回去（**服务器**）：

```bash
ls /opt/todo-ledger/releases
sudo -u todo-ledger ln -sfn releases/要回退到的版本号 /opt/todo-ledger/current
sudo systemctl restart todo-ledger
```

重启后，开着的页面同样会提示刷新，点了换回这个版本。

新版本带了新的迁移时，表结构已经改了，只回退程序可能对不上。这时到后台恢复这次的 `pre_deploy_*.zip`。

## 升级 PocketBase

改 `scripts/pocketbase.ts` 里的版本号和两个校验值，合并后发布一次即可：发布包里的程序跟着换。
