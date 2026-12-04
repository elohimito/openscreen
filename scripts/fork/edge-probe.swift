// Measures the black edges and corners ScreenCaptureKit puts around a captured window.
// It captures only a white window it creates itself.
//
//   swift scripts/fork/edge-probe.swift
//
// Needs Screen Recording permission for the terminal that runs it (System Settings > Privacy
// & Security > Screen & System Audio Recording), then a restart of that terminal.

import AppKit
import ScreenCaptureKit
let ok = CGPreflightScreenCaptureAccess()
print("screen-capture-access:", ok)
if !ok { exit(2) }
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
func px(_ img: CGImage) -> (Int,Int,[UInt8]) {
  let w = img.width, h = img.height
  var d = [UInt8](repeating: 0, count: w*h*4)
  let c = CGContext(data: &d, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w*4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  c.draw(img, in: CGRect(x:0,y:0,width:w,height:h))
  return (w,h,d)
}
@MainActor func run(_ size: CGSize, _ cap: (Int,Int), _ preserve: Bool) async throws {
  let win = NSWindow(contentRect: CGRect(origin: CGPoint(x: 80, y: 60), size: size), styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)
  win.backgroundColor = .white; win.title = "openscreen-edge-probe"
  let v = NSView(frame: CGRect(origin: .zero, size: size)); v.wantsLayer = true; v.layer?.backgroundColor = NSColor.white.cgColor; win.contentView = v
  win.isReleasedWhenClosed = false
  win.orderFrontRegardless()
  try await Task.sleep(nanoseconds: 700_000_000)
  let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
  guard let w = content.windows.first(where: { $0.windowID == CGWindowID(win.windowNumber) }) else { print("window not found"); return }
  let f = SCContentFilter(desktopIndependentWindow: w)
  let s = CGFloat(f.pointPixelScale)
  let pw = f.contentRect.width*s, ph = f.contentRect.height*s
  let fit = min(1, min(CGFloat(cap.0)/pw, CGFloat(cap.1)/ph))
  func ev(_ x: Int) -> Int { x - x % 2 }
  let ow = ev(Int((pw*fit).rounded())), oh = ev(Int((ph*fit).rounded()))
  let c = SCStreamConfiguration(); c.width = ow; c.height = oh; c.scalesToFit = true; c.preservesAspectRatio = preserve; c.showsCursor = false
  c.colorSpaceName = CGColorSpace.sRGB
  let img = try await SCScreenshotManager.captureImage(contentFilter: f, configuration: c)
  let (iw,ih,d) = px(img)
  func lum(_ x:Int,_ y:Int) -> Int { let i=(y*iw+x)*4; return (Int(d[i])+Int(d[i+1])+Int(d[i+2]))/3 }
  func alpha(_ x:Int,_ y:Int) -> Int { Int(d[(y*iw+x)*4+3]) }
  func darkCol(_ x:Int) -> Bool { (ih/4..<ih*3/4).allSatisfy { lum(x,$0) < 40 } }
  func darkRow(_ y:Int) -> Bool { (iw/4..<iw*3/4).allSatisfy { lum($0,y) < 40 } }
  var r = 0; while r < 20 && darkCol(iw-1-r) { r += 1 }
  var l = 0; while l < 20 && darkCol(l) { l += 1 }
  var b = 0; while b < 20 && darkRow(ih-1-b) { b += 1 }
  var t = 0; while t < 20 && darkRow(t) { t += 1 }
  func corner(_ cx:Int,_ cy:Int,_ dx:Int,_ dy:Int) -> Int { var n = 0; while n < 100 && lum(cx+dx*n, cy+dy*n) < 100 { n += 1 }; return n }
  print("pt=\(f.contentRect.size) scale=\(s) contentPx=\(pw)x\(ph) buffer=\(ow)x\(oh) preserveAspect=\(preserve) blackCols L=\(l) R=\(r) rows T=\(t) B=\(b) cornerDiag TL=\(corner(0,0,1,1)) TR=\(corner(iw-1,0,-1,1)) BL=\(corner(0,ih-1,1,-1)) BR=\(corner(iw-1,ih-1,-1,-1)) cornerAlpha=\(alpha(0,0)) rightEdgeLum=\(lum(iw-1,ih/2)),\(lum(iw-2,ih/2)),\(lum(iw-3,ih/2))")
  win.orderOut(nil)
}
Task { @MainActor in
  do {
    for (sz,cap) in [(CGSize(width: 900, height: 600),(3840,2160)), (CGSize(width: 1500, height: 960),(3840,2160)), (CGSize(width: 1601, height: 1000),(3000,2160)), (CGSize(width: 1200, height: 1050),(3840,2160)), (CGSize(width: 901.5, height: 600.5),(3840,2160))] {
      try await run(sz, cap, true); try await run(sz, cap, false)
    }
  } catch { print("error", error) }
  exit(0)
}
app.run()
