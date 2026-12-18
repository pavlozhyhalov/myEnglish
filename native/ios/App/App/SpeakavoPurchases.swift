import Foundation
import StoreKit
import UIKit
import UserNotifications
import Capacitor

// Покупки App Store (StoreKit 2), 2026-11-30. JS: window.Capacitor.Plugins.SpeakavoPurchases (js/premium.js).
// Пристрій лише передає підписану Apple транзакцію (JWS) — рівень і термін визначає сервер (функція iap, docs/ops/iap.md).
// Транзакцію завершуємо (finish) лише після відповіді сервера: JS викликає finish({transactionId}), коли сервер її прийняв
// або остаточно відхилив. Якщо мережі не було — транзакція лишається незавершеною, і StoreKit віддасть її знову
// (Transaction.updates після запуску, pending()), тож куплене (зокрема «+30 хв») не губиться.
//
//  getProducts({ids})              → {products:[{id, displayPrice, title, period?, trial?, trialDays?}]}  (trial — текст пробного періоду, якщо учень має на нього право)
//  purchase({id, appAccountToken}) → {jws, transactionId, productId} | {pending:true}; скасування — reject з кодом "cancelled"
//  restore()                       → {transactions:[{jws, transactionId, productId}]} (AppStore.sync + чинні підписки); закрите вікно Apple ID — reject "cancelled"
//  pending()                       → {transactions:[…]} незавершені транзакції
//  finish({transactionId})         → {finished}
//  manage()                        → {shown} — системне вікно «Керувати підписками» поверх застосунку (StoreKit, iOS 15+)
//  подія "transaction"             → {jws, transactionId, productId} (продовження, покупка на іншому пристрої, повернення…)
@objc(SpeakavoPurchasesPlugin)
public class SpeakavoPurchasesPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SpeakavoPurchasesPlugin"
    public let jsName = "SpeakavoPurchases"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getProducts", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pending", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "finish", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "manage", returnType: CAPPluginReturnPromise)
    ]

    private var updatesTask: Task<Void, Never>?

    override public func load() {
        // слухати якомога раніше: Apple радить запускати слухача одразу після старту застосунку
        updatesTask = Task.detached { [weak self] in
            for await result in StoreKit.Transaction.updates {
                guard let self = self else { return }
                let data = self.payload(result)
                DispatchQueue.main.async {
                    self.notifyListeners("transaction", data: data, retainUntilConsumed: true)
                }
            }
        }
    }

    deinit {
        updatesTask?.cancel()
    }

    private func payload(_ result: VerificationResult<StoreKit.Transaction>) -> [String: Any] {
        var data: [String: Any] = ["jws": result.jwsRepresentation]
        switch result {
        case .verified(let transaction), .unverified(let transaction, _):
            data["transactionId"] = String(transaction.id)
            data["productId"] = transaction.productID
        }
        return data
    }

    private static func isCancel(_ error: Error) -> Bool {
        if case StoreKitError.userCancelled = error { return true }
        return false
    }

    private static func periodText(_ period: Product.SubscriptionPeriod) -> String {
        var components = DateComponents()
        let formatter = DateComponentsFormatter()
        formatter.unitsStyle = .full
        formatter.maximumUnitCount = 1
        switch period.unit {
        case .week:
            components.day = period.value * 7
            formatter.allowedUnits = [.day]
        case .month:
            components.month = period.value
            formatter.allowedUnits = [.month]
        case .year:
            components.year = period.value
            formatter.allowedUnits = [.year]
        default:
            components.day = period.value
            formatter.allowedUnits = [.day]
        }
        return formatter.string(from: components) ?? ""
    }

    private static func days(_ period: Product.SubscriptionPeriod) -> Int {
        switch period.unit {
        case .week: return period.value * 7
        case .month: return period.value * 30
        case .year: return period.value * 365
        default: return period.value
        }
    }

    private static func unitName(_ period: Product.SubscriptionPeriod) -> String {
        switch period.unit {
        case .week: return "week"
        case .month: return "month"
        case .year: return "year"
        default: return "day"
        }
    }

    @objc func getProducts(_ call: CAPPluginCall) {
        let ids = call.getArray("ids", String.self) ?? []
        Task {
            do {
                let products = try await Product.products(for: ids)
                var list: [[String: Any]] = []
                for product in products {
                    var item: [String: Any] = ["id": product.id, "displayPrice": product.displayPrice, "title": product.displayName]
                    if let sub = product.subscription {
                        item["period"] = SpeakavoPurchasesPlugin.unitName(sub.subscriptionPeriod)
                        if let offer = sub.introductoryOffer, offer.paymentMode == .freeTrial {
                            let eligible = await sub.isEligibleForIntroOffer
                            if eligible {
                                item["trial"] = SpeakavoPurchasesPlugin.periodText(offer.period)
                                item["trialDays"] = SpeakavoPurchasesPlugin.days(offer.period)
                            }
                        }
                    }
                    list.append(item)
                }
                call.resolve(["products": list])
            } catch {
                call.reject("Products unavailable", "products", error)
            }
        }
    }

    @objc func purchase(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else {
            call.reject("Missing id", "bad_request")
            return
        }
        guard let tokenText = call.getString("appAccountToken"), let token = UUID(uuidString: tokenText) else {
            call.reject("Login required", "need_login")
            return
        }
        Task {
            do {
                guard let product = try await Product.products(for: [id]).first else {
                    call.reject("Unknown product", "unknown_product")
                    return
                }
                let result = try await product.purchase(options: [.appAccountToken(token)])
                switch result {
                case .success(let verification):
                    call.resolve(self.payload(verification))
                case .userCancelled:
                    call.reject("Cancelled", "cancelled")
                case .pending:
                    call.resolve(["pending": true])
                @unknown default:
                    call.reject("Unknown purchase result", "unknown")
                }
            } catch {
                // скасування може прийти й помилкою (StoreKitError.userCancelled) — для JS це те саме «cancelled», без повідомлення про збій
                if SpeakavoPurchasesPlugin.isCancel(error) {
                    call.reject("Cancelled", "cancelled")
                } else {
                    call.reject(error.localizedDescription, "purchase_failed", error)
                }
            }
        }
    }

    @objc func restore(_ call: CAPPluginCall) {
        Task {
            do {
                try await AppStore.sync()
            } catch {
                // учень закрив вікно входу Apple ID — не збій
                if SpeakavoPurchasesPlugin.isCancel(error) {
                    call.reject("Cancelled", "cancelled")
                } else {
                    call.reject(error.localizedDescription, "restore_failed", error)
                }
                return
            }
            var list: [[String: Any]] = []
            for await result in StoreKit.Transaction.currentEntitlements {
                list.append(self.payload(result))
            }
            call.resolve(["transactions": list])
        }
    }

    @objc func pending(_ call: CAPPluginCall) {
        Task {
            var list: [[String: Any]] = []
            for await result in StoreKit.Transaction.unfinished {
                list.append(self.payload(result))
            }
            call.resolve(["transactions": list])
        }
    }

    @objc func finish(_ call: CAPPluginCall) {
        guard let idText = call.getString("transactionId"), let wanted = UInt64(idText) else {
            call.reject("Missing transactionId", "bad_request")
            return
        }
        Task {
            for await result in StoreKit.Transaction.unfinished {
                switch result {
                case .verified(let transaction), .unverified(let transaction, _):
                    if transaction.id == wanted {
                        await transaction.finish()
                        call.resolve(["finished": true])
                        return
                    }
                }
            }
            call.resolve(["finished": false])
        }
    }

    @objc func manage(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard let scene = self.bridge?.viewController?.view.window?.windowScene else {
                call.reject("No window", "manage")
                return
            }
            do {
                try await AppStore.showManageSubscriptions(in: scene)
                call.resolve(["shown": true])
            } catch {
                call.reject("Manage unavailable", "manage", error)
            }
        }
    }
}

