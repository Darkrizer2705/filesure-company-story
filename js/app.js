/*
 * app.js — loads the sample filings, and handles "Read another company's filings"
 * (paste or file). All input problems end in a plain-language message, never a crash.
 */
(function () {
  "use strict";
  const { analyse, InputError } = window.Clean;
  const { render, h } = window.Render;

  const MAX_BYTES = 2 * 1024 * 1024; // 2 MB is far beyond any single company's filings
  const story = document.getElementById("story");
  const form = document.getElementById("try-form");
  const text = document.getElementById("try-text");
  const file = document.getElementById("try-file");
  const error = document.getElementById("try-error");
  const reset = document.getElementById("try-reset");
  const sourceNote = document.getElementById("source-note");

  function showError(msg) {
    error.textContent = msg;
    error.hidden = false;
    text.setAttribute("aria-invalid", "true");
  }
  function clearError() {
    error.hidden = true;
    text.removeAttribute("aria-invalid");
  }

  /** Turns raw text into a story, or explains what's wrong with it. */
  function tell(rawText, sourceLabel) {
    if (!rawText || !rawText.trim()) throw new InputError("There's nothing here yet. Paste the filings JSON, or choose a file.");
    if (rawText.length > MAX_BYTES) throw new InputError(`This is ${(rawText.length / 1048576).toFixed(1)} MB of text. One company's filings are usually well under 1 MB; please check it's the right file.`);
    let raw;
    try {
      raw = JSON.parse(rawText.replace(/^\uFEFF/, ""));
    } catch (e) {
      throw new InputError(`This isn't valid JSON, so we can't read it. ${jsonHint(rawText, e)}`);
    }
    const data = analyse(raw);
    render(story, data);
    sourceNote.textContent = sourceLabel;
    document.title = `${data.company} · company story`;
  }

  /** Points at the line where JSON parsing failed, when the browser tells us. */
  function jsonHint(src, e) {
    const m = /position (\d+)/i.exec(e.message) || /column (\d+)/i.exec(e.message);
    const lineM = /line (\d+)/i.exec(e.message);
    if (lineM) return `The problem is around line ${lineM[1]}.`;
    if (m) return `The problem is around line ${src.slice(0, +m[1]).split("\n").length}.`;
    return "Check for a missing comma, bracket or quote.";
  }

  function fail(err) {
    if (err instanceof InputError) return showError(err.message);
    console.error(err);
    showError("Something in this file stopped us from reading it. Please check it's a filings file in the expected format.");
  }

  // Sample company on first load
  fetch("data/filings.json")
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); })
    .then((t) => tell(t, "Sample company · all figures made up"))
    .catch((err) => {
      story.replaceChildren(h("div", { class: "card empty" },
        h("h1", null, "We couldn't load the sample filings"),
        h("p", null, location.protocol === "file:"
          ? "Browsers block reading files when a page is opened straight from disk. Run a small local server in this folder (for example: python -m http.server) and open http://localhost:8000."
          : "Please refresh the page. You can also paste filings JSON below."),
        h("p", { class: "event__meta" }, String(err.message || err))));
    });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    clearError();
    try {
      tell(text.value, "Your file · read in your browser only");
      reset.hidden = false;
      story.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) { fail(err); }
  });

  file.addEventListener("change", () => {
    clearError();
    const f = file.files && file.files[0];
    if (!f) return;
    if (f.size > MAX_BYTES) { showError(`That file is ${(f.size / 1048576).toFixed(1)} MB. Filings for one company are usually well under 1 MB; please check it's the right file.`); file.value = ""; return; }
    f.text().then((t) => {
      // Show the file in the box so it can be edited and re-run; skip huge ones to keep typing fast.
      text.value = t.length <= 200000 ? t : "";
      try {
        tell(t, `${f.name} · read in your browser only`);
        reset.hidden = false;
        story.scrollIntoView({ behavior: "smooth", block: "start" });
      } catch (err) { fail(err); }
    }).catch(() => showError("We couldn't open that file."))
      .finally(() => { file.value = ""; });
  });

  text.addEventListener("input", clearError);

  reset.addEventListener("click", () => location.reload());
})();
