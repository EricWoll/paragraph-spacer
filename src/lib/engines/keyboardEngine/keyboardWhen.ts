/**
 * The little language of `when`: a condition on the keyboard's context, written as text so a keymap can be data.
 *
 *     hasSelection && !readOnly
 *     mode == 'edit' || (panel == "list" && count > 0)
 *
 * - A name is a context key. It is its value, and a key nobody has set is `undefined`: false.
 * - `!`, `&&`, `||` and parentheses, with `==` and `!=` against a string (`'x'` or `"x"`), a number, `true`,
 *   `false` or `null`, and `<`, `<=`, `>` and `>=` between numbers (false when either is not one). Names can
 *   have dots and dashes (`editor.focus`, `has-selection`).
 *
 * A condition is read once and remembered, then it is only a function call.
 */

export type ContextValue = string | number | boolean | null | undefined;

/** What a `when` reads the context through. */
export interface KeyboardContextReader {
    get(key: string): ContextValue;
}

export type WhenFunction = (context: KeyboardContextReader) => boolean;

/** A condition that can't be read. */
export class WhenSyntaxError extends Error {
    readonly expression: string;

    constructor(expression: string, problem: string, at: number) {
        super(`Invalid when "${expression}": ${problem} (at ${at}).`);
        this.name = "WhenSyntaxError";
        this.expression = expression;
    }
}

type Evaluate = (context: KeyboardContextReader) => ContextValue;

interface Token {
    kind: "name" | "string" | "number" | "op" | "end";
    text: string;
    at: number;
}

const OPERATORS = ["&&", "||", "==", "!=", ">=", "<=", ">", "<", "!", "(", ")"];

function tokenize(source: string): Token[] {
    const tokens: Token[] = [];
    let at = 0;

    while (at < source.length) {
        const char = source[at];

        if (/\s/.test(char)) {
            at++;
            continue;
        }

        const operator = OPERATORS.find((op) => source.startsWith(op, at));

        if (operator) {
            tokens.push({ kind: "op", text: operator, at });
            at += operator.length;
            continue;
        }

        if (char === "'" || char === '"') {
            const end = source.indexOf(char, at + 1);
            if (end === -1) throw new WhenSyntaxError(source, "a string is not closed", at);

            tokens.push({ kind: "string", text: source.slice(at + 1, end), at });
            at = end + 1;
            continue;
        }

        const word = /^-?\d+(\.\d+)?/.exec(source.slice(at)) ?? /^[A-Za-z_$][\w$.\-]*/.exec(source.slice(at));

        if (!word) throw new WhenSyntaxError(source, `unexpected "${char}"`, at);

        tokens.push({ kind: /^-?\d/.test(word[0]) ? "number" : "name", text: word[0], at });
        at += word[0].length;
    }

    tokens.push({ kind: "end", text: "", at: source.length });
    return tokens;
}

function parse(source: string): WhenFunction {
    const tokens = tokenize(source);
    let index = 0;

    const peek = () => tokens[index];
    const take = () => tokens[index++];
    const isOp = (text: string) => peek().kind === "op" && peek().text === text;

    function or(): Evaluate {
        let left = and();

        while (isOp("||")) {
            take();
            const a = left;
            const b = and();
            left = (context) => a(context) || b(context);
        }

        return left;
    }

    function and(): Evaluate {
        let left = not();

        while (isOp("&&")) {
            take();
            const a = left;
            const b = not();
            left = (context) => a(context) && b(context);
        }

        return left;
    }

    function not(): Evaluate {
        if (isOp("!")) {
            take();
            const inner = not();
            return (context) => !inner(context);
        }

        return comparison();
    }

    function comparison(): Evaluate {
        const left = primary();

        if (isOp("==") || isOp("!=")) {
            const negate = take().text === "!=";
            const right = primary();

            return (context) => {
                // Two values are equal as they are, except that `null` and "not set" are the same thing.
                const a = left(context) ?? null;
                const b = right(context) ?? null;
                return (a === b) !== negate;
            };
        }

        if (isOp("<") || isOp("<=") || isOp(">") || isOp(">=")) {
            const operator = take().text;
            const right = primary();

            return (context) => {
                // Only numbers are ordered. Anything else (a string, "not set") is neither more nor less.
                const a = left(context);
                const b = right(context);
                if (typeof a !== "number" || typeof b !== "number") return false;

                return operator === "<" ? a < b : operator === "<=" ? a <= b : operator === ">" ? a > b : a >= b;
            };
        }

        return left;
    }

    function primary(): Evaluate {
        const token = take();

        if (token.kind === "op" && token.text === "(") {
            const inner = or();
            const close = take();
            if (close.kind !== "op" || close.text !== ")") throw new WhenSyntaxError(source, 'expected ")"', close.at);
            return inner;
        }

        if (token.kind === "string") return () => token.text;
        if (token.kind === "number") return () => Number(token.text);

        if (token.kind === "name") {
            if (token.text === "true") return () => true;
            if (token.text === "false") return () => false;
            if (token.text === "null") return () => null;

            const key = token.text;
            return (context) => context.get(key);
        }

        throw new WhenSyntaxError(source, token.kind === "end" ? "it ends too soon" : `unexpected "${token.text}"`, token.at);
    }

    const root = or();
    const rest = peek();

    if (rest.kind !== "end") throw new WhenSyntaxError(source, `unexpected "${rest.text}"`, rest.at);

    return (context) => Boolean(root(context));
}

const compiled = new Map<string, WhenFunction>();

/**
 * A condition as a function of the context. Throws `WhenSyntaxError` for text that isn't one. Results are
 * remembered, so asking again for the same text costs a lookup.
 *
 * @example
 * const when = compileWhen("hasSelection && !readOnly");
 * when({ get: (key) => ({ hasSelection: true })[key] }); // true
 */
export function compileWhen(expression: string): WhenFunction {
    let found = compiled.get(expression);

    if (!found) {
        found = parse(expression);
        if (compiled.size > 1000) compiled.clear();
        compiled.set(expression, found);
    }

    return found;
}

/** The names a condition reads, for a tool that wants to know what a keymap depends on. */
export function whenKeys(expression: string): string[] {
    const names = new Set<string>();

    for (const token of tokenize(expression)) {
        if (token.kind === "name" && !["true", "false", "null"].includes(token.text)) names.add(token.text);
    }

    return [...names];
}
