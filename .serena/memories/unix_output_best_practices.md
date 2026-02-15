# Unix Output Best Practices

- Exit code 0 = success, non-zero = failure.
- stdout = machine‑readable (JSON/plain); stderr = diagnostics, progress, warnings.
- Quiet by default; -v/--verbose for full detail.
- Progress only on TTY; plain “file 1/1” when piped.
- Respect NO_COLOR; add --no-color flag.
- Structured output: --json for scripts, stable textual summary.
- Help: --help anywhere, concise by default, full with -h/--help.
- Version flag: --version.