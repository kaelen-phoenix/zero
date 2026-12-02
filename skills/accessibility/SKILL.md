---
name: accessibility
description: Checklist of known accessibility barriers in web interfaces (names, labels, contrast, focus, ARIA, structure, motion, target size), each with how to detect it, how to fix it and official sources.
---

# Accessibility checklist

Interfaces written quickly, by people or by agents, shut people out for the same known reasons: a button a screen reader announces only as "button", a field with no label, text too pale to read, a focus nobody can see. This skill lists those barriers as controls, following WCAG 2.2. Use it to avoid them while writing UI code, to review a change, or to audit a repository.

How to use it:
- Judge only code that exists. Cite the file and line where the problem is (the markup, the component, the stylesheet) and give the concrete fix for that code, not a general recommendation.
- In a review, flag only what the change adds or makes worse; what was already there belongs to an audit.
- Scale the severity to the real effect on people. `high` or `critical` are for barriers that stop keyboard or screen-reader users from completing a task: an unlabelled form control, a button with no name, a focus trap, text contrast far below the minimum. Polish and borderline cases are `low` or `medium`.
- Prefer native HTML elements and the idiom of the framework the project already uses; never add a new dependency just to follow a control.
- Each control names its sources: W3C/WAI (WCAG 2.2 Understanding pages, tutorials and the ARIA Authoring Practices Guide), MDN and web.dev.

## Controls

### A11Y-01: Accessible name and alt text
- **Detect:** `<img>` without an `alt` attribute, or with an `alt` that repeats the file name or says "image"; decorative images with a non-empty `alt`; icon-only buttons and links (`<button><svg/></button>`, `<a><i class="icon"/></a>`) with no visible text, `aria-label` or `aria-labelledby`; inline `<svg>` that conveys meaning without a `<title>` or name; `<div onClick>` controls that expose no name or role.
- **Fix:** Give every meaningful image an `alt` that says what it conveys or does (`alt="Search"` on a search icon link) and decorative ones `alt=""`; give icon-only controls a name with visually hidden text or `aria-label`, and hide the icon itself with `aria-hidden="true"`; use `<button>` and `<a href>` so the role and name come from the element.
- **Sources:** https://www.w3.org/WAI/WCAG22/Understanding/non-text-content.html, https://www.w3.org/WAI/tutorials/images/, https://www.w3.org/WAI/WCAG22/Understanding/name-role-value.html, https://developer.mozilla.org/en-US/docs/Web/HTML/Element/img

### A11Y-02: Form labels and error messages
- **Detect:** `<input>`, `<select>` or `<textarea>` with no `<label for>`, no wrapping `<label>` and no `aria-labelledby`; a `placeholder` used as the only label; groups of radios or checkboxes without `<fieldset>`/`<legend>`; validation errors shown only by a red border or colour, not tied to the field, or not announced; required fields marked only with an asterisk or colour.
- **Fix:** Associate a visible `<label>` with every control; group related controls with `<fieldset>` and `<legend>`; on error, show a text message next to the field, link it with `aria-describedby`, set `aria-invalid="true"`, move focus to the first invalid field or to an error summary, and say how to fix it; mark required fields with `required` and in the label text.
- **Sources:** https://www.w3.org/WAI/tutorials/forms/, https://www.w3.org/WAI/WCAG22/Understanding/labels-or-instructions.html, https://www.w3.org/WAI/WCAG22/Understanding/error-identification.html, https://developer.mozilla.org/en-US/docs/Web/HTML/Element/label

### A11Y-03: Color contrast
- **Detect:** Text colours against their background below 4.5:1 (3:1 for large text: 24px, or 18.66px bold); light grey placeholder or helper text; text over images or gradients without an overlay; icons, input borders and focus indicators below 3:1 against adjacent colours; information conveyed only by colour (a red/green status with no text or icon).
- **Fix:** Adjust the design tokens or CSS variables so text reaches 4.5:1 (3:1 for large text) and UI components and graphics reach 3:1; add an overlay or solid background behind text on images; pair colour with text, an icon or a pattern. Check both light and dark themes.
- **Sources:** https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html, https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html, https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html, https://web.dev/articles/color-and-contrast-accessibility

### A11Y-04: Visible focus and tab order
- **Detect:** `outline: none` or `outline: 0` on `:focus` without a replacement style; focus styles removed by a CSS reset; positive `tabindex` values (`tabindex="1"`); DOM order that differs from the visual order (reordered with CSS `order`, absolute positioning or `flex-direction: row-reverse`); focused elements hidden under sticky headers or footers; modals that do not move focus in and return it on close.
- **Fix:** Keep or restyle the focus indicator with `:focus-visible` (a clearly visible outline with 3:1 contrast); use only `tabindex="0"` and `tabindex="-1"`; make the source order match the reading order; leave room with `scroll-padding` for sticky bars; move focus into a dialog when it opens and back to its trigger when it closes.
- **Sources:** https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html, https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html, https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html, https://developer.mozilla.org/en-US/docs/Web/CSS/:focus-visible

