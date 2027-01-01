# Changelog

## 0.27.4

Faster on TV boxes.

- The guide and the Channels page keep only the rows and cards near the screen mounted, so moving through long lists stays quick.
- Moving focus no longer makes the whole page recalculate its styles.
- Channel logos: the newest ones load first, and a logo that failed is not fetched again.
- Guide: the text on the Watch now / Remind me button is white.
- New setting: a performance meter (frame rate, longest frame, element count, query time) for troubleshooting.

## 0.27.3

Tuned on a real TV.

- The player's panels, menus and guide are darker, so text stays readable over a bright picture.
- TV boxes get larger cards, menus and guide text. Descriptions are readable from the sofa.
- The channel list on TV reaches every channel, not just the nearest ones, and fills the panel to the bottom.
- Channel list: a category filter to the left of the tabs. On TV, press left to open it.
- The player follows the app's accent colour.
- Guide: the focused programme is light glass with an accent frame, and the category row is no longer cut off.
- The focused button in the player's control row has a softer, glass-like look.

## 0.27.2

- TV and computer: with categories set to dropdown, the groups on the Channels page become one button that opens the group list. All, Favourites and Catch-up stay as chips.
- The setting is now called Categories on TV and computer, and covers both the Channels page and the guide in the player.

## 0.27.1

The live player, round two.

- New look on TV, computer and phone: the app's coral instead of blue, lighter type and dark glass behind panels.
- TV controls: playback and sound on the left, tools on the right, with the name of the focused button above it.
- Channels, Matches and Sources are cards. On TV the focused channel opens up with description, progress and what is on next.
- Audio & subtitles and More are menus above the controls, so the picture stays visible.
- The guide in the player is a grid: every channel against a timeline, with categories on top. Up and down keep the time. A channel without programme information can still be started from there.
- On TV, pressing left at the edge of the grid jumps to the categories, and down returns to the same channel.
- Categories in the player guide can be a dropdown on TV and computer (Settings, a scrolling row is the default). On the phone it follows the existing phone setting.
- Phone: Source opens a list instead of jumping to the next source. Audio, Source and More are sheets from the bottom. The guide is a timeline you swipe; one tap selects a programme and the button in the card does the rest.
- Phone, landscape: the same row of controls as on TV, with favourite, lock and leave full screen top right.

## 0.26.16

Phone polish.

- Categories on the phone are a dropdown by default: a button beside the page title in the guide and the library, opening a glass menu. Prefer the old scrolling row? Switch it under Settings → Categories on the phone.
- Library: the Categories button sits inside the search field.
- The playlist categories panel is compact: Save is top right, the other actions are pills, and the list starts right away.
- The film and series categories panel drops its title and puts Movies and Series top right.
- The More menu, the playlist menu, the channel menu and the text prompts are glass.

## 0.26.15

Needs app 0.1.658.

- Guide: history for 1, 3 or 7 days, programme search a week ahead and back, recent searches, a Just started row, icons on guide groups, a smaller preview, guide time shift per channel, and linking a channel to another channel's guide.
- Catch-up for M3U lists, a Replay badge, and watching a live match from the start through the channel's archive. Timeshift can be 2 hours.
- Channels: own channel numbers, channel order, country filter, show only favourites, own group order, tidy channel names, and organising groups and favourites from the phone.
- Player: sleep timer, audio track, subtitles and audio sync saved per channel, picture format per channel, statistics overlay, fixed video quality, previous and next channel in the info bar, Screen off for music channels, format fallback remembered per channel, and an error screen with Try again, Next channel and Other source.
- Locks: PIN for groups and for settings, a lockout after five wrong PINs, and Forgot PIN through the profile's recovery word.
- Playlists: turn lists off, reorder them, update interval, User-Agent per list, and a clear message when an import fails.
- Recordings: delete after 7, 14, 30 or 90 days, or the oldest when space runs out.
- Android TV: favourite and recent channels on the Android TV home screen.
- The side rail shows names on the focused item, and opens Music when the Music plugin is on.

## 0.26.13

- Phone: tapping the small player outside Live TV now takes you back to the channel with its controls, also when Home is your start view.
- Phone: Back closes the channel again. Only the picture-in-picture button shrinks it to the small player.

## 0.26.12

- Phone: the small player no longer goes black when the channel restarts its stream.
- Phone: the small player stays where you drop it instead of snapping to a corner.
- A channel that never gets a picture over HLS now switches to TS after one retry (about 20 seconds instead of a minute).

## 0.26.11

- Phone: the small player can now follow you out of Live TV and be dragged to any corner, on apps that support it (0.1.654 and later). Its controls sit in a bar under the picture. On older apps it stays inside Live TV as before.
- Playlists: upload an M3U file instead of a URL (needs app 0.1.654).
- When a playlist could not be fetched, the empty Live TV view now shows the error and a Try again button instead of "No channels yet".

## 0.26.10

- Phone: the small player stays inside Live TV again for now. Playing it over the rest of the app flickered and needs an app update to work properly.

## 0.26.9

- Phone: fixed the app's home page going black while the small player played outside Live TV, and the video getting hidden behind rows when scrolling.

## 0.26.8

- Phone: the small player keeps playing when you leave Live TV, so you can browse the rest of the app. Tap it to go back to Live TV in full screen, or ✕ to stop. Starting a movie or episode closes it.

## 0.26.7

- Phone: the picture-in-picture button in the player now shrinks the channel to the small player inside the app, so you can keep browsing. Leaving the app with the home gesture still opens Android's picture-in-picture window.

## 0.26.6

- Phone: going back from a channel shrinks it to a small player above the tab bar, so you can browse channels and the guide while it keeps playing. Tap it to go full screen again, or ✕ to stop.

## 0.26.5

- Timeline: the guide shows up as soon as it has finished importing, instead of staying empty for a few minutes after the first setup.
- Timeline: programme names stay visible next to the channel column, also for a programme that started before the visible part.
- Phone: the "Preparing films & series" page no longer sits under the status bar.

## 0.26.4

