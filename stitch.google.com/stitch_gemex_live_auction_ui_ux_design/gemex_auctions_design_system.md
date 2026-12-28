---
name: "GemEx Auctions — Live Experience Design System"
description: "Editorial authority meets precision live-broadcast studio for GemEx Auctions, built on crisp maritime blues, alabaster surfaces, Marcellus headings, and Manrope UI typography."
---

## Overview

GemEx Auctions is a commercial international live-auction platform supporting high-value categories from gemstones and jewellery to vehicles, machinery, electronics, and collectibles. The live-session experience pairs a disciplined broadcast control room with a calm, trustworthy public bidding floor.

- **Brand Personality:** Authoritative, composed, transparent, and international.
- **Target Audience:** Professional auctioneers managing multi-lot live broadcasts and signed-in bidders participating across East Africa Time (EAT) in English, Swahili, and Chinese.
- **Design Style:** **Corporate / Editorial Precision** — crisp `#FFFFFF` and `#F2F7FA` surfaces, `#DBE7EE` hairline borders, `#24506E` deep maritime stage framing, zero decorative gradients, and restrained motion.

## Colors

The palette preserves GemEx Auctions' exact brand tokens while pairing every fill with a WCAG AA-compliant foreground token. `#24506E` (Dark Blue) anchors the live video stage and high-emphasis headers; `#2F6F99` (Strong Blue) drives primary actions; `#61A1CC` (Primary Blue) highlights active selection, focus rings, and live accents; `#1F6F4A` (Success) marks winning/sold/open states; and `#B3261E` (Danger) is reserved strictly for LIVE indicators, destructive broadcast termination, and error states. Statuses always pair color with an icon and text label.

```yaml
colors:
  background: "#FFFFFF"
  on-background: "#1F3A4D"
  surface: "#F2F7FA"
  on-surface: "#1F3A4D"
  surface-elevated: "#FFFFFF"
  on-surface-elevated: "#1F3A4D"
  surface-tint: "#E6F2FF"
  on-surface-tint: "#1F3A4D"
  border: "#DBE7EE"
  border-strong: "#AECAE2"
  primary-text: "#1F3A4D"
  muted-text: "#4F6272"
  primary-blue: "#61A1CC"
  on-primary-blue: "#001E30"
  strong-blue: "#2F6F99"
  on-strong-blue: "#FFFFFF"
  dark-blue: "#24506E"
  on-dark-blue: "#FFFFFF"
  stage-dark: "#001E30"
  on-stage-dark: "#FFFFFF"
  success: "#1F6F4A"
  on-success: "#FFFFFF"
  success-container: "#E2F4EA"
  on-success-container: "#002111"
  danger: "#B3261E"
  on-danger: "#FFFFFF"
  danger-container: "#FFDAD5"
  on-danger-container: "#410001"
  warning: "#8A5300"
  on-warning: "#FFFFFF"
  warning-container: "#FEF3DC"
  on-warning-container: "#2D1800"
```

## Typography

Headings use **Marcellus** for timeless auction-house authority, while all operational controls, bid histories, specifications, and chat messages use **Manrope** for crisp legibility at small sizes and across English, Swahili, and Chinese translations. All currency figures (TZS), lot numbers (`LOT 001`), timers, and timestamps use `tabular-nums`.

```yaml
typography:
  display-lg:
    fontFamily: "Marcellus"
    fontSize: 36px
    fontWeight: 400
    lineHeight: 44px
    letterSpacing: -0.25px
  display-lg-mobile:
    fontFamily: "Marcellus"
    fontSize: 28px
    fontWeight: 400
    lineHeight: 34px
    letterSpacing: 0px
  headline-lg:
    fontFamily: "Marcellus"
    fontSize: 26px
    fontWeight: 400
    lineHeight: 32px
    letterSpacing: 0px
  headline-md:
    fontFamily: "Marcellus"
    fontSize: 20px
    fontWeight: 400
    lineHeight: 26px
    letterSpacing: 0px
  title-lg:
    fontFamily: "Manrope"
    fontSize: 18px
    fontWeight: 700
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "Manrope"
    fontSize: 15px
    fontWeight: 700
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Manrope"
    fontSize: 15px
    fontWeight: 500
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Manrope"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Manrope"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 17px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Manrope"
    fontSize: 14px
    fontWeight: 700
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Manrope"
    fontSize: 12px
    fontWeight: 700
    lineHeight: 16px
    letterSpacing: 0.25px
  label-sm:
    fontFamily: "Manrope"
    fontSize: 12px
    fontWeight: 700
    lineHeight: 14px
    letterSpacing: 0.35px
```

## Layout & Spacing

The live-session interfaces sit inside GemEx Auctions' existing application content area (omitting global header, sidebar, and footer). Desktop (`1280px+`) uses a multi-column studio/floor grid prioritizing the video stage and live bidding panel; Tablet (`768px`) reorganizes into a 2-column balanced layout with tabbed secondary panels; Mobile (`390px`) stacks vertically with sticky/accessible primary bidding and broadcast controls. Generous internal padding allows Swahili and Chinese translations to expand without clipping.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  section: 32px
  page-margin: 20px
```

## Elevation & Depth

Hierarchy relies on tonal contrast (`#FFFFFF` cards on `#F2F7FA` surfaces, `#24506E` dark blue video stages) and crisp `1px` `#DBE7EE` hairline borders. Shadows are restrained to subtle `0 1px 3px rgba(31, 58, 77, 0.06)` on elevated cards and `0 12px 32px rgba(31, 58, 77, 0.14)` on confirmation dialogs. No glassmorphism, neon glows, or heavy drop shadows.

## Shapes

Precision rectangular geometry with controlled softness: `6px` for compact badges and inputs, `8px` for buttons and bid rows, `12px` for panels and media frames, `16px` for primary video stages and modal dialogs, and `9999px` for status pills and user initial avatars.

```yaml
rounded:
  sm: 6px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  full: 9999px
```

## Motion & Micro-interaction

Motion is crisp, purposeful, and understated. Interactive state transitions resolve in `120ms`, panel reveals and tab switches in `200ms`, and modal dialogs enter in `220ms` with smooth deceleration. Only `LIVE` broadcast indicators use a gentle opacity pulse when active; nothing else loops.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone of Voice:** Composed, transparent, and procedural. Avoid hype, slang, or gaming-stream tropes.
- **Capitalisation:** Sentence case for descriptions, chat, and status messages; Title Case for auction/lot titles and primary action buttons (`Place Bid`, `Confirm Winner`, `Present This Lot`).
- **Terminology:** Always use **Auction** (main event), **Lot** (`LOT 001`, `LOT 002`), **Starting Price**, **Bid Increment**, **Leading Bidder**, **Bidding Round**, **TZS** (Tanzanian Shillings), and **EAT** (East Africa Time). Never invent reserve prices, estimated values, condition grades, seller names, or auction end times.
- **New vs. Existing Distinction:** Features requiring new development are clearly marked with a restrained `[NEW]` tag in design notes and annotations without cluttering the operational UI.
- **Avatars:** Users are always represented by their **full name** and **initials** inside a clean circular badge—never profile photographs.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Modal** → `@components/modal.html` — `modal-standard`, `modal-alert`, `modal-drawer`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
