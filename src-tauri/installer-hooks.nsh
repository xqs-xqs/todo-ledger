; 安装包的钩子：安装时登记开机自启。
; 写的是“当前用户登录时运行”这一项，名字用应用名：卸载时安装包自己会按这个名字删掉它。
; 带 --autostart 启动只进托盘、不弹窗口（和 src/main.rs 的 AUTOSTART_ARG 一致）。
; 在任务管理器的“启动应用”里关掉，记在系统的另一处，重装也不会被改回来。
!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${PRODUCTNAME}" '"$INSTDIR\${MAINBINARYNAME}.exe" --autostart'
!macroend
