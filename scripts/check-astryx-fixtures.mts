import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { checkBuild, doctorFindings, sourceFindings } from "./check-astryx.mts";

const required = ["built-astryx-usage", "built-astryx-styles", "built-astryx-purity"];

function report(): {
  apiVersion: number;
  data: {
    checks: { id: string; label: string; message: string; status: string }[];
    summary: { fail: number; info: number; pass: number; warn: number };
  };
  type: string;
} {
  const checks = required.map((id) => ({ id, label: id, message: "Checked", status: "pass" }));
  checks.push({ id: "core-props", label: "Props", message: "Use typecheck", status: "info" });

  return {
    apiVersion: 1,
    data: { checks, summary: { fail: 0, info: 1, pass: checks.length - 1, warn: 0 } },
    type: "doctor",
  };
}

// Accept additional passing checks and unrelated information without pinning totals.
{
  const result = report();
  result.data.checks.push({ id: "extra", label: "Extra", message: "Passed", status: "pass" });
  result.data.summary.pass++;
  assert.deepEqual(doctorFindings(JSON.stringify(result)), []);
}

// Reject warnings and failures even with a successful process exit.
for (const status of ["warn", "fail"] as const) {
  const result = report();
  result.data.checks.push({ id: "extra", label: "Extra", message: "src/page.tsx:3", status });
  result.data.summary[status]++;
  assert.match(doctorFindings(JSON.stringify(result)).join("\n"), /src\/page\.tsx:3/);
}

// Require complete inspection for every built check.
for (const id of required) {
  const result = report();
  const { checks, summary } = result.data;
  const check = checks.find((item) => item.id === id);
  assert(check);
  check.status = "info";
  check.message = "Not fully inspected";
  summary.pass--;
  summary.info++;
  assert(doctorFindings(JSON.stringify(result)).some((error) => error.includes(id)));
  result.data.checks = checks.filter((item) => item.id !== id);
  summary.info--;
  assert(doctorFindings(JSON.stringify(result)).some((error) => error.includes(id)));
}

// Reject unreadable, ambiguous and inconsistent Doctor output.
{
  for (const text of ["invalid", "null", "{}", '{"type":"doctor","data":{}}'])
    assert.throws(() => doctorFindings(text), /Unexpected/);
  const result = report();
  result.data.summary.pass++;
  assert.throws(() => doctorFindings(JSON.stringify(result)), /Unexpected/);
  result.data.checks.push({
    id: "built-astryx-purity",
    label: "Duplicate",
    message: "Checked",
    status: "pass",
  });
  assert.throws(() => doctorFindings(JSON.stringify(result)), /Unexpected/);
}

mkdirSync(".tmp-review", { recursive: true });
const cwd = mkdtempSync(resolve(".tmp-review", "astryx-"));

