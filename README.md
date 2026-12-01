# Pulari

Pulari (Malayalam: dawn) is a browser morning-exercise game that uses the webcam to track your moves, for the Kiroween 2026 hackathon.

## How AI tools were used

All code in this repository was written by Kiro, through specs, steering and hooks (see `.kiro/` and `docs/kiro-log.md`). I used Claude Code alongside Kiro for planning, research and reviewing Kiro's work, such as checking test results and measurements from real recordings before approving changes. Claude Code also made the commits until 29 Nov, which is why those commits list it as co-author. From 29 Nov, Kiro reviewed and committed its own work. Art and sound sources will be listed here when they are added.

## Network

The game makes no network request beyond loading its own files, and MediaPipe's built-in usage logger, which would post to `odml.pa.googleapis.com`, is blocked by the page's Content-Security-Policy.
