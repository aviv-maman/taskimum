import { execFileSync } from "node:child_process";
import { lstatSync } from "node:fs";
import { resolve } from "node:path";
import {
  getLeadingCommentRanges,
  getTrailingCommentRanges,
  isArrowFunction,
  isBlock,
  isCallExpression,
  isExpressionStatement,
  isFunctionDeclaration,
  isFunctionExpression,
  isFunctionLike,
  isIdentifier,
  isImportDeclaration,
  isJsxElement,
  isJsxFragment,
  isJsxSelfClosingElement,
  isNamedImports,
  isNamespaceImport,
  isParenthesizedTypeNode,
  isReturnStatement,
  isSourceFile,
  isStringLiteral,
  isTypeAliasDeclaration,
  isTypeReferenceNode,
  isUnionTypeNode,
  isVariableDeclaration,
  isVariableStatement,
  type Node,
  type ParameterDeclaration,
  type SourceFile,
  type Statement,
  SyntaxKind,
  type TypeNode,
} from "typescript/ast";
import { API } from "typescript/sync";

function containsJsx(node: Node): true | undefined {
  if (isFunctionLike(node)) return undefined;
  if (isJsxElement(node) || isJsxFragment(node) || isJsxSelfClosingElement(node)) return true;

  return node.forEachChild(containsJsx);
}

function isRenderResult(type?: TypeNode): boolean {
  if (!type) return false;
  if (isParenthesizedTypeNode(type)) return isRenderResult(type.type);
  if (isUnionTypeNode(type)) return type.types.some(isRenderResult);
  if (!isTypeReferenceNode(type)) return false;
  const name = type.typeName.getText();
  if (name === "Promise") return isRenderResult(type.typeArguments?.[0]);

  return /^(?:React\.)?(?:ReactElement|ReactNode|ReactPortal|JSX\.Element)$/.test(name);
}

function componentEvidence(body: Node, result?: TypeNode, annotation?: Node): boolean {
  return (
    /^(?:React\.)?(?:FC|FunctionComponent)(?:<|$)/.test(annotation?.getText() ?? "") ||
    isRenderResult(result) ||
    !!containsJsx(body)
  );
}

