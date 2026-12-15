// 看得见的那块有多高。iPhone 弹出键盘时，页面本身不变矮（100dvh 不变），只是下面被键盘盖住；
// 看得见的高度只有 visualViewport 知道。写进 CSS 变量 --viewport-height，对话框按它限高，
// 键盘弹出时对话框里的内容在键盘上面滚，不会被盖住一截。没有 visualViewport 时用 100dvh。

export function watchVisualViewport(): void {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const update = () => {
    const style = document.documentElement.style;
    style.setProperty("--viewport-height", `${viewport.height}px`);
    const covered = Math.max(
      0,
      window.innerHeight - viewport.height - viewport.offsetTop,
    );
    style.setProperty("--keyboard-inset", `${covered}px`);
    style.setProperty("--viewport-top", `${viewport.offsetTop}px`);
  };
  update();
  viewport.addEventListener("resize", update);
  viewport.addEventListener("scroll", update);
}
