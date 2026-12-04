# Black corners and the black line on window recordings

## Symptom

Recording a single window on macOS (seen with Chrome) can leave dark corners and a thin black line
along the right edge.

## Likely cause (from reading the code, not yet measured)

- `CaptureSizing.captureOutputSize` in the ScreenCaptureKit helper rounds and then forces even
  width and height, each axis on its own. The buffer's aspect can differ from the window's by about
  a pixel. With aspect preserved, the leftover column or row is empty, which encodes as black.
- macOS windows have rounded corners. The pixels outside them are transparent, and the video format
  has no alpha, so they become black.

## Why capture was not changed

The cause is unverified. The obvious change (stop preserving aspect ratio) would stretch the picture
if the window is resized during a take. The fork ships a non-destructive correction instead.

## To confirm on your Mac

1. System Settings > Privacy & Security > Screen & System Audio Recording: allow your terminal.
2. Quit and reopen the terminal.
3. From the repository, run:

   ```bash
   swift scripts/fork/edge-probe.swift
   ```

It captures only a white window it creates itself, at several sizes, and prints black column and row
counts and corner depth with aspect preservation on and off. Black columns or rows with
`preserveAspect=true` and none with `false` confirm the first cause. A nonzero `cornerDiag` in both
confirms the second. Needs macOS 14 or later.

## Using the correction

Open a project, then the Edges section under the background settings. **Detect** samples several
frames and only suggests an edge that is black at the same depth in all of them, 4 px at most.
**Preview** magnifies the corrected edges, the inset fields adjust single pixels, **Reset** removes
the crop. Automatic correction for new recordings is off unless you or a preset turn it on
(the Rife example turns it on). Dark app content that stays black at the very edge in every sampled
frame cannot be told apart from a capture line, so check the preview.
