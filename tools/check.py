#!/usr/bin/env python3
"""Repository checks (DECISIONS.md 14). Run before every push:  python3 tools/check.py --docs <docs clone>

Errors fail the run (exit 1); warnings are fixed or explained. Never part of the APK.
"""
import argparse, hashlib, pathlib, re, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SIZE_LIMIT = 64 * 1024  # keep equal to the project instructions (size discipline)
BANNED_NAMES = re.compile(r"\b(claude|anthropic|chatgpt|openai|gemini|copilot|gpt-?\d?)\b", re.I)
BANNED_AI = re.compile(r"\bAI\b")
# the complete GPL-3.0 text as GitHub's licence list gives it (DECISIONS.md 35)
LICENSE_SHA256 = "3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986"
SECRET = re.compile("github" + "_pat_" + r"|ghp_[A-Za-z0-9]{20}|BEGIN (RSA |EC )?PRIVATE KEY|storePassword\s*=\s*(?!keystoreProps|\$)\S")
EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
DATE = re.compile(r"\b(19|20)\d\d-\d\d-\d\d\b|\b(January|February|March|April|June|July|August|September|October|November|December)\b")
TEXT_EXT = {".md", ".kt", ".kts", ".py", ".yml", ".yaml", ".xml", ".toml", ".pro", ".properties", ".txt"}
SKIP_DIRS = {".git", "build", ".gradle", "node_modules"}
# shipped web page and vendored libraries are the engine owner's content, not project writing
SKIP_FILES = {"index.html", "html2canvas.min.js", "pet_dragon.js", "LICENSE", "check.py"}

errors, warnings = [], []


def files(base: pathlib.Path):
    for p in sorted(base.rglob("*")):
        if p.is_file() and not (set(p.relative_to(base).parts) & SKIP_DIRS):
            yield p


def scan(base: pathlib.Path, label: str, wording: bool) -> None:
    for p in files(base):
        rel = f"{label}/{p.relative_to(base)}"
        if p.name in SKIP_FILES or p.suffix.lower() not in TEXT_EXT:
            continue
        text = p.read_text(encoding="utf8", errors="replace")
        if SECRET.search(text):
            errors.append(f"{rel}: secret pattern")
        if EMAIL.search(text):
            errors.append(f"{rel}: e-mail address")
        if wording:
            if BANNED_NAMES.search(text):
                errors.append(f"{rel}: assistant or model name")
            if BANNED_AI.search(text):
                errors.append(f"{rel}: the word AI")


def append_only(d: pathlib.Path) -> None:
    """NOTES.md and TRACK.md never lose a line (NOTES.md 46)."""
    archived = set()
    for p in (d / "archive").glob("*.md"):
        archived.update(p.read_text(encoding="utf8").splitlines())
    for name in ("NOTES.md", "TRACK.md"):
        f = d / name
        old = subprocess.run(["git", "-C", str(d), "show", f"HEAD:{name}"], capture_output=True, encoding="utf8")
        if not f.exists() or old.returncode:
            continue
        now = set(f.read_text(encoding="utf8").splitlines()) | archived
        lost = sum(1 for line in old.stdout.splitlines() if line.strip() and line not in now)
        if lost:
            errors.append(f"docs/{name}: {lost} committed lines removed")
    notes = d / "NOTES.md"
    if notes.exists():
        nums = [int(m) for m in re.findall(r"^## (\d+)\. ", notes.read_text(encoding="utf8"), re.M)]
        if nums != list(range(1, len(nums) + 1)):
            errors.append("docs/NOTES.md: note numbers not 1, 2, 3 without gaps")


def docs(d: pathlib.Path) -> None:
    for name in ("INDEX.md", "ROADMAP.md", "DECISIONS.md", "SESSIONS.md", "TRACK.md", "ARCHITECTURE.md", "NOTES.md"):
        if not (d / name).exists():
            errors.append(f"docs/{name}: missing")
    for p in d.rglob("*.md"):
        size = p.stat().st_size
        if size > SIZE_LIMIT:
            warnings.append(f"docs/{p.relative_to(d)}: {size} bytes, over the size limit")
    idx = d / "INDEX.md"
    if idx.exists() and idx.stat().st_size > 5 * 1024:
        warnings.append("docs/INDEX.md: over 5 KB")
    for name in ("DECISIONS.md", "SESSIONS.md", "NOTES.md"):
        f = d / name
        if f.exists() and DATE.search(f.read_text(encoding="utf8")):
            errors.append(f"docs/{name}: date reference (dates live in TRACK.md only)")
    append_only(d)
    dec = d / "DECISIONS.md"
    have = set()
    if dec.exists():
        nums = [int(m) for m in re.findall(r"^## (\d+)\. ", dec.read_text(encoding="utf8"), re.M)]
        have = set(nums)
        if nums != sorted(nums) or len(have) != len(nums):
            errors.append("docs/DECISIONS.md: decision numbers not unique and ascending")
        # decisions moved to archive/DECISIONS-*.md still exist (numbering never changes)
        for arc in sorted((d / "archive").glob("DECISIONS-*.md")):
            archived = [int(m) for m in re.findall(r"^## (\d+)\. ", arc.read_text(encoding="utf8"), re.M)]
            if have & set(archived):
                errors.append(f"docs/archive/{arc.name}: decision also in DECISIONS.md")
            have |= set(archived)
    # code comments and docs that cite a decision need that decision (DECISIONS.md 14)
    for base in (ROOT, d):
        for p in files(base):
            if p.suffix.lower() in {".kt", ".kts", ".py", ".yml", ".md"} and p.name != "DECISIONS.md":
                for m in re.finditer(r"DECISIONS\.md (\d+)", p.read_text(encoding="utf8", errors="replace")):
                    if int(m.group(1)) not in have:
                        errors.append(f"{p.name}: cites decision {m.group(1)} that does not exist")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--docs", required=True)
    a = ap.parse_args()
    d = pathlib.Path(a.docs)
    lic = ROOT / "LICENSE"
    if not lic.is_file() or hashlib.sha256(lic.read_bytes()).hexdigest() != LICENSE_SHA256:
        errors.append("LICENSE: not the complete GPL-3.0 text")
    scan(ROOT, "app", wording=True)
    scan(d, "docs", wording=True)
    docs(d)
    print(f"errors: {len(errors)}  warnings: {len(warnings)}")
    for e in errors:
        print("ERROR  ", e)
    for w in warnings:
        print("WARNING", w)
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
