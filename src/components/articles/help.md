Articles are written in Markdown: CommonMark with GitHub extensions (tables, strikethrough, autolinks) and a few FreeFeed additions for images, galleries, videos and verse. The editor has two modes, switched by the **Visual** / **Source** buttons above the text. Both edit the same Markdown, so you can switch at any time.

## Visual editor

The visual editor shows the article almost as readers will see it.

### Title

The first line of an empty article becomes its title (a level 1 heading). Every article should start with a title: it is shown in the article header, in lists and in links to the article.

### Formatting

- Use the buttons on the bar above the text to change the block type (paragraph, headings), to make lists, quotes, code blocks and tables, and to add links.
- Select text to get a small toolbar with bold, italic, code and link buttons.
- Type `/` on an empty line to open the block menu.
- Markdown shortcuts work as you type: `## ` starts a heading, `- ` or `1. ` starts a list, `> ` starts a quote, ` ``` ` starts a code block, `**bold**` and `*italic*` are formatted when you type the closing mark.

### Images, galleries, videos and verse

The **Media** group of the bar has four buttons:

- **Image** uploads one image.
- **Gallery** uploads several images that are shown together as a gallery.
- **Embed** inserts a YouTube video by its link.
- **Verse** toggles the current paragraph between normal text and a verse block (or inserts a new verse block after other blocks). Inside a verse block, press **Enter** for a line break, and press **Enter** twice at the end (or **Ctrl+Enter** / **Cmd+Enter** anywhere) to continue with a new paragraph.

You can also paste images from the clipboard or drop image files into the text. Several images dropped at once become a gallery.

Every image, gallery and video can have a caption: click the "Add a caption…" line below it. Press **Enter** to leave the caption and continue with a new paragraph.

Drag images inside a gallery to change their order; use the × button on an image to remove it. The **Edit Markdown** button below a media block opens its Markdown source for fine tuning.

## Source editor

The source editor shows the article as plain Markdown text. Use it for things the visual editor does not do, or when it is simpler to type the markup. Everything you can write is described below.

## Keyboard shortcuts

**Mod** is Ctrl on Windows and Linux and Cmd on macOS; **Alt** is Option on macOS. The tooltips of the editor buttons show their shortcuts too.

### Shortcuts in both modes

| Action                           | Shortcut                                                          |
| -------------------------------- | ----------------------------------------------------------------- |
| Save                             | `Mod+S`                                                           |
| Switch between Visual and Source | `Mod+Alt+M`                                                       |
| Open this help                   | `F1`                                                              |
| Upload an image                  | `Mod+Alt+P`                                                       |
| Upload a gallery                 | `Mod+Alt+G`                                                       |
| Embed a YouTube video            | `Mod+Alt+Y`                                                       |
| Verse block                      | `Mod+Alt+V`                                                       |
| Undo                             | `Mod+Z`                                                           |
| Redo                             | `Mod+Shift+Z` (Visual, macOS, Linux) or `Mod+Y` (Visual, Win/Linux) |

In Source mode, `Tab` and `Shift+Tab` indent and outdent lines.

### Text and blocks in Visual mode

| Action                                 | Shortcut                     |
| -------------------------------------- | ---------------------------- |
| Bold                                   | `Mod+B`                      |
| Italic                                 | `Mod+I`                      |
| Strikethrough                          | `Mod+Alt+X`                  |
| Inline code                            | `Mod+E`                      |
| Link                                   | `Mod+K`                      |
| Paragraph                              | `Mod+Alt+0`                  |
| Heading of level 1–6                   | `Mod+Alt+1` … `Mod+Alt+6`    |
| Numbered list                          | `Mod+Alt+7`                  |
| Bulleted list                          | `Mod+Alt+8`                  |
| Quote                                  | `Mod+Shift+B`                |
| Code block                             | `Mod+Alt+C`                  |
| Table                                  | `Mod+Alt+J`                  |
| Horizontal rule                        | `Mod+Alt+R`                  |
| Line break                             | `Shift+Enter`                |
| Leave a code block, table or verse     | `Mod+Enter`                  |

### Lists and tables in Visual mode

| Action                                      | Shortcut                           |
| ------------------------------------------- | ---------------------------------- |
| Nest a list item                            | `Tab` or `Mod+]`                   |
| Raise a list item one level                 | `Shift+Tab` or `Mod+[`             |
| Move a list item up or down within its level | `Alt+Shift+Up`, `Alt+Shift+Down` |
| Next table cell                              | `Tab` or `Mod+]`                 |
| Previous table cell                          | `Shift+Tab` or `Mod+[`           |

## Markdown syntax

### Headings

```
# Article title

## Section

### Subsection
```

The first level 1 heading is the article title. Use level 2 and deeper headings for sections: every section gets a link anchor, and an article with headings of two or more levels gets a table of contents.

### Paragraphs and line breaks

Separate paragraphs with an empty line. A single line break inside a paragraph is shown as a space. To break a line, end it with a backslash `\` or with two spaces, or write `<br>`.

### Text formatting

```
*italic* or _italic_
**bold**
~~strikethrough~~
`inline code`
```

To show a special character as is, put a backslash before it: `\*not italic\*`.

### Links

```
[link text](https://example.com)
[link with a title](https://example.com "Title")
<https://example.com>
https://example.com
```

Links to other FreeFeed pages may be relative: `[my feed](/username)`. Only `http`, `https` and `mailto` links are allowed; other links are shown as plain text.

You can also keep the URLs at the end of the article:

```
Read [the announcement][news] first.

[news]: https://example.com/news
```

Usernames like `@username` become links to the user pages.

### Lists

```
- An item
- Another item
  - A nested item

1. First
2. Second
```

### Quotes

```
> A quoted paragraph.
>
> Another paragraph of the quote.
```

### Code

Put code between lines of three backticks. You can name the language after the opening backticks:

````
```js
console.log('Hello');
```
````

### Tables

```
| Name  | Amount |
| ----- | -----: |
| Apple |     10 |
| Pear  |      5 |
```

Colons in the separator line align the column: `:---` to the left, `:---:` to the center, `---:` to the right.

### Horizontal rule

A line of three dashes, `---`, with empty lines around it.

### HTML

HTML is not supported, except for `<br>`. Other tags are shown as text.

## Images, galleries and videos in Markdown

### Images

Only images uploaded to FreeFeed are shown; upload them in the visual editor and then edit the Markdown if you need. Other images are replaced with their description (the text in square brackets).

```
![Description](https://…)
The caption of the image.
```

An image on a line of its own is shown as a separate block. The line right after it (with no empty line between) is its caption. An image in the middle of text stays in the text.

### Galleries

```
<Gallery>
![First](https://…)

![Second](https://…)
Caption of the second image.
</Gallery>
The caption of the whole gallery.
```

`<Gallery>` and `</Gallery>` must be on lines of their own. Galleries cannot be nested.

### Videos

```
<Embed>https://www.youtube.com/watch?v=…</Embed>
The caption of the video.
```

Only YouTube videos can be embedded. The `<Embed>` line must not be inside a list or a quote.

### Verse

Use `<Verse>` and `</Verse>` on lines of their own to preserve leading spaces, multiple spaces and line breaks (for poetry or lyrics):

```
<Verse>
First line
  Indented line *with italic*
    Still indented
</Verse>
```

Inline formatting (`*italic*`, `**bold**`, `~~strikethrough~~`, `` `code` ``, links and `@mentions`) works inside `<Verse>`. Block formatting (lists, headings, quotes, tables and code blocks) is disabled, and verse blocks do not have captions. Empty verse blocks are ignored when reading.
