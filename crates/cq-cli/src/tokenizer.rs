/// Deterministic zero-GC lexical pre-tokenizer for C, TypeScript/JS, Rust, Go, and Python.
/// Emits `[start_char_idx, end_char_idx, kind_code]` spans:
/// `1 = keyword, 2 = function/method call, 3 = type/constant, 4 = string/template, 5 = number, 6 = comment`
pub fn tokenize_line(line: &str, language: &str) -> Vec<[usize; 3]> {
    let chars: Vec<char> = line.chars().collect();
    let n = chars.len();
    let mut spans = Vec::new();
    let mut i = 0;
    let is_py = language.eq_ignore_ascii_case("python");

    while i < n {
        let ch = chars[i];

        // Line or inline block comment
        if !is_py && ch == '/' && i + 1 < n && chars[i + 1] == '/' {
            spans.push([i, n, 6]);
            break;
        }
        if !is_py && ch == '/' && i + 1 < n && chars[i + 1] == '*' {
            let start = i;
            i += 2;
            while i + 1 < n && !(chars[i] == '*' && chars[i + 1] == '/') {
                i += 1;
            }
            let end = if i + 1 < n { i + 2 } else { n };
            spans.push([start, end, 6]);
            i = end;
            continue;
        }
        if is_py && ch == '#' {
            spans.push([i, n, 6]);
            break;
        }

        // String / char / template literal
        if ch == '"' || ch == '\'' || ch == '`' {
            let quote = ch;
            let start = i;
            i += 1;
            while i < n {
                if chars[i] == '\\' {
                    i = (i + 2).min(n);
                    continue;
                }
                if chars[i] == quote {
                    i += 1;
                    break;
                }
                i += 1;
            }
            spans.push([start, i, 4]);
            continue;
        }

        // Identifier / keyword / type / function
        if ch.is_ascii_alphabetic() || ch == '_' {
            let start = i;
            i += 1;
            while i < n && (chars[i].is_ascii_alphanumeric() || chars[i] == '_') {
                i += 1;
            }
            let word: String = chars[start..i].iter().collect();
            if is_keyword(&word, language) {
                spans.push([start, i, 1]);
            } else if is_type_or_const(&word, language) {
                spans.push([start, i, 3]);
            } else if i < n && chars[i] == '(' {
                spans.push([start, i, 2]);
            }
            continue;
        }

        // Numeric literal
        if ch.is_ascii_digit() {
            let start = i;
            i += 1;
            while i < n
                && (chars[i].is_ascii_hexdigit()
                    || matches!(chars[i], 'x' | 'X' | '.' | '_' | 'u' | 'U' | 'l' | 'L'))
            {
                i += 1;
            }
            spans.push([start, i, 5]);
            continue;
        }

        i += 1;
    }

    spans
}

fn is_keyword(w: &str, lang: &str) -> bool {
    match lang.to_ascii_lowercase().as_str() {
        "typescript" | "ts" | "javascript" | "js" => matches!(
            w,
            "async"
                | "await"
                | "break"
                | "case"
                | "catch"
                | "class"
                | "const"
                | "continue"
                | "default"
                | "delete"
                | "else"
                | "export"
                | "extends"
                | "finally"
                | "for"
                | "from"
                | "function"
                | "if"
                | "implements"
                | "import"
                | "in"
                | "instanceof"
                | "interface"
                | "let"
                | "new"
                | "of"
                | "private"
                | "protected"
                | "public"
                | "readonly"
                | "return"
                | "static"
                | "switch"
                | "this"
                | "throw"
                | "try"
                | "type"
                | "typeof"
                | "var"
                | "while"
                | "yield"
        ),
        _ => matches!(
            w,
            "break"
                | "case"
                | "continue"
                | "default"
                | "do"
                | "else"
                | "enum"
                | "extern"
                | "for"
                | "goto"
                | "if"
                | "inline"
                | "return"
                | "sizeof"
                | "static"
                | "struct"
                | "switch"
                | "typedef"
                | "union"
                | "volatile"
                | "while"
                | "fn"
                | "let"
                | "mut"
                | "pub"
                | "impl"
                | "match"
        ),
    }
}

fn is_type_or_const(w: &str, lang: &str) -> bool {
    if w.len() >= 2 && w.chars().all(|c| c.is_ascii_uppercase() || c == '_' || c.is_ascii_digit()) {
        return true;
    }
    match lang.to_ascii_lowercase().as_str() {
        "typescript" | "ts" | "javascript" | "js" => matches!(
            w,
            "boolean"
                | "number"
                | "string"
                | "void"
                | "unknown"
                | "never"
                | "any"
                | "null"
                | "undefined"
                | "true"
                | "false"
                | "Promise"
                | "Record"
                | "Array"
                | "Map"
                | "Set"
                | "AbortSignal"
        ),
        _ => {
            w.ends_with("_t")
                || matches!(
                    w,
                    "int"
                        | "char"
                        | "void"
                        | "long"
                        | "short"
                        | "unsigned"
                        | "signed"
                        | "double"
                        | "float"
                        | "bool"
                        | "const"
                        | "sds"
                        | "robj"
                        | "client"
                        | "dict"
                        | "dictEntry"
                        | "redisDb"
                        | "redisCommand"
                        | "connection"
                        | "aeEventLoop"
                        | "true"
                        | "false"
                )
        }
    }
}
