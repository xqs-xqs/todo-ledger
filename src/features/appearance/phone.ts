import { createContext } from "react";

// 弹窗可能渲染在页面外，仍跟着打开它的工作区一起切换布局。原版保持默认值。
export const PhoneContext = createContext(false);
