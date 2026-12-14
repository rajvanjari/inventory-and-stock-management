import { existsSync } from "node:fs";
import { Home } from "@/ui/public";

export default function Page() {
  return <Home screenshot={existsSync("public/showcase/workspace.png")} />;
}
