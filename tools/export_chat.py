"""Copies a Claude Code session export (zip) into chat/ for the public repo.

What it changes, and nothing else:
  * replaces the account email address (added automatically by the app) with
    "[email redacted]" in the transcript;
  * leaves out metadata.json and local-session-state.json (app settings and
    state, not the conversation);
  * writes chat/transcript.md, a readable rendering of the same transcript.

Usage: python -I tools/export_chat.py <export.zip> <email-to-redact>
"""
import json
import pathlib
import shutil
import sys
import zipfile

REPO = pathlib.Path(__file__).resolve().parent.parent
OUT = REPO / "chat"
REDACTED = "[email redacted]"


def text_of(content):
    """Yields (kind, text) pieces from a message's content."""
    if isinstance(content, str):
        yield "text", content
        return
    for block in content or []:
        t = block.get("type")
        if t == "text":
            yield "text", block.get("text", "")
        elif t == "tool_use":
            args = json.dumps(block.get("input", {}), ensure_ascii=False)
            yield "tool", f"{block.get('name')} {args[:600]}{'…' if len(args) > 600 else ''}"
        elif t == "tool_result":
            inner = block.get("content")
            if isinstance(inner, list):
                inner = "\n".join(b.get("text", "[image]") if b.get("type") == "text" else "[image]" for b in inner)
            inner = str(inner or "")
            yield "result", inner[:1500] + ("\n…(truncated in this readable copy; full text in transcript.jsonl)" if len(inner) > 1500 else "")


def main(zip_path, email):
    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / "screenshots").mkdir(parents=True)

    with zipfile.ZipFile(zip_path) as z:
        raw = z.read("transcript.jsonl").decode("utf-8")
        shots = [n for n in z.namelist() if "/tool-results/" in n and n.lower().endswith((".png", ".jpg", ".jpeg"))]
        for n in shots:
            (OUT / "screenshots" / pathlib.Path(n).name).write_bytes(z.read(n))

    count = raw.count(email)
    raw = raw.replace(email, REDACTED)
    assert email not in raw
    (OUT / "transcript.jsonl").write_text(raw, encoding="utf-8")

    md = ["# Chat transcript (readable copy)\n",
          "Generated from `transcript.jsonl` by `tools/export_chat.py`. Long tool outputs are shortened here; the JSONL has everything.\n"]
    for line in raw.splitlines():
        try:
            rec = json.loads(line)
        except json.JSONDecodeError:
            continue
        if rec.get("type") not in ("user", "assistant") or rec.get("isSidechain"):
            continue
        msg = rec.get("message", {})
        role = msg.get("role", rec["type"])
        for kind, text in text_of(msg.get("content")):
            if not text.strip():
                continue
            if kind == "text":
                md.append(f"\n## {'User' if role == 'user' else 'Claude'}\n\n{text}\n")
            elif kind == "tool":
                md.append(f"\n> **Tool call:** `{text}`\n")
            else:
                md.append("\n<details><summary>Tool result</summary>\n\n```\n" + text.replace("```", "ʼʼʼ") + "\n```\n</details>\n")
    (OUT / "transcript.md").write_text("".join(md), encoding="utf-8")

    (OUT / "README.md").write_text(
        "# AI chat export\n\n"
        "The full Claude Code conversation used to build this project, exported from the Claude desktop app.\n\n"
        "| File | What it is |\n|---|---|\n"
        "| `transcript.jsonl` | The complete transcript as exported, with one change (below) |\n"
        "| `transcript.md` | A readable rendering of the same transcript |\n"
        f"| `screenshots/` | The {len(shots)} browser screenshots Claude took while testing |\n\n"
        "## What was changed\n"
        f"- The account email address, which the app adds to the conversation automatically, was replaced with `{REDACTED}` "
        f"({count} occurrences), because this repo is public.\n"
        "- Two app files from the export zip were left out: `metadata.json` and `local-session-state.json` (app settings and state, not the conversation).\n\n"
        "Nothing else was edited. The conversation itself, including mistakes and corrections, is unedited.\n",
        encoding="utf-8")
    print(f"redacted {count} email occurrence(s); {len(shots)} screenshots; wrote {OUT}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
