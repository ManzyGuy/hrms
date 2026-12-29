---
name: "Kingdom First Capital Portal"
description: "An approachable, institutional-grade light-mode design system for Kingdom First Capital Limited's Employee & HR Management Platform, anchored in Royal Purple and Capital Gold."
---

## Overview

Kingdom First Capital Limited's Employee & HR Management Platform is built for a smooth paper-to-digital transition. The visual language is **Corporate / Modern** with a warm, trustworthy institutional character: crisp white and soft lavender-tinted surfaces keep everyday tasks—checking leave balances, submitting requests, reading company notices, and accessing employment records—calm, legible, and uncluttered for staff with varying levels of digital familiarity.

The brand identity is anchored by **Royal Purple** (`#4E1E80`) for primary actions, active navigation, and institutional authority, paired with **Capital Gold** (`#D19D29`) used sparingly for accents, highlights, and key status cues.

## Colors

The palette derives from the Kingdom First Capital Limited brand mark: deep Royal Purple (`#4E1E80`) as the primary brand color and warm Capital Gold (`#D19D29`) as the secondary accent, supported by soft neutral-purple surfaces and accessible semantic status tokens (`success`, `warning`, `error`).

- **Brand & Primary:** `royal-purple` (`#4E1E80`) and `primary` (`#360065`) anchor primary buttons, active navigation states, and brand headers. `capital-gold` (`#D19D29`) and `secondary` (`#7B5800`) highlight key metrics, milestones, and subtle accents.
- **Surfaces:** Clean `#FFFFFF` (`surface-container-lowest`) cards sit on a soft `#F9F1FA` / `#FFF7FF` canvas (`surface-container-low` / `surface`) with subtle `#CDC3D2` (`outline-variant`) dividers.
- **Status:** Semantic `success` (`#006D30`), `warning` (`#9B4500`), and `error` (`#BA1A1A`) are reserved strictly for leave statuses, validation, and operational alerts, never for decoration.

```yaml
colors:
  royal-purple: "#4E1E80"
  on-royal-purple: "#FFFFFF"
  capital-gold: "#D19D29"
  on-capital-gold: "#1E1A21"
  primary-tint: "#F9ECFF"
  primary-soft: "#EFDBFF"
  gold-tint: "#FFEFD7"
  gold-soft: "#FFDEA5"
  primary: "#360065"
  on-primary: "#FFFFFF"
  primary-container: "#4E1E80"
  on-primary-container: "#FFFFFF"
  secondary: "#7B5800"
  on-secondary: "#FFFFFF"
  secondary-container: "#FFC650"
  on-secondary-container: "#261900"
  tertiary: "#361E00"
  on-tertiary: "#FFFFFF"
  error: "#BA1A1A"
  on-error: "#FFFFFF"
  error-container: "#FFDAD6"
  on-error-container: "#93000A"
  success: "#006D30"
  on-success: "#FFFFFF"
  success-container: "#95F8A7"
  on-success-container: "#00210A"
  warning: "#9B4500"
  on-warning: "#FFFFFF"
  warning-container: "#FFDBCA"
  on-warning-container: "#331200"
  background: "#FFF7FF"
  on-background: "#1E1A21"
  surface: "#FFF7FF"
  surface-dim: "#DFD7E1"
  surface-bright: "#FFF7FF"
  surface-container-lowest: "#FFFFFF"
  surface-container-low: "#F9F1FA"
  surface-container: "#F4EBF4"
  surface-container-high: "#EEE6EF"
  surface-container-highest: "#E8E0E9"
  on-surface: "#1E1A21"
  surface-variant: "#EADFEF"
  on-surface-variant: "#4B4451"
  outline: "#7C7482"
  outline-variant: "#CDC3D2"
  inverse-surface: "#332F36"
  inverse-on-surface: "#F7EEF7"
```

## Typography

A three-role Google Fonts system balances approachability with operational clarity: **Afacad Flux** gives headlines and metric figures a crisp geometric presence, **Instrument Sans** delivers high legibility for forms, tables, and body copy at all sizes, and **Source Code Pro** formats employee IDs, dates, and reference numbers cleanly.

```yaml
typography:
  display-lg:
    fontFamily: "Afacad Flux"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 42px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Afacad Flux"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Afacad Flux"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Afacad Flux"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: 0px
  title-lg:
    fontFamily: "Instrument Sans"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "Instrument Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Instrument Sans"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.2px
  label-sm:
    fontFamily: "Instrument Sans"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.2px
  mono-sm:
    fontFamily: "Source Code Pro"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

The platform uses a **Fluid Grid** on mobile (`390px` viewport, 16px page margins, bottom navigation bar) and a **Fixed-Max-Width Shell** on desktop (`1280px` viewport, persistent 256px left sidebar + max-width 1120px main content area). A strict 4px/8px spacing scale keeps card padding, form fields, and section rhythm predictable.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 40px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy relies on **tonal surface layering** paired with **low-contrast hairline outlines** (`outline-variant`), avoiding heavy drop shadows. Elevated cards sit on `#FFFFFF` (`surface-container-lowest`) over a `#F9F1FA` (`surface-container-low`) page canvas. Modals and dropdowns use a soft, diffused purple-tinted ambient shadow (`0 10px 25px -5px rgba(54, 0, 101, 0.08)`).

## Shapes

Corners are friendly, structured, and consistent: inputs and small badges use `8px` (`DEFAULT`), cards and panels use `12px` (`md`) or `16px` (`lg`), and status pills or avatars use `9999px` (`full`).

```yaml
rounded:
  sm: 6px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are understated and immediate so staff never wait on the interface. Button and tab state changes resolve in `100ms`, while drawers or panels enter in `220ms` with a decelerating curve. Nothing loops or animates purely for decoration, and `prefers-reduced-motion` is respected.

```yaml
motion:
  state-change:
    duration: 100ms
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

- **Tone of voice:** Plain-spoken, warm, and reassuring—written for employees who may be moving from paper forms to digital self-service for the first time. Avoid HR jargon or technical terms.
- **Capitalisation:** Sentence case for headings, labels, form fields, and menu items; Title Case for proper nouns (departments, branches, leave types like "Annual Leave").
- **Terminology:** Use "Leave", "My Profile", "My Documents", "Announcements", "Branch", "Department", and "Designation" consistently per KFC's organisational vocabulary.
- **Button and action labels:** Action-oriented verb phrases ("Apply for Leave", "View All Notices", "Download Document", "Review Request"), never generic "Submit" or "OK".
- **Status labels:** Always pair color with clear text labels (`Pending`, `Approved`, `Rejected`, `Draft`).
- **Numbers and dates:** Use `tabular-nums` for leave balances and dates, formatted as `14 Dec 2026` and `12 days`.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