function inspect(file: SourceFile, path: string): string[] {
  const findings: string[] = [];
  const jsx = path.endsWith(".tsx");
  const page = path.endsWith("/page.tsx");
  let reactImport = false;
  let effectName: string | undefined;
  let components = 0;

  function report(node: Node, message: string): void {
    const { line } = file.getLineAndCharacterOfPosition(node.getStart());

    findings.push(`${path}:${line + 1} ${message}`);
  }

  const defaultFunction = file.statements.find(
    (node) =>
      isFunctionDeclaration(node) &&
      node.modifiers?.some((modifier) => modifier.kind === SyntaxKind.DefaultKeyword),
  );
  if (page) {
    if (!defaultFunction || !isFunctionDeclaration(defaultFunction) || !defaultFunction.body) {
      report(file, "Default-export a page function declaration.");
    } else {
      if (!defaultFunction.name?.text.endsWith("Page"))
        report(defaultFunction, "Default-export a function whose name ends in Page.");
      const result = defaultFunction.type?.getText();
      if (result !== "ReactElement" && result !== "Promise<ReactElement>" && result !== "never")
        report(defaultFunction, "Return ReactElement, Promise<ReactElement> or never from a page.");
    }
  }

  function checkComponent(node: Node): void {
    if (++components > 1 || !isSourceFile(node.parent) || (page && node !== defaultFunction)) {
      report(node, "Move the component to its own module.");
    }
  }

  function checkProps(props: string, parameter?: ParameterDeclaration): void {
    if (!parameter) return;
    const type = parameter.type;
    if (type && (!isTypeReferenceNode(type) || type.typeName.getText() !== props)) {
      report(parameter, `Type the props parameter with ${props}.`);
    }
    if (
      !file.statements.some(
        (item) =>
          isTypeAliasDeclaration(item) &&
          item.name.text === props &&
          isTypeReferenceNode(item.type) &&
          item.type.typeName.getText() === "Readonly",
      )
    ) {
      report(parameter, `Declare type ${props} using Readonly.`);
    }
  }

  function isEffect(statement: Statement): boolean {
    return (
      isExpressionStatement(statement) &&
      isCallExpression(statement.expression) &&
      isIdentifier(statement.expression.expression) &&
      statement.expression.expression.text === effectName
    );
  }

  function spacing(previous: Statement, statement: Statement, directive: boolean): void {
    // Count whitespace between statements, excluding the contents of either comment group.
    const trailing = getTrailingCommentRanges(file.text, previous.end)?.at(-1);
    const leading = getLeadingCommentRanges(file.text, previous.end);
    const start = statement.getStart();
    const gap = file.text.slice(trailing?.end ?? previous.end, leading?.[0]?.pos ?? start);
    const blank = /\n[ \t]*\r?\n/;
    if (directive) {
      if (blank.test(gap)) report(statement, "Remove the blank line after the directive.");

      return;
    }
    const comment = leading?.at(-1);
    if (
      comment &&
      blank.test(file.text.slice(comment.end, start)) &&
      (isEffect(statement) || isReturnStatement(statement) || isFunctionDeclaration(statement))
    ) {
      report(statement, "Keep the leading comment with its statement.");
    }
    if (blank.test(gap)) return;
    if (isEffect(statement)) report(statement, "Leave a blank line before useEffect.");
    else if (isEffect(previous)) report(statement, "Leave a blank line after useEffect.");
    else if (isReturnStatement(statement)) report(statement, "Leave a blank line before return.");
    else if (isImportDeclaration(previous) && !isImportDeclaration(statement)) {
      report(statement, "Leave a blank line after imports.");
    } else if (
      isFunctionDeclaration(statement) ||
      (isVariableStatement(statement) &&
        statement.declarationList.declarations.some(
          (declaration) => declaration.initializer && isArrowFunction(declaration.initializer),
        ))
    ) {
      report(statement, "Leave a blank line before the function.");
    }
  }

  function visit(node: Node): void {
    if (isBlock(node) || isSourceFile(node)) {
      let prologue = isSourceFile(node);
      for (const [index, statement] of node.statements.entries()) {
        const previous = node.statements[index - 1];
        if (!previous) continue;
        prologue &&= isExpressionStatement(previous) && isStringLiteral(previous.expression);
        spacing(previous, statement, prologue);
      }
    }
    if (
      isVariableDeclaration(node) &&
      isIdentifier(node.name) &&
      node.initializer &&
      (isArrowFunction(node.initializer) || isFunctionExpression(node.initializer))
    ) {
      const fn = node.initializer;
      const name = node.name.text;
      if (jsx && /^[A-Z]/.test(name) && componentEvidence(fn.body, fn.type, node.type)) {
        const statement = node.parent.parent;
        checkComponent(statement);
        if (!isVariableStatement(statement) || !isArrowFunction(fn))
          report(node, "Use a component arrow function.");
        const specialized = /^(?:React\.)?(?:ReactElement<|ReactPortal$)/.test(
          fn.type?.getText() ?? "",
        );
        const props = `${name}Props`;
        checkProps(props, fn.parameters[0]);
        if (!fn.typeParameters && !specialized) {
          const expected = fn.parameters.length ? `FC<${props}>` : "FC";
          if (node.type?.getText() !== expected) report(node, `Use ${expected}.`);
        }
      }
    }
    if (
      jsx &&
      isFunctionDeclaration(node) &&
      node.body &&
      (node === defaultFunction ||
        (/^[A-Z]/.test(node.name?.text ?? "") && componentEvidence(node.body, node.type)))
    ) {
      checkComponent(node);
      if (node !== defaultFunction && node.name) {
        checkProps(`${node.name.text}Props`, node.parameters[0]);
        if (!node.typeParameters) report(node, "Use a named arrow for an ordinary component.");
      }
    }
    node.forEachChild(visit);
  }

  for (const statement of file.statements) {
    if (
      isImportDeclaration(statement) &&
      isStringLiteral(statement.moduleSpecifier) &&
      statement.moduleSpecifier.text === "react"
    ) {
      if (reactImport) report(statement, "Combine React imports and use inline type modifiers.");
      reactImport = true;
      const clause = statement.importClause;
      const bindings = clause?.namedBindings;
      if (bindings && isNamedImports(bindings)) {
        effectName = bindings.elements.find(
          (item) => (item.propertyName ?? item.name).text === "useEffect",
        )?.name.text;
      }
      if (
        (clause?.name && path !== "apps/web/src/app/settings/security/page.tsx") ||
        (bindings && isNamespaceImport(bindings))
      ) {
        report(statement, "Use named React imports.");
      }
    }
  }
  visit(file);

  return findings;
}

export function conventionFindings(root: string, paths: string[]): string[] {
  const files = paths.filter(
    (path) =>
      /^(?:apps\/(?:web|api)\/src\/.*\.(?:tsx?|mts)|scripts\/.*\.mts)$/.test(path) &&
      !/(?:\.(?:test|spec|d)\.tsx?$|\/lib\/api\/generated\/|\/astryx-themes\.ts$)/.test(path) &&
      lstatSync(resolve(root, path), { throwIfNoEntry: false })?.isFile(),
  );
  if (!files.length) return [];

  // Only parse the selected files. Never resolve imports from the working tree in the hook.
  const api = new API();
  try {
    const program = api.createProgram(
      files.map((file) => resolve(root, file)),
      {
        noLib: true,
        noResolve: true,
        types: [],
      },
    );

    return files.flatMap((path) => {
      const file = program.getSourceFile(resolve(root, path));
      if (!file) throw new Error(`Could not parse ${path}`);

      return inspect(file, path);
    });
  } finally {
    api.close();
  }
}

if (import.meta.main) {
  const paths = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z"], {
    encoding: "utf8",
  }).split("\0");
  const findings = conventionFindings(process.cwd(), paths);
  if (findings.length) {
    process.stderr.write(`${findings.join("\n")}\n`);
    process.exitCode = 1;
  }
}
