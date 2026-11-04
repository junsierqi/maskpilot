import { parse, type AnyNode, type MemberExpression } from "acorn";

const roots = new Set([
  "document", "window", "globalThis", "navigator", "location", "screen", "devicePixelRatio",
  "innerWidth", "innerHeight", "outerWidth", "outerHeight", "JSON", "Math", "Date", "Number",
  "String", "Boolean", "Array", "Object", "Intl", "NaN", "Infinity", "undefined"
]);
const functions = new Set(["Number", "String", "Boolean", "parseInt", "parseFloat", "isFinite", "isNaN"]);
const methods = new Set([
  "querySelector", "querySelectorAll", "getElementById", "getElementsByTagName", "getElementsByClassName",
  "getAttribute", "hasAttribute", "matches", "closest", "getBoundingClientRect", "getClientRects", "item", "namedItem",
  "toString", "toLowerCase", "toUpperCase", "trim", "trimStart", "trimEnd", "slice", "substring", "charAt",
  "charCodeAt", "includes", "startsWith", "endsWith", "indexOf", "lastIndexOf", "at", "join", "split", "repeat",
  "isArray", "parse", "keys", "abs", "ceil", "floor", "round", "trunc",
  "max", "min", "pow", "sqrt", "sign", "isFinite", "isNaN", "isInteger", "now", "UTC", "DateTimeFormat", "resolvedOptions", "format"
]);
const forbiddenProperties = new Set(["constructor", "prototype", "__proto__", "Function", "eval", "Proxy", "Reflect", "WebAssembly", "caller", "callee", "arguments", "__defineGetter__", "__defineSetter__", "__lookupGetter__", "__lookupSetter__"]);
const coercionProperties = new Set(["toJSON", "toString", "valueOf"]);
const unaryOperators = new Set(["!", "+", "-", "~", "typeof"]);
const binaryOperators = new Set(["+", "-", "*", "/", "%", "**", "===", "!==", "==", "!=", "<", "<=", ">", ">=", "|", "&", "^", "<<", ">>", ">>>"]);

function reject(): never {
  throw new Error("Browser JSON queries allow only bounded native reads and JSON expressions.");
}

function memberName(node: MemberExpression): string | number {
  const property = node.property;
  if (!node.computed && property.type === "Identifier") return property.name;
  if (node.computed && property.type === "Literal" && (typeof property.value === "string" || (typeof property.value === "number" && Number.isFinite(property.value)))) return property.value;
  return reject();
}

function nativeReceiver(node: AnyNode): boolean {
  switch (node.type) {
    case "Identifier": return roots.has(node.name);
    case "MemberExpression": return nativeReceiver(node.object);
    case "CallExpression": return nativeReceiver(node.callee);
    case "ChainExpression": return nativeReceiver(node.expression);
    case "Literal": return typeof node.value === "string" || typeof node.value === "number" || typeof node.value === "boolean";
    default: return false;
  }
}

function dataReceiver(node: AnyNode): boolean {
  switch (node.type) {
    case "ObjectExpression": case "ArrayExpression": case "Literal": return true;
    case "ChainExpression": return dataReceiver(node.expression);
    case "MemberExpression": return dataReceiver(node.object) || (memberName(node) === "dataset" && nativeReceiver(node.object));
    case "CallExpression":
      return (node.callee.type === "Identifier" && functions.has(node.callee.name)) ||
        (node.callee.type === "MemberExpression" && node.callee.object.type === "Identifier" &&
          node.callee.object.name === "JSON" && memberName(node.callee) === "parse");
    default: return false;
  }
}

export function assertReadOnlyBrowserQuery(expression: string): void {
  const program = parse(`(${expression}\n)`, { ecmaVersion: 2022, sourceType: "script" });
  if (program.body.length !== 1 || program.body[0].type !== "ExpressionStatement") reject();
  let count = 0;
  const visit = (node: AnyNode, depth = 0): void => {
    if (++count > 256 || depth > 32) reject();
    const next = (child: AnyNode) => visit(child, depth + 1);
    switch (node.type) {
      case "Literal":
        if (node.value !== null && !["string", "number", "boolean"].includes(typeof node.value)) reject();
        if (typeof node.value === "number" && !Number.isFinite(node.value)) reject();
        return;
      case "Identifier": if (!roots.has(node.name) && !functions.has(node.name)) reject(); return;
      case "MemberExpression": {
        const name = memberName(node);
        if (typeof name === "string" && (forbiddenProperties.has(name) || (name.toLowerCase().startsWith("on") && !dataReceiver(node.object)))) reject();
        next(node.object); return;
      }
      case "ChainExpression": next(node.expression); return;
      case "UnaryExpression": if (!unaryOperators.has(node.operator)) reject(); next(node.argument); return;
      case "BinaryExpression": if (!binaryOperators.has(node.operator)) reject(); next(node.left); next(node.right); return;
      case "LogicalExpression": next(node.left); next(node.right); return;
      case "ConditionalExpression": next(node.test); next(node.consequent); next(node.alternate); return;
      case "ArrayExpression": for (const item of node.elements) if (item) next(item); return;
      case "ObjectExpression":
        for (const property of node.properties) {
          if (property.type !== "Property" || property.kind !== "init" || property.method || property.computed) reject();
          const name = property.key.type === "Identifier" ? property.key.name : property.key.type === "Literal" ? property.key.value : undefined;
          if ((typeof name !== "string" && typeof name !== "number") || forbiddenProperties.has(String(name)) || coercionProperties.has(String(name))) reject();
          next(property.value);
        }
        return;
      case "TemplateLiteral": for (const item of node.expressions) next(item); return;
      case "CallExpression": {
        let name: string;
        if (node.callee.type === "Identifier" && functions.has(node.callee.name)) name = node.callee.name;
        else if (node.callee.type === "MemberExpression" && nativeReceiver(node.callee.object) && methods.has(String(memberName(node.callee)))) name = String(memberName(node.callee));
        else return reject();
        if (node.arguments.length > 16 || (["parse", "keys"].includes(name) && node.arguments.length !== 1)) reject();
        if (name === "repeat") {
          const argument = node.arguments[0];
          if (node.arguments.length !== 1 || argument.type !== "Literal" || typeof argument.value !== "number" ||
              !Number.isInteger(argument.value) || argument.value < 0 || argument.value > 16384) reject();
        }
        next(node.callee);
        for (const argument of node.arguments) next(argument);
        return;
      }
      default: reject();
    }
  };
  visit(program.body[0].expression);
}
