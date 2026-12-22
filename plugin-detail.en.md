# Skin (dsh-dream-skin-gallery)

Reskin the DeepSeek Harness web GUI: full-page background art + directional gradient scrims + semantic color rebinding.

- **Independent panel**: sidebar "Skin" icon → a "My skins" tab with theme cards and ZIP / folder import (filters macOS AppleDouble entries); tuned out-of-the-box golden preset with no slider needed
- **Skin market**: its own tab to browse DreamSkin.cc community skins (recommended / recent / popular / featured, search, loads more as you scroll), showing Active / Imported badges; clicking an installed version switches immediately without re-downloading and updates overwrite in place
- **Dual shells**: follows the light/dark preference with reactive root fallback color, scrims and materials
- **Focus anchoring & smart mirroring**: honors explicit author focus (falls back to interest-center detection); left-weighted art (`fx < 0.42`) automatically mirrors the horizontal shade to `270deg`
- **Sidebar & code legibility**: bright frosted veil in light mode and near-solid dark veil in dark mode (`blur(24px)`); light-shell brand/link luminance capped and code blocks/inline code backed for clear reading
- **Full restore**: pick "Official default" or disable the plugin = zero residue
