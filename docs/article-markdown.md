# FreeFeed article Markdown

This document defines the portable Markdown dialect for FreeFeed articles. It describes the syntax that clients must render consistently and the metadata that the server derives from the source. Parser-specific extensions not listed here are not part of the dialect.

The article body is the source of truth. The server stores it unchanged. Editing in Visual or Source mode changes only its presentation in the editor, not the stored format.

## Base syntax

The dialect is based on CommonMark and guarantees these block elements:

- paragraphs and line breaks;
- ATX and Setext headings;
- unordered and ordered lists, including nested lists;
- block quotes;
- horizontal rules;
- indented and fenced code blocks.

It guarantees these inline elements:

- emphasis: `*text*` or `_text_`;
- strong emphasis: `**text**` or `__text__`;
- inline code: `` `code` ``;
- links: `[label](https://example.com)`;
- images: `![alt text](https://stable-media.freefeed.net/attachments/11111111-2222-3333-4444-555555555555.jpg)`.

Fenced code blocks may include a language identifier, but syntax highlighting is not part of the dialect:

````markdown
```javascript
const answer = 42;
```
````

## Article metadata

### Title

The first level-one heading is the article title:

```markdown
# Article title
```

The server extracts its text and limits the derived `title` field to 255 characters. The reading view displays that derived title separately and does not repeat the first level-one heading in the body.

An article should contain one level-one heading, preferably as its first block. If it has none, the server uses the first 255 characters of the unprocessed body as the title.

### Digest and tags

The digest and tags are separate article fields. They do not belong in the Markdown body. YAML front matter is not part of the dialect.

### Mentions

`@username` in ordinary text is a FreeFeed mention and is rendered as a profile link. The server extracts unique mentions from Markdown text nodes for notifications. It does not extract mentions from code, link destinations, or image alternative text.

## Additional syntax

### Strikethrough

```markdown
This is ~~obsolete~~.
```

### Explicit line breaks and empty paragraphs

`<br>`, `<br/>`, and `<br />` create a line break. The tag is case-insensitive and accepts whitespace but no attributes:

```markdown
First line<br>Second line

<br />

Next paragraph
```

A tag alone between blank lines represents an empty paragraph. Visual editors preserve additional empty paragraphs using this form. Inline breaks also work in captions and table cells. Tags inside code or escaped as `\<br>` remain literal text.

### Bare links

An absolute web address does not require explicit link markup:

```markdown
https://freefeed.net
```

Reading clients render it as a link. The editor only marks it visually and does not navigate on click.

### Tables

GFM pipe tables are supported. Colons in the delimiter row set column alignment:

```markdown
| Name | Count | Note |
| :--- | ----: | :--: |
| One  |    10 | yes  |
```

Inline formatting is allowed inside cells. Wide tables may scroll horizontally.

### Images and captions

Images use standard Markdown image syntax. Clients display only images uploaded to FreeFeed. The URL must point to a configured FreeFeed attachment host or the API host and contain an attachment UUID in a recognized attachment path. URL recognition is defined by `isAttachmentUrl` in [media-links/helpers.jsx](../src/components/media-links/helpers.jsx).

```markdown
![Alternative text](https://stable-media.freefeed.net/attachments/11111111-2222-3333-4444-555555555555.jpg 'Optional title')
```

A FreeFeed attachment URL is an ordinary image URL. The server does not extract attachments from the body, associate them with the article, or validate their ownership or current use.

Clients collect unique attachment IDs from image markup and retrieve their metadata through the batched attachment API. Existing image and video attachments are displayed; videos use a static image preview. The display URL is generated from the attachment ID and the required preview size, accounting for the available space and screen pixel density; it does not use the original URL's file variant. Missing attachments and files without image previews display their alternative text in the reading view and remain source text in the editor.

In the reading view, clicking a preview opens the FreeFeed lightbox. It follows the document's image order, displays captions, and plays video attachments.

External images are not loaded. Their Markdown remains editable, and the reading view displays their alternative text. Ordinary links to external images remain links.

One non-empty line immediately after an image is its caption:

```markdown
![Alternative text](https://stable-media.freefeed.net/attachments/11111111-2222-3333-4444-555555555555.jpg)
Caption with **bold text**, _emphasis_, [a link](https://example.com), and @username.
```

The image must occupy its own line. The caption is limited to one line and supports inline Markdown and mentions. A blank line after the image starts a normal paragraph instead:

