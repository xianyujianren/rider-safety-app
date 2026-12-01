"""把演示稿降级成 Win7 可用版（Chrome 109 / Firefox 115 ESR 为上限）。

做三件事：
1. oklch() / oklab() / color-mix() 在构建时算成 rgba()；
2. 每个含现代函数的声明前面插一条"纯旧语法"的兜底声明（新版浏览器仍用原值）；
3. 注入 Array.prototype.toSorted 等 ES2023 方法的 polyfill。

用法: python win7_deck.py <输入 html> <输出 html>
"""
import re
import sys

# ---------- 颜色计算 ----------

NAMED = {
    "transparent": (0, 0, 0, 0.0),
    "white": (255, 255, 255, 1.0),
    "black": (0, 0, 0, 1.0),
    "currentcolor": None,
}


def _clamp01(x: float) -> float:
    return 0.0 if x < 0 else (1.0 if x > 1 else x)


def _linear_to_srgb(c: float) -> float:
    c = _clamp01(c)
    return 12.92 * c if c <= 0.0031308 else 1.055 * (c ** (1 / 2.4)) - 0.055


def oklab_to_rgba(L: float, a: float, b: float, alpha: float) -> tuple:
    l_ = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
    m_ = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
    s_ = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3
    r = 4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_
    g = -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_
    bl = -0.0041960863 * l_ - 0.7034186147 * m_ + 1.7076147010 * s_
    return (
        round(_linear_to_srgb(r) * 255),
        round(_linear_to_srgb(g) * 255),
        round(_linear_to_srgb(bl) * 255),
        alpha,
    )


def oklch_to_rgba(L: float, C: float, H: float, alpha: float) -> tuple:
    import math

    rad = math.radians(H)
    return oklab_to_rgba(L, C * math.cos(rad), C * math.sin(rad), alpha)


def _num(token: str, scale: float = 1.0) -> float:
    token = token.strip()
    if token.endswith("%"):
        return float(token[:-1]) / 100.0 * scale
    return float(token)


def _split_top(text: str) -> list:
    out, depth, cur = [], 0, []
    for ch in text:
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        if ch == "," and depth == 0:
            out.append("".join(cur))
            cur = []
            continue
        cur.append(ch)
    out.append("".join(cur))
    return out


def parse_color(expr: str, resolver):
    """把一段颜色表达式解析成 (r,g,b,a)，解析不了返回 None。"""
    e = expr.strip()
    low = e.lower()
    if low.startswith("var("):
        return resolver(e)
    if low in NAMED:
        return NAMED[low]
    if low.startswith("#"):
        h = low[1:]
        if len(h) in (3, 4):
            h = "".join(c * 2 for c in h)
        if len(h) == 6:
            return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 1.0)
        if len(h) == 8:
            return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), int(h[6:8], 16) / 255)
        return None
    m = re.match(r"rgba?\(([^)]*)\)", low)
    if m:
        parts = [p for p in re.split(r"[\s,/]+", m.group(1).strip()) if p]
        if len(parts) < 3:
            return None
        r, g, b = (_num(p, 1.0) for p in parts[:3])
        # 百分比形式
        for i, p in enumerate(parts[:3]):
            if p.endswith("%"):
                r = _num(parts[0], 255) if i == 0 else r
                g = _num(parts[1], 255) if i == 1 else g
                b = _num(parts[2], 255) if i == 2 else b
        a = _num(parts[3], 1.0) if len(parts) > 3 else 1.0
        return (round(r), round(g), round(b), a)
    m = re.match(r"oklch\(([^)]*)\)", low)
    if m:
        body = m.group(1)
        alpha = 1.0
        if "/" in body:
            body, a_part = body.split("/", 1)
            alpha = _num(a_part, 1.0)
        parts = [p for p in body.replace(",", " ").split() if p]
        if len(parts) < 3:
            return None
        L = _num(parts[0], 1.0)
        if parts[0].strip().endswith("%"):
            L = float(parts[0].strip()[:-1]) / 100.0
        C = float(parts[1])
        H = float(parts[2].replace("deg", ""))
        return oklch_to_rgba(L, C, H, alpha)
    m = re.match(r"oklab\(([^)]*)\)", low)
    if m:
        body = m.group(1)
        alpha = 1.0
        if "/" in body:
            body, a_part = body.split("/", 1)
            alpha = _num(a_part, 1.0)
        parts = [p for p in body.replace(",", " ").split() if p]
        if len(parts) < 3:
            return None
        L = float(parts[0].strip().rstrip("%")) / (100.0 if parts[0].strip().endswith("%") else 1.0)
        return oklab_to_rgba(L, float(parts[1]), float(parts[2]), alpha)
    return None


