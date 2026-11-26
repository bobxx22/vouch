import type { Metadata } from "next";

import { CreateFlow } from "@/components/create/create-flow";

export const metadata: Metadata = {
  title: "Create",
  description: "Ask for support, make a bonded promise or start a wheel auction.",
};

export default function CreatePage() {
  return <CreateFlow />;
}