- Tablets and DeX: Live TV no longer runs under Android's taskbar, so the strip with Watch now at the bottom of the guide is fully visible.

## 0.26.3

- Phone: the tab bar, the bottom sheets and the info under the player no longer sit under Android's navigation buttons (three-button navigation on Android 15).

## 0.26.2

- Player: a channel started from a category on the Channels tab gets that category's channels in the list under the video and on channel up/down, as from the guide. Switching channel in the player keeps the category.

## 0.26.1

- Phone guide: the chosen category stays chosen. It went back to All when the view was rebuilt — switching between Now and Timeline, or closing the player after watching in landscape.
- Player: opened from the guide, the channel list under the video and channel up/down stay within the chosen category. Opened from search or the hub, it is the whole list as before.

## 0.26.0

- Channels: a genre row under the categories — Sport, Movies, Series, News, Kids, Documentaries, Music and Entertainment, showing only the genres on now. A genre filters the chosen category; tapping it again releases it. The genre comes from the guide when it has one, from the match detection for sport, and otherwise from the channel's category in the open iptv-org channel registry (fetched at most once a week). On TV the remote goes categories → genres → rows.
- Live TV settings: "Genre row" turns the row off.
- Computer: the category and genre rows scroll sideways with the mouse wheel.
- Phone: a series or film without a backdrop no longer covers the back arrow, and the backdrop starts below the status bar.

## 0.25.2

- Phone player: the channel name and the favourite heart now sit above the video, with room for the status bar and camera cut-out. Audio, Guide and Info are three buttons that fill the row under the video; the picture quality is a small tag next to the channel name. The channel list starts much higher up.
- The programme title no longer collapses to nothing under a long channel list, and a channel without programme information does not repeat its name as a title.
- The channel list under the player is tighter, and a channel without programme information no longer shows "No programme information".

## 0.25.1

- Sport: no kick-off notice for a replay of a match that was shown live on an earlier day. A broadcast without the live marker of a followed match that has already been shown live (within the last five days) now counts as a replay, also when the guide does not say so. Same for automatic recordings.

## 0.25.0

- Channels: a new row, Recently added, shows the ten newest channels from your provider. Channels added since the last update carry a New tag for a week. The row works with Xtream accounts (and M3U lists from an Xtream panel); it can be moved or hidden under Appearance → rows. On the phone it is a section under Favourites.
- Playlists older than a day are updated in the background a minute after Live TV opens, never while a channel is playing. For Xtream only the channels are fetched, not the film and series catalogue.

## 0.23.1

- Phone and web: choosing a playlist in the playlist menu on the Channels page now works. Before, the choice was saved but the page stayed on "All playlists".

## 0.23.0

Needs Lumovi 0.1.644.

- Live buffer: a new setting with Fast start, Stable and Extra stable. Stable and Extra stable collect 6 or 12 seconds before playback carries on after a stop, which gives fewer stops when the provider sends a channel slower than it plays. The picture is then a few seconds behind the broadcast. Applies to TS streams, on desktop and Android.
- When a channel keeps stopping and there is no other source to switch to, the player suggests the stable buffer. During a stop on desktop it shows how much of the buffer has been filled.
- Android: a channel that the provider cuts off, or that loses its connection, reconnects by itself instead of standing still. A dead connection is noticed after 15 seconds instead of two minutes.
- Profiles: "Use as library" and the category question under Content only list the current profile's own playlists.

## 0.22.2

- Profiles: the library (films and series), categories, channel search and Sport also stay within the current profile's own playlists. Needs Lumovi 0.1.643; older versions keep working as before.

## 0.22.1

- Profiles: "All playlists" and programme search only show channels from the current profile's own playlists. A new profile without playlists no longer sees another profile's channels.

## 0.21.0

- Pause live TV on Android (phones and TV boxes with the built-in engine): with Settings → Recording → Pause live TV on this device turned on, the app keeps a local copy of the channel while you watch (15, 30 or 60 minutes). Pausing continues where the picture stopped; -30/+30 and Go live work in the player, on the phone as a row under the controls. One connection at your provider as before, and the channel starts as fast as before. A pause longer than the buffer continues from the oldest point. Off by default on Android. Needs Lumio 0.1.641.
- Settings → Recording shows the same rows everywhere (desktop card, the app's TV settings and Live TV's own settings): keep free and free space are now on TV and phone too. On Android there is one Pause live TV row, bound to this device.
- Recording on a box that is already under the keep-free margin is refused up front with the free and kept figures next to the button, instead of a "disk full" entry with nothing to play. Android keeps 1 GB free by default.
- The timeshift timeline on Android appears as soon as the buffer has content (polled every 2 s until then), not at the next 15-second heartbeat.

## 0.20.0

