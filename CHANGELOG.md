# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.151.0] - Not released

## [1.150.0] - 2026-12-31
### Added
- Search results can now be sorted by post date or by recent comments/likes,
  and the chosen sort order is reflected in the URL.

### Changed
- The username and display name fields in the sign up, "Create a group", user
  profile and group settings forms now look and work the same: they show the
  length limits, highlight a name that is too long or has wrong characters as
  soon as it is typed, and show a character counter once a name reaches 75% of
  the limit. A name that is too long is not cut, so it can be edited in place.
- The "Create a group" form checks the username and the display name while the
  user types, as the other forms do, instead of waiting for the server error.

### Fixed
- Display names with emoji or combining characters were limited to fewer than
  25 characters in the sign up and settings forms. The length is now counted
  the same way as on the server.
- The "Reserved username" message in the Russian sign up form is now shown in
  Russian.
- Sorting by post date on a user's "All media" page now actually reorders the
  results.

## [1.149.4] - 2026-12-27
### Fixed
- The source mode toolbar in the article editor now stays pinned to the top of
  the viewport while scrolling, like the visual mode toolbar.
- Applying the Verse toolbar button or `Ctrl+Alt+V` in the visual article editor
  to a selection of multiple paragraphs now converts them into a single verse
  block instead of inserting an empty verse block after the selection; in
  source mode it now wraps the selected text in a verse block instead of
  replacing it with an empty one.
- `Ctrl+Alt+7` and `Ctrl+Alt+8` in the visual article editor now toggle ordered
  and bulleted lists for the selection instead of wrapping all selected
  paragraphs into a single list item.
- `Ctrl+K` and the Link toolbar button in the visual article editor now open the
  link editor when the cursor is inside a link, instead of clearing the link
  format at the cursor.
- Pressing `Ctrl+Alt+C` or the Code Block toolbar button in the visual article
  editor while the cursor is inside a code block now converts it back to
  paragraphs instead of leaving it as a code block.
- Removing the last image from a gallery, or clearing a media block's Markdown,
  in the visual article editor now removes the empty gallery or media block
  instead of leaving it behind.
- In the visual article editor, keyboard navigation no longer scrolls the caret
  behind the sticky top bar, hiding the first lines of the article.
- `Ctrl+Shift+B` in the visual article editor now toggles a blockquote on and off
  like the Quote toolbar button instead of wrapping the paragraph in nested
  blockquotes.

## [1.149.3] - 2026-12-25
### Fixed
- After signing in, the user can only be redirected to pages of the same site.
- In-app navigation (router `navigate`, `Link`, and history actions) now only
  navigates to same-site HTTP(S) destinations and ignores invalid, off-origin,
  or non-HTTP(S) ones; external scheme-relative links (`//...`) are now left
  to the browser.
- The app no longer fails to start in development mode when an ad blocker blocks
  the 'autotrack' module. This module is now loaded only when Google Analytics
  is configured.
- Signed-out visitors are now asked to sign in on pages that require it, instead
  of seeing an error or an empty feed.
- Signed-out visitors can now see subscribers and subscriptions of public accounts,
  and references to public posts.
- The "All groups" page now links to its last page.
- Author names on article pages and in article lists now follow the display name
  settings and show the user card on hover.
- Calendar pages showed the previous day, month or year in the header, in its
  navigation links and in the page title for users in time zones west of UTC.

## [1.149.2] - 2026-12-24
### Added
- Keyboard shortcuts in the article editor for formatting, inserting blocks and
  media, saving, switching between the visual and source modes, and opening the
  help. Button tooltips and the article help list them.
- `Alt+Shift+Up` and `Alt+Shift+Down` move a list item within its level in the
  visual article editor.

### Changed
- The "Attach article" button in the post composer is now under "More" next to
  "Comments disabled".

### Fixed
- Pressing Delete at the start of a heading or a bulleted or numbered list item
  in the visual article editor no longer downgrades the heading or removes the
  list marker; Backspace continues to downgrade headings and exit list items.
- Switching between the visual and source modes in the article editor now keeps
  the cursor at the matching text, restores focus, and scrolls it into view.
- Pressing Backspace at the start of a paragraph inside a blockquote in the
  visual article editor now lifts only that paragraph one quote level, whether
  it is empty or has text, preserving adjacent blocks.

## [1.149.1] - 2026-12-24
### Added
- Native link previews for FreeFeed article URLs in posts.
- `<Verse>` blocks in articles for poetry and lyrics, preserving indentation,
  multiple spaces, line breaks, and inline Markdown formatting.

## [1.149.0] - 2026-12-23
### Added
- Articles: long-form Markdown posts with visual and source editors, inline
  image uploads, photo galleries with drag-and-drop reordering, YouTube embeds,
  captions, local drafts, and conflict resolution on save.
