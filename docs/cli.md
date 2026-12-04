# CLI: `trusted-lookup`

For operators checking addresses from a shell or a script.

```bash
# Without installing
npx -p @headwall/trusted-network-providers trusted-lookup 66.249.66.87

# Installed globally
npm install -g @headwall/trusted-network-providers
trusted-lookup 66.249.66.87 192.0.2.1
```

```
trusted-lookup [--help] [--version] <ip> [ip...]
```

It loads every built-in provider (including the network-backed ones, so it needs outbound HTTPS
and DNS), then prints one line per address to **stdout**:

```
66.249.66.87             ✅ Googlebot
192.0.2.1                ❌ not trusted
```

Progress (`Loading providers... done`) and errors go to **stderr**, so stdout can be piped.
Colour is used only when stdout is a terminal.

| Option      | Effect                               |
| ----------- | ------------------------------------ |
| `--help`    | Print usage to stdout and exit 0     |
| `--version` | Print the package version and exit 0 |

## Exit codes

| Code | Meaning                                              |
| ---- | ---------------------------------------------------- |
| 0    | Every address is trusted (or `--help` / `--version`) |
| 1    | At least one address is not trusted                  |
| 2    | Usage error: no addresses, or an unknown option      |
| 141  | stdout was closed early (for example by `\| head`)   |

```bash
if trusted-lookup "${ADDRESS}" > /dev/null 2>&1; then
  echo "${ADDRESS} is trusted"
fi
```
