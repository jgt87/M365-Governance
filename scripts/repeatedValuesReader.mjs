// The repeated-values ratchet's reading of one source file (CommonShared docs/08 §5): which literals
// count as values, and the file's code as tokens for the copied-block finder. It takes the TypeScript
// module from its caller (`ctx.ts`), so it loads where TypeScript is not installed; the check passes
// the project's own copy, which reads JavaScript too.
// Origin: a canvas charting app's scripts/repeatedValuesModel.mjs (6 Dec 2026).
//
// What counts is what a typo could break unseen. A literal the type checker holds to a literal type
// (`tool === 'brush'` on a union of tool names, a prop typed as a union) is checked already, so it
// does not count; nor do module paths, class lists, object keys, and the words the language, the
// browser and HTTP define (the reviewed lists in repeatedValuesModel.mjs). A number counts with the
// slot it fills: 600 for a pause and 600 for a width are two values.
import { CLASS_CALL, MIN_NUMBER, MIN_STRING_LENGTH, PLATFORM_ATTRIBUTES, PLATFORM_NUMBERS, isClassList, isPlatformWord } from './repeatedValuesModel.mjs';

const KINDS = new WeakMap();
/** The type flags and syntax kinds the reader compares against, built once per TypeScript module. */
function kinds(ts) {
  if (!KINDS.has(ts)) {
    const flags = ts.TypeFlags;
    const syntax = ts.SyntaxKind;
    KINDS.set(ts, {
      literal: flags.StringLiteral | flags.NumberLiteral | flags.Undefined | flags.Null | flags.BooleanLiteral | flags.EnumLiteral | flags.Never,
      equality: new Set([syntax.EqualsEqualsEqualsToken, syntax.ExclamationEqualsEqualsToken, syntax.EqualsEqualsToken, syntax.ExclamationEqualsToken]),
      // Expressions that only wrap a value: `-1`, `(x)`, `x as T`, `x satisfies T`, `x!`.
      wrappers: new Set([syntax.PrefixUnaryExpression, syntax.ParenthesizedExpression, syntax.AsExpression, syntax.SatisfiesExpression, syntax.NonNullExpression]),
    });
  }
  return KINDS.get(ts);
}

/** Whether a node is any of the kinds its TypeScript test names (`isParameter`, ...) say. */
const isAny = (ts, node, tests) => tests.some((test) => ts[test](node));

/** A type made only of literals, with at least one string or number among them. */
function isLiteralUnion(type, ts) {
  if (!type) return false;
  const parts = type.isUnion() ? type.types : [type];
  return parts.every((part) => (part.flags & kinds(ts).literal) !== 0) && parts.some((part) => part.isStringLiteral() || part.isNumberLiteral());
}

