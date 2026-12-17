import { redirect } from "next/navigation";

/** Projects are created from a dialog now. */
export default function NewProject() {
  redirect("/projects");
}