- Record channels. A Record button in the channel player records what is on until the programme ends (three hours without a guide, or until you stop it). Hold OK on a programme in the guide, search or a channel page and choose Record: the recording starts by itself when the programme begins, with the margins you choose, even if the app was restarted in between.
- Recordings in the side menu (and in the phone's More sheet): ongoing, scheduled, finished and failed recordings; OK plays a recording (also while it is still being recorded), hold OK stops, cancels or deletes it.
- Settings → Recording: on/off, folder (Mac and Windows), keep free, start early, end late, and notices when a recording starts, finishes or fails.
- Pause live TV: a paused channel continues where you paused it, and a timeline in the player lets you move back and forward within the buffer (15, 30 or 60 minutes, Settings → Recording), with 30 s jumps and Go live. Mac, Windows and TV boxes with the mpv engine; phones with the built-in engine keep today's behaviour.
- A recording counts as one connection at your provider, like a channel you watch, and the app has to be running while it records. Needs Lumio 0.1.641.

## 0.19.2

- Guide alerts: save a word ("Allsvenskan", "Bond") and Lumio reminds you before every matching programme on any channel, and tells you when a new one turns up in the guide. Add words under Live TV settings → Guide alerts, or hold OK on a programme and choose Alert me. Words are matched in programme titles and, as whole words, in descriptions.
- Reminders arrive as system notifications on Android and open the channel when tapped.
- Needs Lumio 0.1.640.

## 0.17.13

- Sport: a match linked to a fixture shows the official kickoff, not the start of the channel's broadcast (pre-match coverage made a 22:00 game read 21:40).

## 0.17.12

- New programme guide on TV and desktop: Now/Next/Later, Timeline and Channel list as modes, a hero band with programme art (from the guide or a TMDb title match), categories as a column or chips, and OK / hold OK acting on the programme. The old grid, the Now/Next banner and the timeline zoom are gone.
- Channels comes in two layouts, chosen in Settings → Appearance: Classic — today's hub in the new design — and Experience (the default): an ambient background, a hero with a live preview, category chips and rows for Continue watching, On now, Your channels, Starting soon, Live sport and Explore.
- Rows on Channels: hide and reorder the built-in rows, and turn your own channel lists into rows of their own.
- Hide and rename single channels. Renamed channels keep their programme guide; hidden ones stay out of history.
- Appearance: pick the background and the menu/card colours (with reset), hero tint on or off, pure black on TV. Hide the side menu on TV (left at the edge slides it in), and Live TV's Home gets its own "Hide the first row" setting, separate from the app's.
- Search: results as guide rows; channel and programme hits open the new guide on the channel; voice search with the remote's Search key.
- Remote button mapping with short press and hold, one action per held key, and Android's Back works in the TV shell.
- Sport: the feed as tabs on TV and desktop, a matchday view with a sticky header, three lanes per league and a ten-hour window, My teams and match cards in TV-sized type, accent-coloured selections.
- Faster on weak boxes: guide rows and Experience cards re-render only where focus moves, no backdrop blur on Home chips, logo URLs cached, date formatting reused.
- Phone (couch mode) follows Live TV's background and card colours.

## 0.17.11

- Channel logos no longer disappear: after a while in Live TV, logos could stop loading for the rest of the session and every channel showed an empty box. They now keep loading as you browse.

## 0.17.10

- Add a playlist with your phone: on the TV, Playlists → Add with your phone shows a QR code. Scan it on a phone on the same network and type the M3U address or the Xtream server, username and password there; the TV adds the playlist. No more typing a password with the remote. Requires Lumio 0.1.637; older apps keep the remote keyboard.

## 0.17.9

- How to: a new tab in Live TV settings explains what you can do and where — favourites and their order, your own lists, tidying categories, the guide time shift, Multiview and Sport.
- Multiview can go full screen: the tiles fill the screen, Back leaves it.
- Evening plan: tick any match to plan your evening, also one without a channel yet; its reminder is set when a channel shows it.
- NFL and MLB get free scores, and Sport has an Other chip for them.

## 0.17.7

- Guide time shift: if the whole programme guide is hours off (common when an IPTV provider labels its times with the wrong time zone), Settings → Programme guide → Guide time shift moves every programme by up to ±12 hours in half-hour steps. It applies to the guide, Now & Next, search, reminders, catch-up and Sport. Works with the current Lumio app.

## 0.17.6

- Evening plan: a match that is only in the results (not on any of your channels) shows "No channel" instead of a checkbox that did nothing. Reminders still work for every match on a channel.

## 0.17.5

- Sport no longer freezes on TV boxes without a sport key. Free scores from ESPN are fetched only for the leagues in your guide and the ones you follow (otherwise the biggest leagues), yesterday and tomorrow only when you step to them, and the page redraws once per update instead of once per league.

## 0.17.4

- Home no longer gets stuck on "Film & series are being prepared". The film and series library is built per playlist and tried again if a build was interrupted (app closed, TV box asleep, network error), a newly added playlist gets its own build, and choosing categories starts it right away. Home now says what it is waiting for: categories to choose, a playlist without films or series, the catalogue still downloading, or a retry.

## 0.17.3

- Choose movie and series categories before anything is downloaded: a new playlist waits for the choice, and with Lumio 0.1.635 or later only the chosen categories are fetched from the provider.

## 0.17.2

- Movie and series categories can be merged like the live categories: Merge into…, mark two or more categories of the same kind, and name them. The Library shows them as one category with all their titles. A merged category is split again with OK.
- The category panels have a back arrow before the title, so there is a visible way back to the previous panel.

## 0.17.1

- The movie and series categories can now be reached from the playlist's Categories dialog, where the live categories are, through a new Movie and series categories entry.

## 0.17.0

- Choose which movie and series categories to include from an Xtream playlist. The picker has a Movies and a Series tab with the number of titles per category, and opens from the Library view, Settings → Content, the library card in desktop settings and the TV settings rows.
- Categories you leave out are hidden in the Library view, its category list and search, and are never added to your Lumio library. Changing the choice later updates the library to match.
- A newly added playlist asks for the choice once its movies and series have arrived ("Choose categories" or "Include all"), and its library is built only after that. Playlists you already have keep everything included, as before.
- The app still downloads the full movie and series list from the provider in the background. Skipping excluded categories at download time comes with a later app version.

## 0.16.8

- Replays shown as replays: a channel re-airing a match from earlier in the week (V Sport with LIVE in the picture, no date in the guide) no longer shows as live. Live TV checks the league's last week at ESPN and shows the replay with the original result, events and stats.

## 0.16.7

- Live scores without a key: football (Champions League, Premier League, LaLiga, Allsvenskan and more), NBA and NHL now get scores, match details and tables from ESPN's open scoreboard. Your own API-Sports, sportapi.ai or TheSportsDB key still goes first, and ESPN takes over when its daily quota runs out. Swedish hockey still needs an API-Sports key. Works with the current Lumio app.
- Match centre: stats and line-ups no longer vanish when the match finishes loading. When the match's own source has none (sportapi.ai), they are filled in from ESPN.

## 0.16.6

- Big playlists stay responsive: the guide's now/next refreshes only the channels whose programme changed, instead of reloading the whole guide every minute. Works with any Lumio version; Lumio 0.1.631 makes it faster still.

## 0.16.5

- Films and series from your playlist stream straight to the player on Android, which gives smoother playback on TV boxes. Subtitle sync, language detection and short skips back keep working. Requires Lumio 0.1.630.

## 0.16.4

- Rename a playlist on the TV and the phone too: Rename sits next to Categories on each playlist. After adding a new playlist, Live TV asks what to call it (skip it to keep the server name). The Xtream account rows use the same names. Requires Lumio 0.1.625.

## 0.16.3

- Give a playlist its own name: open the playlist in Settings and type a name. Two accounts on the same server are no longer two identical rows; without a name they show the account's username, also in the playlist picker. Requires Lumio 0.1.625.

## 0.16.2

- Tidier settings: Playlists, Programme guide, Behaviour, Library, Sport and Display are collapsible sections with a one-line summary. On phones only one section is open at a time; on computers several can be open.
- Each playlist is its own card showing host, type, channels, last update and status, with categories, EPG sources, logos and buttons when expanded. On phones, Server categories and Remove sit in a ⋯ menu, and the buttons no longer run off the screen. Requires Lumio 0.1.625.

## 0.16.1

- Kick-off reminders no longer show twice when your settings sync between devices.
- Couch mode's "Coming up" lists the rest of today's matches, so you can start Tippa (score predictions) for tonight's games earlier. Requires Lumio 0.1.625.

## 0.16.0

- Couch mode follows the sport: when the TV shows a match, the phone gets a Sport tab with score, events, stats and line-ups, a list of what's live now and a mini remote for the channel.
- From the phone you can also run Multiview (tap a tile for its sound, hold to enlarge, drag a match into a tile), get a goal card when a team you follow scores in another match (with a matching notice on the TV), and follow teams and leagues.
- New setting Group order: groups follow the playlist's own order by default, or sort them A–Z or by most channels. Applies to the chip row, the guide, the grid, the phone's group picker and the curation panels.
- On the phone, notices from Live TV (such as "Films and series are being prepared") now show as a small box above the tab bar instead of a tall bubble.
- Spoiler protection: Hide scores in replays (on by default) hides a replay's original result and events on the TV, in the player and on the phone until you choose Show result.
- Predict the match from the phone: everyone on the sofa predicts the score, predictions lock at kick-off, and the points add up to a season. Replays can't be predicted. Requires Lumio 0.1.625.

## 0.15.2

- New settings for the stream switch suggestion: turn off "Suggest another source when the channel stutters", or choose how long to wait before switching automatically (Never, 3, 5, 10 or 15 seconds). With Never, the suggestion stays until you choose Switch now. Requires Lumio 0.1.624.

## 0.15.1

- Smoother live channels when the provider is slow: playback now pauses briefly to refill instead of crawling in slow motion and freezing.
- When a channel keeps stuttering, Live TV offers another source (the match's other channels, or the same channel in another quality) and switches after 5 seconds unless you choose to stay. Requires Lumio 0.1.624.

## 0.15.0

- Home shows films and series from VOD like the rest of the app; the old Home is now called Channels; VOD is indexed automatically the first time. Requires Lumio 0.1.624.

## 0.14.0

- Picture-in-picture on phones: Live TV keeps playing in a small window when you leave the app, with channel switching and play/pause right in the window (Android). On iPhone via the button in the player. Requires Lumio 0.1.622.

## 0.13.2

- The VOD button on a film's detail page shows again when the playlist's login is missing on this profile. Films play straight from the library's own link, so only series still need the login.

## 0.13.1

- Loads again on Lumio 0.1.617. The copy of the plugin that ships inside that app version stopped at startup, so the plugin never appeared; this version replaces it automatically.

## 0.13.0

- Desktop and TV: the side menu is wider and airier, with a label under every icon — Back, Search, Home, Guide, Library, Multiview, Favourites, Settings. A new switch under Settings, **Labels in the side menu**, turns the labels off and brings back the narrow icon-only menu.
- Guide (Now / Next, Grid and Timeline): every channel, programme and Next/Later cell is now its own rounded grey card with a thin border, instead of rows separated by lines. The programme on air is tinted in the accent colour; the selected card is white with dark text. Channel names and the group/quality line are larger and brighter.
- Library on desktop and TV: a **Films / Series** switch at the top of the category column. The column lists only the chosen kind's categories, with *All films* or *All series* first (selected by default). The poster grid has 5 columns on desktop and 4 on TV (was 7 and 5), the category text is larger, and the rating sits as a star badge on the poster. The phone layout is unchanged.

## 0.12.1

- Phone: the library's film and series page is now a scrolling page — the backdrop as a 16:9 image at the top, the details below it, and room left for the tab bar. Before, the landscape backdrop was blown up to fill the portrait screen and the Play row sat behind the tab bar with nothing to scroll. A back button sits over the image. TV and desktop are unchanged.

## 0.12.0

- Library on the phone: a search field right in the library that searches within the selected category (or the whole library on All), and an **All** chip first in the category row, selected by default. On TV, All sits at the top of the category column.
- The phone's Search tab now finds films and series from the VOD library too, not only channels and programmes.

## 0.11.9

- The back arrow at the top of the side rail is now shown on TV as well, so there is always a visible way out of Live TV. It is a focus station like the other rail items and leaves Live TV directly.

## 0.11.8

- Uses much less memory and responds faster to the remote. The plugin no longer carries its own copy of a large UI library it barely used, which made it several megabytes smaller and removed dozens of duplicate keyboard and focus listeners that ran on every key press.
- The page selector under the channel grid is lighter and looks the same as before.

## 0.11.7

- Films & series no longer show every title twice. A playlist whose Xtream login had been added again left its old source behind with the same titles, and "all playlists" counted both. With a single playlist the library now asks for that playlist's source only, and a title that still arrives twice is shown once.
- Picking a category in the library changes the grid again. The repeated titles gave two cards the same key, which made the grid keep its old cards when the category changed.

## 0.11.6

- The Display line now reports heights as well as widths. The reported symptom is a white area below the picture, and that is a height: a line that only measured widths could show the same number in both the healthy and the broken case. It now reads `kropp 1920x1080 to 960x540 x0.5` on a healthy screen, and `kropp 1920x1080 to 1920x1080 xotransformerad` when the page is laid out at full design size inside a smaller box, which is a body twice as tall as the box it sits in and readable straight off a photo.

## 0.11.5

- The Display line now separates the two widths that decide whether the TV scene is healthy, because the single number it reported before could not tell the two apart. On a 960 px screen both a correctly scaled page (1920 design pixels shrunk by 0.5) and a broken one (laid out at 960 with no shrink) measured 960, so a broken screen could be reported as healthy. The line now reads the layout width before the transform and the real scale out of the transform matrix, and a transform that scales by 1 is no longer counted as scaling.
- The plugin reports its own version again. The version in the runtime had been left at 0.11.0 since the 0.11.1 release, so the app was told the wrong version for four releases.

## 0.11.4

- The Display line now reports whether the TV scene is actually scaling the page, not just whether its scale was computed. Both the shrink and the black backdrop hang on the same CSS rule, so when it is not applied the page is laid out at full design size inside a smaller box: everything looks enlarged and the area around it stays unpainted. That matches a Fire TV Cube report whose viewport measured perfectly healthy.

## 0.11.3

- The Display line can now be reached with a remote. A row without an action is an info row and gets no focus station, so 0.11.2 rendered the line but the remote could neither land on it nor scroll down to it. It now carries a Measure again action.

## 0.11.2

- The Display line now also appears in TV mode, which is where it was needed: the TV settings view is a separate page from the desktop cards, so 0.11.1 only showed it on desktop.

## 0.11.1

- Settings → Live TV now shows a Display line with the screen's real measurements. It exists to pin down a report of channels looking zoomed in with a white area below, on a Fire TV Cube: the fault cannot be seen on desktop TV mode or in the Android TV emulator, so it has to be read on the device that shows it. The line says outright whether the page is being drawn against a larger area than the screen displays.

## 0.11.0 — Choose your categories

- Each playlist gets a Categories panel: untick the categories you never watch and merge duplicates ("UK Sport", "Sports UK", "UK Sport HD") into one. Hidden categories disappear everywhere — All, search, the guide — and merged ones replace their originals.
- The panel opens by itself after a new playlist's first import, with Skip. Afterwards it lives under the playlist in settings, on desktop, phone and TV.
- The category menu now lists every category in the playlist with its channel count, instead of the ones that happened to be on screen.
- The Live TV settings page is rebuilt: each playlist is one card with its channels, status, Categories, Update channels / Refetch, Remove (with a confirmation), its EPG sources and the logo choice. M3U and Xtream login sit below as plain rows, then the programme guide status and Use as library.
- Categories is a proper dialog: Mark two or more rows, name the merged category, rename it in place or split it again — the categories come back exactly as they were. Search filters the list only; Cancel discards, Save confirms with a toast.
- Nothing is lost from the old page: an Xtream playlist keeps its server-side category choice (Server categories → Apply & fetch) and the Complete logos action, on desktop, phone and TV.
- On TV the page is rows driven by the remote: a playlist opens as its own view, Categories as the next one, and naming a merged category uses the TV keyboard. Back closes one view at a time and leaves the focus where you came from.

## 0.10.0 — Cleaner channel guide on desktop and TV

- One control row above the guide: source, category, day, Now, the mode
  segment and the clock — nothing else stacked on top of the content.
- Three modes: Grid, Now / Next and Timeline. The old Now/Next · Timeline ·
  Grid · Playlists split is gone on desktop and TV (the LAN/remote web client
  keeps it unchanged).
- Playlist and category are pickers in the control row instead of a
  separate playlists page and a chip strip.
- A permanent detail panel: the selected channel or programme is always
  described in the same place, with Watch now, Remind me and Favourite.
- Grid opens on the current half hour and the now-line is always visible in
  the first quarter of the window.
- Channels without a guide collapse to a single row and sort last, in every
  mode.
- No silent preview player in the guide any more; the channel page keeps its
  preview.
- No TV remnants on desktop: "OK = …" hints and remote-control labels are
  rendered only in TV mode.

## 0.9.0 — The phone in real pixels

- The phone is no longer a scaled-down TV: the host renders it at scale 1 and
  every view has its own phone layout in one column, with a tab bar at the
  bottom and bottom sheets instead of hold menus.
- Home shows one spotlight card, a search field, the favourites strip and
  "Continue watching" — no clock and no icon rail.
- The guide has Now, Timeline and Lists as segments. Timeline is a real
  programme grid with a sticky channel column and a now line; Lists drills
  playlist → category → channels.
- Favourites can be reordered by dragging the handle in edit mode.
- Search uses the system keyboard and finds channels and today's programmes.
- Multiview shows two tiles above each other, with swap and sound per tile.
- The player puts the video on top in portrait; in landscape the controls sit
  in a banner that never overlaps the picture. Rotation follows the device and
  the screen stays awake while playing.
- Requires Lumio 0.1.600 or later.

## 0.6.0

- The redesigned Live TV is now the only Live TV: the same views render on TV,
  desktop and phone. The separate desktop hub, EPG page and channel page are
  gone.
- Mouse and touch are first-class. Hovering a card shows a "…" button for the
  hold menu, right-click and long-press open the same menu, and the icon rail
  has a Back item next to Escape and the edge swipe.
- The channel guide has a fourth mode, **Grid**: the full timeline table, with
  the block overlap fixed and short programmes drawn as marks with a tooltip.
- Live TV's own settings became quick controls that reach everything the app's
  settings reach: custom lists, EPG status per address, the Xtream account with
  its categories, and refresh for one list or all of them — on both surfaces.
- Multiview works on a phone: narrow surfaces show two tiles above each other
  and keep sound, focus and the starting channel when tiles are hidden.
- Phone is "works, small" for now; the layout is not yet redesigned for
  portrait.
- Requires Lumio 0.1.597 or later.

## 0.5.0

- Channels live in the app's own on-disk index instead of plugin storage. The
  plugin keeps list metadata only and loads channels into memory in pages, so
  browser storage quotas stop being the limit.
- The 2 000-channel cap on Xtream panels is gone. A panel is imported by the
  app in one pass, with live progress ("Fetching 12 000 of 17 000 ...").
- EPG is fetched, parsed and served by the app. The plugin holds a compact
  now/next/later snapshot and asks for a schedule window when a view needs
  one; the plugin's own XMLTV cache is gone.
- Existing lists are migrated automatically on first start: embedded channels
  are written to the index, the lists are rewritten without them and the old
  channel caches are removed.
- Settings transfer between devices no longer carries channel payloads. A
  device that receives a list it has no channels for imports it once, by
  itself.
- Requires Lumio 0.1.596 or later.

## 0.4.0

- TV mode is rebuilt for the remote. A left icon rail (Search, Home, Channel
  guide, Multiview, Favourites, Settings) replaces the header buttons, and
  every card is one focus station: OK plays, hold OK opens the menu.
- The channel guide has three modes — Now/Next, Timeline and Playlists — with
  a muted live preview of the focused channel. Left/right on a row switches
  category.
- Playlists can be picked from the hub; the choice filters the hub and the
  guide. Favourites keep their order and zap with the number keys 1–N.
- New pages inside Live TV: Favourites, Search with an on-screen keyboard,
  Multiview (2, 1+2 or 4 tiles; one live tile until the app can drive more
  surfaces) and Settings (appearance, playlists, EPG sources, parental
  control).
- Channel details show the schedule for five days with replays backwards and
  reminders forwards.
- The player keeps only an info banner and a ⋯ button; the down arrow opens a
  mini guide, ChannelUp/Down step through the guide.
- Desktop and phone are unchanged.

## 0.3.47

- The player control row fits in landscape again. Two extras — the aspect
  label and the engine badge — appeared at 640 px, just below a phone's
  landscape width, and added about 150 px. They now appear at 1024 px, so
  landscape has room and the sideways scroll is back to being a safeguard for
  portrait rather than the normal state.
- How long the controls stay on screen is a setting instead of a number in the
  code. It was 2.4 s here and 3 s in the app's own player; both now read the
  same app setting (Playback → Hide player controls after, "Never" included).
  TV keeps a five-second floor — a remote is slower than a thumb.
- "Recommended for you" ranks the candidates inside a group instead of taking
  them in playlist order, so the row stops looking like the first few channels
  of every category. Channels with a programme on now come first; equal ones
  sort by name so the order is stable between renders.
- Minimising the app pauses the channel. Playback used to carry on in the
  background — audio from a channel nobody was watching, costing data and
  battery on a phone. It does not resume by itself: "carry on where you were"
  is not a meaningful position on a live stream, and Play goes to the live
  edge, which is what you actually want.

## 0.3.46

- "All channels" no longer stops silently at 60. The section heading printed
  the full count while the list rendered the first 60, and the link on to the
  full grid had been removed — channel 61 and up could not be reached at all
  except through search. The heading now says "Showing 60 of 1100", and Show
  more reveals the rest in steps. The cap itself stays: every row does a guide
  lookup and draws a progress bar, and mounting a thousand of them costs the
  performance this release is otherwise praised for.
- The channel guide gets group filter chips. It had no category path at all,
  so a panel with 1100 channels showed whichever early rows happened to have a
  guide and offered no way to look further.
- The guide also says which limit you are hitting: "Showing 80 channels with a
  guide" (with Show more) versus "All 12 channels with a guide". Channels
  without a matched guide are skipped, and that was indistinguishable from a
  row cap — so a short list read as a bug when it was simply all the guide
  data there was.

## 0.3.45

- Fetching an M3U list shows what it is doing. The only feedback used to be
  the button's own label, reset by a timer after 1.8 s, and the state lived in
  the settings component — leaving the page and coming back showed no trace of
  a fetch that was still running, so it was easy to start a second one on top
  of the first. The fetch now reports from outside React: a spinner with
  "Fetching list 2 of 3", a line per finished list with its channel count, and
  a note that you can leave the page. The result stays until the next fetch,
  refuses to start while one is running, and each list keeps a "fetched HH:MM"
  receipt of its own.
- Swipe from the left edge to go back to the hub from the channel guide and a
  channel page on phones. The gesture has to start at the edge — the guide
  scrolls sideways, and a swipe anywhere would fight it — and it is off while
  the player or the PIN dialog is open, and off on TV.
- The plugin reported version 0.3.29 to the app; it now reports its real one.

## 0.3.44

- New Live TV hub as the start view of the Live TV page on desktop and phone:
  a "now playing" hero from the EPG cache, favourite channels, "Continue
  watching" (a local history of the last 20 channels, recorded when the player
  opens), "Recommended for you" (channels from the groups you watch most) and a
  compact all-channels grid with group filter chips. The full channel grid stays
  one tap away ("All channels") and remains the default on TV, where it owns
  remote navigation. No new provider lookups: everything is built from the
  channel lists, the EPG cache that is already fetched, and local history.
- Channel guide: Today/Tomorrow tabs (Tomorrow shows the whole day from local
  midnight), and the selected programme's detail strip gets a Watch button.
- Live TV redesigned after the handoff, in the app's own colours (blur-free
  glass surfaces): the hub gets the prototype layout with group filters, a
  now-playing hero, favourites, continue watching (catch-up where the Xtream
  panel offers an archive, otherwise recently watched), recommendations and a
  richer all-channels list with play/info/favourite per row.