function write(path: string, text: string): void {
  const file = join(cwd, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

try {
  // Isolate Biome from the parent repository's ignored temporary directory.
  write("biome.json", "{}");
  const entry = 'import "../styles/globals.css";\n';
  write("src/app/layout.tsx", entry);
  write("src/app/global-error.tsx", entry);
  const css = '@import "@astryxdesign/core/reset.css";\n@import "@astryxdesign/core/astryx.css";\n';
  write("src/styles/globals.css", css);

  assert.throws(() => checkBuild(cwd), /pnpm build/);
  write(".next/BUILD_ID", "build");
  write(".next/dev/static/dev.css", "@layer astryx-base {}");
  write(".next/static/app.css", "@layer theme {}");
  assert.throws(() => checkBuild(cwd), /pnpm build/);
  write(".next/static/app.css", "@layer astryx-base {}");
  checkBuild(cwd);

  write(
    "src/app/page.tsx",
    [
      "// <Box style={{}} />",
      "const layout = { gap: 2, padding: 4 };",
      "const view = <VStack {...layout}>className</VStack>;",
      'new Intl.NumberFormat("en", { style: "percent" });',
      'const style = "currency";',
      'const options = { style, currency: "USD" } as const;',
      'new Intl.NumberFormat("en", options);',
      "function format() {",
      '  const options = { style: "percent" } as const;',
      '  return new Intl.NumberFormat("en", options);',
      "}",
      "function Page(options: Props) { return <Box {...options} />; }",
      "function Other() { const options = {}; return <Box {...options} />; }",
      "const Example = (options: Props) => <Box {...options} />;",
    ].join("\n"),
  );
  write("src/lib/api/generated/types.ts", "export const item = { controlStyle: custom };");
  write("src/astryx-themes.ts", 'import "theme.css";');
  write("node_modules/vendor/theme.css", "body {}");
  assert.deepEqual(sourceFindings(cwd), []);

  write("src/app/page.tsx", "const test = <Text>Valid</Text>;");
  write("biome.json", JSON.stringify({ files: { includes: ["**", "!src/app/page.tsx"] } }));
  assert(sourceFindings(cwd).some((error) => error.includes("Incomplete Biome")));
  write("biome.json", "{}");

  const lines = [
    'import "@stylexjs/stylex";',
    'const props = { "style": { color: "red" } };',
    "const view = <Box {...props} style={{}} />;",
    'const control = <TextArea label="Codes" controlStyle={{ color: "red" }} />;',
    'const named = <TextArea label="Codes" controlClassName="auth-codes" />;',
    'const styled = <TextArea label="Codes" controlXstyle={custom} />;',
    'const container = <TextArea label="Codes" containerStyle={{ margin: 10 }} />;',
    'const outer = <TextArea label="Codes" containerClassName="auth-codes" />;',
    'const frame = <TextArea label="Codes" containerXstyle={custom} />;',
    'export const overrides = { controlStyle: { color: "red" } };',
    'export const classes = { containerClassName: "auth-codes" };',
    "export const styles = { controlXstyle };",
    'const inline = <TextArea label="Codes" {...{ controlClassName: "auth-codes" }} />;',
    "const fieldProps = { containerXstyle };",
    "const cloned = React.cloneElement(view, { style: custom });",
    "const spread = <Box {...{ style: custom }} />;",
    "function Page() { const options = { style: custom }; return <Box {...options} />; }",
    'const link = <Link className="custom" />;',
    "const mark = <Icon xstyle={custom} />;",
    "const section = <Box sx={custom} />;",
    "const text = <Text css={custom} />;",
    "const rules = <style>{custom}</style>;",
    'element.style.color = "red";',
    'element.setAttribute("style", custom);',
    'element["className"] = "custom";',
    'const module = import("./extra.css");',
  ];
  write(
    "src/app/page.tsx",
    [...lines, 'const field = <TextArea label="Codes" {...fieldProps} />;'].join("\n"),
  );
  const styles = sourceFindings(cwd);
  for (const index of lines.keys())
    assert(
      styles.some((error) => error.startsWith(`src/app/page.tsx:${index + 1} `)),
      lines[index],
    );

  write("src/app/page.tsx", "export const value = 1;");
  write("src/styles/globals.css", `${css.replace("reset", "other")}body {}\n`);
  write("src/app/global-error.tsx", 'import "./other.css";');
  write("src/app/extra.module.css", "");
  write("public/extra.scss", "");
  // A staged check must ignore unrelated failures and generated files.
  assert.deepEqual(
    sourceFindings(cwd, [
      "src/app/layout.tsx",
      "src/app/page.tsx",
      "src/astryx-themes.ts",
      "src/lib/api/generated/types.ts",
      "node_modules/vendor/theme.css",
    ]),
    [],
  );
  assert.equal(sourceFindings(cwd, ["src/styles/globals.css"]).length, 2);
  assert.match(sourceFindings(cwd, ["public/extra.scss"]).join("\n"), /extra stylesheet/);
  assert.match(sourceFindings(cwd, ["src/app/global-error.tsx"]).join("\n"), /Import .*globals/);
  const errors = sourceFindings(cwd);
  for (const path of [
    "src/styles/globals.css:1",
    "src/styles/globals.css:3",
    "src/app/global-error.tsx:1",
    "src/app/extra.module.css:1",
    "public/extra.scss:1",
  ])
    assert(
      errors.some((error) => error.startsWith(path)),
      path,
    );
  assert(errors.some((error) => error.includes("Import ../styles/globals.css")));
  process.stdout.write("Astryx regression fixtures passed.\n");
} finally {
  rmSync(cwd, { force: true, recursive: true });
}
