# Security

## Supported versions

| Version | Supported |
| --- | --- |
| 5.x | the latest 5.x release |

A fix comes as a new version: install it (an install from releases.pitomd.com updates with `p99 update`; a build from source is built again), then run `p99 deploy` to carry the new Worker to each space.

## Reporting a vulnerability

Please report it privately, not in a public issue: on the repository's Security tab choose **Report a vulnerability** (<https://github.com/gmrdad82/p99/security/advisories/new>), or write to <pito@hey.com>. Say what you found, the version or commit, and how to reproduce it.

The report stays private until a fix is out. You will hear back, and the fix is credited to you unless you would rather it was not.

How P99 keeps keys, sessions and codes is in [docs/security.md](docs/security.md) and [docs/secrets.md](docs/secrets.md).