/** One step from a value up to what holds it: an object property, an array element, or a wrapper. */
function stepUp(current, ts) {
  const parent = current.parent;
  if (ts.isPropertyAssignment(parent) && parent.initializer === current) return { holder: parent.parent, step: { property: parent.name.getText().replace(/^['"]|['"]$/g, '') } };
  if (ts.isArrayLiteralExpression(parent)) return { holder: parent, step: { element: true } };
  return kinds(ts).wrappers.has(parent.kind) ? { holder: parent, step: null } : null;
}

/** The call argument a literal sits in, and the path from that argument down to it. */
function argumentPath(node, ts) {
  const path = [];
  let current = node;
  for (let up = stepUp(current, ts); up; up = stepUp(current, ts)) {
    if (up.step) path.unshift(up.step);
    current = up.holder;
  }
  const call = current.parent;
  return ts.isCallExpression(call) && call.arguments.includes(current) ? { call, argument: current, path } : {};
}

/** A generic call's parameter type as declared, before inference; undefined when nothing is inferred. */
function declaredParameterType(call, argument, checker) {
  const declaration = checker.getResolvedSignature(call)?.getDeclaration();
  if (!declaration?.typeParameters || call.typeArguments) return undefined;
  const parameters = checker.getSignatureFromDeclaration(declaration)?.getParameters() ?? [];
  const parameter = parameters[Math.min(call.arguments.indexOf(argument), parameters.length - 1)];
  return parameter && checker.getTypeOfSymbolAtLocation(parameter, call);
}

const constraintOf = (type, checker) => (type && (checker.getBaseConstraintOfType(type) ?? type));

/** The type a path of properties and elements leads to inside a declared type. */
function typeAlong(type, path, checker) {
  let current = type;
  for (const step of path) {
    const constraint = constraintOf(current, checker);
    if (!constraint) return undefined;
    const property = step.property && checker.getPropertyOfType(constraint, step.property);
    current = property ? checker.getTypeOfSymbol(property) : (step.element ? constraint.getNumberIndexType() : constraint.getStringIndexType());
  }
  return current;
}

/**
 * A literal whose contextual type is itself was typed by inference: a generic call
 * (`Object.freeze({...})`) took the literal's own type. It is held only when the declared parameter
 * constrains it to literals (`K extends keyof S`).
 */
function heldBeforeInference(node, { ts, checker }) {
  const { call, argument, path } = argumentPath(node, ts);
  const declared = call && declaredParameterType(call, argument, checker);
  return declared ? isLiteralUnion(constraintOf(typeAlong(declared, path, checker), checker), ts) : true;
}

/** The type checker holds this literal to a literal type, so a typo does not compile. */
export function compilerChecks(node, ctx) {
  const { ts, checker } = ctx;
  if (isLiteralUnion(checker.getContextualType(node), ts)) return heldBeforeInference(node, ctx);
  const parent = node.parent;
  if (ts.isBinaryExpression(parent) && kinds(ts).equality.has(parent.operatorToken.kind)) {
    return isLiteralUnion(checker.getTypeAtLocation(parent.left === node ? parent.right : parent.left), ts);
  }
  if (ts.isCaseClause(parent)) return isLiteralUnion(checker.getTypeAtLocation(parent.parent.parent.expression), ts);
  return ts.isElementAccessExpression(parent) && parent.argumentExpression === node;
}

/** `import('x')` and `require('x')`. */
function isModuleCall(parent, ts) {
  if (!ts.isCallExpression(parent)) return false;
  const callee = parent.expression;
  return callee.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(callee) && callee.text === 'require');
}

function isModulePath(node, ts) {
  const parent = node.parent;
  if (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent)) return parent.moduleSpecifier === node;
  if (ts.isExternalModuleReference(parent) || isModuleCall(parent, ts)) return true;
  return ts.isLiteralTypeNode(parent) && ts.isImportTypeNode(parent.parent);
}

/** The JSX attribute or class call a string sits in, a few levels up at most. */
function enclosingAttribute(node, ts) {
  for (let parent = node.parent, depth = 0; parent && depth < 6; parent = parent.parent, depth += 1) {
    if (ts.isJsxAttribute(parent)) return { attribute: parent.name.getText() };
    if (ts.isCallExpression(parent) && CLASS_CALL.test(parent.expression.getText())) return { classCall: true };
  }
  return {};
}

const KEY_HOLDERS = ['isPropertyAssignment', 'isPropertySignature', 'isPropertyDeclaration'];
const isKey = (node, ts) => isAny(ts, node.parent, KEY_HOLDERS) && node.parent.name === node;
const CLASS_ATTRIBUTES = new Set(['className', 'class']);

function isClassOrHtmlWord(node, ts) {
  const { attribute, classCall } = enclosingAttribute(node, ts);
  return classCall === true || CLASS_ATTRIBUTES.has(attribute) || PLATFORM_ATTRIBUTES.has(attribute);
}

/** Not a value of the project's by where it stands: a module path, a type, an object key, a class list, an HTML word. */
function standsAside(node, ts) {
  return isModulePath(node, ts) || ts.isLiteralTypeNode(node.parent) || isKey(node, ts) || isClassOrHtmlWord(node, ts);
}

/** The last name of a callee or an assignment target: `page.waitForTimeout` -> waitForTimeout. */
function lastName(expression, ts) {
  if (ts.isIdentifier(expression) || ts.isPrivateIdentifier(expression)) return expression.text;
  if (ts.isPropertyAccessExpression(expression)) return expression.name.text;
  if (ts.isElementAccessExpression(expression) && ts.isStringLiteralLike(expression.argumentExpression)) return expression.argumentExpression.text;
  return '';
}

const NAMED_SLOTS = ['isPropertyAssignment', 'isVariableDeclaration', 'isParameter', 'isPropertyDeclaration', 'isBindingElement'];
const CALLS = ['isCallExpression', 'isNewExpression'];

function slotOf(parent, ts) {
  if (isAny(ts, parent, NAMED_SLOTS)) return parent.name.getText();
  if (ts.isJsxExpression(parent) && ts.isJsxAttribute(parent.parent)) return parent.parent.name.getText();
  if (isAny(ts, parent, CALLS)) return `${lastName(parent.expression, ts)}()`;
  if (ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken) return lastName(parent.left, ts);
  return '';
}

/**
 * The slot a number fills: the property, attribute, argument, variable or parameter it is given to.
 * One number means different things in different slots (600 ms for a pause, 600 px for a width), so
 * a number repeats only with its slot; in plain arithmetic it repeats by itself (`/ 60000`).
 */
export function numberSlot(node, ts) {
  let current = node;
  while (kinds(ts).wrappers.has(current.parent.kind)) current = current.parent;
  return slotOf(current.parent, ts);
}

function stringValue(node, ctx) {
  const text = node.text;
  if (text.trim().length < MIN_STRING_LENGTH || isPlatformWord(text, ctx.words) || isClassList(text, ctx.classPrefixes)) return null;
  return standsAside(node, ctx.ts) || compilerChecks(node, ctx) ? null : JSON.stringify(text);
}

function numberValue(node, ctx) {
  const value = Number(node.text);
  if (!Number.isFinite(value) || Math.abs(value) < MIN_NUMBER || PLATFORM_NUMBERS.has(value)) return null;
  if (compilerChecks(node, ctx)) return null;
  const slot = numberSlot(node, ctx.ts);
  return slot ? `${value} (${slot})` : String(value);
}

/** The counted value of a string or number literal, or null. ctx: { ts, checker, words?, classPrefixes? }. */
export function countedValue(node, ctx) {
  const { ts } = ctx;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return stringValue(node, ctx);
  return ts.isNumericLiteral(node) ? numberValue(node, ctx) : null;
}

/** Every counted value in a source file, once each. */
export function valuesOf(sourceFile, { ts, checker, words = new Set(), classPrefixes = [] }) {
  const ctx = { ts, checker, words, classPrefixes };
  const values = new Set();
  const visit = (node) => {
    const value = countedValue(node, ctx);
    if (value !== null) values.add(value);
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return values;
}

const isImportLine = (node, ts) => ts.isImportDeclaration(node) || ts.isImportEqualsDeclaration(node)
  || (ts.isExportDeclaration(node) && node.moduleSpecifier !== undefined);

/**
 * The code of a file as tokens, each with its line: the syntax tree's leaves, so comments and layout
 * drop out and JSX text stays one token. Import and re-export lines are left out: every file opens
 * with them. `intern` is repeatedValuesModel.createInterner(), one for the whole run.
 */
export function codeTokens(sourceFile, intern, ts) {
  const ids = [];
  const lines = [];
  const visit = (node) => {
    if (isImportLine(node, ts) || node.kind === ts.SyntaxKind.EndOfFileToken) return;
    const children = node.getChildren(sourceFile);
    if (children.length > 0) {
      children.forEach(visit);
      return;
    }
    if (ts.isJsxText(node) && node.containsOnlyTriviaWhiteSpaces) return;
    ids.push(intern(node.getText(sourceFile)));
    lines.push(sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1);
  };
  visit(sourceFile);
  return { ids: Int32Array.from(ids), lines: Int32Array.from(lines) };
}
