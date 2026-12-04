# Black corners and the black line on window recordings

## Symptom

Recording a single window on macOS (seen with Chrome) can leave dark corners and a thin black line
along the right edge.

## Cause: corners measured, right-edge line not reproduced

Probe run on the target Mac (Apple M1 Max, macOS 26, scale 2) on 2026-12-04, five window sizes,
aspect preservation on and off:

| Finding | Result |
| --- | --- |
| Black corners | **Confirmed.** The corner pixels are transparent (alpha 0) with 8 to 10 px of dark diagonal. The video format has no alpha, so they record as black. |
| Black column or row | **Not reproduced.** None at any size, including two where the buffer was scaled down and rounded. The right edge read pure white. |

The earlier guess, that rounding the buffer size leaves an empty column, is therefore unsupported.
The probe differs from the recorder: it takes single RGB screenshots of its own plain window, while
the recorder streams 4:2:0 video, usually of another app's window. A right-edge line seen in a real
Chrome recording could come from either difference. Keep such a recording to measure it.

## Why capture was not changed

Window corners really are transparent, so there is no capture setting to correct them, and the line
has no confirmed cause. The fork corrects both non-destructively: rounder frame corners cover the
black ones, and a small crop removes a line.

With the Rife example (padding 18, roundness 18), covering corners of this size keeps roundness at
about 20 for a window 1500 points wide, but raises it to about 30 for a 900 point window, because
a smaller window is enlarged more.

## Running the probe again

1. System Settings > Privacy & Security > Screen & System Audio Recording: allow your terminal.
2. Quit and reopen the terminal.
3. From the repository, run:

   ```bash
   swift scripts/fork/edge-probe.swift
   ```

It captures only a white window it creates itself, at several sizes, and prints black column and row
counts and corner depth with aspect preservation on and off. Needs macOS 14 or later.

## Using the correction

Open a project, then the Edges section under the background settings. **Detect** samples several
frames and only suggests an edge that is black at the same depth in all of them, 4 px at most.
**Preview** magnifies the corrected edges, the inset fields adjust single pixels, **Reset** removes
the crop. Automatic correction for new recordings is off unless you or a preset turn it on
(the Rife example turns it on). Dark app content that stays black at the very edge in every sampled
frame cannot be told apart from a capture line, so check the preview.