```markdown
![Alternative text](https://stable-media.freefeed.net/attachments/11111111-2222-3333-4444-555555555555.jpg)

This is not a caption.
```

### YouTube embeds

A YouTube video is embedded only when its URL is placed inside an explicit `<Embed>` tag:

```markdown
<Embed>
https://www.youtube.com/watch?v=dQw4w9WgXcQ
</Embed>
Optional caption with **inline formatting**
and @username, spanning several source lines.
```

The single-line form is equivalent:

```markdown
<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>
```

The tag is case-sensitive, has no attributes, and contains only one URL. It occupies its own line or uses separate lines for the opening tag, URL, and closing tag, with no blank lines inside.

One text paragraph immediately after the closing tag is the optional caption. It may span several source lines, supports inline Markdown and mentions, and ends at a blank line, another media object, or a new Markdown block such as a heading, list, quote, or code block. Ordinary line endings in the caption do not force visual line breaks. A blank line after the closing tag starts a normal paragraph instead.

An ordinary YouTube URL outside this tag remains a link. Invalid, unclosed, or unsupported embed markup remains source text. Embed tags inside code are literal text. Arbitrary embed HTML is not allowed.

### Galleries

`<Gallery>` groups images into rows that preserve their aspect ratios:

```markdown
<Gallery>
![First image](https://stable-media.freefeed.net/attachments/11111111-2222-3333-4444-555555555555.jpg)
Individual caption with **formatting** and @username.

![Second image](https://stable-media.freefeed.net/attachments/22222222-3333-4444-5555-666666666666.jpg)
</Gallery>
Common caption for the gallery,
optionally spanning several source lines.
```

The opening and closing tags occupy separate lines. They are case-sensitive and have no attributes. Nested galleries are not supported. Tags in code, quotes, or lists remain literal text.

Image captions follow the same rules as standalone images. They are hidden in the gallery and displayed in the lightbox. The common caption immediately after `</Gallery>` follows the paragraph and inline-formatting rules of embed captions. A blank line separates the gallery from an ordinary paragraph.

The same attachment restrictions and size-specific previews apply as for standalone images. In Visual mode, the gallery source is available through the "Edit Markdown" button under the preview. Source mode displays the original markup.

### Verse

`<Verse>` formats poetry, lyrics, and other line-structured text where indentation and line breaks are meaningful:

```
<Verse>
First line with  multiple spaces
  Indented *emphasis* and @username

Second stanza with [a link](https://example.com)
    Further indented line
</Verse>
```

The opening `<Verse>` and closing `</Verse>` tags occupy separate top-level lines. They are case-sensitive and have no attributes. Nested `<Verse>` blocks are not supported. Unclosed `<Verse>` blocks and tags inside code, quotes, lists, or `<Gallery>` remain literal text.

All line breaks and leading, internal, and trailing spaces and tabs are preserved. Blank lines separate stanzas.

Inline Markdown—emphasis, strong emphasis, strikethrough, inline code, links, reference links, bare links, mentions, and `<br>`—works within each line. Block-level Markdown (headings, lists, block quotes, code blocks, tables, horizontal rules, and link or footnote definitions) and media tags (`<Embed>`, `<Gallery>`) are disabled inside `<Verse>`.

`<Verse>` does not take a caption: text immediately after `</Verse>` is an ordinary paragraph. Empty or whitespace-only `<Verse>` blocks are omitted in the reading view.

In Visual mode, `<Verse>` is a directly editable block. Arrow keys enter and exit it, `Enter` inserts a line break, and double `Enter` at the end or `Ctrl+Enter`/`Cmd+Enter` exits to a new paragraph.

## Security and compatibility

Raw HTML is stored but displayed as text, except for attribute-free `<br>` tags as defined above. Tags with attributes, including `<br class="example">`, remain literal text. Renderers must reject dangerous link schemes such as `javascript:`.

`<Embed>`, `<Gallery>`, and `<Verse>` are Markdown extensions, not permission to render HTML or execute MDX. The only active embedded content defined by this dialect is a client-generated YouTube iframe from a recognized `<Embed>` tag. User-provided iframe or script markup is never executed.

Unknown syntax remains in the stored source, but clients are not required to render it specially. The following extensions are not currently part of the dialect:

- Vimeo and other video providers;
- arbitrary directives or embeds;
- footnotes, task lists, and definition lists;
- guaranteed syntax highlighting for code blocks.
