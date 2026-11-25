import { AppBar } from "@/ui/app-bar";

/** Every admin screen carries the same bar as the rest of the app, so there is always a way back. */
export default function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <><AppBar />{children}</>;
}
