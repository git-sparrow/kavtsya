// Finds the text/background colour pairs the app can render, by following the JSX
// from every route down through the components it uses. An unknown value (a prop
// from the API, a hook result) counts as every value it can take, but one choice
// stays the same everywhere it is read, so `selected ? a : b` on a background of
// `selected ? c : d` gives two pairs, not four.
//
// A colour, style or element it cannot follow is a problem. It does not see
// layout: text over an overlapping sibling, a gradient, an image or the camera is
// measured on the background of its parents, so list those pairs by hand. Nor does
// it guard against code written to get past it.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";

import { tokens } from "../src/theme/theme.generated.ts";

const SRC = fileURLToPath(new URL("../src/", import.meta.url));
const K = ts.SyntaxKind;
const MAX_DEPTH = 60;
const UNKNOWN_COLOR = "a colour it cannot tell:";

/** Every `.ts` and `.tsx` file under `src`, keyed by its path from there. */
export function readSources() {
  return new Map(
    fs
      .readdirSync(SRC, { recursive: true })
      .filter((file) => /\.tsx?$/.test(file))
      .map((file) => [
        file.split(path.sep).join("/"),
        fs.readFileSync(SRC + file, "utf8"),
      ]),
  );
}

// ---- Values. An expression evaluates to alternatives: `{ v, c }`, a value and
// the conditions under which it is that value.

const lit = (value) => ({ kind: "lit", value });
/** Source text makes long keys, and comparing conditions is the hot path. */
const shortKeys = new Map();
function shorten(key) {
  if (!shortKeys.has(key)) shortKeys.set(key, `k${shortKeys.size}`);
  return shortKeys.get(key);
}
const unknown = (key) => ({ kind: "unknown", key: shorten(key) });
const external = (name) => ({ kind: "external", name });
const color = (name) => ({ kind: "color", name });
/** No conditions, shared so that joining it costs nothing. */
const ANYTIME = Object.freeze({});
const always = (v) => [{ v, c: ANYTIME }];
const NOTHING = always(lit(undefined));

/** Joins two sets of conditions, or null when they contradict each other. */
function join(a, b) {
  if (a === ANYTIME) return b;
  if (b === ANYTIME) return a;
  const out = { ...a };
  for (const [key, next] of Object.entries(b)) {
    const prev = out[key];
    if (!prev) out[key] = next;
    else if ("is" in prev && "is" in next) {
      if (prev.is !== next.is) return null;
    } else if ("is" in prev || "is" in next) {
      const [is, not] = "is" in prev ? [prev, next] : [next, prev];
      if (not.not.includes(is.is)) return null;
      out[key] = is;
    } else out[key] = { not: [...new Set([...prev.not, ...next.not])] };
  }
  return out;
}

const idOf = ({ kind, value, name }) =>
  kind === "lit" || kind === "color"
    ? `${kind} ${typeof value} ${value ?? name}`
    : null;

/** Drops repeats. One value under every condition no longer depends on them. */
function unique(alts) {
  if (alts.length < 2) return alts;
  const first = idOf(alts[0].v);
  if (first && alts.every(({ v }) => idOf(v) === first))
    return always(alts[0].v);
  const seen = new Set();
  return alts.filter(({ v, c }) => {
    const id = idOf(v);
    if (!id) return true;
    const full = id + JSON.stringify(c);
    return !seen.has(full) && seen.add(full);
  });
}

/** Applies `next` to each alternative, keeping the conditions that fit. */
const chain = (alts, next) =>
  unique(
    alts.flatMap(({ v, c }) =>
      next(v).flatMap((alt) => {
        const joined = join(c, alt.c);
        return joined ? [{ v: alt.v, c: joined }] : [];
      }),
    ),
  );

const both = (as, bs) =>
  as.flatMap((a) => bs.map((b) => join(a, b)).filter(Boolean));
/** The alternatives of `alts` that fit any of `conditions`. */
const given = (alts, conditions) =>
  alts.flatMap(({ v, c }) => both([c], conditions).map((c) => ({ v, c })));
const when = (conditions, alts) =>
  conditions.flatMap((c) => chain([{ v: null, c }], () => alts));
const isNothing = (v) =>
  v.kind === "lit" && (v.value === undefined || v.value === null);

const isAssignment = (node) =>
  ts.isBinaryExpression(node) &&
  node.operatorToken.kind >= K.FirstAssignment &&
  node.operatorToken.kind <= K.LastAssignment;

/** The later value wins, and `undefined` falls through to the earlier ones. */
const lastDefined = (reads) =>
  reads.reduceRight(
    (alts, read) =>
      alts.some(({ v }) => isNothing(v))
        ? chain(alts, (v) => (isNothing(v) ? read() : always(v)))
        : alts,
    NOTHING,
  );

/**
 * @param {Map<string, string>} sources
 * @param {RegExp} [routes] Which route files to start from.
 * `dimmedBy` holds each opacity that makes the text fainter.
 * @returns {{pairs: {theme: string, fg: string, bg: string, at: string, dimmedBy?: string[]}[], problems: string[]}}
 */
