import { ClientResponseError } from "pocketbase";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { copy } from "@/copy";
import { login } from "@/data/auth";
import { classifyError } from "@/data/errors";

/** 登录页。没有注册：账号在 PocketBase 后台的 users 表里建。 */
export function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(email.trim(), password);
      // 登录成功后 App 跟着登录状态切到主页，这里不用做别的
    } catch (failure) {
      // 失败时输入框里的内容都留着
      setError(loginErrorMessage(failure));
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4 py-10">
      <header className="mb-8 space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">
          {copy.app.name}
        </h1>
        <p className="text-muted-foreground">{copy.app.tagline}</p>
      </header>

      <form
        className="bg-card space-y-4 rounded-xl border p-4"
        onSubmit={(event) => void handleSubmit(event)}
      >
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">{copy.login.email}</span>
          <Input
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">{copy.login.password}</span>
          <Input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>

        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}

        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? copy.login.submitting : copy.login.submit}
        </Button>
      </form>
    </main>
  );
}

function loginErrorMessage(error: unknown): string {
  const failure = classifyError(error);
  if (failure.kind === "network") return copy.login.network;
  if (error instanceof ClientResponseError && error.status === 400) {
    return copy.login.wrongPassword;
  }
  return copy.login.failed(
    failure.kind === "unknown" ? failure.message : failure.kind,
  );
}
