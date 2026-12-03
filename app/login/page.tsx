import LoginForm from "./login-form";
import "./auth.css";

export const metadata = {
  title: "Sign in — Mailo",
  description: "Sign in or create your Mailo workspace securely.",
};

export default function LoginPage() {
  return <LoginForm />;
}