export function findTextPairs(sources, routes = /^app\/.*\.tsx$/) {
  const files = new Map();
  const pairs = new Map();
  const problems = new Set();
  const visited = new Set();
  let ids = 0;

  function parse(file) {
    if (!files.has(file))
      files.set(
        file,
        ts.createSourceFile(
          file,
          sources.get(file),
          ts.ScriptTarget.Latest,
          true,
          file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
        ),
      );
    return files.get(file);
  }

  const at = (node) => {
    const file = node.getSourceFile();
    return `${file.fileName}:${file.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
  };

  // ---- Scopes

  /** `ground` is what the enclosing component renders on: its theme and card flag. */
  const scope = (
    parent,
    ground = parent?.ground,
    depth = parent?.depth ?? 0,
  ) =>
    depth > MAX_DEPTH
      ? null
      : {
          id: ++ids,
          parent,
          ground,
          depth,
          vars: new Map(),
          calls: new Map(),
          blocks: new Map(),
        };

  const isBlock = (node) =>
    ts.isBlock(node) ||
    ts.isCaseBlock(node) ||
    ts.isForStatement(node) ||
    ts.isForInOrOfStatement(node);

  /** The scope of the innermost block around `node`, inside `env`'s own block. */
  function scopeAt(node, env) {
    const inside = [];
    for (let at = node.parent; at && at !== env.block; at = at.parent)
      if (isBlock(at)) inside.unshift(at);
    return inside.reduce((outer, block) => {
      if (!outer.blocks.has(block)) {
        const inner = scope(outer);
        outer.blocks.set(block, inner);
        hoist(block, inner);
      }
      return outer.blocks.get(block);
    }, env);
  }

  function declare(env, name, read) {
    let memo;
    env.vars.set(name, () => {
      if (memo) return memo;
      memo = always(unknown(`${env.id}:${name}`)); // A cycle reads as unknown.
      return (memo = read());
    });
  }

  function bind(env, name, read) {
    if (ts.isIdentifier(name)) return declare(env, name.text, read);
    let memo;
    const whole = () => (memo ??= read());
    if (ts.isArrayBindingPattern(name)) {
      name.elements.forEach((element, i) => {
        if (ts.isBindingElement(element))
          bind(env, element.name, () => get(whole(), String(i)));
      });
      return;
    }
    const taken = name.elements
      .filter((e) => !e.dotDotDotToken)
      .map((e) => (e.propertyName ?? e.name).text);
    for (const element of name.elements) {
      if (element.dotDotDotToken) {
        bind(env, element.name, () =>
          chain(whole(), (from) =>
            always({
              kind: "object",
              names: () =>
                (from.names?.() ?? [null]).filter(
                  (key) => !taken.includes(key),
                ),
              get: (key) => (taken.includes(key) ? NOTHING : read1(from, key)),
            }),
          ),
        );
        continue;
      }
      const key = (element.propertyName ?? element.name).text;
      bind(env, element.name, () =>
        chain(get(whole(), key), (v) =>
          v.kind === "lit" && v.value === undefined && element.initializer
            ? evaluate(element.initializer, env)
            : always(v),
        ),
      );
    }
  }

  /** The values a variable can hold: its first one and each later assignment. */
  function variable(node, env) {
    const name = node.name.getText();
    const first = node.initializer ? evaluate(node.initializer, env) : null;
    if (!(node.parent.flags & ts.NodeFlags.Let))
      return first ?? always(unknown(`${env.id}:${name}`));

    // Every value it holds where the block ends or is left.
    const held = [];
    const assign = (assignment, live) => {
      if (assignment.left.getText() !== name) return live;
      // Something may read the variable before an assignment that stands directly
      // in its block.
      if (assignment.parent.parent === env.block)
        held.push(...live.filter(({ v }) => !isNothing(v)));
      const value = evaluate(assignment.right, scopeAt(assignment, env));
      return given(
        value,
        live.map(({ c }) => c),
      );
    };
    const { statements = [env.block] } = env.block;
    const end = statements.reduce(
      (live, child) => follow(child, env, live, { assign, exits: held }, held),
      first ?? NOTHING,
    );
    return unique([...held, ...end]);
  }

  function assignmentsIn(node) {
    const found = isAssignment(node) ? [node] : [];
    ts.forEachChild(node, (child) => void found.push(...assignmentsIn(child)));
    return found;
  }

  /** Declares what a block holds, without entering nested blocks or functions. */
  function hoist(node, env, block = node) {
    env.block = block;
    ts.forEachChild(node, (child) => {
      if (ts.isFunctionDeclaration(child)) {
        if (child.name)
          declare(env, child.name.text, () =>
            always({ kind: "function", node: child, env }),
          );
      } else if (ts.isVariableDeclaration(child)) {
        bind(env, child.name, () => variable(child, env));
      } else if (
        !ts.isFunctionLike(child) &&
        !ts.isClassLike(child) &&
        !isBlock(child)
      )
        hoist(child, env, block);
    });
  }

  const modules = new Map();
  function moduleScope(file) {
    if (modules.has(file)) return modules.get(file);
    const env = scope(null, { theme: undefined, onCard: false }, 0);
    modules.set(file, env);
    const source = parse(file);
    hoist(source, env);
    for (const statement of source.statements) {
      if (!ts.isImportDeclaration(statement)) continue;
      const from = statement.moduleSpecifier.text;
      const { name, namedBindings } = statement.importClause ?? {};
      if (name) declare(env, name.text, () => imported(file, from, "default"));
      if (namedBindings && ts.isNamespaceImport(namedBindings))
        declare(env, namedBindings.name.text, () => always(external(from)));
      else
        for (const { name, propertyName } of namedBindings?.elements ?? [])
          declare(env, name.text, () =>
            imported(file, from, (propertyName ?? name).text),
          );
    }
    return env;
  }

  function resolveFile(file, from) {
    const base = from.startsWith("@/")
      ? from.slice(2)
      : from.startsWith(".")
        ? path.posix.join(path.posix.dirname(file), from)
        : null;
    return ["", ".tsx", ".ts", "/index.tsx", "/index.ts"]
      .map((end) => base + end)
      .find((name) => sources.has(name));
  }

  function imported(file, from, name) {
    const target = resolveFile(file, from);
    return target ? exported(target, name) : always(external(name));
  }

  function exported(file, name) {
    // The theme's own functions are the ground rules here, not code to follow.
    if (file.startsWith("theme/"))
      return always({ kind: "theme-export", name });
    for (const statement of parse(file).statements) {
      if (
        ts.isFunctionDeclaration(statement) &&
        name === "default" &&
        statement.modifiers?.some((m) => m.kind === K.DefaultKeyword)
      )
        return always({
          kind: "function",
          node: statement,
          env: moduleScope(file),
        });
      if (ts.isExportAssignment(statement) && name === "default")
        return evaluate(statement.expression, moduleScope(file));
      if (ts.isExportDeclaration(statement) && statement.moduleSpecifier)
        for (const element of statement.exportClause?.elements ?? [])
          if (element.name.text === name)
            return imported(
              file,
              statement.moduleSpecifier.text,
              (element.propertyName ?? element.name).text,
            );
    }
    return moduleScope(file).vars.get(name)?.() ?? always(external(name));
  }

  // ---- Expressions

  const themeValue = ({ theme, onCard }) => ({
    kind: "object",
    get(key) {
      if (key === "themeName") return always(lit(theme));
      if (key === "c")
        return always({
          kind: "object",
          get: (name) =>
            always(
              color(
                onCard && /^text-(secondary|muted)$/.test(name)
                  ? `card-${name}`
                  : name,
              ),
            ),
        });
      if (key === "color")
        return always({
          kind: "object",
          get: (ramp) =>
            always({
              kind: "object",
              get: (shade) => always(color(`${ramp}.${shade}`)),
            }),
        });
      return key in tokens ? always(unknown(`tokens.${key}`)) : NOTHING;
    },
  });

  /** Property `key` of one value. */
  function read1(v, key) {
    if (v.kind === "object") return v.get(key);
    if (v.kind === "list") {
      // Which item sits at an index is unknown after a filter or a spread.
      if (v.loose && /^\d+$/.test(key))
        return [...v.items.flatMap((item) => item()), ...NOTHING];
      if (Object.hasOwn(v.items, key) && key !== "length")
        return v.items[key]();
      return always(unknown(`${v.id}.${key}`));
    }
    if (v.kind === "unknown") return always(unknown(`${v.key}.${key}`));
    if (v.kind === "external") return always(external(`${v.name}.${key}`));
    return NOTHING;
  }
  const get = (alts, key) => chain(alts, (v) => read1(v, key));

  const namesOf = (alts) =>
    alts.flatMap(({ v }) => (v.kind === "lit" ? [] : (v.names?.() ?? [null])));

  function objectValue(node, env) {
    return {
      kind: "object",
      /** Every key it can have, and `null` for keys it cannot tell. */
      names: () => [
        ...new Set(
          node.properties.flatMap((p) => {
            if (ts.isSpreadAssignment(p))
              return namesOf(evaluate(p.expression, env));
            return ts.isComputedPropertyName(p.name) ? [null] : [p.name.text];
          }),
        ),
      ],
      get: (key) =>
        lastDefined(
          node.properties.map((p) => () => {
            if (ts.isSpreadAssignment(p))
              return get(evaluate(p.expression, env), key);
            if (p.name.text !== key) return NOTHING;
            if (ts.isPropertyAssignment(p)) return evaluate(p.initializer, env);
            if (ts.isShorthandPropertyAssignment(p))
              return evaluate(p.name, env);
            return always(unknown(`${env.id}:${p.getText()}`));
          }),
        ),
    };
  }

  /** When two expressions are equal, and when not. */
  function equality(left, right, env) {
    const result = [[], []];
    const rights = evaluate(right, env);
    for (const l of evaluate(left, env))
      for (const r of rights) {
        const c = join(l.c, r.c);
        if (!c) continue;
        const known = (v) => v.kind === "lit" || v.kind === "color";
        const text = (v) => (v.kind === "color" ? v.name : v.value);
        if (known(l.v) && known(r.v)) {
          result[text(l.v) === text(r.v) ? 0 : 1].push(c);
          continue;
        }
        const [open, fixed] = known(l.v) ? [r.v, l.v] : [l.v, r.v];
        const key =
          open.kind === "unknown" && known(fixed)
            ? [open.key, text(fixed)]
            : [shorten(`${keyOf(left, env)}=${keyOf(right, env)}`)];
        const value = String(key[1]);
        result[0].push(...both([c], [{ [key[0]]: { is: value } }]));
        result[1].push(...both([c], [{ [key[0]]: { not: [value] } }]));
      }
    return result;
  }

  /** The conditions that make an expression true, and those that make it false. */
  function test(node, env) {
    node = ts.skipOuterExpressions(node);
    if (
      ts.isPrefixUnaryExpression(node) &&
      node.operator === K.ExclamationToken
    ) {
      const [yes, no] = test(node.operand, env);
      return [no, yes];
    }
    if (ts.isBinaryExpression(node)) {
      const op = node.operatorToken.kind;
      if (
        op === K.AmpersandAmpersandToken ||
        op === K.BarBarToken /* the same rule with yes and no swapped */
      ) {
        const and = op === K.AmpersandAmpersandToken;
        const [l, r] = [test(node.left, env), test(node.right, env)];
        const [ly, ln, ry, rn] = and ? [...l, ...r] : [l[1], l[0], r[1], r[0]];
        const result = [both(ly, ry), [...ln, ...both(ly, rn)]];
        return and ? result : result.reverse();
      }
      const equals = op === K.EqualsEqualsEqualsToken;
      if (equals || op === K.ExclamationEqualsEqualsToken) {
        const result = equality(node.left, node.right, env);
        return equals ? result : result.reverse();
      }
    }
    const result = [[], []];
    for (const { v, c } of evaluate(node, env)) {
      if (v.kind === "unknown" || v.kind === "external") {
        const key = `${v.key ?? v.name}?`;
        result[0].push(...both([c], [{ [key]: { is: "true" } }]));
        result[1].push(...both([c], [{ [key]: { is: "false" } }]));
      } else result[v.kind !== "lit" || v.value ? 0 : 1].push(c);
    }
    return result;
  }

  /**
   * The same text reads the same value within a scope, except a call: two
   * `useState(false)` hold two states.
   */
  const keyOf = (node, env) =>
    `${env.id}:${/\(/.test(node.getText()) ? node.pos : node.getText()}`;

  function evaluate(node, env) {
    node = ts.skipOuterExpressions(node);
    const opaque = () => always(unknown(keyOf(node, env)));
    switch (node.kind) {
      case K.StringLiteral:
      case K.NoSubstitutionTemplateLiteral:
        return always(lit(node.text));
      case K.NumericLiteral:
        return always(lit(Number(node.text)));
      case K.TrueKeyword:
        return always(lit(true));
      case K.FalseKeyword:
        return always(lit(false));
      case K.NullKeyword:
        return always(lit(null));
      case K.JsxElement:
      case K.JsxSelfClosingElement:
      case K.JsxFragment:
        return always({ kind: "jsx", node, env });
      case K.ArrowFunction:
      case K.FunctionExpression:
        return always({ kind: "function", node, env });
      case K.ObjectLiteralExpression:
        return always(objectValue(node, env));
      case K.ArrayLiteralExpression:
        return always({
          kind: "list",
          id: `${env.id}:${node.pos}`,
          loose: node.elements.some(ts.isSpreadElement),
          items: node.elements.map((e) => () => evaluate(e, env)),
        });
      case K.Identifier: {
        if (node.text === "undefined") return NOTHING;
        for (let at = env; at; at = at.parent)
          if (at.vars.has(node.text)) return at.vars.get(node.text)();
        return always({ ...external(node.text), undeclared: true });
      }
      case K.PropertyAccessExpression:
        return get(evaluate(node.expression, env), node.name.text);
      case K.ElementAccessExpression:
        return chain(evaluate(node.argumentExpression, env), (key) =>
          key.kind === "lit"
            ? get(evaluate(node.expression, env), String(key.value))
            : chain(evaluate(node.expression, env), (from) =>
                key.kind === "unknown" && from.names
                  ? from
                      .names()
                      .flatMap((name) =>
                        name === null
                          ? opaque()
                          : when([{ [key.key]: { is: name } }], from.get(name)),
                      )
                  : opaque(),
              ),
        );
      case K.ConditionalExpression: {
        const [yes, no] = test(node.condition, env);
        return unique([
          ...(yes.length ? when(yes, evaluate(node.whenTrue, env)) : []),
          ...(no.length ? when(no, evaluate(node.whenFalse, env)) : []),
        ]);
      }
      case K.PrefixUnaryExpression:
      case K.BinaryExpression: {
        const op = node.operatorToken?.kind ?? node.operator;
        if (op === K.AmpersandAmpersandToken || op === K.BarBarToken) {
          const [yes, no] = test(node.left, env);
          const and = op === K.AmpersandAmpersandToken;
          const right = and ? yes : no;
          return unique([
            // A left side that decides the result is falsy for `&&`.
            ...(and
              ? when(no, always(lit(false)))
              : when(yes, evaluate(node.left, env))),
            ...(right.length ? when(right, evaluate(node.right, env)) : []),
          ]);
        }
        if (op === K.QuestionQuestionToken)
          return chain(evaluate(node.left, env), (v) => {
            if (isNothing(v)) return evaluate(node.right, env);
            return v.kind === "unknown"
              ? [...always(v), ...evaluate(node.right, env)]
              : always(v);
          });
        if (
          op === K.EqualsEqualsEqualsToken ||
          op === K.ExclamationEqualsEqualsToken ||
          op === K.ExclamationToken
        ) {
          const [yes, no] = test(node, env);
          return [
            ...when(yes, always(lit(true))),
            ...when(no, always(lit(false))),
          ];
        }
        return opaque();
      }
      case K.CallExpression:
        // One call has one result, so its unknowns stay the same in every read.
        if (!env.calls.has(node))
          env.calls.set(node, callExpression(node, env, opaque));
        return env.calls.get(node);
      default:
        return opaque();
    }
  }

  function callExpression(node, env, opaque) {
    const callee = ts.skipOuterExpressions(node.expression);
    const args = node.arguments.map((arg) => () => evaluate(arg, env));
    if (ts.isPropertyAccessExpression(callee)) {
      const method = callee.name.text;
      if (method === "map" || method === "flatMap")
        return chain(evaluate(callee.expression, env), (list) =>
          chain(args[0](), (fn) => {
            if (fn.kind !== "function") return opaque();
            const items =
              list.kind === "list"
                ? list.items
                : [
                    () =>
                      list.kind === "jsx"
                        ? always(list)
                        : always(unknown(`${env.id}:${node.pos}:item`)),
                  ];
            const results = items.map((item, i) =>
              call(fn, [
                item,
                () =>
                  always(
                    list.kind === "list" && !list.loose
                      ? lit(i)
                      : unknown(`${env.id}:${node.pos}:index`),
                  ),
              ]),
            );
            return always({
              kind: "list",
              id: `${env.id}:${node.pos}`,
              items: results.map((result) => () => result),
            });
          }),
        );
      if (method === "filter" || method === "slice")
        return chain(evaluate(callee.expression, env), (v) =>
          always(v.kind === "list" ? { ...v, loose: true } : v),
        );
      const target = callee.expression.getText();
      if (target === "Children" && method === "toArray") return args[0]();
      if (target === "Array" && method === "from" && args[1])
        return chain(args[1](), (fn) =>
          fn.kind === "function" ? call(fn, null) : opaque(),
        );
      if (target === "StyleSheet" && method === "create") return args[0]();
    }
    return chain(evaluate(callee, env), (fn) => {
      if (fn.kind === "theme-export") {
        if (fn.name === "useTheme") {
          return always(themeValue(env.ground));
        }
        // Shadow styles carry no text or background colour.
        if (fn.name === "toShadowStyle")
          return always({ kind: "object", get: () => NOTHING });
      }
      // A hook reads the theme of the component that calls it.
      return fn.kind === "function"
        ? call(fn, args, { ...env.ground, depth: env.depth })
        : opaque();
    });
  }

  /**
   * What a function returns. `args` is null when code outside `src` calls it, so
   * every argument is unknown. `ground` is set when it renders as a component.
   */
  function call(fn, args, ground) {
    const env = scope(fn.env, ground, (ground ?? fn.env).depth + 1);
    if (!env) {
      problems.add(`${at(fn.node)}: nested too deep to follow`);
      return NOTHING;
    }
    fn.node.parameters.forEach((parameter, i) =>
      bind(env, parameter.name, () =>
        args && (args[i] || parameter.initializer)
          ? chain(args[i]?.() ?? NOTHING, (v) =>
              v.kind === "lit" && v.value === undefined && parameter.initializer
                ? evaluate(parameter.initializer, env)
                : always(v),
            )
          : always(unknown(`${env.id}:${parameter.name.getText()}`)),
      ),
    );
    const { body } = fn.node;
    if (!body) return NOTHING;
    if (!ts.isBlock(body)) return evaluate(body, env);
    hoist(body, env);
    const returns = [];
    const after = follow(body, env, NOTHING, { returns });
    return unique([...returns, ...after]);
  }

  /**
   * Follows a statement and gives the alternatives that reach the next one.
   * `live` holds those that reach this one: a value (what a variable holds, when
   * `assign` is there to change it) and its conditions. What is returned goes to
   * `returns`, and what leaves early to `exits`.
   */
  function follow(node, env, live, to, breaks = []) {
    if (!live.length) return live;
    const { returns = [], exits = [], assign } = to;
    const next = (child, from, out = breaks) =>
      follow(child, env, from, to, out);
    const all = (statements, from, out) =>
      statements.reduce((state, child) => next(child, state, out), from);
    const local = scopeAt(node, env);

    if (ts.isReturnStatement(node)) {
      const value = node.expression
        ? evaluate(node.expression, local)
        : NOTHING;
      returns.push(
        ...when(
          live.map(({ c }) => c),
          value,
        ),
      );
    }
    if (
      ts.isReturnStatement(node) ||
      ts.isThrowStatement(node) ||
      ts.isContinueStatement(node)
    ) {
      exits.push(...live);
      return [];
    }
    if (ts.isBreakStatement(node)) {
      breaks.push(...live);
      return [];
    }
    if (ts.isBlock(node)) return all(node.statements, live);
    if (ts.isIfStatement(node)) {
      if (!leaves(node) && !assign) return live;
      const [yes, no] = test(node.expression, local);
      const otherwise = given(live, no);
      return [
        ...next(node.thenStatement, given(live, yes)),
        ...(node.elseStatement
          ? next(node.elseStatement, otherwise)
          : otherwise),
      ];
    }
    if (ts.isTryStatement(node)) {
      const within = { returns: [], exits: [], assign };
      const run = (block, from) => follow(block, env, from, within, breaks);
      // The `try` can stop after any of its assignments.
      const thrown = assignmentsIn(node.tryBlock).flatMap((found) =>
        assign ? assign(found, live) : [],
      );
      const done = [
        ...run(node.tryBlock, live),
        ...(node.catchClause
          ? run(node.catchClause.block, [...live, ...thrown])
          : []),
      ];
      const after = node.finallyBlock
        ? next(node.finallyBlock, done.length ? done : live)
        : done;
      // A `finally` that always leaves replaces what was returned before it.
      if (!node.finallyBlock || after.length) returns.push(...within.returns);
      exits.push(...within.exits);
      return done.length ? after : [];
    }
    if (ts.isSwitchStatement(node)) {
      const out = [];
      const { clauses } = node.caseBlock;
      const tests = clauses.map((clause) =>
        ts.isCaseClause(clause)
          ? equality(node.expression, clause.expression, local)
          : null,
      );
      const none = tests.reduce((c, t) => (t ? given(c, t[1]) : c), live);
      let through = [];
      let left = live;
      clauses.forEach((clause, i) => {
        const enters = tests[i] ? given(left, tests[i][0]) : none;
        if (tests[i]) left = given(left, tests[i][1]);
        through = all(clause.statements, [...through, ...enters], out);
      });
      return [...out, ...through, ...(tests.includes(null) ? [] : none)];
    }
    if (
      assign &&
      ts.isExpressionStatement(node) &&
      isAssignment(node.expression)
    )
      return assign(node.expression, live);
    // Elsewhere, such as in a loop or a nested function, an assignment may or may
    // not have run.
    if (assign)
      live = [
        ...live,
        ...assignmentsIn(node).flatMap((found) => assign(found, live)),
      ];
    if (ts.isIterationStatement(node, false) || ts.isLabeledStatement(node))
      follow(node.statement, env, live, { returns, exits });
    return live;
  }

  /** Whether running a statement can skip the ones after it. */
  function leaves(node) {
    if (ts.isFunctionLike(node) || ts.isClassLike(node)) return false;
    return (
      ts.isReturnStatement(node) ||
      ts.isThrowStatement(node) ||
      ts.isBreakOrContinueStatement(node) ||
      !!ts.forEachChild(node, leaves)
    );
  }

  // ---- Rendering

  /** The value a `style` gives `key`, as React Native flattens it. */
  function styleOf(alts, key, node) {
    return chain(alts, (style) => {
      if (style.kind === "list")
        return lastDefined(
          style.items.map((item) => () => styleOf(item(), key, node)),
        );
      if (style.kind === "function")
        return styleOf(call(style, null), key, node);
      if (style.kind === "object") return style.get(key);
      if (style.kind === "lit") return NOTHING;
      if (style.name?.startsWith("StyleSheet.absoluteFill")) return NOTHING;
      problems.add(`${at(node)}: cannot follow this style`);
      return NOTHING;
    });
  }

  const groundOf = ({ theme, onCard, depth }) => ({ theme, onCard, depth });

  /** Colour names a style gives `key`; `undefined` where it gives none. */
  function colorsOf(style, key, node) {
    return chain(styleOf(style, key, node), (v) => {
      if (isNothing(v) || v.value === "transparent") return always(v);
      if (v.kind === "color") return always(v);
      if (v.kind === "lit" && /^#[0-9a-f]{6}$/i.test(v.value))
        return always(color(v.value.toLowerCase()));
      return always(color(`${UNKNOWN_COLOR} \`${key}\` (${at(node)})`));
    });
  }

  /**
   * Renders alternatives onto `on`: the theme and card flag, the background, the
   * inherited text colour and the conditions met so far.
   */
  function render(alts, on) {
    for (const { v, c } of alts) {
      const conditions = join(on.c, c);
      if (!conditions) continue;
      const here = { ...on, c: conditions };
      if (v.kind === "jsx") renderJsx(v, here);
      else if (v.kind === "list")
        v.items.forEach((item) => render(item(), here));
      else if (v.kind === "function")
        render(call(v, null, groundOf(here)), here);
    }
  }

  function children(node, env) {
    if (ts.isJsxSelfClosingElement(node)) return [];
    return node.children.flatMap((child) => {
      if (ts.isJsxText(child))
        return child.containsOnlyTriviaWhiteSpaces
          ? []
          : [() => always(lit(child.text))];
      if (ts.isJsxExpression(child))
        return child.expression ? [() => evaluate(child.expression, env)] : [];
      return [() => evaluate(child, env)];
    });
  }

  /** The props of one JSX element, read by name. */
  function propsOf({ node, env }) {
    const content = children(node, env);
    const inner = {
      kind: "list",
      id: `${env.id}:${node.pos}`,
      items: content,
    };
    if (ts.isJsxFragment(node)) return () => always(inner);
    const { attributes } = ts.isJsxElement(node) ? node.openingElement : node;
    const reads = attributes.properties.map((attribute) => (key) => {
      if (ts.isJsxSpreadAttribute(attribute))
        return get(evaluate(attribute.expression, env), key);
      if (attribute.name.getText() !== key) return NOTHING;
      const value = attribute.initializer;
      if (!value) return always(lit(true));
      return evaluate(
        ts.isJsxExpression(value) ? value.expression : value,
        env,
      );
    });
    return (key) => {
      if (key === "children" && content.length === 1) return content[0]();
      if (key === "children" && content.length) return always(inner);
      return lastDefined(reads.map((read) => () => read(key)));
    };
  }

  function renderJsx({ node, env }, on) {
    visited.add(node);
    const prop = propsOf({ node, env });
    if (ts.isJsxFragment(node)) return render(prop("children"), on);
    const { tagName, attributes } = node.openingElement ?? node;
    const names = () =>
      attributes.properties.flatMap((attribute) =>
        ts.isJsxSpreadAttribute(attribute)
          ? namesOf(evaluate(attribute.expression, env))
          : [attribute.name.getText()],
      );
    const props = always({ kind: "object", names, get: prop });

    for (const { v: tag, c } of evaluate(tagName, env)) {
      const conditions = join(on.c, c);
      if (!conditions) continue;
      const here = { ...on, c: conditions };
      const isAppText =
        tag.kind === "function" &&
        tag.node.name?.text === "Text" &&
        tag.node.getSourceFile().fileName === "components/text.tsx";
      if (tag.kind === "function" && !isAppText) {
        if (on.depth >= MAX_DEPTH) {
          problems.add(`${at(node)}: nested too deep to follow`);
          continue;
        }
        const depth = on.depth + 1;
        const next = { ...here, depth };
        render(call(tag, [() => props], groundOf(next)), next);
      } else if (tag.kind === "theme-export") {
        if (tag.name === "CardGround") here.onCard = true;
        if (tag.name === "ThemeProvider")
          for (const { v, c } of prop("theme")) {
            const conditions = join(here.c, c);
            if (!conditions) continue;
            const themes =
              v.kind === "lit" ? [v.value ?? "light"] : ["light", "dark"];
            for (const theme of themes)
              render(prop("children"), { ...here, c: conditions, theme });
          }
        else render(prop("children"), here);
      } else if (tag.undeclared) {
        problems.add(`${at(node)}: <${tag.name}> is not defined or imported`);
      } else renderNative(node, tag, prop, here, isAppText, attributes, env);
    }
  }

  /** A React Native or library element, or the app's own `Text`. */
  function renderNative(node, tag, prop, on, isAppText, attributes, env) {
    const isText =
      isAppText || /^(Animated\.)?Text(Input)?$/.test(tag.name ?? "");
    // `style` and `children` of one element get the same press state.
    const state = always(unknown(`${env.id}:${node.pos}:state`));
    const withState = (alts) =>
      chain(alts, (v) =>
        v.kind === "function"
          ? call(v, [() => state], groundOf(on))
          : always(v),
      );
    const style = withState(prop("style"));
    if (
      !isText &&
      colorsOf(style, "color", node).some(({ v }) => !isNothing(v))
    )
      problems.add(`${at(node)}: a text colour on something that is not text`);
    const dims = styleOf(style, "opacity", node).some(
      ({ v }) => !isNothing(v) && v.value !== 1,
    );
    const isWritten = attributes.properties.some(
      (attribute) => attribute.name?.getText() === "placeholderTextColor",
    );
    const dimmedBy = dims
      ? [...(on.dimmedBy ?? []), ...opacitiesIn(node, attributes)]
      : on.dimmedBy;
    const scrolled =
      tag.name === "TextInput" ? NOTHING : prop("contentContainerStyle");
    const grounds = chain(
      colorsOf(scrolled, "backgroundColor", node),
      (content) =>
        content.kind === "color"
          ? always(content)
          : colorsOf(style, "backgroundColor", node),
    );
    for (const bg of grounds) {
      const c = join(on.c, bg.c);
      if (!c) continue;
      const here = { ...on, c, dimmedBy, bg: bg.v.name ?? on.bg };
      const inks = isText
        ? colorsOf(style, "color", node)
        : always(lit(undefined));
      for (const ink of inks) {
        const inkConditions = join(here.c, ink.c);
        if (!inkConditions) continue;
        const fg = ink.v.name ?? here.fg;
        // Text drawn only for assistive tech.
        if (ink.v.value === "transparent") continue;
        if (isText && !fg) problems.add(`${at(node)}: text without a colour`);
        if (isText && fg) addPair(node, fg, here);
        if (tag.name === "TextInput")
          for (const { v } of colorsOf(
            always({ kind: "object", get: prop }),
            "placeholderTextColor",
            node,
          ))
            // Types keep the prop out of a spread that cannot be read.
            if (v.name && (isWritten || !v.name.startsWith(UNKNOWN_COLOR)))
              addPair(node, v.name, here);
        const next = { ...here, c: inkConditions, fg: isText ? fg : here.fg };
        render(withState(prop("children")), next);
        for (const attribute of attributes.properties) {
          if (ts.isJsxSpreadAttribute(attribute)) {
            for (const key of namesOf(evaluate(attribute.expression, env)))
              if (key && !isDrawn(key))
                renderPassed(key, prop(key), next, node);
            continue;
          }
          const name = attribute.name.getText();
          const value = attribute.initializer?.expression;
          if (value && !isDrawn(name))
            renderPassed(name, evaluate(value, env), next, node);
        }
      }
    }
  }

  /** The opacity expressions written in an element's style, with their guard. */
  function opacitiesIn(node, attributes) {
    const found = [];
    const visit = (child) => {
      if (
        ts.isPropertyAssignment(child) &&
        child.name.getText() === "opacity"
      ) {
        const { parent } = child.parent;
        const guarded =
          ts.isBinaryExpression(parent) &&
          parent.operatorToken.kind === K.AmpersandAmpersandToken;
        found.push((guarded ? parent : child).getText().replace(/\s+/g, " "));
      }
      ts.forEachChild(child, visit);
    };
    for (const attribute of attributes.properties)
      if (attribute.name?.getText() === "style") visit(attribute);
    const file = node.getSourceFile().fileName;
    return (found.length ? found : ["opacity from elsewhere"]).map(
      (text) => `${file}: ${text}`,
    );
  }

  /** Props that `renderNative` reads itself, or that draw nothing. */
  const isDrawn = (name) =>
    /^(style|contentContainerStyle|children|ref)$/.test(name);

  function addPair(node, fg, { theme, bg, dimmedBy }) {
    const unclear = [fg, bg].find((name) => name.startsWith(UNKNOWN_COLOR));
    if (unclear) {
      problems.add(`${at(node)}: text on or in ${unclear}`);
      return;
    }
    const pair = { theme, fg, bg, at: at(node), dimmedBy };
    pairs.set(Object.values(pair).join(" "), pair);
  }

  /**
   * What a library element gets besides its children and style, such as a list's
   * `renderItem` or a navigator's `options`.
   */
  function renderPassed(name, alts, on, node) {
    if (/^on[A-Z]/.test(name)) return;
    if (/Style$/.test(name)) {
      const styled = ["color", "backgroundColor"].some((key) =>
        colorsOf(alts, key, node).some(({ v }) => !isNothing(v)),
      );
      if (styled) problems.add(`${at(node)}: cannot measure \`${name}\``);
      return;
    }
    for (const alt of alts) {
      const { v } = alt;
      if (v.kind === "function") {
        const c = join(on.c, alt.c);
        if (c)
          renderPassed(name, call(v, null, groundOf(on)), { ...on, c }, node);
      } else if (v.kind === "object")
        for (const key of v.names?.() ?? [null]) {
          if (key === null) {
            if (/options$/i.test(name))
              problems.add(`${at(node)}: cannot tell all of \`${name}\``);
            continue;
          }
          if (/TintColor$/.test(key))
            problems.add(`${at(node)}: cannot measure \`${key}\``);
          renderPassed(key, v.get(key), on, node);
        }
      else render([alt], on);
    }
  }

  /**
   * Every pair is read where the app's `Text` is used, so `Text` itself must pass
   * the style it gets through unchanged.
   */
  function checkTextPrimitive() {
    const given = color("given");
    const style = always({ kind: "object", get: () => always(given) });
    const props = always({
      kind: "object",
      get: (key) => (key === "style" ? style : NOTHING),
    });
    const renders = exported("components/text.tsx", "Text").flatMap(({ v }) =>
      ["light", "dark"].flatMap((theme) =>
        [true, false].flatMap((onCard) =>
          call(v, [() => props], { theme, onCard, depth: 0 }),
        ),
      ),
    );
    for (const { v } of renders) {
      visited.add(v.node);
      for (const key of ["color", "backgroundColor", "opacity"])
        for (const { v: got } of styleOf(propsOf(v)("style"), key, v.node))
          if (got !== given)
            problems.add(`${at(v.node)}: Text changes the \`${key}\` it gets`);
    }
  }

  /** Reports writes that `evaluate` does not see. */
  function checkWrites(node) {
    if (isAssignment(node)) {
      const { left } = node;
      const target = ts.skipOuterExpressions(left);
      const isRef =
        ts.isPropertyAccessExpression(target) && target.name.text === "current";
      if (!ts.isIdentifier(target) ? !isRef : isParameter(target))
        problems.add(`${at(node)}: cannot follow a write to ${left.getText()}`);
    } else if (
      ts.isCallExpression(node) &&
      /(^Object\.assign|(?<!^router)\.(push|unshift|splice|fill))$/.test(
        node.expression.getText(),
      )
    )
      problems.add(
        `${at(node)}: cannot follow a write by ${node.expression.getText()}`,
      );
    ts.forEachChild(node, checkWrites);
  }

  function isParameter({ text, parent }) {
    for (let at = parent; at; at = at.parent)
      if (
        ts.isFunctionLike(at) &&
        at.parameters.some((p) =>
          new RegExp(`\\b${text}\\b`).test(p.name.getText()),
        )
      )
        return true;
    return false;
  }

  // ---- Every route, in both themes

  checkTextPrimitive();

  for (const file of sources.keys()) {
    if (!routes.test(file)) continue;
    const names = parse(file).statements.flatMap((statement) => {
      const has = (kind) => statement.modifiers?.some((m) => m.kind === kind);
      if (has(K.DefaultKeyword) || ts.isExportAssignment(statement))
        return ["default"];
      if (ts.isFunctionDeclaration(statement) && has(K.ExportKeyword))
        return [statement.name.text];
      return ts.isExportDeclaration(statement)
        ? (statement.exportClause?.elements ?? []).map((e) => e.name.text)
        : [];
    });
    for (const theme of ["light", "dark"])
      for (const name of names)
        for (const { v } of exported(file, name)) {
          if (v.kind !== "function") continue;
          const on = {
            theme,
            onCard: false,
            bg: "background",
            c: ANYTIME,
            depth: 0,
          };
          render(call(v, null, { theme, onCard: false, depth: 0 }), on);
        }
  }

  for (const file of sources.keys()) {
    if (
      /\bcolor\b|backgroundColor/.test(sources.get(file)) &&
      !/generated/.test(file)
    )
      checkWrites(parse(file));
    if (!file.endsWith(".tsx") || file.startsWith("theme/")) continue;
    const visit = (node) => {
      const isJsx =
        ts.isJsxElement(node) ||
        ts.isJsxSelfClosingElement(node) ||
        ts.isJsxFragment(node);
      if (isJsx && !visited.has(node)) {
        const tag = (node.openingElement ?? node).tagName?.getText();
        problems.add(`${at(node)}: <${tag ?? ""}> is not reached from a route`);
        return;
      }
      ts.forEachChild(node, visit);
    };
    visit(parse(file));
  }

  return { pairs: [...pairs.values()], problems: [...problems] };
}
