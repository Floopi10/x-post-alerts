# X Post Alerts

Pick a few people on X. When one of them posts, you get a notification and the post lands in your Obsidian vault. You don't sign in and you don't need an API key.

![Mockup of the feed and a saved note, with made-up posts](media/feed.png)

It's for the handful of accounts you can't afford to miss: people you reply to early, competitors, founders you want to talk to, sources you quote later.

## Use it

1. Click the bell in the left ribbon.
2. Type a handle or paste a profile link and press **Watch**.
3. That's it. Posts published from now on show up in the feed.

Each post has **Open**, **Reply** and **Quote**, which open X in your browser. Every author also gets a note in the `X Alerts` folder with full texts, quoted posts and images, newest first. You can write your own lines at the top of that note, and they stay there.

In settings you can change how often it checks (every 5 minutes by default, 1 at the fastest), keep only posts with certain words, include reposts, or turn notes and notifications off.

## What to expect

- In a short test on news accounts, new posts were readable 3 to 19 seconds after publishing. Your delay is mostly the check interval you choose.
- It works while Obsidian is open. X shows about five latest posts to visitors, so after a longer break you get the most recent ones, not everything.
- Replies and private accounts are not covered.
- Desktop only, Obsidian 1.8 or newer.

## How it works, and the risk

The plugin loads the public profile page, the same one anyone sees without an account, and reads the posts in it. For each new post it asks [fxtwitter.com](https://github.com/FxEmbed/FxEmbed), a free public mirror, for the full text and media. Only the post id is sent. Images in notes load from X. There is no server of mine and no tracking.

X's terms restrict automated reading. No account is involved, so there is none to ban, but X can slow down or block requests from your network. The plugin checks authors one at a time and backs off when X asks it to. X also changes its pages, so if an author shows an error for long, open an issue.

## Install

It is not in the community plugin list yet.

**With BRAT**

1. Install [BRAT](https://github.com/TfTHacker/obsidian42-brat) from Community plugins.
2. Run "BRAT: Add a beta plugin" and paste `Floopi10/x-post-alerts`.

**By hand**

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/Floopi10/x-post-alerts/releases/latest).
2. Put them in `<your vault>/.obsidian/plugins/x-post-alerts/`.
3. Turn the plugin on in Settings, Community plugins.

## Build it yourself

```bash
npm install
npm test
npm run build
```

The built plugin lands in `dist/`.

## License

MIT. Made by [@fluixoo](https://x.com/fluixoo). Not affiliated with X or Obsidian.
