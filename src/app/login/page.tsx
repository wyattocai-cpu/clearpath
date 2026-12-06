import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in · Clearpath" };

export default function LoginPage() {
  return (
    <div className="login-page">
      <div className="card login-card">
        <LoginForm />
      </div>
      <p className="login-foot small muted">Clearpath internal use only · v0.1</p>
    </div>
  );
}
