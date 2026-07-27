import { createHash } from "node:crypto";
import { join, resolve } from "node:path";

import { SKILL_ROOT_ENV } from "../config";
import { SkillCatalog } from "../skills/catalog";

export const REQUIRED_SKILLS = [
  "1688-identify-product-keywords",
  "1688-find-product-links",
] as const;

export interface LoadedSkill {
  readonly name: (typeof REQUIRED_SKILLS)[number];
  readonly version: string;
  readonly content: string;
  readonly sha256: string;
}

export function loadRequiredSkills(options: { readonly skillRoot?: string } = {}): LoadedSkill[] {
  const configured = process.env[SKILL_ROOT_ENV]?.trim();
  const root = options.skillRoot
    ?? (configured ? resolve(/* turbopackIgnore: true */ configured) : join(process.cwd(), "skills"));
  const catalog = new SkillCatalog([root]);
  return REQUIRED_SKILLS.map((name) => {
    const content = catalog.read(name, "SKILL.md");
    const frontmatter = content.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u)?.[1] ?? "";
    const version = frontmatter.match(/^version:\s*(.+)$/mu)?.[1]?.trim();
    if (!version) throw new Error(`项目 Skill 缺少 version：${name}`);
    return {
      name,
      version,
      content,
      sha256: createHash("sha256").update(content, "utf8").digest("hex"),
    };
  });
}
