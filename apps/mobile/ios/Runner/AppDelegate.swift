import Flutter
import UIKit

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  private let secureScreen = SecureScreen()

  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)
    if let registrar = engineBridge.pluginRegistry.registrar(forPlugin: "MunaxaSecureScreen") {
      secureScreen.listen(on: registrar.messenger())
    }
  }
}

/// "munaxa/secure_screen", the iPhone side of what MainActivity does on Android with FLAG_SECURE.
///
/// While a screen that shows pay is open, the app covers itself in the brand colour when it leaves
/// the foreground (so the app switcher's preview shows no pay) and while the screen is being
/// recorded or mirrored. iOS lets no app block a still screenshot, so that one gap stays.
final class SecureScreen {
  private var secure = false
  private var cover: UIView?

  func listen(on messenger: FlutterBinaryMessenger) {
    let channel = FlutterMethodChannel(name: "munaxa/secure_screen", binaryMessenger: messenger)
    channel.setMethodCallHandler { [weak self] call, result in
      guard let self = self, call.method == "secure" else {
        result(FlutterMethodNotImplemented)
        return
      }
      self.secure = (call.arguments as? Bool) == true
      self.refresh(leaving: false)
      result(nil)
    }
    let center = NotificationCenter.default
    center.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in
      self?.refresh(leaving: true)
    }
    center.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
      self?.refresh(leaving: false)
    }
    center.addObserver(forName: UIScreen.capturedDidChangeNotification, object: nil, queue: .main) { [weak self] _ in
      self?.refresh(leaving: false)
    }
  }

  private func refresh(leaving: Bool) {
    let window = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap { $0.windows }
      .first { $0.isKeyWindow }
    let captured = window?.windowScene?.screen.isCaptured ?? false
    if secure && (leaving || captured), let window = window {
      if cover == nil {
        let view = UIView(frame: window.bounds)
        view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        // Munaxa Work brand, #6E1E43 (Palette.brand), as on the app icon.
        view.backgroundColor = UIColor(red: 110 / 255, green: 30 / 255, blue: 67 / 255, alpha: 1)
        window.addSubview(view)
        cover = view
      }
    } else {
      cover?.removeFromSuperview()
      cover = nil
    }
  }
}
