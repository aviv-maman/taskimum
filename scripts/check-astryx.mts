import assert from "node:assert/strict";
import { type SpawnSyncReturns, spawnSync } from "node:child_process";
import { existsSync, globSync, lstatSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, matchesGlob, resolve, sep } from "node:path";

const web = resolve(import.meta.dirname, "../apps/web");
const biome = resolve(import.meta.dirname, "../node_modules/@biomejs/biome/bin/biome");
const required = ["built-astryx-usage", "built-astryx-styles", "built-astryx-purity"];
const globals = "src/styles/globals.css";
const imports = [
  '@import "@astryxdesign/core/reset.css";',
  '@import "@astryxdesign/core/astryx.css";',
];

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function parse(output: string, tool: string): Record<string, unknown> {
  const problem = `Unexpected ${tool} output. Check the installed CLI and its JSON format.`;
  let report: unknown;
  try {
    report = JSON.parse(output);
  } catch {
    throw new Error(problem);
  }
  assert(record(report), problem);

  return report;
}

export function doctorFindings(output: string): string[] {
  const { apiVersion, type, data } = parse(output, "Astryx Doctor");
  const invalid = "Unexpected Astryx Doctor report. Check its schema and status counts.";
  assert(apiVersion === 1 && type === "doctor" && record(data), invalid);
  const { checks, summary } = data;
  assert(Array.isArray(checks) && record(summary), invalid);
  const results = new Set<string>();
  const counts = { fail: 0, info: 0, pass: 0, warn: 0 };
  const findings: string[] = [];
  for (const check of checks) {
    assert(record(check), invalid);
    const { id, label, message, status } = check;
    assert(typeof id === "string" && id.trim() && !results.has(id), invalid);
    assert(typeof label === "string" && label.trim(), invalid);
    assert(typeof message === "string" && message.trim(), invalid);
    assert(
      status === "pass" || status === "info" || status === "warn" || status === "fail",
      invalid,
    );
    counts[status]++;
    results.add(id);
    if (status === "warn" || status === "fail" || (required.includes(id) && status !== "pass"))
      findings.push(`${id} (${status}): ${message}`);
  }
  for (const [status, count] of Object.entries(counts)) assert(summary[status] === count, invalid);
  for (const id of required) {
    if (!results.has(id)) findings.push(`Missing Doctor check: ${id}. Run Doctor from apps/web.`);
  }

  return findings;
}

// Match field overrides explicitly so Astryx props such as listStyle stay valid.
const overrides = [
  "(?:control|container)(?:Style|ClassName|Xstyle)",
  "contentXstyle|fieldXstyle|triggerXstyle|inputXStyle|iconClassName|paneStyle",
  "xstyle|stylex|UNSAFE_style|UNSAFE_className",
].join("|");
const properties = [
  overrides,
  "style|class|className|classList|css|cssText|sx|styles|classNames",
  "styleSheet|insertRule|adoptedStyleSheets",
].join("|");

function property(names: string): string {
  return `r"\\[?['\\"]?(?:${names})['\\"]?\\]?"`;
}

// Search from the declaring scope and stop at nested bindings that shadow the props.
const element = 'r"(?:React[.])?(?:create|clone)Element"';
const styling = `or {
  or {
    JsxAttribute(name=$property),
    JsStaticMemberExpression(member=$property),
    JsStaticMemberAssignment(member=$property),
    JsComputedMemberExpression(member=$property),
    JsComputedMemberAssignment(member=$property),
    JsxOpeningElement(name=$property),
    JsxSelfClosingElement(name=$property)
  } where {
    $property <: ${property(properties)}
  },
  or {
    JsPropertyObjectMember(name=$property),
    JsShorthandPropertyObjectMember(name=$property)
  } as $member where {
    $property <: ${property(properties)},
    or {
      $property <: ${property(overrides)},
      $member <: within JsxSpreadAttribute(),
      $member <: within JsCallExpression(callee=${element}),
      and {
        $member <: within JsVariableDeclarator(id=$props),
        $member <: within or { JsBlockStatement(), JsFunctionBody(), JsModule() } as $scope,
        $scope <: contains or {
          JsxSpreadAttribute(argument=contains $props),
          JsCallExpression(callee=${element}, arguments=contains $props)
        } until or {
          JsFunctionDeclaration(parameters=contains $props),
          JsFunctionExpression(parameters=contains $props),
          JsArrowFunctionExpression(parameters=contains $props),
          and {
            not $scope,
            or { JsBlockStatement(), JsFunctionBody() },
            contains JsVariableDeclarator(id=$props)
          }
        }
      }
    }
  },
  or { JsModuleSource(), JsImportCallExpression() } as $source where {
    $source <: r".*(?:[.](?:css|scss|sass|less|styl|pcss)(?:[?#].*)?|@stylexjs/stylex).{1,2}"
  },
  or {
    \`$el.setAttribute($name, $_)\`,
    \`$el.createElement($name)\`
  } where { $name <: r".(?:style|class)." }
}`;

