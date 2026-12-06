"use client";

import { useActionState, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { type SignInState, signIn } from "@/lib/auth/actions";
import { LogoMark } from "@/components/logo-mark";

/** Demo accounts (all share one demo password). Lets testers switch roles quickly. */
const DEMO_ACCOUNTS = [
  { email: "marcus.lee@clearpath.example", name: "Marcus Lee", role: "Reviewer" },
  { email: "dana.whitfield@clearpath.example", name: "Dana Whitfield", role: "Submitter" },
  { email: "r.okafor@clearpath.example", name: "R. Okafor", role: "Legal counsel" },
  { email: "a.brennan@clearpath.example", name: "A. Brennan", role: "Principal" },
  { email: "sam.chen@clearpath.example", name: "Sam Chen", role: "Brand / design" },
  { email: "jules.ortiz@clearpath.example", name: "Jules Ortiz", role: "Admin" },
  { email: "kate@lendcompare.example", name: "Kate Lin", role: "Affiliate (LendCompare)" },
];

export function LoginForm() {
  const next = useSearchParams().get("next") ?? "/";
  const [state, action, pending] = useActionState<SignInState, FormData>(signIn, {});
  const [email, setEmail] = useState(state.email ?? "");
  const [resetSent, setResetSent] = useState(false);

  return (
    <>
      <form className="login-form" action={action}>
        <input type="hidden" name="next" value={next} />
        <div className="login-logo">
          <span className="logo-mark">
            <LogoMark size={20} />
          </span>
          <span className="logo-word">Clearpath</span>
        </div>
        <h1>Sign in to Clearpath</h1>
        {state.error && (
          <div className="banner fail" role="alert">
            <AlertTriangle size={14} />
            <span>{state.error}</span>
          </div>
        )}
        {resetSent && (
          <div className="banner info" role="status">
            <span>Password reset isn’t set up yet. Ask an admin to reset your password.</span>
          </div>
        )}
        <label className="field">
          <span className="field-label">Email</span>
          <input
            className="input"
            type="email"
            name="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <div className="field">
          <div className="label-row">
            <label className="field-label" htmlFor="password">Password</label>
            <button type="button" className="link small" onClick={() => setResetSent(true)}>
              Forgot password?
            </button>
          </div>
          <input className="input" id="password" type="password" name="password" autoComplete="current-password" required />
        </div>
        <button type="submit" className="btn primary block" disabled={pending}>
          {pending ? "Signing in…" : "Sign in"}
        </button>
        <div className="login-or small muted"><span>or</span></div>
        <button type="button" className="btn block" disabled title="SSO isn’t configured yet">
          Sign in with SSO
        </button>
      </form>
      <details className="login-demo">
        <summary className="small muted">Demo accounts</summary>
        <ul>
          {DEMO_ACCOUNTS.map((a) => (
            <li key={a.email}>
              <button type="button" className="link small" onClick={() => setEmail(a.email)}>
                {a.name}
              </button>
              <span className="small muted"> · {a.role}</span>
              <div className="small muted mono">{a.email}</div>
            </li>
          ))}
        </ul>
        <p className="hint">Click a name to fill in its email. All demo accounts share the demo password.</p>
      </details>
    </>
  );
}
