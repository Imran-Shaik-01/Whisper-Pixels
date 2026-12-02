# Whisper Pixels — Design System

## Philosophy & Design Law

Whisper Pixels is a zero-knowledge, client-side steganography platform. Every visual and interactive choice reinforces clarity, precision, and client-side trust: **the plaintext, password, and hint never leave this browser tab.**

## Color Tokens (Dark-First Default)

- **Canvas / Background**: Deep obsidian (`#07090f`) with subtle radial ambient lighting; light mode supported via `.light` class.
- **Surface / Glass**: Translucent dark panels (`rgba(15, 20, 34, 0.72)`) with `backdrop-filter: blur(16px)` and hairline borders (`rgba(148, 163, 184, 0.14)`).
- **Text Hierarchy**: High-contrast crisp slate (`#f8fafc`), secondary (`#94a3b8`), muted (`#64748b`).
- **Accent Gradients**: Cyan (`#22d3ee`) to Indigo (`#818cf8`) for primary actions, active states, and data/payload highlights; Emerald (`#10b981`) for verified/client-side status; Amber (`#f59e0b`) for warnings (lossy formats, hint visibility, no recovery).

## Typography

- **Display & Body**: System geometric/sans stack (`Inter`, `system-ui`, `-apple-system`, sans-serif) with tight display tracking (`-0.025em`).
- **Monospace**: `JetBrains Mono`, `ui-monospace`, `SFMono-Regular` for byte layouts, hashes, metrics, and technical readouts.

## Motion & Accessibility

- **Curves**: Snappy ease-out `[0.22, 1, 0.36, 1]` for UI entrances; spring transitions for interactive tabs/indicators.
- **Reduced Motion**: Respects `prefers-reduced-motion: reduce` across CSS and Motion (`<MotionConfig reducedMotion="user">`).
- **Focus & Keyboard**: Visible `2px` cyan focus rings (`focus-visible:ring-2`) and full keyboard navigation.