def mix_colors(c1: tuple, c2: tuple, p: float) -> tuple:
    """按 CSS color-mix 的语义在 sRGB 中混合，p 为 c1 的占比。"""
    q = 1.0 - p
    a = p * c1[3] + q * c2[3]
    if a <= 0:
        return (0, 0, 0, 0.0)
    r = (p * c1[0] * c1[3] + q * c2[0] * c2[3]) / a
    g = (p * c1[1] * c1[3] + q * c2[1] * c2[3]) / a
    b = (p * c1[2] * c1[3] + q * c2[2] * c2[3]) / a
    return (round(min(255, max(0, r))), round(min(255, max(0, g))), round(min(255, max(0, b))), a)


def to_css(c: tuple) -> str:
    r, g, b, a = c
    if a >= 0.999:
        return "rgb(%d, %d, %d)" % (r, g, b)
    return "rgba(%d, %d, %d, %.3f)" % (r, g, b, a)


def find_calls(text: str, name: str) -> list:
    """找出所有 name(...) 调用，返回 [(start, end, inner)]，支持嵌套括号。"""
    out = []
    i = 0
    low = text.lower()
    while True:
        j = low.find(name + "(", i)
        if j < 0:
            break
        k = j + len(name) + 1
        depth = 1
        while k < len(text) and depth:
            if text[k] == "(":
                depth += 1
            elif text[k] == ")":
                depth -= 1
            k += 1
        out.append((j, k, text[j + len(name) + 1:k - 1]))
        i = k
    return out


def collect_vars(css: str) -> dict:
    """收集 --x: value 的静态定义（忽略媒体查询内的覆盖）。"""
    table = {}
    for m in re.finditer(r"(--[a-zA-Z0-9-_]+)\s*:\s*([^;}]+)", css):
        name, value = m.group(1), m.group(2).strip()
        table.setdefault(name, value)
    return table


GREY_CURRENT = re.compile(
    r"color-mix\(\s*in\s+[a-z0-9]+\s*,\s*currentColor\s+(\d+(?:\.\d+)?)%\s*,\s*transparent\s*\)",
    re.I,
)
GREY_VAR = re.compile(
    r"color-mix\(\s*in\s+[a-z0-9]+\s*,\s*var\(--[a-zA-Z0-9-_]+\)\s+(\d+(?:\.\d+)?)%\s*,\s*transparent\s*\)",
    re.I,
)


def _grey(match):
    return "rgba(140, 140, 140, %.3f)" % min(1.0, float(match.group(1)) / 100.0)


def grey_fallback(value: str, include_var: bool = False) -> str:
    """currentColor / 未定义的 var() 混透明在构建期无法解析，用中性灰近似。"""
    out = GREY_CURRENT.sub(_grey, value)
    if include_var:
        out = GREY_VAR.sub(_grey, out)
    return out


def downgrade_value(value: str, variables: dict, depth: int = 0):
    """把一个声明值里的现代颜色函数替换成 rgba；全部成功返回新值，否则 None。"""
    value = grey_fallback(value)

    def resolve_var(expr: str):
        m = re.match(r"var\(\s*(--[a-zA-Z0-9-_]+)\s*(?:,\s*(.*))?\)$", expr, re.S)
        if not m:
            return None
        name, fallback = m.group(1), m.group(2)
        raw = variables.get(name, fallback)
        if raw is None or depth > 6:
            return None
        resolved = downgrade_value(raw, variables, depth + 1)
        if resolved is None:
            return None
        return parse_color(resolved, lambda e: None)

    out = value
    ok = True

    for _ in range(40):  # color-mix 可能有多处
        calls = find_calls(out, "color-mix")
        if not calls:
            break
        s, e, inner = calls[0]
        args = [a.strip() for a in _split_top(inner)]
        space = "srgb"
        if args and args[0].lower().startswith("in "):
            space = args[0][3:].strip().lower()
            args = args[1:]
        if len(args) != 2:
            return None
        parsed = []
        for arg in args:
            parts = arg.split()
            pct = None
            if parts and parts[-1].endswith("%"):
                pct = float(parts[-1][:-1]) / 100.0
                parts = parts[:-1]
            color_expr = " ".join(parts).strip()
            col = parse_color(color_expr, resolve_var)
            if col is None:
                ok = False
                break
            parsed.append((col, pct))
        if not ok:
            return None
        (c1, p1), (c2, p2) = parsed
        if p1 is None and p2 is None:
            p1 = 0.5
        elif p1 is None:
            p1 = 1.0 - p2
        mixed = mix_colors(c1, c2, p1)
        out = out[:s] + to_css(mixed) + out[e:]

    for name in ("oklch", "oklab"):
        for _ in range(40):
            calls = find_calls(out, name)
            if not calls:
                break
            s, e, inner = calls[0]
            col = parse_color(name + "(" + inner + ")", resolve_var)
            if col is None:
                return None
            out = out[:s] + to_css(col) + out[e:]

    return out if ok else None