function run(cwd: string, program: string, args: string[]): SpawnSyncReturns<string> {
  const result = spawnSync(process.execPath, [program, ...args], {
    cwd,
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (!result.stdout.trim()) throw new Error(`No JSON from ${program}. ${result.stderr.trim()}`);

  return result;
}

function checkGlobals(cwd: string, findings: string[]): void {
  assert(
    lstatSync(join(cwd, globals), { throwIfNoEntry: false })?.isFile(),
    `${globals}:1 Restore the approved Astryx imports.`,
  );
  const css = readFileSync(join(cwd, globals), "utf8").split(/\r?\n/);
  if (css.at(-1) === "") css.pop();
  for (let i = 0; i < Math.max(css.length, imports.length); i++) {
    if (css[i] !== imports[i])
      findings.push(
        `${globals}:${i + 1} ${imports[i] ? `Expected ${imports[i]}` : "Remove custom CSS."}`,
      );
  }
}

export function sourceFindings(cwd: string, staged?: string[]): string[] {
  const findings: string[] = [];
  const files: string[] = [];
  const entries = new Set(
    ["src/app/layout.tsx", "src/app/global-error.tsx"].filter(
      (entry) => !staged || staged.includes(entry),
    ),
  );
  const exclude = [
    "**/node_modules/**",
    ".next/**",
    ".next-e2e/**",
    ".tmp-review/**",
    "tests/**",
    "src/astryx-themes.ts",
    "src/lib/api/generated/**",
    "src/messages/*.d.json.ts",
  ];
  if (!staged || staged.includes(globals)) checkGlobals(cwd, findings);
  for (const file of staged ?? globSync("**/*", { cwd, exclude })) {
    const path = file.split(sep).join("/");
    if (staged) {
      if (exclude.some((pattern) => matchesGlob(path, pattern))) continue;
      if (!lstatSync(join(cwd, path), { throwIfNoEntry: false })?.isFile()) {
        if (entries.has(path)) findings.push(`${path}:1 Restore the required entry point.`);
        entries.delete(path);
        continue;
      }
    }
    if (path !== globals && /\.(?:css|scss|sass|less|styl|pcss)$/i.test(path))
      findings.push(`${path}:1 Remove the extra stylesheet. Use Astryx component properties.`);
    if (path.startsWith("src/") && /\.[cm]?[jt]sx?$/.test(path)) files.push(path);
  }

  if (staged && !files.length) return findings;
  assert(files.length, "No application source found in apps/web/src.");
  const search = run(cwd, biome, [
    "search",
    "--reporter=json",
    "--max-diagnostics=none",
    styling,
    ...files,
  ]);
  const { diagnostics, summary } = parse(search.stdout, "Biome search");
  const incomplete =
    "Incomplete Biome source inspection. Check the reported files and Biome configuration.";
  assert(record(summary) && Array.isArray(diagnostics), incomplete);
  for (const match of diagnostics) {
    assert(record(match) && record(match.location), incomplete);
    const { path, start } = match.location;
    assert(typeof path === "string" && record(start) && typeof start.line === "number", incomplete);
    const file = path.split(sep).join("/");
    const line = start.line;
    if (match.category !== "search") {
      findings.push(`${file}:${line} ${match.message}`);
      continue;
    }
    if (
      entries.has(file) &&
      readFileSync(join(cwd, file), "utf8").split("\n")[line - 1]?.trim() ===
        'import "../styles/globals.css";'
    ) {
      entries.delete(file);
      continue;
    }
    findings.push(`${file}:${line} Remove custom styling. Use Astryx properties or tokens.`);
  }
  if (
    search.status !== 0 ||
    summary.unchanged !== files.length ||
    summary.skipped !== 0 ||
    summary.errors !== 0 ||
    summary.matches !== diagnostics.length ||
    summary.diagnosticsNotPrinted !== 0
  )
    findings.push(incomplete);
  for (const file of entries) findings.push(`${file}:1 Import ../styles/globals.css once.`);

  return findings;
}

export function checkBuild(cwd: string): void {
  // Doctor can recognize a source import even when production CSS is missing.
  const build = join(cwd, ".next");
  const hint = "Missing production build or Astryx Core CSS. Run pnpm build first.";
  assert(
    existsSync(join(build, "BUILD_ID")) && readFileSync(join(build, "BUILD_ID"), "utf8").trim(),
    hint,
  );
  assert(
    globSync("static/**/*.css", { cwd: build }).some((file) =>
      /@layer\s+astryx-base\s*\{/.test(readFileSync(join(build, file), "utf8")),
    ),
    hint,
  );
}

function check(): void {
  checkBuild(web);
  const cli = createRequire(join(web, "package.json")).resolve("@astryxdesign/cli");
  const result = run(web, cli, ["doctor", "--built", ".", "--json"]);
  const findings = doctorFindings(result.stdout);
  if (result.status !== 0) findings.push(`Astryx Doctor failed. ${result.stderr.trim()}`);
  findings.push(...sourceFindings(web));
  if (findings.length) throw new Error(findings.join("\n"));
  process.stdout.write("Astryx Doctor, production styles and application source passed.\n");
}

if (import.meta.main) {
  try {
    check();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Astryx verification failed.";
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  }
}
