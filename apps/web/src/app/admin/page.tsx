import { redirect } from "next/navigation";

export default function Administration() {
  return redirect("/admin/about");
}
