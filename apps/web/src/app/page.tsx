import { getTranslations } from "next-intl/server";
import { ProjectIllustration } from "./project-illustration";
import "./projects.css";

export default async function ProjectsPage() {
  const t = await getTranslations("Projects");
  return (
    <section aria-labelledby="projects-title" className="projects">
      <h1 id="projects-title">{t("title")}</h1>
      <div className="projects-empty">
        <ProjectIllustration />
        <h2>{t("empty")}</h2>
        <p>{t("emptyDetail")}</p>
      </div>
    </section>
  );
}