- New full-page EPG grid (`view=epg`): sticky channel column, Today/Tomorrow,
  now-line, programme strip with reminder bell and Watch.
- New channel page (`view=channel`): hero, today's schedule with reminders,
  replays, channel information and parental control. Locked channels ask for
  the profile PIN before playing (needs app 0.1.57+; older apps ignore locks).
- New search page (`view=search`): channels and today's programmes from the
  EPG cache. People search is left out — the app has no person search API.
- Reminders: local store and an in-app scheduler with a banner five minutes
  before start (system notifications best-effort where the webview allows).
- Catch-up: Xtream channels with `tv_archive` expose replays via timeshift
  URLs; M3U lists have no catch-up.
- Setting: hide the app's movie hero on the Live TV page (app 0.1.57+).
- Player: the current programme sits under the channel name in the top bar, a
  "Next up" card with "Remind me" floats top-centre, the programme's progress
  runs above the controls, and the Guide button toggles a favourites row with
  now-titles for switching channels (TV keeps the schedule overlay).

## 0.3.34

- The aspect-ratio button in the player controls shows its icon only when the
  bar is too narrow for the label — the phone's portrait width (360 px) could
  not fit it. The current value moves into the aria-label so it is still
  announced. Width-based, not orientation-based: space is the constraint, so a
  narrow desktop window behaves the same.

