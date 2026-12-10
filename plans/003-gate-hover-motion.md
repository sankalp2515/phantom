# 003 — Gate hover movement to real pointers

- **Status**: DONE
- **Commit**: 411a968
- **Severity**: MEDIUM
- **Category**: Accessibility
- **Estimated scope**: 1 file (web/css/site.css), ~10 lines

## Problem

Hover transforms fire on touch screens, where a tap leaves the element "hovered" (lifted) until the next tap elsewhere.

```css
/* web/css/site.css:157, 162, 194 — current */
.btn:hover { transform: translateY(-2px); border-color: var(--ink-3); }
.btn:hover .arr { transform: translateX(3px); }
a.card:hover { transform: translateY(-2px); border-color: var(--line-2); }
```

## Target

Movement on hover only where hover is real. Colour and border changes stay ungated.

```css
.btn:hover { border-color: var(--ink-3); }
a.card:hover { border-color: var(--line-2); }
@media (hover: hover) and (pointer: fine) {
  .btn:hover { transform: translateY(-2px); }
  .btn:hover .arr { transform: translateX(3px); }
  a.card:hover { transform: translateY(-2px); }
}
```

The `:active` press rules (`.btn:active`, `.copy:active`, `.pause:active`, `.examples button:active`, `.theme:active`) stay ungated; press feedback is correct on touch.

## Steps

1. Edit lines 157, 162 and 194 as above (keep the border-colour part outside the media query).
2. Append the media query block after the `.btn` rules.
3. Confirm `.btn:active` still comes after the gated hover rule in source order, or `.btn:active` loses to `.btn:hover` on fine pointers. If needed, repeat `.btn:active { transform: translateY(0) scale(.97); }` inside the media query.

## Boundaries

- Do NOT change durations or easing here (plan 006 does).

## Verification

- **Feel check**: in DevTools device mode (touch), tap "Check a candidate": no lift stays behind. With a mouse, the hover lift and the arrow nudge still work, and pressing still scales the button to 0.97.
- **Done when**: no `transform` appears inside an ungated `:hover` rule in site.css.
