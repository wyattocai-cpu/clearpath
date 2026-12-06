"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertTriangle } from "lucide-react";

/** No backend yet: any email + password signs in. Leave the password empty to see the error state. */
export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState(false);

  return (
    <form
      className="login-form"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        if (!data.get("email") || !data.get("password")) {
          setError(true);
          return;
        }
        router.push("/");
      }}
    >
      <div className="login-logo">
        <span className="logo-mark">CP</span>
        <span className="logo-word">Clearpath</span>
      </div>
      <h1>Sign in to Clearpath</h1>
      {error && (
        <div className="banner fail" role="alert">
          <AlertTriangle size={14} />
          <span>Email or password is incorrect.</span>
        </div>
      )}
      <label className="field">
        <span className="label">Email</span>
        <input className="input" type="email" name="email" autoComplete="email" defaultValue="marcus.lee@clearpath.example" />
      </label>
      <div className="field">
        <div className="label-row">
          <label className="label" htmlFor="password">Password</label>
          <Link href="/login" className="link small">Forgot password?</Link>
        </div>
        <input className="input" id="password" type="password" name="password" autoComplete="current-password" />
      </div>
      <button type="submit" className="btn primary block">Sign in</button>
      <div className="login-or small muted"><span>or</span></div>
      <button type="button" className="btn block" onClick={() => router.push("/")}>Sign in with SSO</button>
    </form>
  );
}
