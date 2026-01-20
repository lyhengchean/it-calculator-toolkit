// js/app.js
// IT Calculator Toolkit (Offline, Vanilla JS, No eval)
// All logic wrapped to avoid global pollution.

(() => {
  "use strict";

  /* =========================================================
     Small DOM Helpers
  ========================================================= */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const byId = (id) => document.getElementById(id);

  function setText(el, text) {
    if (!el) return;
    el.textContent = text ?? "";
  }

  function show(el) {
    if (!el) return;
    el.hidden = false;
  }

  function hide(el) {
    if (!el) return;
    el.hidden = true;
  }

  function clamp(n, min, max) {
    return Math.max(min, Math.min(max, n));
  }
  function compressIPv6(parts) {
    let bestStart = -1;
    let bestLen = 0;
    let currStart = -1;
    let currLen = 0;

    for (let i = 0; i <= parts.length; i++) {
      if (i < parts.length && parts[i] === "0000") {
        if (currStart === -1) currStart = i;
        currLen++;
      } else {
        if (currLen > bestLen) {
          bestLen = currLen;
          bestStart = currStart;
        }
        currStart = -1;
        currLen = 0;
      }
    }

    if (bestLen < 2) return parts.join(":");

    const before = parts.slice(0, bestStart).join(":");
    const after = parts.slice(bestStart + bestLen).join(":");

    if (!before && !after) return "::";
    if (!before) return "::" + after;
    if (!after) return before + "::";

    return before + "::" + after;
  }

  function expandIPv6String(parts) {
    return parts.join(":");
  }

  function ipv6Reset() {
    if (ipv6Tool.out.network) setText(ipv6Tool.out.network, "—");
    if (ipv6Tool.out.first) setText(ipv6Tool.out.first, "—");
    if (ipv6Tool.out.last) setText(ipv6Tool.out.last, "—");
    if (ipv6Tool.out.total) setText(ipv6Tool.out.total, "—");
  }

  function bigIntToIPv6(num, compressed = true) {
    const parts = [];
    for (let i = 7; i >= 0; i--) {
      parts.push(((num >> BigInt(i * 16)) & 0xffffn).toString(16).padStart(4, "0"));
    }
    return compressed ? compressIPv6(parts) : expandIPv6String(parts);
  }

  function isNonEmptyString(v) {
    return typeof v === "string" && v.trim().length > 0;
  }

  /* =========================================================
     1) Theme Toggle (localStorage)
  ========================================================= */
  const THEME_KEY = "itCalcToolkit.theme"; // "dark" | "light"

  function applyTheme(mode) {
    const isDark = mode === "dark";
    document.body.classList.toggle("dark", isDark);

    const btn = byId("themeToggle");
    if (btn) {
      btn.setAttribute("aria-pressed", String(isDark));
      btn.textContent = isDark ? "Light mode" : "Dark mode";
    }
  }

  function initThemeToggle() {
    const saved = localStorage.getItem(THEME_KEY);
    const mode = saved === "dark" ? "dark" : "light";
    applyTheme(mode);

    const btn = byId("themeToggle");
    if (!btn) return;

    btn.addEventListener("click", () => {
      const nowDark = !document.body.classList.contains("dark");
      const nextMode = nowDark ? "dark" : "light";
      localStorage.setItem(THEME_KEY, nextMode);
      applyTheme(nextMode);
    });
  }

  /* =========================================================
     2) Normal Calculator (No eval, Shunting-yard parser)
  ========================================================= */
  const calc = {
    display: null,
    historyList: null,
    historyEmpty: null,
    buttons: [],
    state: {
      expr: "",
      history: []
    }
  };

  function calcSetDisplay(value) {
    calc.state.expr = value;
    if (calc.display) calc.display.value = value;
  }

  function calcAppend(token) {
    const current = calc.state.expr;

    // Prevent repeated operators (except minus for negative)
    const ops = "+-*/%";
    const last = current.slice(-1);

    if (ops.includes(token)) {
      if (current.length === 0) {
        // allow leading '-' (negative number)
        if (token === "-") {
          calcSetDisplay("-");
        }
        return;
      }
      // allow operator after '('
      if (last === "(" && token === "-") {
        calcSetDisplay(current + token);
        return;
      }
      // replace last operator if last is operator
      if (ops.includes(last)) {
        calcSetDisplay(current.slice(0, -1) + token);
        return;
      }
      // disallow operator after '.'
      if (last === ".") return;
    }

    // Basic parentheses sanity: do not allow ')' immediately after operator or '('
    if (token === ")") {
      if (!current) return;
      if (ops.includes(last) || last === "(" || last === ".") return;
      // require matching '(' count
      const openCount = (current.match(/\(/g) || []).length;
      const closeCount = (current.match(/\)/g) || []).length;
      if (closeCount >= openCount) return;
    }

    // Avoid multiple dots inside same number segment
    if (token === ".") {
      if (!current) {
        calcSetDisplay("0.");
        return;
      }
      // find last number segment
      const seg = current.split(/[\+\-\*\/%\(\)]/).pop() ?? "";
      if (seg.includes(".")) return;
      // if last char not digit and not ')', prefix 0
      if (!/\d$/.test(last)) {
        calcSetDisplay(current + "0.");
        return;
      }
    }

    // If '(' after a digit or ')', imply multiplication: 2(3) => 2*(3)
    if (token === "(") {
      if (/\d$/.test(last) || last === ")") {
        calcSetDisplay(current + "*(");
        return;
      }
    }

    // If digit after ')', imply multiplication: (2)3 => (2)*3
    if (/\d/.test(token) && last === ")") {
      calcSetDisplay(current + "*" + token);
      return;
    }

    calcSetDisplay(current + token);
  }

  function calcClear() {
    calcSetDisplay("");
  }

  function calcBackspace() {
    const s = calc.state.expr;
    if (!s) return;
    calcSetDisplay(s.slice(0, -1));
  }

  function calcToggleSign() {
    // Toggle sign of the last number token in expression
    const s = calc.state.expr;
    if (!s) return;

    // Find last number span: digits and dot
    let i = s.length - 1;
    while (i >= 0 && /\s/.test(s[i])) i--;
    let end = i;

    while (i >= 0 && /[\d.]/.test(s[i])) i--;
    const start = i + 1;

    if (start > end) return; // no number at end

    // Check if there is a unary '-' just before the number (or after '(')
    const beforeIdx = start - 1;
    const beforeChar = beforeIdx >= 0 ? s[beforeIdx] : "";
    const beforeBeforeChar = beforeIdx - 1 >= 0 ? s[beforeIdx - 1] : "";

    // Remove unary minus if present and valid unary context
    const unaryContext = (c) => c === "" || c === "(" || "+-*/%".includes(c);

    if (beforeChar === "-" && unaryContext(beforeBeforeChar)) {
      // remove that '-'
      calcSetDisplay(s.slice(0, beforeIdx) + s.slice(start));
      return;
    }

    // Otherwise insert unary minus at start
    calcSetDisplay(s.slice(0, start) + "-" + s.slice(start));
  }

  function calcRenderHistory() {
    if (!calc.historyList || !calc.historyEmpty) return;

    const items = calc.state.history;
    calc.historyList.innerHTML = "";

    if (!items.length) {
      show(calc.historyEmpty);
      return;
    }
    hide(calc.historyEmpty);

    for (const item of items) {
      const li = document.createElement("li");
      li.textContent = item;
      calc.historyList.appendChild(li);
    }
  }

  function calcPushHistory(entry) {
    if (!entry) return;
    calc.state.history.unshift(entry);
    calc.state.history = calc.state.history.slice(0, 10);
    calcRenderHistory();
  }

  // -------- Expression parsing (Tokenizer + Shunting-yard + RPN eval) --------
  function isDigit(ch) {
    return ch >= "0" && ch <= "9";
  }

  function tokenizeExpression(expr) {
    const tokens = [];
    let i = 0;

    const pushNumber = (numStr) => {
      if (numStr === "." || numStr === "-.") throw new Error("Invalid number");
      const n = Number(numStr);
      if (!Number.isFinite(n)) throw new Error("Invalid number");
      tokens.push({ type: "number", value: n });
    };

    while (i < expr.length) {
      const ch = expr[i];

      if (ch === " " || ch === "\t" || ch === "\n") {
        i++;
        continue;
      }

      // Operators and parentheses
      if ("()+-*/%".includes(ch)) {
        // Handle unary minus: if '-' appears at start or after '(' or operator, treat as part of number
        if (ch === "-") {
          const prev = tokens.length ? tokens[tokens.length - 1] : null;
          const isUnary =
            !prev ||
            (prev.type === "op") ||
            (prev.type === "paren" && prev.value === "(");

          // If unary and followed by a number/dot => parse signed number
          const next = expr[i + 1];
          if (isUnary && (isDigit(next) || next === ".")) {
            let j = i; // include '-'
            let num = "-";
            j++;
            // parse numeric literal
            let dotCount = 0;
            while (j < expr.length) {
              const c = expr[j];
              if (isDigit(c)) {
                num += c;
              } else if (c === ".") {
                dotCount++;
                if (dotCount > 1) break;
                num += c;
              } else {
                break;
              }
              j++;
            }
            pushNumber(num);
            i = j;
            continue;
          }
        }

        if (ch === "(" || ch === ")") {
          tokens.push({ type: "paren", value: ch });
        } else {
          tokens.push({ type: "op", value: ch });
        }
        i++;
        continue;
      }

      // Number literal
      if (isDigit(ch) || ch === ".") {
        let j = i;
        let num = "";
        let dotCount = 0;

        while (j < expr.length) {
          const c = expr[j];
          if (isDigit(c)) {
            num += c;
          } else if (c === ".") {
            dotCount++;
            if (dotCount > 1) break;
            num += c;
          } else {
            break;
          }
          j++;
        }

        pushNumber(num);
        i = j;
        continue;
      }

      throw new Error(`Unexpected character: ${ch}`);
    }

    return tokens;
  }

  function precedence(op) {
    // higher number = higher precedence
    switch (op) {
      case "%":
        // Here '%' is treated as modulo operator.
        return 3;
      case "*":
      case "/":
        return 2;
      case "+":
      case "-":
        return 1;
      default:
        return 0;
    }
  }

  function isLeftAssociative(op) {
    // All binary ops here are left associative
    return true;
  }

  function toRPN(tokens) {
    const output = [];
    const stack = [];

    for (const t of tokens) {
      if (t.type === "number") {
        output.push(t);
        continue;
      }

      if (t.type === "op") {
        const o1 = t.value;
        while (stack.length) {
          const top = stack[stack.length - 1];
          if (top.type !== "op") break;
          const o2 = top.value;

          const p1 = precedence(o1);
          const p2 = precedence(o2);

          if ((isLeftAssociative(o1) && p1 <= p2) || (!isLeftAssociative(o1) && p1 < p2)) {
            output.push(stack.pop());
          } else {
            break;
          }
        }
        stack.push(t);
        continue;
      }

      if (t.type === "paren" && t.value === "(") {
        stack.push(t);
        continue;
      }

      if (t.type === "paren" && t.value === ")") {
        let foundLeft = false;
        while (stack.length) {
          const top = stack.pop();
          if (top.type === "paren" && top.value === "(") {
            foundLeft = true;
            break;
          }
          output.push(top);
        }
        if (!foundLeft) throw new Error("Mismatched parentheses");
        continue;
      }

      throw new Error("Invalid token");
    }

    while (stack.length) {
      const top = stack.pop();
      if (top.type === "paren") throw new Error("Mismatched parentheses");
      output.push(top);
    }

    return output;
  }

  function evalRPN(rpn) {
    const stack = [];

    for (const t of rpn) {
      if (t.type === "number") {
        stack.push(t.value);
        continue;
      }

      if (t.type === "op") {
        const b = stack.pop();
        const a = stack.pop();
        if (a === undefined || b === undefined) throw new Error("Invalid expression");

        let res;
        switch (t.value) {
          case "+":
            res = a + b;
            break;
          case "-":
            res = a - b;
            break;
          case "*":
            res = a * b;
            break;
          case "/":
            if (b === 0) throw new Error("Division by zero");
            res = a / b;
            break;
          case "%":
            if (b === 0) throw new Error("Modulo by zero");
            res = a % b;
            break;
          default:
            throw new Error("Unknown operator");
        }
        if (!Number.isFinite(res)) throw new Error("Invalid result");
        stack.push(res);
        continue;
      }

      throw new Error("Invalid RPN token");
    }

    if (stack.length !== 1) throw new Error("Invalid expression");
    return stack[0];
  }

  function safeEvaluate(expr) {
    const tokens = tokenizeExpression(expr);
    const rpn = toRPN(tokens);
    const result = evalRPN(rpn);
    return result;
  }

  function calcNormalizeForHistory(expr, result) {
    return `${expr} = ${result}`;
  }

  function calcEquals() {
    const expr = calc.state.expr.trim();
    if (!expr) return;

    try {
      const result = safeEvaluate(expr);

      // Format: avoid trailing .0 if integer
      const formatted =
        Number.isInteger(result) ? String(result) : String(Number(result.toPrecision(12)));

      calcPushHistory(calcNormalizeForHistory(expr, formatted));
      calcSetDisplay(formatted);
    } catch (err) {
      calcSetDisplay("Error");
      calcPushHistory(`${expr} = Error`);
    }
  }

  function calcHandleButtonClick(e) {
    const btn = e.target.closest("button");
    if (!btn) return;

    const action = btn.dataset.action;
    const val = btn.dataset.value;
    const op = btn.dataset.operator;

    if (action === "clear") return calcClear();
    if (action === "backspace") return calcBackspace();
    if (action === "equals") return calcEquals();
    if (action === "toggle-sign") return calcToggleSign();
    if (action === "percent") return calcAppend("%");

    if (op) return calcAppend(op);
    if (val) return calcAppend(val);
  }

  function calcHandleKeyboard(e) {
    // Don't interfere when user is typing in other inputs/textarea/select
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
    if (["input", "textarea", "select"].includes(tag)) return;

    const key = e.key;

    if (key === "Enter" || key === "=") {
      e.preventDefault();
      return calcEquals();
    }

    if (key === "Backspace") {
      e.preventDefault();
      return calcBackspace();
    }

    if (key === "Escape") {
      e.preventDefault();
      return calcClear();
    }

    const allowed = "0123456789+-*/%().";
    if (allowed.includes(key)) {
      e.preventDefault();
      return calcAppend(key);
    }
  }

  function initCalculator() {
    calc.display = byId("calcDisplay");
    calc.historyList = byId("calcHistoryList");
    calc.historyEmpty = byId("calcHistoryEmpty");

    const form = byId("calculatorForm");
    if (form) {
      form.addEventListener("click", calcHandleButtonClick);
    }

    document.addEventListener("keydown", calcHandleKeyboard);

    calcRenderHistory();
  }

  /* =========================================================
     3) Base Converter
  ========================================================= */
  const baseTool = {
    input: null,
    from: null,
    to: null,
    convertBtn: null,
    resetBtn: null,
    output: null
  };

  function baseValidForBase(str, base) {
    const s = str.trim();
    if (!s) return false;

    switch (base) {
      case 2:
        return /^[01]+$/i.test(s);
      case 8:
        return /^[0-7]+$/i.test(s);
      case 10:
        return /^[0-9]+$/i.test(s);
      case 16:
        return /^[0-9a-f]+$/i.test(s);
      default:
        return false;
    }
  }

  function parseUnsignedInt(str, base) {
    // parseInt is safe for conversion; validate beforehand.
    const n = parseInt(str, base);
    if (!Number.isFinite(n) || Number.isNaN(n)) throw new Error("Invalid number");
    if (n < 0) throw new Error("Negative not supported");
    return n;
  }

  function formatBaseResults(n) {
    return {
      bin: n.toString(2),
      oct: n.toString(8),
      dec: n.toString(10),
      hex: n.toString(16).toUpperCase()
    };
  }

  async function copyText(text) {
    if (!isNonEmptyString(text)) return false;

    // Clipboard API works on secure context; offline file:// may not allow.
    // Fallback to execCommand when possible.
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {
      // fallthrough
    }

    // Fallback
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch (_) {
      return false;
    }
  }

  function renderBaseOutput(results, sourceBase) {
    // Build accessible output with copy buttons
    if (!baseTool.output) return;

    baseTool.output.innerHTML = "";

    const makeRow = (label, value, idSuffix) => {
      const row = document.createElement("div");
      row.className = "base-row";

      const strong = document.createElement("strong");
      strong.textContent = label + ": ";

      const code = document.createElement("code");
      code.id = `baseOut_${idSuffix}`;
      code.textContent = value;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "copy-btn";
      btn.dataset.copyTarget = code.id;
      btn.textContent = "Copy";
      btn.setAttribute("aria-label", `Copy ${label} value`);

      row.appendChild(strong);
      row.appendChild(code);
      row.appendChild(document.createTextNode(" "));
      row.appendChild(btn);

      return row;
    };

    const note = document.createElement("p");
    note.className = "hint-text";
    note.textContent = `Parsed from Base ${sourceBase}.`;
    baseTool.output.appendChild(note);

    baseTool.output.appendChild(makeRow("Binary", results.bin, "bin"));
    baseTool.output.appendChild(makeRow("Octal", results.oct, "oct"));
    baseTool.output.appendChild(makeRow("Decimal", results.dec, "dec"));
    baseTool.output.appendChild(makeRow("Hex", results.hex, "hex"));
  }

  function renderBaseError(message) {
    if (!baseTool.output) return;
    baseTool.output.innerHTML = "";
    const p = document.createElement("p");
    p.textContent = message;
    p.setAttribute("role", "alert");
    baseTool.output.appendChild(p);
  }

  function baseConvert() {
    const value = baseTool.input?.value ?? "";
    const fromBase = Number(baseTool.from?.value ?? 10);

    if (!value.trim()) return renderBaseError("Please enter a value to convert.");

    if (![2, 8, 10, 16].includes(fromBase)) return renderBaseError("Invalid source base.");

    if (!baseValidForBase(value, fromBase)) {
      return renderBaseError(`Invalid input for Base ${fromBase}.`);
    }

    try {
      const n = parseUnsignedInt(value.trim(), fromBase);
      const results = formatBaseResults(n);
      renderBaseOutput(results, fromBase);
    } catch (err) {
      renderBaseError("Conversion failed. Please check your input.");
    }
  }

  function baseReset() {
    if (baseTool.input) baseTool.input.value = "";
    if (baseTool.output) baseTool.output.innerHTML = "";
  }

  function initBaseConverter() {
    baseTool.input = byId("baseInputValue");
    baseTool.from = byId("baseFrom");
    baseTool.to = byId("baseTo"); // kept for UI; output shows all bases
    baseTool.convertBtn = byId("baseConvertBtn");
    baseTool.resetBtn = byId("baseResetBtn");
    baseTool.output = byId("baseOutput");

    baseTool.convertBtn?.addEventListener("click", baseConvert);
    byId("baseConverterForm")?.addEventListener("reset", () => {
      // reset event fires before values clear in some browsers; use microtask
      queueMicrotask(baseReset);
    });

    // Copy handlers (event delegation)
    baseTool.output?.addEventListener("click", async (e) => {
      const btn = e.target.closest("button.copy-btn");
      if (!btn) return;

      const targetId = btn.dataset.copyTarget;
      const target = targetId ? byId(targetId) : null;
      const text = target?.textContent ?? "";

      const ok = await copyText(text);
      btn.textContent = ok ? "Copied" : "Copy failed";
      setTimeout(() => (btn.textContent = "Copy"), 900);
    });
  }

  /* =========================================================
     4) IPv4 Subnet Calculator
  ========================================================= */
  const subnetTool = {
    ip: null,
    cidr: null,
    calcBtn: null,
    resetBtn: null,
    out: {
      network: null,
      broadcast: null,
      mask: null,
      wildcard: null,
      first: null,
      last: null,
      total: null,
      usable: null
    }
  };

  function parseIPv4(ip) {
    const s = ip.trim();
    const parts = s.split(".");
    if (parts.length !== 4) return null;

    const nums = parts.map((p) => {
      if (!/^\d{1,3}$/.test(p)) return null;
      const n = Number(p);
      if (!Number.isInteger(n) || n < 0 || n > 255) return null;
      return n;
    });

    if (nums.some((n) => n === null)) return null;

    // convert to 32-bit unsigned
    const val =
      ((nums[0] << 24) >>> 0) |
      ((nums[1] << 16) >>> 0) |
      ((nums[2] << 8) >>> 0) |
      (nums[3] >>> 0);

    return { nums, val };
  }

  function ipv4FromUint32(u) {
    const a = (u >>> 24) & 255;
    const b = (u >>> 16) & 255;
    const c = (u >>> 8) & 255;
    const d = u & 255;
    return `${a}.${b}.${c}.${d}`;
  }

  function maskFromPrefix(prefix) {
    if (prefix === 0) return 0 >>> 0;
    return (0xffffffff << (32 - prefix)) >>> 0;
  }

  function subnetCalculate() {
    const ipStr = subnetTool.ip?.value ?? "";
    const cidrStr = subnetTool.cidr?.value ?? "";

    const parsed = parseIPv4(ipStr);
    if (!parsed) {
      subnetSetError("Invalid IPv4 address.");
      return;
    }

    const prefix = Number(cidrStr);
    if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
      subnetSetError("CIDR prefix must be an integer from 0 to 32.");
      return;
    }

    const mask = maskFromPrefix(prefix);
    const wildcard = (~mask) >>> 0;
    const network = (parsed.val & mask) >>> 0;
    const broadcast = (network | wildcard) >>> 0;

    const totalHosts = Math.pow(2, 32 - prefix);
    let usableHosts = 0;
    let firstHost = network;
    let lastHost = broadcast;

    if (prefix <= 30) {
      usableHosts = totalHosts - 2;
      firstHost = (network + 1) >>> 0;
      lastHost = (broadcast - 1) >>> 0;
    } else if (prefix === 31) {
      // RFC 3021: point-to-point; two usable addresses
      usableHosts = 2;
      firstHost = network;
      lastHost = broadcast;
    } else if (prefix === 32) {
      usableHosts = 1;
      firstHost = network;
      lastHost = network;
    }

    subnetSetValue("network", ipv4FromUint32(network));
    subnetSetValue("broadcast", ipv4FromUint32(broadcast));
    subnetSetValue("mask", ipv4FromUint32(mask));
    subnetSetValue("wildcard", ipv4FromUint32(wildcard));
    subnetSetValue("first", ipv4FromUint32(firstHost));
    subnetSetValue("last", ipv4FromUint32(lastHost));
    subnetSetValue("total", String(totalHosts));
    subnetSetValue("usable", String(usableHosts));
  }

  function subnetSetValue(key, value) {
    const map = {
      network: subnetTool.out.network,
      broadcast: subnetTool.out.broadcast,
      mask: subnetTool.out.mask,
      wildcard: subnetTool.out.wildcard,
      first: subnetTool.out.first,
      last: subnetTool.out.last,
      total: subnetTool.out.total,
      usable: subnetTool.out.usable
    };
    setText(map[key], value);
    if (map[key]) map[key].removeAttribute("role");
  }

  function subnetSetError(message) {
    // Put error in network row (and clear others)
    setText(subnetTool.out.network, message);
    subnetTool.out.network?.setAttribute("role", "alert");

    setText(subnetTool.out.broadcast, "—");
    setText(subnetTool.out.mask, "—");
    setText(subnetTool.out.wildcard, "—");
    setText(subnetTool.out.first, "—");
    setText(subnetTool.out.last, "—");
    setText(subnetTool.out.total, "—");
    setText(subnetTool.out.usable, "—");
  }

  function subnetReset() {
    if (subnetTool.ip) subnetTool.ip.value = "";
    if (subnetTool.cidr) subnetTool.cidr.value = "";

    setText(subnetTool.out.network, "—");
    setText(subnetTool.out.broadcast, "—");
    setText(subnetTool.out.mask, "—");
    setText(subnetTool.out.wildcard, "—");
    setText(subnetTool.out.first, "—");
    setText(subnetTool.out.last, "—");
    setText(subnetTool.out.total, "—");
    setText(subnetTool.out.usable, "—");
    subnetTool.out.network?.removeAttribute("role");
  }

  function initSubnetCalculator() {
    subnetTool.ip = byId("ipv4Address");
    subnetTool.cidr = byId("cidrPrefix");
    subnetTool.calcBtn = byId("subnetCalcBtn");
    subnetTool.resetBtn = byId("subnetResetBtn");

    subnetTool.out.network = byId("subnetNetwork");
    subnetTool.out.broadcast = byId("subnetBroadcast");
    subnetTool.out.mask = byId("subnetMask");
    subnetTool.out.wildcard = byId("subnetWildcard");
    subnetTool.out.first = byId("subnetFirstHost");
    subnetTool.out.last = byId("subnetLastHost");
    subnetTool.out.total = byId("subnetTotalHosts");
    subnetTool.out.usable = byId("subnetUsableHosts");

    subnetTool.calcBtn?.addEventListener("click", subnetCalculate);
    byId("subnetForm")?.addEventListener("reset", () => queueMicrotask(subnetReset));
  }
  /* =========================================================
   IPv6 Subnet Calculator
  ========================================================= */

  const ipv6Tool = {
    ip: null,
    prefix: null,
    formatToggle: null, // NEW
    calcBtn: null,
    out: {}
  };

  // Expand compressed IPv6
  function expandIPv6(address) {
    const parts = address.trim().toLowerCase().split("::");
    if (parts.length > 2) return null;

    const parseSide = (s) => {
      if (!s) return [];
      const arr = s.split(":");
      for (const h of arr) {
        if (!/^[0-9a-f]{1,4}$/.test(h)) return null;
      }
      return arr;
    };

    const head = parseSide(parts[0]);
    const tail = parts[1] !== undefined ? parseSide(parts[1]) : [];

    if (!head || !tail) return null;

    const missing = 8 - (head.length + tail.length);
    if (missing < 0) return null;

    return [
      ...head,
      ...Array(missing).fill("0"),
      ...tail
    ].map(h => h.padStart(4, "0"));
  }

  // Convert IPv6 to BigInt
  function ipv6ToBigInt(parts) {
    return parts.reduce(
      (acc, part) => (acc << 16n) + BigInt("0x" + part),
      0n
    );
  }

  function ipv6Calculate() {
    const ipStr = ipv6Tool.ip.value.trim();
    const prefix = Number(ipv6Tool.prefix.value);

    const expanded = expandIPv6(ipStr);
    if (!expanded || prefix < 0 || prefix > 128) {
      setIPv6Error("Invalid IPv6 address or prefix.");
      return;
    }

    const ipNum = ipv6ToBigInt(expanded);
    const mask = prefix === 0
      ? 0n
      : (~0n << BigInt(128 - prefix)) & ((1n << 128n) - 1n);

    const network = ipNum & mask;
    const total = 1n << BigInt(128 - prefix);
    const last = network + total - 1n;
    const compressed = ipv6Tool.formatToggle?.checked !== false;

    if (ipv6Tool.out.network) {
      setText(
        ipv6Tool.out.network,
        `${bigIntToIPv6(network, compressed)}/${prefix}`
      );
    }
    if (ipv6Tool.out.first) setText(ipv6Tool.out.first, bigIntToIPv6(network, compressed));
    if (ipv6Tool.out.last) setText(ipv6Tool.out.last, bigIntToIPv6(last, compressed));
    if (ipv6Tool.out.total) setText(ipv6Tool.out.total, formatBigIntReadable(total));
  }

  function formatBigIntReadable(n) {
    const s = n.toString();
    if (s.length <= 15) return s;
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  function setIPv6Error(msg) {
    if (ipv6Tool.out.network) setText(ipv6Tool.out.network, msg);
    if (ipv6Tool.out.first) setText(ipv6Tool.out.first, "—");
    if (ipv6Tool.out.last) setText(ipv6Tool.out.last, "—");
    if (ipv6Tool.out.total) setText(ipv6Tool.out.total, "—");
  }

  function initIPv6Calculator() {
    ipv6Tool.ip = byId("ipv6Address");
    ipv6Tool.prefix = byId("ipv6Prefix");
    ipv6Tool.formatToggle = byId("ipv6FormatToggle"); // NEW
    ipv6Tool.calcBtn = byId("ipv6CalcBtn");

    ipv6Tool.out.network = byId("ipv6Network");
    ipv6Tool.out.first = byId("ipv6First");
    ipv6Tool.out.last = byId("ipv6Last");
    ipv6Tool.out.total = byId("ipv6Total");

    ipv6Tool.calcBtn?.addEventListener("click", ipv6Calculate);
    ipv6Tool.formatToggle?.addEventListener("change", () => {
      if (ipv6Tool.ip.value && ipv6Tool.prefix.value) {
        ipv6Calculate();
      }
    });
    byId("ipv6Form")?.addEventListener("reset", () =>
      queueMicrotask(ipv6Reset)
    );
  }

  /* =========================================================
     5) Unit Converter (bits/bytes, 1000 vs 1024 toggle)
     - NOTE: HTML includes unitCategory, unitFrom/unitTo.
       We'll enhance by adding a mode toggle + "show all results".
  ========================================================= */
  const unitTool = {
    form: null,
    category: null,
    input: null,
    from: null,
    to: null,
    convertBtn: null,
    output: null,
    mode: {
      useBinary: true // 1024 default
    }
  };

  // Units supported: bit, B, KB, MB, GB, TB
  const UNIT_KEYS = ["bit", "B", "KB", "MB", "GB", "TB"];

  function unitFactor(key, useBinary) {
    const k = useBinary ? 1024 : 1000;
    switch (key) {
      case "bit":
        return 1;
      case "B":
        return 8; // 1 byte = 8 bits
      case "KB":
        return 8 * k;
      case "MB":
        return 8 * k * k;
      case "GB":
        return 8 * k * k * k;
      case "TB":
        return 8 * k * k * k * k;
      default:
        return null;
    }
  }

  function unitParseInputValue(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return null;
    return n;
  }

  function unitEnsureModeToggle() {
    // Add a 1000/1024 toggle to the unit converter form (no HTML changes required).
    if (!unitTool.form) return;

    if (byId("unitModeToggle")) return; // already present

    const wrap = document.createElement("div");
    wrap.className = "field";

    const label = document.createElement("label");
    label.setAttribute("for", "unitModeToggle");
    label.textContent = "Conversion mode";

    const select = document.createElement("select");
    select.id = "unitModeToggle";
    select.name = "unitModeToggle";
    select.innerHTML = `
      <option value="1024" selected>Binary (1024)</option>
      <option value="1000">Decimal (1000)</option>
    `;

    wrap.appendChild(label);
    wrap.appendChild(select);

    // Insert after category if possible, otherwise at top.
    const categoryField = unitTool.category?.closest(".field");
    if (categoryField && categoryField.parentElement === unitTool.form) {
      categoryField.insertAdjacentElement("afterend", wrap);
    } else {
      unitTool.form.prepend(wrap);
    }

    select.addEventListener("change", () => {
      unitTool.mode.useBinary = select.value !== "1000";
      unitConvert(); // live update
    });
  }

  function unitBuildOutputTable(results, modeLabel) {
    const table = document.createElement("table");
    table.className = "output-table";

    const caption = document.createElement("caption");
    caption.textContent = `All unit results (${modeLabel})`;
    table.appendChild(caption);

    const tbody = document.createElement("tbody");

    for (const { unit, value } of results) {
      const tr = document.createElement("tr");
      const th = document.createElement("th");
      th.scope = "row";
      th.textContent = unit;

      const td = document.createElement("td");
      const code = document.createElement("code");
      code.id = `unitOut_${unit.replace(/[^a-z0-9]/gi, "")}`;
      code.textContent = value;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "copy-btn";
      btn.dataset.copyTarget = code.id;
      btn.textContent = "Copy";
      btn.setAttribute("aria-label", `Copy ${unit} value`);

      td.appendChild(code);
      td.appendChild(document.createTextNode(" "));
      td.appendChild(btn);

      tr.appendChild(th);
      tr.appendChild(td);
      tbody.appendChild(tr);
    }

    table.appendChild(tbody);
    return table;
  }

  function unitRenderError(message) {
    if (!unitTool.output) return;
    unitTool.output.innerHTML = "";
    const p = document.createElement("p");
    p.textContent = message;
    p.setAttribute("role", "alert");
    unitTool.output.appendChild(p);
  }

  function formatNumberSmart(n) {
    if (!Number.isFinite(n)) return "—";
    // Keep readable, avoid scientific for most values
    const abs = Math.abs(n);
    if (abs === 0) return "0";
    if (abs < 1e-6 || abs >= 1e15) return n.toExponential(6);
    // Up to 10 significant digits
    const str = Number(n.toPrecision(10)).toString();
    return str;
  }

  function unitConvert() {
    if (!unitTool.output) return;

    const rawVal = unitTool.input?.value ?? "";
    const n = unitParseInputValue(rawVal);

    if (n === null) {
      unitRenderError("Please enter a valid numeric value.");
      return;
    }

    const fromKey = unitTool.from?.value ?? "B";
    const useBinary = unitTool.mode.useBinary;

    // Normalize existing HTML units (B/KB/MB/GB/TB) + add bit support even if not in select
    const fromFactor = unitFactor(fromKey, useBinary);
    if (!fromFactor) {
      unitRenderError("Invalid unit selection.");
      return;
    }

    // Convert to bits then to all units
    const bits = n * fromFactor;

    const results = UNIT_KEYS.map((k) => {
      const f = unitFactor(k, useBinary);
      const v = f ? bits / f : NaN;
      return { unit: k, value: formatNumberSmart(v) };
    });

    unitTool.output.innerHTML = "";
    const modeLabel = useBinary ? "1024" : "1000";
    unitTool.output.appendChild(unitBuildOutputTable(results, modeLabel));
  }

  function unitReset() {
    if (unitTool.output) unitTool.output.innerHTML = "";
  }

  function initUnitConverter() {
    unitTool.form = byId("unitConverterForm");
    unitTool.category = byId("unitCategory");
    unitTool.input = byId("unitInputValue");
    unitTool.from = byId("unitFrom");
    unitTool.to = byId("unitTo"); // kept for UI
    unitTool.convertBtn = byId("unitConvertBtn");
    unitTool.output = byId("unitOutput");

    unitEnsureModeToggle();

    unitTool.convertBtn?.addEventListener("click", unitConvert);
    unitTool.form?.addEventListener("reset", () => queueMicrotask(unitReset));

    // Copy delegation
    unitTool.output?.addEventListener("click", async (e) => {
      const btn = e.target.closest("button.copy-btn");
      if (!btn) return;
      const targetId = btn.dataset.copyTarget;
      const target = targetId ? byId(targetId) : null;
      const text = target?.textContent ?? "";
      const ok = await copyText(text);
      btn.textContent = ok ? "Copied" : "Copy failed";
      setTimeout(() => (btn.textContent = "Copy"), 900);
    });
  }

  /* =========================================================
     6) Text / Encoding Tools
     - Text ↔ ASCII
     - Text ↔ Base64
     - Errors for invalid input
     - NOTE: HTML includes: textToolMode, textInput, hashAlgorithm, textOutput
       We'll implement ASCII/Base64/URL encode/decode and a lightweight hash placeholder
       (No crypto libraries; for hashing use built-in SubtleCrypto if available offline).
  ========================================================= */
  const textTool = {
    mode: null,
    input: null,
    hashAlg: null,
    convertBtn: null,
    output: null,
    form: null
  };

  function textRender(message, isError = false) {
    if (!textTool.output) return;
    textTool.output.innerHTML = "";

    if (isError) {
      const p = document.createElement("p");
      p.textContent = message;
      p.setAttribute("role", "alert");
      textTool.output.appendChild(p);
      return;
    }

    const wrap = document.createElement("div");
    wrap.className = "text-result";

    const code = document.createElement("code");
    code.id = "textOut_code";
    code.textContent = message;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "copy-btn";
    btn.dataset.copyTarget = code.id;
    btn.textContent = "Copy";
    btn.setAttribute("aria-label", "Copy output");

    wrap.appendChild(code);
    wrap.appendChild(document.createTextNode(" "));
    wrap.appendChild(btn);

    textTool.output.appendChild(wrap);
  }

  function textToASCII(str) {
    // Return space-separated codes
    const codes = [];
    for (const ch of str) {
      const code = ch.codePointAt(0);
      codes.push(String(code));
    }
    return codes.join(" ");
  }

  function asciiToText(asciiStr) {
    // Accept space/comma separated numbers
    const parts = asciiStr.trim().split(/[\s,]+/).filter(Boolean);
    if (!parts.length) return "";
    const codes = parts.map((p) => {
      if (!/^\d+$/.test(p)) throw new Error("ASCII input must contain numbers only.");
      const n = Number(p);
      if (!Number.isInteger(n) || n < 0 || n > 0x10ffff) throw new Error("ASCII code out of range.");
      return n;
    });
    return String.fromCodePoint(...codes);
  }

  function base64Encode(str) {
    // Handle Unicode properly
    const utf8 = new TextEncoder().encode(str);
    let binary = "";
    for (let i = 0; i < utf8.length; i++) binary += String.fromCharCode(utf8[i]);
    return btoa(binary);
  }

  function base64Decode(b64) {
    // Validate Base64 shape (permissive, but catches obvious errors)
    const s = b64.trim();
    if (!s) return "";

    // atob requires proper padding; we attempt to normalize padding
    let normalized = s.replace(/\s+/g, "");
    const pad = normalized.length % 4;
    if (pad === 2) normalized += "==";
    else if (pad === 3) normalized += "=";
    else if (pad === 1) throw new Error("Invalid Base64 length.");

    const binary = atob(normalized);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  async function digestText(algo, text) {
    if (!crypto || !crypto.subtle) throw new Error("Hashing not supported in this environment.");
    const data = new TextEncoder().encode(text);
    const hash = await crypto.subtle.digest(algo, data);
    const hex = Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    return hex;
  }

  async function textConvert() {
    const mode = textTool.mode?.value ?? "base64-encode";
    const input = textTool.input?.value ?? "";

    try {
      switch (mode) {
        case "base64-encode": {
          const out = base64Encode(input);
          textRender(out);
          break;
        }
        case "base64-decode": {
          const out = base64Decode(input);
          textRender(out);
          break;
        }
        case "url-encode": {
          textRender(encodeURIComponent(input));
          break;
        }
        case "url-decode": {
          // decodeURIComponent throws on malformed sequences
          textRender(decodeURIComponent(input));
          break;
        }
        case "hash": {
          const choice = textTool.hashAlg?.value ?? "sha256";
          const map = {
            md5: null, // not available in SubtleCrypto in most browsers
            sha1: "SHA-1",
            sha256: "SHA-256",
            sha512: "SHA-512"
          };

          const alg = map[choice];
          if (!alg) {
            throw new Error("MD5 is not supported without external libraries. Choose SHA-1/SHA-256/SHA-512.");
          }
          const out = await digestText(alg, input);
          textRender(out);
          break;
        }

        // Extra modes implemented even if not in select (future-proof):
        case "text-to-ascii": {
          textRender(textToASCII(input));
          break;
        }
        case "ascii-to-text": {
          textRender(asciiToText(input));
          break;
        }
        default:
          throw new Error("Unknown tool mode.");
      }
    } catch (err) {
      textRender(err?.message || "Conversion failed.", true);
    }
  }

  function textEnsureAsciiModes() {
    // Enhance the existing select with ASCII modes if missing
    const sel = textTool.mode;
    if (!sel) return;

    const hasTextToASCII = Array.from(sel.options).some((o) => o.value === "text-to-ascii");
    const hasASCIIToText = Array.from(sel.options).some((o) => o.value === "ascii-to-text");

    if (!hasTextToASCII) {
      const opt = document.createElement("option");
      opt.value = "text-to-ascii";
      opt.textContent = "Text → ASCII";
      sel.appendChild(opt);
    }
    if (!hasASCIIToText) {
      const opt = document.createElement("option");
      opt.value = "ascii-to-text";
      opt.textContent = "ASCII → Text";
      sel.appendChild(opt);
    }
  }

  function textReset() {
    if (textTool.output) textTool.output.innerHTML = "";
  }

  function initTextTools() {
    textTool.form = byId("textToolsForm");
    textTool.mode = byId("textToolMode");
    textTool.input = byId("textInput");
    textTool.hashAlg = byId("hashAlgorithm");
    textTool.convertBtn = byId("textConvertBtn");
    textTool.output = byId("textOutput");

    textEnsureAsciiModes();

    textTool.convertBtn?.addEventListener("click", () => {
      // allow async hashing
      void textConvert();
    });

    textTool.form?.addEventListener("reset", () => queueMicrotask(textReset));

    // Copy delegation
    textTool.output?.addEventListener("click", async (e) => {
      const btn = e.target.closest("button.copy-btn");
      if (!btn) return;
      const targetId = btn.dataset.copyTarget;
      const target = targetId ? byId(targetId) : null;
      const text = target?.textContent ?? "";
      const ok = await copyText(text);
      btn.textContent = ok ? "Copied" : "Copy failed";
      setTimeout(() => (btn.textContent = "Copy"), 900);
    });
  }

  /* =========================================================
     7) UX Utilities
     - Tool navigation smooth focus
     - Prevent accidental form submit
     - Graceful errors handled per tool
  ========================================================= */
  function initToolNav() {
    // Simple behavior: clicking nav link scrolls & focuses the tool title
    $$(".tools-nav-link").forEach((a) => {
      a.addEventListener("click", (e) => {
        const href = a.getAttribute("href") || "";
        if (!href.startsWith("#")) return;

        const target = document.querySelector(href);
        if (!target) return;

        e.preventDefault();
        target.scrollIntoView({ behavior: "smooth", block: "start" });

        // Focus the heading for accessibility
        const heading = $("h3", target) || target;
        heading.setAttribute("tabindex", "-1");
        heading.focus({ preventScroll: true });
        setTimeout(() => heading.removeAttribute("tabindex"), 500);
      });
    });
  }

  function preventFormSubmit() {
    $$("form").forEach((form) => {
      form.addEventListener("submit", (e) => e.preventDefault());
    });
  }

  /* =========================================================
     Init
  ========================================================= */
  function init() {
    initThemeToggle();
    preventFormSubmit();

    initCalculator();
    initBaseConverter();
    initSubnetCalculator();
    initUnitConverter();
    initTextTools();
    initToolNav();
    initIPv6Calculator();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