- Publishing articles by attaching drafts to posts (which control privacy,
  likes, and comments), plus unpublishing and deleting with undo support.
- Public article pages with a collapsible table of contents, heading anchor
  links, lightbox for images, announcement post likes, and topic tags.
- Author article lists (`/:userName/articles`) with separate draft sections,
  global and per-topic browsing (`/articles`, `?tag=...`), sidebar links, and
  article counts in user profile stats.

### Changed
- Search result highlighting is now computed on the server, covering posts,
  comments (including whole-comment matches and counts of folded matching
  comments), and linked articles.

## [1.148.9] - 2026-12-04
### Changed
- The supported Node.js versions are now 24 and 26. The primary version is 24,
  and the Docker image is built on it.

### Fixed
- A post open on screen no longer breaks or shows a stale preview when its
  author changes the link.
- Fixed a crash in the attachment upload progress indicator when updates arrived
  in the same millisecond or the total upload size was unknown.

## [1.148.8] - 2026-10-31
### Changed
- Video previews that play on hover no longer show the "play" triangle or the
  file name tooltip over the playing video. While the preview plays, a thin
  progress line runs along its bottom edge, and videos with sound get a
  mute/unmute button (the preview starts muted and is muted again when the
  pointer leaves).

## [1.148.6] - 2026-09-22
### Fixed
- "Read more" no longer cuts off the bottom of the last visible line of a
  folded post or comment (most noticeable on iOS Safari). The gap between the
  last visible line and "Read more" now matches the normal line spacing.

## [1.148.5] - 2026-09-09
### Added
- Picture-in-Picture support for video attachments and embedded video link previews. 

### Changed
- PDF link previews are now static and generated via the `thum.io` service.

### Fixed
- Wikimedia Commons image previews and thumbnails display

## [1.148.2] - 2026-08-02
### Added
- Added the "Show HDR images in lightbox" setting on the Appearance
  settings page. It is enabled by default and saved locally in the browser.
- Lightbox now opens and closes with a smooth transition between SDR and
  HDR image rendering, instead of switching abruptly.

## [1.148.0] - 2026-07-30
### Added
- Support of `variant` parameter in attachment preview URLs. For now, we use `hdr` variant 
  to get high dynamic range images (if server supports it).
- Bundled [FreeFeed Flags](https://github.com/FreeFeed/freefeed-flags-font) font
  for consistent flag emoji rendering, with the Iran flag replaced by the Lion
  and Sun version.

## [1.147.1] - 2026-07-22
### Added
- Video and audio attachment players now remember their volume settings between views.

### Fixed
- Keep comment forms open when visible posts refresh after a real-time reconnection.

## [1.147.0] - 2026-06-08
### Added
- Post and comment previews for FreeFeed links. When a post contains a link to
  another FreeFeed post or a specific comment (e.g., `/username/postId` or
  `/username/postId#commentId`), the app now shows a preview with author info
  and text excerpt.

### Fixed
- Autocomplete dropdown no longer reopens immediately after selecting a suggestion.
- Trim whitespace from usernames in feeds selector.

## [1.146.1] - 2026-03-30
### Changed
- Attachment links now always show short UUID label (first 8 chars) and file icons.
- "Audio" and "general" attachment types now show file extension after the short label.

### Fixed
- Lightbox "Loading..." stuck and "Cannot set properties of null" errors.

## [1.146.0] - 2026-03-21
### Added
- "All media" page for users and groups with single gallery of all visual
  attachments from all page's posts.
- Lightbox captions on "All media" showing author avatar, username, and a post
  text excerpt with a link to the original post.
- Short labels for FreeFeed attachment links in comments using first 8
  characters of attachment UUID.

### Changed
- Improved aspect ratio display for image and video previews in comments,
  increased preview size from 4em to 6em.
- CHANGELOG is now split into yearly archive files in the [changelogs/](changelogs/)
  folder for easier navigation.

## [1.145.0] - 2026-02-21
### Added
- Automatic feed and user data refresh after reconnection. When the real-time
  connection is restored, the app now automatically reloads all visible posts
  and the current user information to ensure all data is up-to-date.

## [1.144.2] - 2026-01-31
### Changed
- Limit feed entries number to 60 (configurable via `CONFIG.feed.maxEntries`) to
  prevent the feed from growing indefinitely on long-running sessions.
### Fixed
- Prevent closing lightbox on wheel scroll if the image is zoomed in.
- Fix data parsing on Calendar pages.

## [1.144.0] - 2026-01-12
### Added
- Account pause functionality. Users can now temporarily suspend their account
  from the Settings page. Paused accounts are distinguished from deleted
  accounts in the UI.

## Older releases
See [changelogs/](changelogs/) for archived release notes.
