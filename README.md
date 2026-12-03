<p align="center">
  <img src="assets/app-logo.png" width="112" alt="MyAL Client app icon" />
</p>

<h1 align="center">MyAL</h1>

<p align="center">
  An open source mobile companion for your MyAnimeList anime and manga library.
  <br />
  Browse, track progress, discover new series, and keep up with your profile.
</p>

<p align="center">
  <a href="https://github.com/Codescorpio14/MyAL-client/releases/latest">
    <img src="https://img.shields.io/github/v/release/Codescorpio14/MyAL-client?label=Latest%20release" alt="Latest GitHub release" />
  </a>
  <a href="https://github.com/Codescorpio14/MyAL-client/actions/workflows/android-apk-release.yml">
    <img src="https://img.shields.io/github/actions/workflow/status/Codescorpio14/MyAL-client/android-apk-release.yml?label=Android%20build" alt="Android release build status" />
  </a>
  <img src="https://img.shields.io/badge/Platform-Android-3DDC84?logo=android&logoColor=white" alt="Android" />
  <img src="https://img.shields.io/badge/Expo-SDK%2057-4630EB?logo=expo&logoColor=white" alt="Expo SDK 57" />
  <a href="./LICENSE">
    <img src="https://img.shields.io/github/license/Codescorpio14/MyAL-client" alt="GNU GPL v3.0 License" />
  </a>
</p>

<p align="center">
  <a href="#what-you-can-do">Features</a> &bull;
  <a href="#screenshots">Screenshots</a> &bull;
  <a href="#get-the-app">Download</a> &bull;
  <a href="#build-from-source">Build from source</a> &bull;
  <a href="#data-and-limitations">Data and limitations</a> &bull;
  <a href="#contributing">Contributing</a>
</p>

> **Beta software:** MyAL Client is under active development. Some areas may
> be incomplete or depend on MyAnimeList and third-party service availability.
> Please report reproducible problems through
> [GitHub Issues](https://github.com/Codescorpio14/MyAL-client/issues).

## Screenshots

<p align="center">
  <img src="assets/screenshots.jpg" alt="MyAL Client anime, calendar, and profile screens" width="100%" />
</p>

## What you can do

### Track your library

- Browse your anime and manga lists and update status, score, progress, dates,
  tags, and rewatch/reread state.
- Sort and filter lists, switch between card layouts, and choose a preferred
  list start page.
- Use search to find anime, manga, characters, and other supported results.
- See series information, episodes, cast and staff, reviews, recommendations,
  related titles, and promotional videos where available.

### Find something new

- Explore seasonal anime and top anime or manga lists.
- Browse discovery shelves and personalized or title-based recommendations.
- Find anime by genre or studio, and browse manga titles adapted into anime.
- Check the airing calendar, including your schedule and episode countdowns.

### Keep up with your account

- View your MAL profile, statistics, favorites, friends, and recent activity.
- Review your watch/read history grouped by title.
- Open supported community areas such as articles, forums, clubs, messages,
  and account notifications.
- Sign in with MyAnimeList to access account-specific lists and pages.

### Make it yours

- Choose light or dark mode and an accent color.
- Adjust list, calendar, title, refresh, and local-cache preferences.
- Clear cached content without clearing your account or app settings.
- Optionally check GitHub for new releases. Checks run when the app launches or
  returns to the foreground; update notices can be dismissed while you keep
  using the app.

## Get the app

Download the latest Android APK from
[GitHub Releases](https://github.com/Codescorpio14/MyAL-client/releases/latest).
Release downloads are signed APKs published by the repository's Android
release workflow.

## Build from source

### Requirements

- Node.js 22
- npm
- For a native Android run: Android Studio and a configured Android SDK

### Start the Expo development server

```sh
git clone https://github.com/Codescorpio14/MyAL-client.git
cd MyAL-client
npm ci
npx expo start
```

Follow the Expo CLI instructions to open the project on a device or emulator.
To build and run a native Android development app, configure the Android SDK
and run:

```sh
npx expo run:android
```

Before submitting changes, run the project checks:

```sh
npm run check
npx expo export --platform android
```

### Android release builds

The GitHub Actions workflow builds and publishes a signed APK when a GitHub
Release is published. Its tag must match the package version in
`package.json`, prefixed with `v` (for example, `v0.9.0-release`). Release
signing secrets must be configured in the repository for the workflow to
succeed.

## Data and limitations

- MyAnimeList's official API is used for account authorization and library
  access and updates.
- Anime and manga discovery and details use the Tenrai API.
- Some profile and community information is read from MyAnimeList web pages.
  Those pages can change, so parsing may occasionally need maintenance.
- Push notifications are not currently supported. The app's update checker
  checks while the app is active; mobile operating systems may pause network
  work while it is backgrounded. Updates are opened from GitHub and are not
  installed automatically.
- MyAL Client is an unofficial community project and is not affiliated with or
  endorsed by MyAnimeList.

## Contributing

MyAl-Client is an open-source project, and contributions are welcome and greatly appreciated. The app is still in beta and has unfinished features, so help with bug fixes, testing, documentation, accessibility, and completing missing features is especially valuable. Contributions help me finish and maintain the project for everyone.

1. Fork the [repository](https://github.com/Codescorpio14/MyAL-client) and
   create a branch for your change.
2. Install dependencies with `npm ci`.
3. Make and test your change. Run `npm run check`; for Android-facing changes,
   also run `npx expo export --platform android`.
4. Open a pull request with a concise summary and the checks you ran. For
   larger changes, discussing the idea in an issue first can help.

Never include account credentials, signing keys, or other secrets in a commit.
Report bugs through the
[issue tracker](https://github.com/Codescorpio14/MyAL-client/issues).

## License

MyAL Client is distributed under the
[GNU General Public License v3.0](./LICENSE), in keeping with the license of
the legacy MALClient project on which this port is based. Third-party
dependencies and assets remain subject to their own licenses.