## 0.3.33

- Playback on Android: the engine choice now separates desktop (mpv) from
  Android (the native media3 player). Published 0.3.32 picked mpv on Android
  too, where the command does not exist — the channel failed with "playback
  failed" and ExoPlayer never started. Measured on device: rejected with
  `Command mpv_set_bounds not found`.
- The player no longer draws underneath Android's status and navigation bars.
- The TV guide is no longer clipped by the desktop floating side menu (WebKit
  clips `position: fixed` against the nav's overflow container).
- The auto-derived EPG source can be turned off.
- reload-on-play moved into the source, engine-independent.

## 0.3.30

- The whole UI follows the app language. The TV guide, the player
  controls and five components had no translator at all and mixed Swedish
  and English within the same view; the "use as home page" block also had
  its Swedish diacritics stripped.

## 0.3.27

- Full-bleed player stage: the MPV overlay now fills the entire viewport instead of being letterboxed between the top header and bottom controls. Chrome overlays sit on top of the video with their existing gradient backgrounds.
- Add aspect-ratio control in the player controls bar — cycles Auto / 16:9 / 4:3 / 2.35:1 via MPV `video-aspect-override` for channels that ship non-square pixels or sidebar logos.
- Add volume slider + mute toggle in the player controls bar; speaker icon reflects the current level.

## 0.3.26

- Treat EPG sources as shared Live TV metadata so All, custom lists, favorites and the player can all resolve programme data from the same XMLTV sources.
- Add a Favorites tab from pinned channels; it appears only when channels are pinned and becomes the initial tab.
- Replace automatic per-card NOW lookups with a small manual EPG button on each card to avoid loading guide data for every visible channel at once.

## 0.3.25

- Keep the current programme text only in the bottom player channel-info row, so it cannot show through the schedule/guide overlay.
- Improve full-guide scroll synchronisation and add a direct channel filter dropdown.
- Extend the full-guide backdrop above the webview content area to cover the visible titlebar gap.

## 0.3.24

- Move the current programme text into the player channel-info row instead of drawing it as a separate overlay over the controls.
- Keep the guide/calendar button behavior unchanged: it still opens the full schedule overlay for the current channel.

## 0.3.23

- Make the full EPG guide sit flush to the top of the player window.
- Keep the channel column and programme timeline vertically scroll-synced.
- Add an "Alla / vald kanal" filter for focusing the guide on the selected channel.

## 0.3.22

- Make desktop plugin storage prefer Lumio's native storage snapshot so large EPG caches remain readable when WKWebView localStorage has a stale smaller value.

## 0.3.21

- Add a delayed EPG cache sync for the guide after opening, so already-fetched XMLTV data is picked up even when the storage event was missed.
- Replace the generic empty guide copy with source-aware diagnostics: no source, fetching, fetch error, no matched channels, or no programmes in the visible time window.
- Update the runtime bridge/plugin version from the old internal `0.3.3` value to the current release version.

## 0.3.20

- Refresh EPG immediately when the configured XMLTV URL list changes instead of treating the previous cache as fresh for six hours.
- Persist XMLTV fetch failures into the EPG cache so settings can show source-specific errors such as `HTTP 404` when all sources fail.

## 0.3.19

- Improve EPG matching across XMLTV providers by using each source's `<channel><display-name>` values as aliases for provider-specific channel ids. This lets playlists with names like `TV3 FHD SE` match XMLTV feeds whose programme ids do not resemble the M3U channel name, as long as the XMLTV channel declares a useful display name.
- Show per-source EPG diagnostics in Live TV settings when available, including channel/programme counts and fetch errors.

## 0.3.18

- Restore auto-hide for the player chrome. Hiding controls during playback is the standard player UX. The underlying "hover stops working after a while" bug is fixed on the host side by a custom NSView subclass (`LumioMpvView`) in `mpv_embed.rs` whose `hitTest:` returns nil — so MPV's native video view can no longer steal first-responder status from WKWebView, and mousemove keeps flowing to WebKit for the entire session.

## 0.3.17

- Disable controls auto-hide. After a few interactions in MPV mode, the native MPV NSView (positioned behind the transparent WKWebView) starts intercepting mouse events for the middle band. Once that happens, `revealControls` is no longer triggered by mousemove, and any hidden chrome becomes permanent — controls can never be revealed again until the channel is reopened. Solution: keep the player chrome always visible. The previous 2.4s auto-hide was a stale carry-over from the windowed-video UX where mouse events always reach WebKit.

## 0.3.16

- TRUE root cause: the host app's Tailwind `content` config does not scan plugin runtime sources (they live outside Moviefinder's tree at `lumio-official-plugins/plugins/*/runtime/`), so any Tailwind class used only by a plugin — including `top-20`/`bottom-32` on the live-tv stage — never gets generated into the compiled CSS bundle. The stage `<div>` then has no top/bottom rule, collapses to height=0, and `mpvSetBounds` skips its `if (rect.width <= 0 || rect.height <= 0) return` guard. The result: MPV NSView stays at its initial full-window frame, and what looks like a black overlay over the stream is actually the NSWindow's black background showing through the transparent WKWebView in regions where MPV is positioned outside the visible viewport rect.
- Fix: stage uses inline `style={{ position: 'absolute', left: 0, right: 0, top: '5rem', bottom: '8rem', background: 'transparent' }}` so the geometry works regardless of which Tailwind classes the host happens to ship in its CSS bundle. Companion change in the host repo adds the plugin runtime path to Tailwind's `content` so future SPA builds also pick up plugin-unique class usage as a permanent fix.

