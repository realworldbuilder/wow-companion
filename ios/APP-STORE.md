# Sending the iPhone app to App Review

Checked against Apple's pages on 30 December 2026. Sources are at the end.

## What is in the code

| Apple asks for | Where |
|---|---|
| Works for a reviewer with no account (2.1) | "Look around first" on the first screen: the demo character |
| Privacy policy linked in the app (5.1.1(i)) | first screen and Settings, to `site/privacy.html` |
| Deletion inside the app (5.1.1(v)) | Settings, "Delete everything stored online" |
| Privacy manifests, required-reason APIs | `Companion/PrivacyInfo.xcprivacy`, `Widget/PrivacyInfo.xcprivacy` |
| https, with narrow exceptions | `NSAppTransportSecurity` in `project.yml` |
| Export compliance | `ITSAppUsesNonExemptEncryption: false` |

## Only the account holder can do these

1. **Create the app record** in App Store Connect; there is none yet, and only the account holder can. The name is
   **altstar** (Blizzard's own app is "WoW Companion", and "WoW" is its trademark, 5.2.1). The bundle ID is
   `<prefix>.altstar`; Apple does not let it change after the first upload. The subtitle holds 30 characters, so the
   tagline "a little piece of another world." (32) has to be shortened, for example "a piece of another world". Search the
   trademark registers for altstar first: that has not been done.
2. **Decide on the game art.** The app shows Blizzard's icons (from Wowhead) and character renders. Apple can ask for
   proof that you may use them (5.2.1, 5.2.2). Read Blizzard's and Wowhead's terms before submitting.
3. **Deploy the hub** from the merged code, open it on a phone and check that code `DEMO` shows the demo character. It has to
   stay up during review.
4. **Merge the privacy page** so the public address matches the app.
5. **Upload** with Xcode 26 or later: `./testflight.sh --store` (add `--check` first to sign without uploading). Try that build from TestFlight on a phone that has never
   had the app: demo, pair by code, widget, delete.
6. **App Store Connect, App Information:** category, age rating questions, content rights (it shows third-party content),
   EU trader status.
7. **App Privacy:** User ID, Gameplay Content, and Photos or Videos (screenshots, only if the player turns them on). For
   each: linked to the user, app functionality only, not used for tracking. Privacy policy address:
   `https://realworldbuilder.github.io/wow-companion/privacy.html`.
8. **Listing:** description, keywords, support address, 6.9-inch iPhone screenshots (the demo character works), price,
   countries.
9. **App Review notes** (below), a contact name, phone number and email. Then submit.

## Review notes to paste

> The app shows a World of Warcraft player's own characters. No sign-in is needed: on the first screen tap "Look around
> first" to open a demo character with every feature. (Typing the code DEMO is not needed.)
>
> Players connect with a one-time code from our free, open-source program on the computer they play on. There is no email or
> password. Settings > Delete everything stored online erases the account and its data at once.
>
> Players can instead enter the address of their own computer. That is why the app asks for local network access and allows
> http to private addresses only. The hosted service is https.
>
> We are not affiliated with Blizzard Entertainment.

## Sources

[Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) ·
[Account deletion](https://developer.apple.com/support/offering-account-deletion-in-your-app/) ·
[Required-reason APIs](https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api) ·
[Privacy manifests](https://developer.apple.com/documentation/bundleresources/describing-data-use-in-privacy-manifests) ·
[App privacy details](https://developer.apple.com/app-store/app-privacy-details/) ·
[Local networking](https://developer.apple.com/documentation/bundleresources/information-property-list/nsapptransportsecurity/nsallowslocalnetworking) ·
[Upcoming requirements](https://developer.apple.com/support/upcoming-requirements/) ·
[Blizzard's WoW Companion](https://apps.apple.com/au/app/wow-companion/id1125608061) ·
[D1 recovery copies](https://developers.cloudflare.com/d1/reference/time-travel/)
