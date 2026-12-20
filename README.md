<h1><img src="platform/web/logo.svg" width="48" align="center" alt=""> CatBox</h1>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-dark.png">
  <img alt="CatBox: a trip chat with its itinerary page" src="docs/images/hero.png">
</picture>

**One agent to rule 'em all.** Switch seamlessly between Antigravity, Claude Code, Codex, or any ACP agent anytime, on desktop or mobile. Free and open source (MIT), no registration required, and you are in total control. Works on macOS and Windows (Linux runs in the browser).

**CatBox is built on the idea that chat is software.** You define what CatBox does: every conversation with AI is its own app, and you can even modify CatBox itself right inside a chat.

## Quick start

Just send this to your usual CLI agent:

> Install github.com/guigulaoshi/catbox on my computer and make sure it works.

Once installed, it's a regular desktop app (available for both Mac and Windows). Just open it and start using it. Want to connect remotely from your phone? Just ask CatBox on your computer. You'll need at least one signed-in CLI agent installed (Antigravity CLI, Claude Code CLI, or Codex CLI).

## Switch agents mid-chat

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/switch-dark.png">
  <img alt="Pick any agent, model and effort, with quota left at a glance" src="docs/images/switch.png">
</picture>

Hit a usage limit on Antigravity, or want Claude to take a second look? No need to start over. Just switch right at the bottom of the current chat. CatBox automatically puts together a handoff so the next agent picks up right where the last one left off.

## Every chat comes with its own UI

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/apps-dark.png">
  <img alt="A video chat with its own timeline editor" src="docs/images/apps.png">
</picture>

Plan a trip and you get an itinerary page with a route map right next to the chat; edit a video and you get a draggable timeline; make printable play props and you get a live print preview with one-click printing. The interface refreshes live while your agent works, and scheduled tasks keep running on time even when you're away from your desk.

Here are three ready-to-use templates to try:

- **[TravelCat](https://github.com/guigulaoshi/travelcat)**: Tell it where and when you're going, and it builds a mobile-friendly trip page with day-by-day route maps, booking QR codes, a packing list, and a budget.
- **[CupCat](https://github.com/guigulaoshi/cupcat)**: A one-person video studio. Edit by chatting, record with a teleprompter, multistream to six platforms at once with a unified chat feed, and see all your analytics on one page.
- **[CatMoney](https://github.com/guigulaoshi/catmoney)**: Printable play money for kids. Pick the denominations and bank name, get a properly aligned double-sided PDF, print, and cut.

Want to install all three at once? Just tell CatBox:

> Install github.com/guigulaoshi/travelcat, github.com/guigulaoshi/cupcat and github.com/guigulaoshi/catmoney into my CatBox.

## Access from your phone or any browser

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/phone-dark.png">
  <img alt="Your chats, a trip chat and its itinerary, on a phone" src="docs/images/phone.png">
</picture>

The desktop app is a server running on your own computer. As long as CatBox is open, you can access it from your phone or any browser. Pair once over [Tailscale](https://tailscale.com) and keep using it from anywhere, with no sign-up needed. One phone can connect to multiple computers (like a Mac at home and a Windows PC at work). Android has a dedicated app (just ask CatBox to install it for you), and iPhone, iPad, or another computer can open it straight in the browser.

## Customize it however you like

CatBox is small by design and written so agents can easily reshape it, including CatBox itself. Want a new tab, a custom template, or a different layout? Just ask in the CatBox chat. It edits the code, tests everything on a separate staging copy first, and only switches you over once it works.

[Install guide](INSTALL.md) · [Design](docs/design.md) · [简体中文](README.zh.md) · [MIT License](LICENSE)