## 0.3.15

- Identified and reverted the regression introduced in `aeba5a1` ("Keep Live TV MPV controls accessible"): that commit's diff actually re-broke clicks by reverting the stage from `inset-x-0 bottom-32 top-20` (the working layout from `6134c56`) to `inset-0`. Full-window stage meant MPV NSView covered the entire window, which on macOS-Tauri causes both (a) the native video layer's black CALayer background to show in letterbox regions and (b) clicks on the React controls to be swallowed by the NSView underneath transparent WebView regions.
- Stage now uses `absolute inset-x-0 bottom-32 top-20 bg-transparent` again: MPV NSView only covers the middle band, leaving the top 80px and bottom 128px purely WebKit. Controls are clickable, right-click → Inspect works, and there's no black mask over the stream.
- All EPG features (PlayerNowOverlay, PlayerScheduleOverlay, schedule grid, NOW badge, channel switcher) are preserved unchanged.

## 0.3.14

- Root-cause fix: add transparent click-capture layer over the MPV stage, mirroring the main video-player-modal pattern. Without it WKWebView's hit-test returned nil over fully-transparent regions, causing every click (including right-click → Inspect Element and the player's own play/fullscreen/guide buttons) to fall through to the MPV NSView and get swallowed. The click layer gives WebKit a concrete hit target so all events reach React.

