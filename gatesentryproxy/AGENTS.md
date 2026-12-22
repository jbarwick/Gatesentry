# gatesentryproxy

This module is **Go 1.17** (`go.mod`). The root module and `application` are Go 1.24. Do not use generics, `min`/`max` builtins, or other post-1.17 language here.

`for _, item := range` reuses one variable. A pointer to it is wrong. Use `for i := range items` and `&items[i]`.

Filtering after MITM (URL, content-type, keywords) is in `proxy.go`. Domain match and MITM choice are in `application/rules.go`. The pipeline is in the root `AGENTS.md`.
