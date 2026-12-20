// 把一张 SVG 画成指定边长的 PNG，给 scripts/build-app.sh 做应用图标用：swift scripts/icon.swift 输入.svg 输出.png 边长 [tile | inset=比例]
// - 不写第四个：整张铺满（透明的地方照旧透明）
// - tile：Mac 程序坞用。按 macOS 图标的版心（824/1024）画一块蜂蜜黄渐变圆角方块（上 #F8F1DC 下 #F0E4BE，和网页、安卓图标同色），图摆在方块里
// - inset=0.63：安卓前景用（Pixel 圆形图标里箱子两边的翻盖刚好不碰边）。透明底，图按这个比例摆在正中（安卓自己裁形状，底色在 icon_back.xml）
import Cocoa

let args = CommandLine.arguments
guard args.count >= 4, let size = Int(args[3]), size > 0, let image = NSImage(contentsOfFile: args[1]) else {
  FileHandle.standardError.write("用法：swift scripts/icon.swift 输入.svg 输出.png 边长 [tile | inset=比例]\n".data(using: .utf8)!); exit(1)
}
let mode = args.count > 4 ? args[4] : ""
let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
NSGraphicsContext.current?.imageInterpolation = .high
let s = CGFloat(size)
// 图摆在正中，边长 side
func center(_ side: CGFloat) { image.draw(in: NSRect(x: (s - side) / 2, y: (s - side) / 2, width: side, height: side), from: .zero, operation: .sourceOver, fraction: 1) }
if mode == "tile" {
  let box = s * 824 / 1024, edge = (s - box) / 2
  let top = NSColor(srgbRed: 248 / 255, green: 241 / 255, blue: 220 / 255, alpha: 1)
  let bottom = NSColor(srgbRed: 240 / 255, green: 228 / 255, blue: 190 / 255, alpha: 1)
  NSGradient(starting: top, ending: bottom)!.draw(in: NSBezierPath(roundedRect: NSRect(x: edge, y: edge, width: box, height: box), xRadius: box * 0.225, yRadius: box * 0.225), angle: -90)
  // logo.svg 四周自带约 13% 留白，按 0.98 画出来猫和箱子约占方块 86%
  center(box * 0.98)
} else if mode.hasPrefix("inset="), let k = Double(mode.dropFirst(6)), k > 0, k <= 1 {
  center(s * CGFloat(k))
} else {
  image.draw(in: NSRect(x: 0, y: 0, width: s, height: s), from: .zero, operation: .copy, fraction: 1)
}
NSGraphicsContext.restoreGraphicsState()
try rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: args[2]))
