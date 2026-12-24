"use client";

import { Icon } from "@astryxdesign/core/Icon";
import { ListChecks } from "lucide-react";
import "./project-illustration.css";

export function ProjectIllustration() {
  return (
    <div aria-hidden="true" className="project-art">
      <div className="project-art-back" />
      <div className="project-art-sheet">
        <Icon color="accent" icon={ListChecks} size="lg" />
      </div>
      <div className="project-art-front" />
    </div>
  );
}
