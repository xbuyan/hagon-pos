import React from "react";
import AppShell from "@/layout/components/AppShell";

interface Props {
  children: React.ReactNode;
}

export default function Navigation({ children }: Props) {
  return <AppShell>{children}</AppShell>;
}
