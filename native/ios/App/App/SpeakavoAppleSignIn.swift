import Foundation
import AuthenticationServices
import UIKit
import Capacitor

// Вхід через Apple (Sign in with Apple), 2026-12-18. JS: window.Capacitor.Plugins.SpeakavoAppleSignIn (js/appleauth.js).
// Системне вікно Apple → підписаний Apple id_token; акаунт створює/знаходить Supabase (signInWithIdToken, nonce).
// authorizationCode потрібен серверу лише для відкликання токена при видаленні акаунта (App Store 5.1.1(v)).
//
//  signIn({nonce})  → {idToken, authorizationCode, user, email?, givenName?, familyName?}
//                     nonce — SHA-256 (hex) від випадкового рядка; сирий рядок JS передає в Supabase.
//                     Скасування — reject з кодом "cancelled".
@objc(SpeakavoAppleSignInPlugin)
public class SpeakavoAppleSignInPlugin: CAPPlugin, CAPBridgedPlugin, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    public let identifier = "SpeakavoAppleSignInPlugin"
    public let jsName = "SpeakavoAppleSignIn"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "signIn", returnType: CAPPluginReturnPromise)
    ]

    private var pendingCall: CAPPluginCall?

    @objc func signIn(_ call: CAPPluginCall) {
        guard pendingCall == nil else { call.reject("busy", "busy"); return }
        pendingCall = call
        let request = ASAuthorizationAppleIDProvider().createRequest()
        request.requestedScopes = [.fullName, .email]
        if let nonce = call.getString("nonce"), !nonce.isEmpty { request.nonce = nonce }
        DispatchQueue.main.async {
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            controller.performRequests()
        }
    }

    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        return bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let call = pendingCall else { return }
        pendingCall = nil
        guard let cred = authorization.credential as? ASAuthorizationAppleIDCredential,
              let tokenData = cred.identityToken, let token = String(data: tokenData, encoding: .utf8) else {
            call.reject("no token", "failed")
            return
        }
        var data: [String: Any] = ["idToken": token, "user": cred.user]
        if let code = cred.authorizationCode, let s = String(data: code, encoding: .utf8) { data["authorizationCode"] = s }
        if let email = cred.email { data["email"] = email }
        if let given = cred.fullName?.givenName { data["givenName"] = given }
        if let family = cred.fullName?.familyName { data["familyName"] = family }
        call.resolve(data)
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        guard let call = pendingCall else { return }
        pendingCall = nil
        if let e = error as? ASAuthorizationError, e.code == .canceled {
            call.reject("cancelled", "cancelled")
        } else {
            call.reject(error.localizedDescription, "failed")
        }
    }
}