DECL = re.compile(r"([-a-zA-Z_][-a-zA-Z0-9_]*)\s*:\s*([^;{}]+?)(?=\s*[;}]|$)", re.S)


def resolve_value(value: str, variables: dict):
    fixed = downgrade_value(value, variables)
    if fixed is not None:
        return fixed
    return downgrade_value(grey_fallback(value, include_var=True), variables)


def rewrite_css(css: str, stats: dict) -> str:
    variables = collect_vars(css)

    def repl(match):
        prop, value = match.group(1), match.group(2)
        low = value.lower()
        if "oklch(" not in low and "oklab(" not in low and "color-mix(" not in low:
            return match.group(0)
        fixed = resolve_value(value, variables)
        if fixed is None or fixed.strip() == value.strip():
            stats["unresolved"] += 1
            return match.group(0)
        stats["patched"] += 1
        if prop.startswith("--"):
            # 自定义属性在旧浏览器里是"声明期合法、使用期非法"，
            # 不能只留兜底——必须把值本身换掉，否则 var() 会算出无效值。
            stats.setdefault("vars", 0)
            stats["vars"] += 1
            return "%s: %s" % (prop, fixed)
        return "%s: %s; %s: %s" % (prop, fixed, prop, value)

    return DECL.sub(repl, css)


POLYFILL = """<script>
/* Win7 / Chrome 109 兼容补丁：ES2023 数组方法 */
(function () {
  var add = {
    toSorted: function (cmp) { return Array.prototype.slice.call(this, 0).sort(cmp); },
    toReversed: function () { return Array.prototype.slice.call(this, 0).reverse(); },
    toSpliced: function () {
      var args = [].slice.call(arguments), arr = Array.prototype.slice.call(this, 0);
      arr.splice.apply(arr, args);
      return arr;
    },
    with: function (i, v) {
      var arr = Array.prototype.slice.call(this, 0);
      arr[i < 0 ? arr.length + i : i] = v;
      return arr;
    },
  };
  for (var k in add) { if (!Array.prototype[k]) { Array.prototype[k] = add[k]; } }
  if (!Object.groupBy) {
    Object.groupBy = function (list, fn) {
      var out = {};
      for (var i = 0; i < list.length; i++) {
        var key = fn(list[i], i);
        (out[key] || (out[key] = [])).push(list[i]);
      }
      return out;
    };
  }
  if (!String.prototype.replaceAll) {
    String.prototype.replaceAll = function (find, rep) {
      return this.split(find).join(rep);
    };
  }
  if (!window.structuredClone) {
    window.structuredClone = function (v) { return JSON.parse(JSON.stringify(v)); };
  }
})();
</script>
"""


def main() -> None:
    src = sys.argv[1]
    dst = sys.argv[2]
    html = open(src, encoding="utf-8").read()
    stats = {"patched": 0, "unresolved": 0}

    def css_repl(m):
        return m.group(1) + rewrite_css(m.group(2), stats) + m.group(3)

    html = re.sub(r"(<style[^>]*>)(.*?)(</style>)", css_repl, html, flags=re.S)

    # 行内样式
    def style_attr(m):
        value = rewrite_css(m.group(1), stats)
        return 'style="%s"' % value

    html = re.sub(r'style="([^"]*)"', style_attr, html)
    html = html.replace("<head>", "<head>\n" + POLYFILL, 1) if "<head>" in html else POLYFILL + html

    open(dst, "w", encoding="utf-8").write(html)
    print("已生成 %s" % dst)
    print(
        "  降级声明 %d 条（其中自定义属性直接替换 %d 条），未能解析 %d 条"
        % (stats["patched"], stats.get("vars", 0), stats["unresolved"])
    )


if __name__ == "__main__":
    main()