## 0.3.13

- Match the main video-player-modal MPV layout exactly: drop the `bg-black/60` fullscreen dimmer and the `bg-slate-950/30` card backdrop. Both painted opaque WebView pixels on top of the MPV NSView and turned the stream into a black mask. Player is now a transparent fullscreen overlay with only the top/bottom gradient chrome painting any pixels — the rest of the WebView stays transparent so MPV shows through.

## 0.3.12

- Restore the pre-EPG centered-card MPV layout. The 0.3.x fullscreen overlay caused the MPV NSView to span the whole window and show as an opaque black layer above the stream — fixed regression where audio played but video was hidden under a black mask, and controls became hard to click. Bottom controls and the Guide overlay now live inside the card alongside the aspect-video stage.

## 0.3.11

- Cache-bust republish so installations that already wrote 0.3.10 into local plugin state can still detect a newer runtime update. No runtime changes.

## 0.3.10

- Bump alongside Moviefinder bundle refresh to pick up the transparent MPV stage + non-blocking loading overlay fixes. Resolves "black overlay covers live stream" regression.

## 0.3.9

- Republish the Live TV MPV transparency fix so installations that already cached 0.3.8 can still detect a newer runtime update.

## 0.3.8

- Match the main MPV player's transparent container structure for Live TV so the MPV video layer shows through instead of being covered by a black webview layer.

