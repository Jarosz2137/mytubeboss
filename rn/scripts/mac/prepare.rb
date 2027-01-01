# Turns the generated iPhone project (ios/) into one that also builds as a Mac app (Mac Catalyst). Run from rn/, after
# `expo prebuild --no-install` and before `pod install`. Nothing here is part of the native fingerprint
# (scripts/runtime.js), so the Mac app takes the same updates as the iPhone one.
require 'xcodeproj'
require 'json'

def edit(path)
  s = File.read(path)
  out = yield s.dup
  raise "#{path}: nothing changed" if out == s
  File.write(path, out)
end
def swap(s, from, to)
  raise "not found: #{from}" unless s.include?(from)
  s.sub(from) { to }
end

edit('ios/Podfile') { |s| swap(s, ':mac_catalyst_enabled => false', ':mac_catalyst_enabled => true') }
# Expo's own prebuilt modules come for the iPhone only; they are compiled here instead.
props = JSON.parse(File.read('ios/Podfile.properties.json'))
File.write('ios/Podfile.properties.json', JSON.pretty_generate(props.merge('EXPO_USE_PRECOMPILED_MODULES' => 'false')))

# Reanimated takes AppKit wherever it can be found, which is here too, next to UIKit: its Rect and Point clash with React's.
edit('node_modules/react-native-reanimated/apple/reanimated/apple/REAReducedMotion.h') do |s|
  swap(s, "#import <UIKit/UIAccessibility.h>\n#endif\n\n#if __has_include(<AppKit/AppKit.h>)", "#import <UIKit/UIAccessibility.h>\n#elif __has_include(<AppKit/AppKit.h>)")
end

# The window: dark to the very top, never smaller than a phone, big on the first start.
edit('ios/Dripring/SceneDelegate.swift') do |s|
  s.sub('internal import Expo', "internal import Expo\nimport UIKit") + <<~SWIFT

    #if targetEnvironment(macCatalyst)
    enum MacWindow {
      static let watch: Void = {
        NotificationCenter.default.addObserver(forName: UIScene.willConnectNotification, object: nil, queue: .main) { n in
          guard let scene = n.object as? UIWindowScene else { return }
          scene.title = "Dripring"
          scene.titlebar?.titleVisibility = .hidden
          scene.titlebar?.toolbar = nil
          scene.sizeRestrictions?.minimumSize = CGSize(width: 400, height: 640)
          scene.sizeRestrictions?.maximumSize = CGSize(width: 10000, height: 10000)
          if !UserDefaults.standard.bool(forKey: "mac.sized") {
            UserDefaults.standard.set(true, forKey: "mac.sized")
            let frame = CGRect(x: 120, y: 80, width: 1280, height: 820)
            scene.requestGeometryUpdate(.Mac(systemFrame: frame)) { _ in }
          }
        }
      }()
    }
    #endif
  SWIFT
end
edit('ios/Dripring/AppDelegate.swift') do |s|
  swap(s, "    let delegate = ReactNativeDelegate()\n", "#if targetEnvironment(macCatalyst)\n    _ = MacWindow.watch\n#endif\n    let delegate = ReactNativeDelegate()\n")
    .sub("  var window: UIWindow?\n") { "  var window: UIWindow?\n\n" + <<~SWIFT + "\n" }
      #if targetEnvironment(macCatalyst)
      // The menu and the keys. What was pressed goes to the app as an address (src/ui/keys.ts).
      override func buildMenu(with builder: UIMenuBuilder) {
        super.buildMenu(with: builder)
        guard builder.system == .main else { return }
        func item(_ title: String, _ name: String, _ key: String, _ mods: UIKeyModifierFlags = .command) -> UIKeyCommand {
          UIKeyCommand(title: title, action: #selector(dripKey(_:)), input: key, modifierFlags: mods, propertyList: name)
        }
        func group(_ items: [UIMenuElement]) -> UIMenu { UIMenu(title: "", options: .displayInline, children: items) }
        builder.remove(menu: .format)
        builder.insertSibling(UIMenu(title: "Odtwarzanie", children: [
          group([item("Odtwórz / pauza", "space", " ", []), item("Następny utwór", "next", UIKeyCommand.inputRightArrow), item("Poprzedni utwór", "previous", UIKeyCommand.inputLeftArrow)]),
          group([item("10 sekund do przodu", "forward", UIKeyCommand.inputRightArrow, [.command, .shift]), item("10 sekund do tyłu", "back", UIKeyCommand.inputLeftArrow, [.command, .shift])]),
          group([item("Odtwarzacz", "player", "p"), item("Tekst", "lyrics", "l"), item("Kolejka", "queue", "k"), item("Beat", "beat", "b"), item("Włącz radio", "radio", "r")]),
        ]), afterMenu: .edit)
        builder.insertChild(group([item("Główna", "home", "1"), item("Szukaj", "search", "2"), item("Biblioteka", "library", "3"), item("Wstecz", "escape", UIKeyCommand.inputEscape, [])]), atStartOfMenu: .view)
        builder.insertSibling(group([item("Ustawienia…", "settings", ",")]), afterMenu: .about)
      }
      @objc func dripKey(_ command: UICommand) {
        guard let name = command.propertyList as? String else { return }
        NotificationCenter.default.post(name: Notification.Name("RCTOpenURLNotification"), object: nil, userInfo: ["url": "dripring://mac/\\(name)"])
      }
      #endif
    SWIFT
end

# A sandbox of its own: without it the app's files would land loose in the person's Documents folder.
File.write('ios/Dripring/Mac.entitlements', <<~XML)
  <?xml version="1.0" encoding="UTF-8"?>
  <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
  <plist version="1.0"><dict>
    <key>com.apple.security.app-sandbox</key><true/>
    <key>com.apple.security.network.client</key><true/>
    <key>com.apple.security.network.server</key><true/>
    <key>com.apple.security.device.audio-input</key><true/>
    <key>com.apple.security.files.user-selected.read-write</key><true/>
    <key>com.apple.security.files.downloads.read-write</key><true/>
  </dict></plist>
XML

info = 'ios/Dripring/Info.plist'
plist = Xcodeproj::Plist.read_from_path(info)
plist.delete('LSRequiresIPhoneOS')
plist.delete('UIRequiredDeviceCapabilities')
plist['LSMinimumSystemVersion'] = '$(MACOSX_DEPLOYMENT_TARGET)'
plist['LSApplicationCategoryType'] = 'public.app-category.music'
all = %w[Portrait PortraitUpsideDown LandscapeLeft LandscapeRight].map { |o| "UIInterfaceOrientation#{o}" }
plist['UISupportedInterfaceOrientations'] = all
plist['UISupportedInterfaceOrientations~ipad'] = all
Xcodeproj::Plist.write_to_path(plist, info)

project = Xcodeproj::Project.open('ios/Dripring.xcodeproj')
project.targets.each do |t|
  t.build_configurations.each do |c|
    c.build_settings.merge!(
      'SUPPORTS_MACCATALYST' => 'YES', 'DERIVE_MACCATALYST_PRODUCT_BUNDLE_IDENTIFIER' => 'NO',
      'TARGETED_DEVICE_FAMILY' => '1,2,6', # 6: drawn at the Mac's own scale, not an iPad shrunk to 77%
      'MACOSX_DEPLOYMENT_TARGET' => '14.0', 'CODE_SIGN_ENTITLEMENTS[sdk=macosx*]' => 'Dripring/Mac.entitlements',
      'CODE_SIGN_IDENTITY[sdk=macosx*]' => '-', 'ENABLE_USER_SCRIPT_SANDBOXING' => 'NO',
    )
  end
end
project.save
