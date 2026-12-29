/* Coding practice (C-EDU-112): real Python (Pyodide) running in the student's own browser. This file has the parts that need no
   browser, so the tests run the very same Python around each answer. Reused from the owner's Innovation Club. */

/** Must match the exact version in package.json. The build stops if it doesn't. */
export const PYTHON_BUILD = "314.0.8";
export const PYTHON_FILES = ["pyodide.mjs", "pyodide.asm.mjs", "pyodide-lock.json"];
/** Full sizes in bytes, checked by the build, so a download that broke off is never kept. */
export const PYTHON_SIZES = { "pyodide.asm.wasm": 9597892, "python_stdlib.zip": 2545550 };
/** The big files are cut into parts of this many bytes. When a connection drops, only the parts that are missing are fetched again. */
export const PYTHON_PART = 1_000_000;
export const pythonParts = (file: string, size: number) =>
  Array.from({ length: Math.ceil(size / PYTHON_PART) }, (_, i) => ({ name: file.replace(/\.(\w+)$/, `.${i}.$1`), size: Math.min(PYTHON_PART, size - i * PYTHON_PART) }));
/** What the first run downloads, compressed. Measured in Innovation Club, where this code comes from. */
export const PYTHON_MEGABYTES = 6;

/**
 * Defines educom_run(code, name, inputs), which takes and gives back JSON text.
 * With a name, it calls that function once for each input. Without one, the code is a whole program:
 * it runs from the top for each input, input() reads the text it is given, and what it prints is the answer.
 */
export const HARNESS = `
import builtins, io, json, os, random, shutil, sys, traceback

_FILE = "your code"
_HOME = "/tmp/educom"
_NOW = builtins.__dict__
_BUILTINS = dict(_NOW)
_HINTS = [
    (IndentationError, "Check the spaces at the start of this line."),
    (SyntaxError, "Look for a missing colon, bracket or quote, on this line or the one above."),
    (NameError, "Check the spelling, and that you gave it a value first."),
    (ZeroDivisionError, "Nothing can be divided by 0, so test for it first."),
    (IndexError, "The first item is number 0, and the last is one less than the length."),
    (KeyError, "The dictionary has no such key. Test with 'in', or use get()."),
    (AttributeError, "This kind of value doesn't have that. Check the spelling and the kind of value."),
    (ModuleNotFoundError, "This page has the modules that come with Python, but none that open windows or need installing."),
    (RecursionError, "The function keeps calling itself. Give it a case where it stops."),
    (EOFError, "Your code called input() more times than there are lines to read."),
    (TypeError, "Check for text where a number should be, or the other way round."),
    (ValueError, "Check what the value looks like just before this line."),
]

class _Paper(io.TextIOBase):
    def __init__(self):
        self.parts, self.room = [], 20000
    def writable(self):
        return True
    def write(self, text):
        if not isinstance(text, str):
            raise TypeError("only text can be written here")
        if self.room > 0:
            self.parts.append(text[:self.room])
            self.room -= len(text)
        return len(text)
    def text(self):
        return "".join(self.parts) + ("\\n(the rest was cut, because it was very long)" if self.room < 0 else "")

def _explain(error):
    ours = isinstance(error, SyntaxError) and error.filename == _FILE
    line = error.lineno if ours else None
    for frame in traceback.extract_tb(error.__traceback__):
        if frame.filename == _FILE:
            line = frame.lineno
    if isinstance(error, SystemExit):
        return (f"Line {line}: " if line else "") + "Your code called exit() before it gave an answer."
    said = error.msg if isinstance(error, SyntaxError) else str(error)
    text = type(error).__name__ + (": " + said[:300] if said else "")
    hint = next((words for kind, words in _HINTS if isinstance(error, kind)), "")
    if hint:
        text = text.rstrip(".") + ". " + hint
    return f"Line {line}: {text}" if line else text

def _plain(value):
    try:
        return json.loads(json.dumps(value, allow_nan=False))
    except (TypeError, ValueError, RecursionError):
        raise _Unreadable(f"Your function gave back a {type(value).__name__} that can't be checked here. Give back a number, text, list or dictionary.") from None

class _Unreadable(Exception):
    pass

def _restore():
    """Puts back any of Python's own names that the code changed."""
    _NOW.update(_BUILTINS)
    for extra in [k for k in _NOW if k not in _BUILTINS]:
        del _NOW[extra]

def _fresh(given, paper):
    """Every run starts clean: its own folder, input and output, and Python's own names put back."""
    _restore()
    os.chdir("/")
    shutil.rmtree(_HOME, ignore_errors=True)
    os.makedirs(_HOME)
    os.chdir(_HOME)
    random.seed()
    sys.setrecursionlimit(1000)
    sys.stdout = sys.stderr = paper
    sys.stdin = io.StringIO(given or "")
    def ask(prompt=""):
        # The prompt is not part of the answer, so it is not printed.
        if given is None:
            raise EOFError("input() has nothing to read here, because your function is given its values")
        line = sys.stdin.readline()
        if not line:
            raise EOFError("there is no more input")
        return line.rstrip("\\n")
    builtins.input = ask
    return {"__name__": "__main__", "__builtins__": builtins}

def _program(compiled, given):
    paper = _Paper()
    space = _fresh(given, paper)
    out = {}
    try:
        exec(compiled, space)
    except SystemExit:
        pass
    except BaseException as error:
        out["error"] = _explain(error)
    out["value"] = out["shown"] = paper.text()
    return out

def educom_run(code, name, inputs):
    outputs, problem, logs = None, None, []
    before = sys.stdout, sys.stderr, sys.stdin
    paper = _Paper()
    try:
        compiled = compile(code, _FILE, "exec")
        if not name:
            outputs = [_program(compiled, args[0]) for args in json.loads(inputs)]
        else:
            space = _fresh(None, paper)
            exec(compiled, space)
            function = space.get(name)
            if not callable(function):
                problem = f"Keep a function called {name} in your code."
            else:
                outputs = []
                for args in json.loads(inputs):
                    try:
                        value = function(*args)
                        outputs.append({"value": _plain(value), "shown": repr(value)[:500]})
                    except _Unreadable as error:
                        outputs.append({"error": str(error)})
                    except BaseException as error:
                        outputs.append({"error": _explain(error)})
            logs = paper.text().splitlines()[:200]
    except BaseException as error:
        problem = _explain(error)
        logs = paper.text().splitlines()[:200]
    finally:
        _restore()
        sys.stdout, sys.stderr, sys.stdin = before
    return json.dumps({"logs": logs, "outputs": outputs, "problem": problem})
`;

/** Writes a value the way Python would. */
export function pythonText(value: unknown): string {
  if (value === null || value === undefined) return "None";
  if (typeof value === "boolean") return value ? "True" : "False";
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(pythonText).join(", ")}]`;
  if (typeof value === "object") return `{${Object.entries(value).map(([k, v]) => `${JSON.stringify(k)}: ${pythonText(v)}`).join(", ")}}`;
  return String(value);
}
