import type { ReactNode } from "react";

import { copy } from "@/copy";

// 类名要写完整，Tailwind 靠扫描源码里的字面量生成样式
const delayTextClasses = [
  "text-delay-1",
  "text-delay-2",
  "text-delay-3",
] as const;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-muted-foreground text-sm">{title}</h2>
      <div className="bg-card text-card-foreground space-y-3 rounded-xl border p-4">
        {children}
      </div>
    </section>
  );
}

/** M1 的空壳页面：只用来确认脚手架跑通、主题变量随系统日夜模式切换。 */
export default function App() {
  const { app, shell } = copy;

  return (
    <main className="mx-auto max-w-md space-y-6 px-4 py-10">
      <header className="space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">{app.name}</h1>
        <p className="text-muted-foreground">{app.tagline}</p>
      </header>

      <p className="text-muted-foreground text-sm">{shell.themeHint}</p>

      <Section title={shell.surfaces}>
        <p>{shell.cardSample}</p>
        <p className="text-muted-foreground text-sm">{shell.mutedSample}</p>
      </Section>

      <Section title={shell.actions}>
        <div className="flex flex-wrap gap-2 text-sm font-medium">
          <span className="bg-primary text-primary-foreground rounded-md px-3 py-1.5">
            {shell.primaryAction}
          </span>
          <span className="bg-secondary text-secondary-foreground rounded-md px-3 py-1.5">
            {shell.secondaryAction}
          </span>
          <span className="text-destructive rounded-md border px-3 py-1.5">
            {shell.destructiveAction}
          </span>
        </div>
      </Section>

      <Section title={shell.delayLevels}>
        <ul className="space-y-1 text-sm">
          {shell.delaySamples.map((sample, index) => (
            <li key={sample} className={delayTextClasses[index]}>
              {sample}
            </li>
          ))}
        </ul>
      </Section>
    </main>
  );
}