/// Цифра на іконці застосунку (власник 2026-12-13: «в додатку є 1 біля дзвіночка, а на ярлику немає»).
/// У WKWebView немає navigator.setAppBadge — JS (js/ui/inbox.js) ставить цифру дзвіночка сюди.
///  set({n}) → {n}; без дозволу сповіщень iOS цифру не показує (дозвіл просить PushNotifications)
@objc(SpeakavoBadgePlugin)
public class SpeakavoBadgePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SpeakavoBadgePlugin"
    public let jsName = "SpeakavoBadge"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise)
    ]

    @objc func set(_ call: CAPPluginCall) {
        let n = max(0, min(999, call.getInt("n") ?? 0))
        if #available(iOS 16.0, *) {
            UNUserNotificationCenter.current().setBadgeCount(n) { error in
                if let error = error { call.reject("Badge failed", "badge", error) } else { call.resolve(["n": n]) }
            }
        } else {
            DispatchQueue.main.async {
                UIApplication.shared.applicationIconBadgeNumber = n
                call.resolve(["n": n])
            }
        }
    }
}

/// Запит оцінки в App Store (2026-12-19). JS: window.Capacitor.Plugins.SpeakavoReview (js/apprating.js).
/// Лише системне вікно Apple (правило 5.6.1): Apple сама вирішує, чи показати його (не частіше 3 разів на рік), результату не повертає.
@objc(SpeakavoReviewPlugin)
public class SpeakavoReviewPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SpeakavoReviewPlugin"
    public let jsName = "SpeakavoReview"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise)
    ]

    @objc func request(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let scene = self.bridge?.viewController?.view.window?.windowScene else { call.reject("no_scene", "no_scene"); return }
            if #available(iOS 16.0, *) {
                AppStore.requestReview(in: scene)
            } else {
                SKStoreReviewController.requestReview(in: scene)
            }
            call.resolve(["requested": true])
        }
    }
}

/// Корінь застосунку: Capacitor + власні модулі (локальні плагіни в Capacitor 8 реєструються екземпляром)
class AppViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(SpeakavoPurchasesPlugin())
        bridge?.registerPluginInstance(SpeakavoBadgePlugin())
        bridge?.registerPluginInstance(SpeakavoAppleSignInPlugin())   // вхід через Apple (SpeakavoAppleSignIn.swift)
        bridge?.registerPluginInstance(SpeakavoReviewPlugin())        // запит оцінки в App Store
    }
}