## 0.3.7

- Keep Live TV on MPV for desktop playback, make the MPV video surface cover the player, and keep controls visible so the window can always be closed.

## 0.3.6

- Play direct `.m3u8` live streams through the webview's native HLS player on desktop to avoid MPV native-surface click capture.

## 0.3.5

- Keep the MPV video surface away from Live TV controls and avoid a stuck black loading layer when MPV audio starts before frame events arrive.

## 0.3.4

- Improve EPG channel matching for XMLTV sources with provider-specific ids, including EPGShare-style ids such as `[TV3HD].TV3.HD.se`.

## 0.2.4

- Route live TV playback through MPV on desktop (Tauri) so HEVC-in-MPEG-TS streams play correctly. Previously native HLS / hls.js could decode only the AAC audio, leaving the video black on common IPTV streams.

## 0.2.1

- Runtime bundle refresh for latest SDK contract and separation updates

## 0.2.0

- Full self-contained runtime with all UI components (grid, player, settings, logo, pagination)
- Live TV browse page with channel deep-linking support
- Home override tab for quick channel access
- M3U source management via settings section
- Channel data layer with caching and group filtering

## 0.1.0

- Scaffolded metadata for the upcoming Live TV official plugin

## 0.3.38
- Om-release av 0.3.37: Ta bort-knapp per M3U-lista och egen Ta bort (utloggning) per Xtream-inloggning — så uppdateringen når appar som står kvar på 0.3.36.

## 0.3.39
- TV: kanalkortet är EN fokusstation (hela blocket markeras). OK kliver in och markerar Spela — som är orange och ligger först — OK igen startar strömmen. Vänster/höger vandrar i kortets knapprad, Bakåt lämnar tillbaka fokus till kortet.

## 0.3.40
- Sökningen hittar kanaler ur HELA Xtream-utbudet (inte bara de 2000 lagrade): hela namnlistan hämtas en gång per session och träffarna spelas/nålas direkt. En rensa-knapp nollställer söket och lämnar tillbaka fokus till sökfältet.

## 0.3.41
- TV: Stäng är första fokus när en ström öppnas — ett OK-tryck stänger, i stället för att fjärren står kvar bakom spelaren.

## 0.3.42
- Att nåla en kanal kapar inte längre vyn till Favoriter (kanalen sorteras först i den vy man står i). Favoriter som startflik gäller bara vid öppning, när nålar redan finns.

## 0.3.43

- IPTV-paneler som svarar 403 på appens egen User-Agent får nu en vanlig
  webbläsarsträng (skrivbordsspelaren) — det är den kontrollen DASH- och
  HLS-utlägg oftast fäller på.
- Ett 404 på ETT HLS-segment fäller inte längre hela strömmen: spelaren byter
  rendition och fortsätter, i stället för att visa uppspelningsfel när
  utgivaren roterat bort just den kvaliteten.
