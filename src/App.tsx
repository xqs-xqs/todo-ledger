import { useLoggedIn } from "@/data/auth";
import { HomePage } from "@/features/home/HomePage";
import { LoginPage } from "@/features/login/LoginPage";

export default function App() {
  return useLoggedIn() ? <HomePage /> : <LoginPage />;
}