### A11Y-05: Keyboard operation without traps
- **Detect:** Click handlers on `<div>` or `<span>` with no `tabindex` and no key handler; actions available only on hover, drag or mouse events (`onMouseDown`, `onMouseOver`); custom widgets (menus, tabs, comboboxes) that ignore Enter, Space, Escape or arrow keys; focus that cannot leave a widget, an embedded editor or a modal with Tab or Escape.
- **Fix:** Use `<button>`, `<a href>` and form elements, which are keyboard operable by default; when a custom widget is unavoidable, implement the keyboard model its APG pattern describes; offer a click or keyboard alternative to every drag or hover action; make sure Tab and Escape always let focus leave.
- **Sources:** https://www.w3.org/WAI/WCAG22/Understanding/keyboard.html, https://www.w3.org/WAI/WCAG22/Understanding/no-keyboard-trap.html, https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/

### A11Y-06: ARIA only when native HTML is not enough
- **Detect:** `role="button"`, `role="link"` or `role="checkbox"` on elements that could be `<button>`, `<a href>` or `<input type="checkbox">`; ARIA roles without the states and keyboard support they promise (`role="tab"` without `aria-selected` and arrow keys); `aria-hidden="true"` on focusable elements or their ancestors; `aria-label` on elements that do not take a name (`<div>`, `<span>` without a role); invalid or misspelled `aria-*` attributes.
- **Fix:** Use the native element first; add ARIA only for widgets HTML lacks, following the matching ARIA Authoring Practices pattern with all its roles, states and keys; never hide focusable content with `aria-hidden`; remove ARIA that repeats or contradicts the native semantics.
- **Sources:** https://www.w3.org/WAI/ARIA/apg/, https://www.w3.org/WAI/ARIA/apg/practices/read-me-first/, https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA

### A11Y-07: Headings and landmarks
- **Detect:** Pages without an `<h1>` or with several competing ones; heading levels skipped (`h1` then `h4`) or chosen for their size; bold text or styled `<div>`s used as section titles; pages without `<main>`, `<nav>`, `<header>` or `<footer>`, or with several unlabelled `<nav>`s; lists of items built from `<div>`s; data tables without `<th>` and `scope`; no skip link before repeated navigation.
- **Fix:** Use one `<h1>` and nested headings in order, styling them with CSS rather than picking levels by size; wrap regions in landmark elements and label repeated ones (`<nav aria-label="Breadcrumbs">`); use `<ul>`/`<ol>` for lists and `<th scope>` for table headers; add a "skip to content" link that targets `<main>`.
- **Sources:** https://www.w3.org/WAI/tutorials/page-structure/, https://www.w3.org/WAI/WCAG22/Understanding/info-and-relationships.html, https://www.w3.org/WAI/ARIA/apg/practices/landmark-regions/, https://www.w3.org/WAI/WCAG22/Understanding/bypass-blocks.html

### A11Y-08: Reduced motion and moving content
- **Detect:** CSS animations, transitions, parallax or scroll-triggered effects with no `@media (prefers-reduced-motion: reduce)` alternative; JavaScript animation libraries started without checking `matchMedia('(prefers-reduced-motion: reduce)')`; carousels, auto-playing video or animated banners that move for more than five seconds without a pause, stop or hide control; content that flashes more than three times a second.
- **Fix:** Wrap non-essential motion in `@media (prefers-reduced-motion: no-preference)` or turn it off under `reduce`, and check the same media query before starting JavaScript animations; add a visible pause or stop control to anything that moves, auto-plays or auto-updates; never flash more than three times per second.
- **Sources:** https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion, https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html, https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html, https://web.dev/articles/prefers-reduced-motion

### A11Y-09: Target size
- **Detect:** Clickable or tappable targets smaller than 24 by 24 CSS pixels (WCAG 2.2 success criterion 2.5.8) without enough spacing around them: small icon buttons, close buttons of dialogs, inline pagination links, checkboxes styled down to a few pixels, tightly packed toolbars on mobile.
- **Fix:** Make each target at least 24 by 24 CSS pixels with `min-width`/`min-height` or padding, or keep a 24px circle around its centre free of other targets; aim for about 44 to 48px on touch interfaces; enlarge the clickable area of small icons with padding rather than scaling the icon.
- **Sources:** https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html, https://web.dev/articles/accessible-tap-targets

### A11Y-10: Status messages and dynamic updates
- **Detect:** Toasts, "saved" confirmations, search result counts, loading states or errors inserted into the page with no live region, so screen readers say nothing; content replaced in single-page apps without moving focus or announcing the change; route changes that leave focus on the old link and keep the old `<title>`.
- **Fix:** Render status messages in a region that exists before the message (`role="status"` or `aria-live="polite"`, `role="alert"` for urgent errors); after a route change, update `document.title` and move focus to the new page's heading or main region.
- **Sources:** https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html, https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/ARIA_Live_Regions, https://www.w3.org/WAI/WCAG22/Understanding/page-titled.html

### A11Y-11: Page language and zoom
- **Detect:** `<html>` without a `lang` attribute or with the wrong one; passages in another language without their own `lang`; `<meta name="viewport">` with `user-scalable=no` or `maximum-scale=1`; text sized in fixed pixels inside containers with fixed heights that clip or overlap when text is enlarged to 200% or the viewport is 320px wide.
- **Fix:** Set `lang` on `<html>` and on passages in other languages; allow zoom in the viewport tag; size containers so they grow with their text (`min-height` instead of `height`, relative units) and lay out content so it reflows at 320px without horizontal scrolling.
- **Sources:** https://www.w3.org/WAI/WCAG22/Understanding/language-of-page.html, https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html, https://www.w3.org/WAI/WCAG22/Understanding/reflow.html
